import test from 'node:test';
import assert from 'node:assert/strict';
import {CONFIG,createWorld} from './server.mjs';
import {fresh} from './progress.mjs';
import {study} from './skills.mjs';
import {feed} from './boss-fixture.mjs';
import {supportTargets} from './public/support-ready.js';

const keys=['bloom','rally','ward','renew','spring','shield','cleanse','mend'];
const card=(s,key)=>s.skills.known.find(k=>k.key===key);

function scene(stats,map='field'){
 const w=createWorld();
 let now=Date.now(),seq=0;
 const send=(p,cmd)=>w.input(p,{seq:++seq,...cmd},now);
 const tick=(ms=CONFIG.tickMs)=>w.tick(now+=ms);
 const team=stats.map((values,i)=>{
   const id='p'+i;
   let info={...fresh(),...values};
   for(const key of keys)info=study(info,key).info;
   return w.join(id,{id,info},map).token;
 });
 const [a]=team;
 let group=null;
 for(const [i,p] of team.entries()){
   if(!i)continue;
   tick(800);
   send(a,{social:{type:'meetInvite',group,peer:'p'+i}});
   send(p,{social:{type:'join',key:w.state(p,now).social.invite.key}});
   group=w.state(a,now).social.party.id;
 }
 const read=feed(w,a,()=>now).next,party=read().social.party;
 const preview=(key,s=read())=>supportTargets(s,party,card(s,key));
 const cast=(key,p=a)=>{
   const {bar,practice}=w.state(p,now).skills;
   send(p,{skill:{type:'cast',group,practice,key,slot:bar.indexOf(key)}});
 };
 // For sustained spells, a new tag is a committed recipient, even if that
 // player won't need healing at the first pulse. Compare the actual changes.
 function check(key,expected){
   const before=read(),{ids,reason}=preview(key,before);
   assert.deepEqual(ids,expected,key);
   assert.equal(!!reason,!expected.length,key);
   cast(key);
   const after=read();
   const changed=after.partyVitals.filter((v,i)=>{
     const old=before.partyVitals[i];
     if(key==='bloom')return old.hp<v.hp;
     if(key==='cleanse')return old.ailments&&!v.ailments;
     return !old[key]&&v[key];
   });
   assert.deepEqual(changed.map(v=>v.id),ids,key);
   assert.equal(before.progress.mp-after.progress.mp,ids.length?card(before,key).mp:0,key);
 }
 return {team,send,tick,read,preview,cast,check,party,elapse:ms=>now+=ms,
   practice:p=>send(p,{skill:{type:'practice',enabled:true,cleanse:true,group}}),
   drill:(p,status)=>send(p,{skill:{type:'drill',status,group}})};
}

test('all seven party previews match actual recipients including full bars and off-map members',()=>{
 for(const key of keys.slice(0,-1)){
   const {team:[a,b,c,d],send,practice,drill,check}=scene([{hp:60,mp:30},{hp:70,mp:20},{},{hp:1,mp:1}]);
   send(d,{travel:'town'});
   if(key==='cleanse'){
     for(const p of [a,b,c])practice(p);
     drill(a,'root');drill(b,'stun');drill(b,'poison');
   }
   check(key,key==='spring'?['p1','p2']:['cleanse','bloom'].includes(key)?['p0','p1']:['p0','p1','p2']);
 }
});

test('a wounded caster needs a nearby living ally even for self-only bloom',()=>{
 const {team:[,b],send,tick,check,preview,read}=scene([{hp:90},{}]);
 for(let i=0;i<30;i++){send(b,{x:-1});tick()}
 assert.equal(preview('bloom').reason,'ไกลเกิน');
 check('bloom',[]);
 send(b,{x:1});tick();send(b,{});
 check('bloom',['p0']);
 assert.ok(card(read(),'bloom').wait>0);
 assert.deepEqual(preview('bloom').ids,[]);
});

test('an existing shield or stat boost never hides newly eligible recipients',()=>{
 for(const key of ['shield','rally','ward']){
   const {team:[,b,c],send,tick,check,cast}=scene([{}, {}, {}],'meadow');
   send(c,{travel:'town'});
   cast(key,b);
   check(key,[]);
   send(c,{travel:'meadow'});tick();
   check(key,['p2']);
 }
});

test('only a deficit among new periodic recipients enables the party cast',()=>{
 for(const key of ['renew','spring']){
   const {team:[a,b],preview,cast,check,tick,elapse,read,send}=scene([{},{},{hp:20,mp:5}]);
   // Keep p2 in range of both casters but p1's newly spent MP out of p0's reach.
   for(let i=0;i<30;i++){send(a,{x:1});tick()}
   send(a,{});
   cast(key,b);
   check(key,[]);
   tick(9950);
   elapse(50);
   const due=read();
   assert.equal(due.partyVitals[2][key][1],0);
   assert.deepEqual(preview(key,due).ids,[]);
   check(key,[]);
   tick(0);
   check(key,key==='renew'?['p0','p2']:['p2']);
 }
 const {check}=scene([{mp:20},{}]);
 for(const key of ['renew','spring','bloom','cleanse'])check(key,[]);
});

test('caster lock, mana, active tags, missing directions and stale rosters never invent recipients',()=>{
 const {team:[a],read,preview,party,drill,practice,check}=scene([{},{}]);
 practice(a);
 const s=read(),shield=card(s,'shield');
 for(const key of ['flow','mend'])assert.deepEqual(preview(key,s).ids,[]);
 assert.deepEqual(supportTargets(s,{...party,members:party.members.toReversed()},shield).ids,['p0','p1']);
 assert.deepEqual(supportTargets(s,{...party,members:[{id:'p0'},{id:'guest'}]},shield).ids,[]);
 assert.deepEqual(supportTargets(s,null,shield).ids,[]);
 for(const compass of [null,[-1,-1],[-1,9]])assert.deepEqual(preview('shield',{...s,compass}).ids,[]);
 const [me,ally]=s.partyVitals;
 for(const partyVitals of [[me,me],[me,{...ally,hp:0}],[me,{...ally,id:'guest'}]]){
   assert.deepEqual(preview('shield',{...s,partyVitals}).ids,[]);
 }
 assert.deepEqual(preview('shield',{...s,partyVitals:[me,{...ally,shield:[1,2]}]}).ids,['p0']);
 drill(a,'silence');
 check('shield',[]);
 drill(a,'stun');
 check('cleanse',[]);
 scene([{mp:1},{}]).check('ward',[]);
});
