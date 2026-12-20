import test from 'node:test';
import assert from 'node:assert/strict';
import {community} from './social.mjs';
import {fresh} from './progress.mjs';
import {study,teamCard,teamKeys} from './skills.mjs';
import {encounter} from './boss-fixture.mjs';

test('the compass and every team spell agree at 250 units, before rounding positions for display',()=>{
 const now=1000,social=community(()=>{});
 const hero=id=>({id,name:id,x:400,y:400,map:'meadow',lastSeen:now,info:fresh()});
 const caster=hero('caster'),ally=hero('ally');
 social.join(caster);social.join(ally);
 social.action(caster,{type:'meetInvite',group:null,peer:ally.id},now);
 social.action(ally,{type:'join',key:social.view(ally,null,now).invite.key},now);
 for(const key of teamKeys)caster.info=study(caster.info,key).info;
 const spells=teamKeys.map(key=>teamCard(caster,key,now));
 for(const {key,range} of spells)assert.equal(range,250,key);
 // A 150-by-200 diagonal reaches exactly 250. Both endpoints below would
 // look identical after the movement codec rounds to eighths of a unit.
 for(const [x,y,map,code] of [[400,400,'meadow',0],[550,200,'meadow',8],
   [550.001,200,'meadow',16],[550,200,'field',-1]]){
   Object.assign(ally,{x,y,map});
   assert.deepEqual(social.compass(caster,now),[-1,code]);
   for(const {key,range} of spells){
     const nearby=social.supportTeam(caster,now,range);
     assert.equal(nearby.includes(ally),code>=0&&code<=8,key);
   }
 }
});

test('a single step changes shield range on the wire while the same ally remains in a charge lane',()=>{
 const {a,b,warn,send,tick,shield,stream,read}=encounter();
 warn();
 // Dodge the stomp in opposite directions and stop about 246 units apart.
 for(let i=0;i<28;i++){
   send(a,i<21?{x:-1}:{});
   send(b,i<15?{x:1}:{});
   tick();
 }
 tick(320);
 const view=stream(b),start=view.next();
 assert.equal(start.bossWarning.kind,'charge');
 assert.equal(start.partyDanger,1);
 assert.deepEqual(start.compass,[5,-1]);
 assert.deepEqual(Object.keys(start.partyVitals[0]).sort(),['hp','id','level','map','maxHP','maxMP','mp']);
 function step(x,code){
   send(b,{x});tick();
   const packet=view.packet();
   assert.ok(packet.base>0);
   assert.deepEqual(packet.set.compass,[code,-1]);
   assert.ok(!Object.hasOwn(packet.set,'partyDanger')&&!Object.hasOwn(packet.set,'partyVitals'));
   const s=view.client.read(packet);
   assert.equal(s.bossWarning.id,start.bossWarning.id);
   assert.equal(s.partyDanger,1);
   assert.deepEqual(s.compass,[code,-1]);
 }
 step(1,13);
 shield();
 assert.equal(read(b).progress.mp,start.progress.mp);
 assert.equal(read(b).partyVitals[0].shield,undefined);
 step(-1,5);
 shield();
 const cast=view.next();
 assert.equal(cast.partyVitals[0].shield[0],18);
 assert.ok(cast.skills.known[0].wait>0);
 assert.deepEqual(cast.compass,start.compass);
 assert.equal(cast.partyDanger,1);
});
