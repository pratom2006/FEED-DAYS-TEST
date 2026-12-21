import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,CONFIG} from './server.mjs';
import {fresh} from './progress.mjs';
import {study} from './skills.mjs';
import {feed} from './boss-fixture.mjs';
import {supportTargets} from './public/support-ready.js';
import {criticalHP} from './public/stats.js';

test('five hunters refresh Bloom through a stomp and choose one Mend target during the charge warning',t=>{
 let now=Date.UTC(2026,11,21),seq=0;
 t.mock.method(Date,'now',()=>now);
 const w=createWorld(()=>{},()=>.9);
 const send=(p,cmd)=>w.input(p.token,{...cmd,seq:++seq},now);
 const read=p=>w.state(p.token,now);
 const tick=()=>w.tick(now+=CONFIG.tickMs);
 // The third spawn reaches the stag first. The other three injured
 // allies straddle the 15% boundary after a guarded stomp and Bloom.
 const team=[20,200,200,21,19].map((hp,i)=>{
   const id='p'+i,info=fresh();
   info.stats.VIT=20;info.hp=hp;
   const learned=i===1?study(study(info,'mend').info,'bloom').info:info;
   return w.join(id,{id,info:learned},'meadow');
 });
 const [leader,healer]=team;
 let group=null;
 for(const p of team.slice(1)){
   now+=800; // Invitation cooldown.
   send(leader,{social:{type:'meetInvite',peer:p.id,group}});
   send(p,{social:{type:'join',key:read(p).social.invite.key}});
   group=read(leader).social.party.id;
 }
 // Approach the same northwest edge as the two-player boss fixture.
 for(let i=0;i<175;i++){
   const s=read(leader);
   if(s.bossWarning)break;
   for(const p of team){
     const me=s.players.find(q=>q.id===p.id);
     const x=872-me.x,y=365-me.y,d=Math.hypot(x,y);
     send(p,d>5?{x:x/d,y:y/d}:{});
   }
   tick();
 }
 send(leader,{hunt:{type:'mark',group,target:'boss'}});
 const target=read(leader).hunt.id;
 for(const p of team)send(p,{attack:true,target});

 const {next}=feed(w,healer.token,()=>now);
 const start=next(),party=start.social.party;
 const preview=(s,key)=>supportTargets(s,party,s.skills.known.find(k=>k.key===key));
 const cast=(key,ally)=>send(healer,{skill:{type:'cast',group,key,slot:start.skills.bar.indexOf(key),ally}});
 const hp=s=>s.partyVitals.map(v=>v.hp);
 assert.equal(start.hunt.near,5);
 assert.ok(start.hunt.guard&&start.hunt.damage.every(n=>n>0));
 assert.ok(start.bossWarning.inside);
 assert.equal(start.partyDanger,0b11101); // Everyone except the healer.
 assert.equal(preview(start,'bloom').bloomSummary,undefined);
 for(let ms=0;ms<start.bossWarning.left;ms+=CONFIG.tickMs)tick();
 const hit=next(),held=preview(hit,'bloom');
 assert.equal(hit.bossImpact.id,start.bossWarning.id);
 assert.ok(!hit.partyDanger);
 assert.deepEqual(hp(hit),[11,191,167,12,10]);
 assert.deepEqual(held.ids,team.map(p=>p.id));
 assert.equal(held.bloomSummary,'ยังวิกฤต 2 คน');
 assert.deepEqual(held.heals.map(v=>v.warning),['14%',undefined,undefined,undefined,'14%']);
 cast('bloom');
 const healed=next();
 assert.deepEqual(hp(healed),held.heals.map(v=>v.current+v.hp));
 assert.deepEqual(hp(healed),[29,200,185,30,28]);
 assert.deepEqual(healed.partyVitals.filter(criticalHP).map(v=>v.id),['p0','p4']);
 assert.equal(healed.progress.mp,30);
 assert.equal(healed.hunt.support[1][0],72); // Excludes the caster's capped +9.

 // The last attacker retreats, drawing a charge. The warning and
 // multiple Mend previews must not spend MP or pick the lowest ally.
 const choices=preview(healed,'mend');
 for(let i=0;i<7;i++){send(team[4],{x:-.6,y:-.8});tick()}
 const lane=next();
 assert.equal(lane.bossWarning.kind,'charge');
 assert.equal(lane.bossTarget,team[4].id);
 assert.deepEqual(preview(lane,'mend'),choices);
 assert.deepEqual(hp(lane),hp(healed));
 assert.equal(lane.progress.mp,30);
 const choice=choices.heals.find(v=>v.id===leader.id);
 cast('mend',choice.id);
 const after=next();
 assert.deepEqual(after.bossWarning,lane.bossWarning);
 assert.deepEqual(hp(after),[29+choice.hp,200,185,30,28]);
 assert.equal(after.progress.mp,24);
 assert.equal(after.hunt.support[1][0],98);
 assert.deepEqual(team.map(p=>read(p).progress.hp),hp(after));
});
