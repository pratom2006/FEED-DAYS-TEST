import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld} from './server.mjs';
import {fresh} from './progress.mjs';
import {study} from './skills.mjs';
import {feed} from './boss-fixture.mjs';

// Approach the northwest side of the patrol. One unarmed attack between
// the first two deer strikes brings the live boss to the phase boundary.
function phase({solo=false,power=300,lateAttack=false,save=()=>{}}={}){
 const w=createWorld(save,()=>.9,undefined,undefined,undefined,{solo});
 let now=Date.now(),seq=0;
 const info=fresh();info.stats.STR=power-10;
 const a=w.join('Front',{id:'front',info},'meadow').token;
 const b=solo?null:w.join('Friend',{id:'friend',info:study(fresh(),'shield').info},'meadow').token;
 const team=b?[a,b]:[a];
 const read=(p=a)=>w.state(p,now);
 const send=(p,cmd)=>w.input(p,{...cmd,seq:++seq},now);
 const tick=(ms=50)=>w.tick(now+=ms);
 if(b){
   send(a,{social:{type:'meetInvite',peer:'friend',group:null}});
   send(b,{social:{type:'join',key:read(b).social.invite.key}});
 }
 const shield=()=>send(b,{skill:{type:'cast',key:'shield',slot:0,group:read(b).social.party.id}});
 const stream=p=>feed(w,p,()=>now);
 for(let i=0;i<145&&!read().bossWarning;i++){
   for(const p of team){
     const s=read(p),me=s.players.find(q=>q.id===s.self);
     const x=872-me.x,y=365-me.y,d=Math.hypot(x,y);
     if(p===a&&s.progress.hp===88&&s.bossState[2]===600){
       send(p,{target:s.herd.find(m=>m[1]===3)[0],attack:true});
       assert.equal(read().bossState[2],600-power);
     }else send(p,d>5?{x:x/d,y:y/d}:{});
   }
   tick();
 }
 const s=read(),circle=s.bossWarning;
 assert.equal(s.bossState[2],600-power);
 assert.equal(s.progress.hp,76);
 assert.equal(circle.radius,76);
 assert.equal(circle.left,1400);
 if(lateAttack){
   send(a,{target:s.herd.find(m=>m[1]===3)[0],attack:true});
   assert.equal(read().bossState[2],600-power*2);
 }
 // Retreat outside the stomp but remain within the future annulus.
 for(let i=0;i<28;i++){
   for(const p of team)send(p,i<13?{x:-1}:{});
   tick();
 }
 assert.equal(read().bossImpact.id,circle.id);
 assert.equal(read().progress.hp,76);
 if(b)assert.equal(read(b).progress.hp,100);
 tick(319);assert.ok(!read().bossWarning);
 return {a,b,team,read,tick,send,stream,shield,circle};
}
function moon({circle,tick,read,team}){
 tick(1);
 const warning=read().bossWarning;
 assert.equal(warning?.kind,'moon');
 assert.notEqual(warning.id,circle.id);
 const ring={id:warning.id,kind:'moon',x:circle.x,y:circle.y,inner:76,radius:168};
 for(const p of team){
   const s=read(p);
   assert.equal(s.bossTarget,'front');
   assert.equal(s.partyDanger,team.length===1?undefined:p===team[0]?2:1);
   assert.ok(!s.bossImpact);
   assert.deepEqual(s.bossWarning,{...ring,duration:1400,left:1400,inside:true});
 }
 return ring;
}

test('the first warning at 301 HP stays in phase one even if a later hit leaves the boss at 2 HP',()=>{
 for(const lateAttack of [false,true]){
   const group=phase({power:299,lateAttack});
   group.tick(1);
   assert.equal(group.read().bossWarning.kind,'charge');
 }
});

test('at 300 HP a lost moon warning rebases correctly, then only the hero still in the ring is hurt',()=>{
 const group=phase(),{a,b,read,send,tick,stream}=group;
 const runner=stream(b),front=stream(a);
 for(const viewer of [front,runner])assert.equal(viewer.next().bossImpact.age,319);
 const ring=moon(group);
 const dropped=runner.packet();
 assert.ok(dropped.base>0);
 assert.deepEqual(dropped.set.bossWarning,read(b).bossWarning);
 assert.deepEqual(front.next().bossWarning,read().bossWarning);
 for(let i=0;i<10;i++){send(b,{x:1});tick()}
 send(b,{});
 const retry=runner.packet();
 assert.equal(retry.base,0);
 const safe=runner.client.read(retry),exposed=front.next();
 assert.deepEqual(safe.bossWarning,{...ring,left:900,duration:1400,inside:false});
 assert.deepEqual(exposed.bossWarning,{...safe.bossWarning,inside:true});
 assert.equal(safe.partyDanger,1); // The friend escaped into the center but still sees the front at risk.
 assert.ok(!exposed.partyDanger);
 const hero=safe.players.find(q=>q.id===safe.self);
 assert.ok(Math.hypot(hero.x-ring.x,hero.y-ring.y)<ring.inner);
 tick(899);
 assert.equal(read().bossWarning.left,1);
 assert.equal(read().progress.hp,76);
 tick(1);
 const hit=front.next(),miss=runner.next();
 for(const s of [hit,miss]){
   assert.ok(!s.bossWarning);
   assert.ok(!s.partyDanger);
   assert.deepEqual(s.bossImpact,{...ring,age:0});
 }
 assert.equal(hit.progress.hp,64);
 assert.match(hit.notice,/วงแหวนจันทรา/);
 assert.equal(hit.progress.ailments.slow,4);
 assert.deepEqual(hit.fx.map(f=>f.slice(4,6)),[[12,'hurt']]);
 assert.equal(miss.progress.hp,100);
 assert.deepEqual(miss.fx,[]);
 tick(0);tick(319);
 assert.equal(front.next().bossImpact.age,319);
 assert.equal(read().progress.hp,64);
 assert.ok(!read().bossWarning);
 tick(1);
 const after=front.next();
 assert.ok(!after.bossImpact);
 assert.equal(after.bossWarning.kind,'charge');
});

test('escaping the outer rim preserves the charge warning and a clean sidestep earns the normal stagger',()=>{
 const group=phase({power:301}),{team,read,send,tick}=group;
 const ring=moon(group);
 for(let i=0;i<12;i++){
   for(const p of team)send(p,{x:-1});
   tick();
 }
 for(const p of team){
   send(p,{});
   const s=read(p),me=s.players.find(q=>q.id===s.self);
   assert.ok(Math.hypot(me.x-ring.x,me.y-ring.y)>ring.radius);
   assert.equal(s.bossWarning.inside,false);
   assert.ok(!s.partyDanger);
 }
 tick(800);
 assert.deepEqual(read().bossImpact,{...ring,age:0});
 for(const p of team)assert.deepEqual(read(p).fx,[]);
 tick(320);
 const lane=read().bossWarning;
 assert.equal(lane.kind,'charge');
 assert.notEqual(lane.id,ring.id);
 for(const p of team)assert.ok(read(p).bossWarning.inside);
 for(let i=0;i<28;i++){
   for(const p of team)send(p,i<10?{y:-1}:{});
   tick();
 }
 assert.equal(read().bossImpact.kind,'charge');
 for(let i=0;i<8;i++)tick();
 for(const p of team){
   const s=read(p);
   assert.equal(s.bossStagger.id,lane.id);
   assert.equal(s.bossStagger.left,2000);
   assert.equal(s.progress.hp,p===group.a?76:100);
 }
});

test('a shield raised during the moon warning absorbs exactly one pulse per party member',()=>{
 const group=phase(),{team,shield,read,tick}=group;
 moon(group);shield();tick(1400);tick(0);
 for(const p of team){
   const s=read(p);
   assert.equal(s.progress.hp,p===group.a?76:100);
   assert.equal(s.progress.ailments,undefined);
   assert.deepEqual(s.fx.map(f=>f.slice(4,6)),[[12,'absorb']]);
   assert.deepEqual(s.partyVitals.map(v=>v.shield[0]),[6,6]);
 }
});

test('solo moon damage is authoritative without online ailments',()=>{
 const group=phase({solo:true}),{tick,read}=group;
 const ring=moon(group);
 tick(1400);
 const s=read();
 assert.equal(s.progress.hp,64);
 assert.equal(s.progress.ailments,undefined);
 assert.deepEqual(s.bossImpact,{...ring,age:0});
});

test('a failed moon save rolls back only that recipient and the committed pulse never repeats',()=>{
 let fail=false;
 const group=phase({save:p=>{if(fail&&p.id==='front')throw Error('disk')}}),{tick,read,b}=group;
 moon(group);fail=true;tick(1400);fail=false;tick(50);
 assert.equal(read().progress.hp,76);
 assert.equal(read().progress.ailments,undefined);
 assert.deepEqual(read().fx,[]);
 assert.equal(read(b).progress.hp,88);
 assert.deepEqual(read(b).fx.map(f=>f.slice(4,6)),[[12,'hurt']]);
});
