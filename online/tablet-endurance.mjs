// Optional local test: node tablet-endurance.mjs
// One accelerated hour of the real world clock. No HTTP, database or rendering.
// Five local clients keep their sessions and wire baselines across boss lives.
import assert from 'node:assert/strict';
import {createWorld,CONFIG} from './server.mjs';
import {fresh} from './progress.mjs';
import {study} from './skills.mjs';
import {receiver} from './public/wire.js';
import {meadowMap} from './meadow.mjs';

const world=createWorld(()=>{},()=>.9),boss=meadowMap.species[3];
const duration=3600000,syncMs=100;
assert.equal(syncMs%CONFIG.tickMs,0);
let now=Date.now();
const send=(p,cmd)=>assert(world.input(p.token,{seq:++p.seq,...cmd},now));
const state=p=>world.state(p.token,now);
const team=Array.from({length:5},(_,i)=>{
 const id='p'+i,info=fresh();
 Object.assign(info,{level:6,hp:200,mp:130});
 Object.assign(info.stats,{VIT:20,INT:30});
 const learned=i<2?info:study(study(info,'mend').info,'bloom').info;
 return {...world.join(id,{id,info:learned},'meadow'),seq:0,client:receiver(),
   query:new URLSearchParams({dropDelta:1,motionDelta:1,herdDelta:1})};
});
const leader=team[0];
let group=null;
for(const p of team.slice(1)){
 now+=900;
 send(leader,{social:{type:'meetInvite',peer:p.id,group}});
 send(p,{social:{type:'join',key:state(p).social.invite.key}});
 group=state(leader).social.party.id;
}
for(let i=0;i<120;i++){
 if(i%5===0)for(const [j,p] of team.entries())
   send(p,{destination:{map:'meadow',x:960-j*4,y:391,id:1}});
 world.tick(now+=CONFIG.tickMs);
}

const counts={kills:0,respawns:0,warnings:0,bloom:0,mend:0,packets:0,delta:0,fullChecks:0};
let maxRewards=0,maxEffects=0,minHP=Infinity;
function sync(p,verify){
 const {query,client}=p;
 query.set('frame',client.ack);
 const packet=world.state(p.token,now,p.bag,p.market,query);
 assert(packet);
 assert.equal(packet.base,client.ack);
 const s=client.read(JSON.parse(JSON.stringify(packet)));
 counts.packets++;
 if(packet.base)counts.delta++;
 p.bag=s.bagVersion;
 if(s.market)p.market=s.market.revision;
 if(s.social)query.set('social',s.social.rev);
 assert.equal(s.self,p.id);
 assert.equal(s.population.meadow,team.length);
 assert.equal(s.partyVitals.length,team.length);
 assert(s.progress.hp>0&&s.progress.hp<=s.progress.maxHP);
 assert(s.progress.mp>=0&&s.progress.mp<=s.progress.maxMP);
 minHP=Math.min(minHP,s.progress.hp);
 maxRewards=Math.max(maxRewards,s.rewards.length);
 maxEffects=Math.max(maxEffects,s.fx.length);
 assert(s.rewards.length<=5&&s.fx.length<=12);
 if(verify){
   const full=state(p);
   for(const key of ['bossState','herd','partyVitals','rewards','fx'])
     assert.deepEqual(s[key],full[key]);
   counts.fullChecks++;
 }
 return s;
}

// Rotate the three support players, choosing only ready, affordable casts.
// Verify actual HP and MP changes before sending the next attack.
let cursor=0;
function heal(views){
 const injured=views[0].partyVitals.filter(v=>v.maxHP-v.hp>=12).sort((a,b)=>a.hp-b.hp);
 if(!injured.length)return;
 const key=injured.length>1?'bloom':'mend',ally=injured[0].id;
 if(key==='mend'&&injured[0].maxHP-injured[0].hp<26)return;
 for(let k=0;k<3;k++){
   const i=2+(cursor++%3),s=views[i],card=s.skills.known.find(c=>c.key===key);
   const ailments=s.partyVitals[i].ailments;
   if(ailments?.stun||ailments?.silence)continue;
   if(card.wait||s.progress.mp<card.mp||key==='mend'&&s.self===ally)continue;
   send(team[i],{skill:{type:'cast',key,group,slot:s.skills.bar.indexOf(key),ally}});
   const after=state(team[i]);
   assert.equal(after.progress.mp,s.progress.mp-card.mp,after.notice);
   for(const [j,v] of s.partyVitals.entries()){
     const gain=key==='bloom'||v.id===ally?card.amount:0;
     assert.equal(after.partyVitals[j].hp,Math.min(v.hp+gain,v.maxHP));
   }
   counts[key]++;
   break;
 }
}

const intervals=[];
let previousHP=0,diedAt,lastWarning=0,aliveMs=0;
for(let t=0;t<=duration;t+=syncMs){
 const views=team.map(p=>sync(p,t%1000===0)),s=views[0];
 const hp=s.bossState[2];
 for(const v of views)assert.equal(v.bossState[2],hp);
 if(hp&&!previousHP){
   if(diedAt!==undefined){
     assert.equal(t-diedAt,boss.delay);
     counts.respawns++;
   }
   send(leader,{hunt:{type:'mark',group,target:'boss'}});
 }
 if(!hp&&previousHP){
   // The lethal instant attack was issued immediately after the previous sync.
   diedAt=t-syncMs;
   aliveMs-=syncMs;
   counts.kills++;
   for(const v of views)assert.equal(v.progress.gold,counts.kills*boss.gold/team.length);
 }
 if(s.bossWarning&&s.bossWarning.id!==lastWarning){
   lastWarning=s.bossWarning.id;
   counts.warnings++;
 }
 if(t&&t%600000===0)intervals.push({minute:t/60000,kills:counts.kills,bloom:counts.bloom,mend:counts.mend});
 if(t===duration)break;
 if(hp){
   aliveMs+=syncMs;
   heal(views);
   const target=s.herd.find(r=>r[1]===3)[0];
   for(let i=0;i<2;i++)send(team[i],{attack:true,target});
 }
 previousHP=hp;
 for(let step=0;step<syncMs;step+=CONFIG.tickMs)world.tick(now+=CONFIG.tickMs);
}
assert.equal(counts.packets-counts.delta,team.length);
assert(counts.warnings&&counts.respawns&&counts.bloom&&counts.mend);
for(const [i,row] of intervals.entries())assert(row.kills>(intervals[i-1]?.kills??0));
console.log(JSON.stringify({node:process.version,simulatedMinutes:duration/60000,
 tickMs:CONFIG.tickMs,ticks:duration/CONFIG.tickMs,syncMs,players:team.length,
 bossRespawnMs:boss.delay,aliveMs,...counts,minHP,maxRewards,maxEffects,intervals},null,2));
