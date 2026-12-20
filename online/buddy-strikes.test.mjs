import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld} from './server.mjs';
import {demoTeam} from './stable.mjs';
import {fresh} from './progress.mjs';
import {emptyBag} from './loot.mjs';
import {petPotion} from './commerce.mjs';
import {receiver} from './public/wire.js';
import {buddyDelay} from './public/hero.js';

function scene(name='หมาป่า',{save,pet={},hp=100,bag,map='meadow'}={}){
 const world=createWorld(save,()=>.9),team=demoTeam();
 Object.assign(team[0],{name,mount:name==='ม้า',autoSkill:true,...pet});
 const join=(id,where=map,hero={})=>world.join(id,{id,...hero},where).token;
 const owner=join('A',map,{team,info:{...fresh(),hp},bag}),viewer=join('B');
 let time=Date.now(),seq=0;
 const send=(cmd,p=owner)=>world.input(p,{...cmd,seq:++seq},time);
 const tick=(ms=50)=>world.tick(time+=ms);
 const read=(p=owner,ack)=>world.state(p,time,null,null,ack===undefined?undefined:
   new URLSearchParams({frame:ack,herdDelta:1,motionDelta:1,dropDelta:1}));
 const attack=()=>{send({pet:team[0].id,target:1});tick();return read()};
 return {world,team,owner,viewer,join,send,tick,read,attack};
}

test('only a triggered ability changes the contact frame and owner effect window',()=>{
 for(const [name,hp,skill,ms,fx] of [
   ['หมาป่า',100,1,130,['fang']],['มังกร',100,1,150,['breath']],
   ['จิ้งจอก',50,1,120,['pet','foxHeal']],['ม้า',100,1,120,['pet','horseGuard']],
   ['จิ้งจอก',100,0,100,['pet']]
 ]){
   const {attack,read,viewer,send,tick}=scene(name,{hp});
   const s=attack(),[reaction]=s.reactions,[row]=s.buddyStrikes;
   assert.deepEqual(row,['A',reaction[0],0,skill,1,fx.length]);
   assert.equal(buddyDelay(name,skill),ms);
   assert.equal(reaction[8],ms);
   assert.deepEqual(s.fx.map(f=>f[5]),fx);
   assert.deepEqual(s.fx[0].slice(2,4),reaction.slice(3,5));
   assert.deepEqual(read(viewer).buddyStrikes,[row.slice(0,4)]);
   assert.deepEqual(read(viewer).fx,[]);
   tick(1150);send({});tick();
   assert.equal(read().buddyStrikes[0][3],0);
   assert.equal(read().reactions[0][8],100);
 }
});

test('a single cue covers three confirmed dragon kills and none escape a failed save',()=>{
 let fail=false;
 const {read,viewer,send,tick}=scene('มังกร',{pet:{baseAttack:70},save(){if(fail)throw Error('disk')}});
 for(let i=0;i<10;i++){send({x:1});tick()}
 send({target:1,pet:read().team[0].id});
 fail=true;tick();
 assert.equal(read().buddyStrikes,undefined);
 assert.equal(read(viewer).buddyStrikes,undefined);
 assert.deepEqual(read().reactions,[]);
 fail=false;tick();
 const s=read(),primary=s.reactions.find(r=>r[1]===1);
 assert.deepEqual(s.reactions.map(r=>r.slice(7)),[[1,150],[1,150],[1,150]]);
 assert.deepEqual(s.buddyStrikes,[['A',primary[0],primary[5],1,1,3]]);
 assert.deepEqual(s.fx.map(f=>f[5]),['breath','breath','breath']);
});

test('automatic potion labels are separate from the mounted guard effect',()=>{
 const bag=emptyBag();
 bag.slots[0]={...petPotion,id:'dose'};
 const s=scene('ม้า',{pet:{hp:8,autoPotion:90},bag}).attack();
 assert.deepEqual(s.fx.map(f=>f[5]),['pet','horseGuard','petHeal']);
 assert.deepEqual(s.buddyStrikes[0].slice(4),[1,2]);
});

test('expiry, map changes, visibility and character sessions restrict who sees an attack',()=>{
 const {attack,read,viewer,join,send,tick}=scene();
 const field=join('F','field');
 attack();
 assert.equal(read(field).buddyStrikes,undefined);
 assert.equal(read(join('late')).buddyStrikes,undefined);
 send({travel:'town'},viewer);send({travel:'meadow'},viewer);
 assert.equal(read(viewer).buddyStrikes,undefined);
 tick(849);assert.equal(read().buddyStrikes.length,1);
 tick(1);assert.equal(read().buddyStrikes,undefined);
 const distant=scene();
 for(let i=0;i<115;i++){distant.send({x:1},distant.viewer);distant.tick()}
 assert.equal(distant.attack().buddyStrikes.length,1);
 assert.equal(distant.read(distant.viewer).buddyStrikes,undefined);
 for(const leave of [s=>s.join('A'),s=>{s.send({travel:'town'});s.send({travel:'meadow'})}]){
   const s=scene();s.attack();leave(s);
   assert.equal(s.read(s.viewer).buddyStrikes,undefined);
 }
});

test('an exhausted, recalled or replaced pet cannot animate its old hit',()=>{
 const weak=scene('หมาป่า',{pet:{hp:1}});
 const s=weak.attack();
 assert.equal(s.companion,null);
 assert.equal(s.fx[0][5],'fang');
 assert.equal(s.reactions[0][8],0);
 assert.equal(s.buddyStrikes,undefined);
 assert.equal(weak.read(weak.viewer).buddyStrikes,undefined);
 const {team,attack,read,viewer,send}=scene();
 team[1].name=team[0].name;
 attack();
 send({pet:team[1].id});
 assert.equal(read(viewer).buddyStrikes,undefined);
 send({pet:team[0].id});
 assert.equal(read().buddyStrikes,undefined);
 const recalled=scene();
 recalled.attack();
 recalled.send({pet:null});recalled.send({pet:recalled.team[0].id});
 assert.equal(recalled.read().buddyStrikes,undefined);
});

test('compact actor indices resolve once per acknowledged strike, including a recovered frame',()=>{
 const {read,owner,viewer,attack}=scene();
 const peers=[owner,viewer].map(p=>{
   const client=receiver(),packet=()=>JSON.parse(JSON.stringify(read(p,client.ack)));
   client.read(packet());
   return {p,client,packet};
 });
 attack();
 for(const {p,client,packet} of peers){
   const lost=packet(),recovered=packet();
   assert.equal(recovered.base,0);
   assert.deepEqual(recovered.once.buddyStrikes,lost.once.buddyStrikes);
   assert.equal(recovered.once.buddyStrikes[0][0],recovered.add.find(a=>a[1]==='A')[0]);
   assert.ok(!('buddyStrikes' in recovered.set));
   assert.deepEqual(client.read(recovered).buddyStrikes,read(p).buddyStrikes);
   for(let i=0;i<3;i++){
     const next=packet();
     assert.ok(!('buddyStrikes' in next.once));
     assert.equal(client.read(next).buddyStrikes,undefined);
   }
   if(p===viewer){
     recovered.once.buddyStrikes[0].push(1,2);
     assert.throws(()=>receiver().read(recovered),/companion strike/);
   }
 }
});

test('two companions striking one slime keep separate actors when the latest reaction wins',()=>{
 const {attack,read,send,join,viewer}=scene();
 const team=demoTeam(),other=join('C','meadow',{team}),client=receiver();
 const packet=()=>JSON.parse(JSON.stringify(read(viewer,client.ack)));
 client.read(packet());
 send({pet:team[0].id,target:1},other);
 const a=attack(),c=read(other),delta=packet();
 assert.equal(delta.base,1);
 assert.deepEqual(delta.once.buddyStrikes.map(r=>r[0]),[0,2]);
 const s=client.read(delta);
 assert.deepEqual(s.buddyStrikes,[['A',1,0,1],['C',2,0,0]]);
 assert.deepEqual(s.reactions.map(r=>r[0]),[2]);
 assert.deepEqual(a.buddyStrikes.map(r=>r.length),[6,4]);
 assert.deepEqual(c.buddyStrikes.map(r=>r.length),[4,6]);
 assert.equal(client.read(packet()).buddyStrikes,undefined);
});

test('a committed same-species swap cancels once only for guests who saw the strike',()=>{
 let fail=false;
 const {attack,team,viewer,owner,join,read,send}=scene('หมาป่า',{save(){if(fail)throw Error('disk')}});
 team[1].name=team[0].name;
 const link=p=>{
   const client=receiver(),packet=()=>JSON.parse(JSON.stringify(read(p,client.ack)));
   client.read(packet());
   return {client,packet,sync:()=>client.read(packet())};
 };
 const seen=link(viewer),missed=link(join('missed')),self=link(owner),resync=link(join('resync'));
 attack();
 for(const peer of [seen,self,resync])assert.equal(peer.sync().buddyStrikes.length,1);
 fail=true;send({pet:team[1].id});
 assert.equal(seen.sync().buddyStops,undefined);
 assert.equal(read().buddyStrikes.length,1);
 fail=false;send({pet:team[1].id});
 assert.equal(read(viewer).buddyStops,undefined);
 assert.equal(read(viewer).buddyStrikes,undefined);
 assert.equal(missed.sync().buddyStops,undefined);
 assert.equal(self.sync().buddyStops,undefined);
 const stop=seen.packet();
 assert.deepEqual(stop.once.buddyStops,[0]);
 assert.equal(stop.meta,undefined);
 assert.deepEqual(seen.client.read(stop).buddyStops,['A']);
 assert.equal(seen.sync().buddyStops,undefined);
 assert.deepEqual(resync.packet().once.buddyStops,[0]);
 const restored=resync.packet();
 assert.equal(restored.base,0);
 assert.equal(restored.once.buddyStops,undefined);
 assert.equal(restored.once.buddyStrikes,undefined);
});
