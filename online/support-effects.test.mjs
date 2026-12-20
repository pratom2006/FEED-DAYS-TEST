import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld} from './server.mjs';
import {receiver,supportKeys} from './public/wire.js';
import {fresh} from './progress.mjs';
import {study} from './skills.mjs';

const keys=['leaf','dew','mend','bloom','flow','renew','spring','rally','ward','shield','cleanse'];
function scene(key,{hp=50,allyHP=60,allyMP=10,save=()=>{}}={}){
 const w=createWorld(save,()=>.9,save,undefined,{saveGroup:save});
 let now=Date.now(),seq=0;
 const join=(id,info)=>w.join(id,{id,info}).token;
 const caster=join('caster',study({...fresh(),hp},key).info);
 const ally=join('friend',{...fresh(),hp:allyHP,mp:allyMP});
 const guest=join('guest',{...fresh(),hp:5,mp:2});
 const send=(token,cmd)=>w.input(token,{seq:++seq,...cmd},now);
 const read=token=>w.state(token,now);
 const tick=ms=>w.tick(now+=ms);
 send(caster,{social:{type:'meetInvite',peer:'friend',group:null}});
 send(ally,{social:{type:'join',key:read(ally).social.invite.key}});
 const group=read(caster).social.party.id;
 if(key==='cleanse'){
   send(ally,{skill:{type:'practice',enabled:true,group}});
   send(ally,{skill:{type:'drill',status:'root',group}});
 }
 const cast=(extra={})=>send(caster,{skill:{type:'cast',key,slot:0,group,ally:'friend',
   code:999,amount:999,target:'guest',...extra}});
 function stream(token){
   const client=receiver();
   const packet=()=>JSON.parse(JSON.stringify(w.state(token,now,null,null,
     new URLSearchParams({frame:client.ack,motionDelta:1,herdDelta:1,dropDelta:1}))));
   const next=()=>client.read(packet());
   next();
   return {packet,next,client};
 }
 return {caster,ally,guest,send,read,tick,cast,stream};
}

test('all eleven support codes identify committed effects only for the caster and affected recipient',()=>{
 assert.deepEqual(supportKeys,keys);
 for(const [key,kind,self,other] of [
   ['leaf','heal',24,0],['dew','heal',10,0],['mend','heal',0,26],['bloom','heal',18,18],
   ['flow','mana',0,10],['renew','heal',5,5],['spring','mana',0,2],
   ['rally','rally',5,5],['ward','ward',4,4],['shield','shield',18,18],['cleanse','cleanse',0,1]
 ]){
   const {caster,ally,guest,read,cast,tick,stream}=scene(key);
   const clients=[caster,ally,guest].map(stream);
   cast();
   if(key==='renew'||key==='spring'){
     tick(1999);
     for(const c of clients)assert.deepEqual(c.next().fx,[],key);
     tick(1);
   }
   const [a,b,c]=clients.map(s=>s.next());
   const code=keys.indexOf(key);
   const row=(amount,id)=>[amount,kind,0,code,...(id?[id]:[])];
   const own=a.fx.find(f=>f.length===8),target=a.fx.find(f=>f.length===9);
   assert.equal(a.fx.length,Number(!!self)+Number(!!other),key);
   assert.deepEqual(own?.slice(4),self?row(self):undefined,key);
   assert.deepEqual(target?.slice(4),other?row(other,'friend'):undefined,key);
   assert.deepEqual(b.fx.map(f=>f.slice(4)),other?[row(other)]:[],key);
   if(other)assert.deepEqual(target.slice(1,8),b.fx[0].slice(1),key);
   assert.deepEqual(c.fx,[],key);
   assert.equal(c.partyVitals,null,key);
   for(const [i,s] of [a,b,c].entries()){
     assert.deepEqual(s.fx,read([caster,ally,guest][i]).fx,key);
     assert.equal('fx' in clients[i].packet().set,false,key);
   }
 }
});

test('failed saves and rejected commands never publish support effects or consume resources',()=>{
 for(const key of keys){
   let fail=true;
   const {caster,ally,guest,read,cast,tick}=scene(key,{save:()=>{if(fail)throw Error('disk')}});
   const before=read(caster);
   cast();
   fail=false;
   cast({slot:7});
   if(key==='mend'||key==='flow')cast({ally:'guest'});
   if(key==='renew'||key==='spring')tick(2000);
   assert.equal(read(caster).progress.mp,before.progress.mp,key);
   assert.deepEqual(read(caster).skills,before.skills,key);
   for(const token of [caster,ally,guest])assert.deepEqual(read(token).fx,[],key);
   cast();cast();
   if(key==='renew'||key==='spring')tick(2000);
   assert.ok(read(caster).fx.length,key);
   assert.ok(read(caster).fx.filter(f=>f.length===8).length<=1,key);
   assert.ok(read(ally).fx.length<=1,key);
   assert.deepEqual(read(guest).fx,[],key);
 }
});

test('recovery effects use the actual capped credit, expire and do not repeat on late or duplicate ticks',()=>{
 for(const key of ['renew','spring']){
   const {caster,ally,guest,tick,cast,read}=scene(key,{hp:100,allyHP:97,allyMP:39});
   cast();tick(4100);
   const amount=key==='renew'?3:1;
   const before=read(caster).fx;
   assert.equal(before.length,1);
   assert.equal(before[0][4],amount);
   assert.equal(before[0][8],'friend');
   assert.equal(read(ally).fx[0][4],amount);
   tick(0);
   assert.deepEqual(read(caster).fx,before);
   tick(850);tick(1050);
   for(const p of [caster,ally,guest])assert.deepEqual(read(p).fx,[]);
 }
});

test('a cancelled or uncommitted periodic tick leaves no delayed effect on either client',()=>{
 for(const key of ['renew','spring'])for(const reason of ['leave','travel','rollback']){
   let fail=false;
   const {caster,ally,guest,tick,cast,read,send}=scene(key,{hp:100,save:()=>{if(fail)throw Error('disk')}});
   cast();
   const before=read(ally).progress;
   if(reason==='leave')send(ally,{social:{type:'leave'}});
   if(reason==='travel'){send(ally,{travel:'town'});send(ally,{travel:'field'})}
   fail=reason==='rollback';tick(2000);
   for(const p of [caster,ally,guest])assert.deepEqual(read(p).fx,[],reason);
   fail=false;tick(2000);
   for(const p of [caster,ally,guest])assert.deepEqual(read(p).fx,[],reason);
   assert.equal(read(ally).progress.hp,before.hp,reason);
   assert.equal(read(ally).progress.mp,before.mp,reason);
 }
});

test('a lost response re-sends the same private FX id, then sends no extra FX until expiry',()=>{
 const {caster,cast,stream,tick}=scene('mend',{allyHP:96});
 const {packet,client,next}=stream(caster);
 cast();
 const lost=packet(),retry=packet();
 assert.equal(retry.base,0);
 assert.deepEqual(retry.set.fx,lost.set.fx);
 const s=client.read(retry);
 assert.deepEqual(s.fx[0].slice(4),[4,'heal',0,2,'friend']);
 assert.deepEqual(next().fx,s.fx);
 tick(850);assert.deepEqual(next().fx,[]);
});
