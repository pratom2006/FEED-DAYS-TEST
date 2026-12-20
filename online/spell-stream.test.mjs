import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld} from './server.mjs';
import {receiver,spellKeys} from './public/wire.js';
import {fresh} from './progress.mjs';
import {emptyBag} from './loot.mjs';
import {makeGear} from './gear.mjs';
import {learnLunar,study} from './skills.mjs';

function scene(save){
 const w=createWorld(save,()=>.9);
 let now=Date.now(),seq=0;
 function join(id,keys=[],map='meadow'){
   let info=fresh();
   const bag=emptyBag();
   for(const key of keys){
     info=key==='lunar'?learnLunar(info,'heir','private-master'):study(info,key).info;
     if(key==='star'||key==='wave')bag.equipped.weapon={...makeGear(key==='star'?1:0,1),id:'private-item'};
     if(key==='leaf')info.hp=40;
   }
   return w.join(id,{id,info,bag},map).token;
 }
 const send=(token,cmd)=>w.input(token,{...cmd,seq:++seq},now);
 const cast=(token,key,slot=0)=>send(token,{target:1,skill:{type:'cast',key,slot,code:99,radius:1e6}});
 const read=(token,ack)=>w.state(token,now,null,null,ack===undefined?undefined:
   new URLSearchParams({frame:ack,motionDelta:1,dropDelta:1,herdDelta:1}));
 return {w,join,send,cast,read,tick:(ms=50)=>w.tick(now+=ms)};
}

test('each offensive skill carries a single private code and one public impact, including multi-hit spells',()=>{
 const keys=['spark','rush','wave','frost','ray','quake','star','lunar'];
 assert.deepEqual(spellKeys,keys);
 for(const [code,key] of keys.entries()){
   const {join,cast,read}=scene(),a=join('A',[key]),b=join('B');
   cast(a,key);
   const owner=read(a),peer=read(b),radius=code===5?155:code>5?135:0;
   assert.equal(owner.spellCasts,undefined,key);
   assert.equal(owner.fx.length,radius?3:1,key);
   assert.equal(owner.fx[0][7],code,key);
   assert.ok(owner.fx.slice(1).every(row=>row.length===7&&row[6]===0));
   assert.deepEqual(peer.fx,[]);
   const expected=[[owner.reactions[0][0],'A',code,235,235,310,235,radius]];
   assert.deepEqual(peer.spellCasts,expected,key);
   assert.deepEqual(receiver().read(read(b,0)).spellCasts,expected);
   assert.deepEqual(receiver().read(read(a,0)).fx,owner.fx);
 }
});

test('only a committed attack publishes a cue, and cooldown cannot restart it',()=>{
 let fail=true;
 const {join,cast,read,tick}=scene(()=>{if(fail)throw Error('disk')});
 const a=join('A',['spark','frost']),b=join('B'),c=join('C',['leaf']);
 cast(a,'spark');cast(c,'leaf');
 assert.deepEqual(read(a).fx,[]);
 assert.equal(read(b).spellCasts,undefined);
 fail=false;
 cast(c,'leaf');cast(a,'frost',0);
 assert.equal(read(c).fx[0][5],'heal');
 assert.equal(read(b).spellCasts,undefined);
 cast(a,'spark');
 const first=read(b).spellCasts;
 tick();cast(a,'spark');
 assert.deepEqual(read(b).spellCasts,first);
 cast(a,'frost',1);
 const next=read(b).spellCasts;
 assert.equal(next.length,1);
 assert.ok(next[0][0]>first[0][0]);
 assert.equal(next[0][2],3);
 assert.deepEqual(read(a).fx.map(row=>row[7]),[0,3]);
 tick(850);assert.equal(read(b).spellCasts,undefined);
});

test('cast positions survive movement, dropped frames retry once and acknowledged casts stay out of state',()=>{
 const {join,cast,read,send,tick}=scene(),a=join('A',['quake']),b=join('B');
 const client=receiver(),packet=()=>JSON.parse(JSON.stringify(read(b,client.ack)));
 client.read(packet());cast(a,'quake');
 const initial=read(b).spellCasts,lost=packet();
 assert.deepEqual(lost.once.spellCasts,[[initial[0][0],0,5,235,235,310,235,155]]);
 assert.equal('spellCasts' in lost.set,false);
 send(a,{x:1});tick();
 const retry=packet();
 assert.equal(retry.base,0);
 const s=client.read(retry);
 assert.ok(s.players.find(p=>p.id==='A').x>235);
 assert.deepEqual(s.spellCasts,initial);
 assert.equal(client.read(packet()).spellCasts,undefined);
 assert.equal(client.read(packet()).spellCasts,undefined);
});

test('map transitions, new sessions and an observer outside combat range cannot replay an old spell',()=>{
 for(const change of ['travel','leave','replace','observer','distance']){
   const {w,join,cast,read,send,tick}=scene(),a=join('A',['spark']),b=join('B'),f=join('F',[],'field');
   if(change==='distance')for(let i=0;i<92;i++){send(b,{x:1});tick()}
   cast(a,'spark');
   assert.equal(read(f).spellCasts,undefined);
   assert.equal(read(join('C')).spellCasts,undefined);
   if(change==='travel'){send(a,{travel:'town'});send(a,{travel:'meadow'})}
   if(change==='observer'){send(b,{travel:'town'});send(b,{travel:'meadow'})}
   if(change==='leave')w.leave(a);
   if(change==='replace')join('A');
   assert.equal(read(b).spellCasts,undefined,change);
   assert.equal(read(b,0).once.spellCasts,undefined,change);
 }
});

test('invalid actor references, duplicate, out-of-map and persistent spell rows reset the stream',()=>{
 const {join,cast,read}=scene(),a=join('A',['spark']),b=join('B');
 cast(a,'spark');
 const packet=read(b,0);
 for(const corrupt of [
   (row,p)=>p.once.spellCasts.push(row),(row,p)=>p.set.spellCasts=[row],
   row=>row.push(99),row=>row[0]=0,row=>row[1]=1,row=>row[1]=9,row=>row[2]=8,
   row=>row[2]='0',row=>row[3]=-.1,row=>row[4]=1281,row=>row[5]=-1,row=>row[6]=Infinity,row=>row[7]=-1
 ]){
   const client=receiver(),bad=structuredClone(packet);
   corrupt(bad.once.spellCasts[0],bad);
   assert.throws(()=>client.read(bad),/Invalid spell/);
   assert.equal(client.ack,0);
   assert.deepEqual(client.read(packet).spellCasts,read(b).spellCasts);
 }
});
