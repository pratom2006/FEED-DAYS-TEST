import test from 'node:test';
import assert from 'node:assert/strict';
import {sender} from './stream.mjs';
import {receiver} from './public/wire.js';

const row=i=>({id:'item-'+i,name:'ผลึกน้ำค้าง',icon:'💎',x:100+i,y:200,locked:false,near:false});
const rows=n=>Array.from({length:n},(_,i)=>row(i));
function pair(drops){
  const send=sender(),client=receiver();
  const state={world:{map:'meadow',width:1920,height:1280},self:'a',drops,
    players:[{id:'a',name:'A',level:1,x:200,y:200,dx:0,dy:1,moving:false,attacking:false,pet:null,weapon:'none'}]};
  function next(delta=true){
    const ack=String(client.ack);
    return JSON.parse(JSON.stringify(delta?send(state,ack,true):send(state,ack)));
  }
  return {client,state,next};
}

test('a single pickup-range change among 200 drops sends only an index and flags',()=>{
  const {client,state,next}=pair(rows(200));
  const full=next();
  assert.deepEqual(full.set.drops,state.drops);
  const first=client.read(full);
  state.drops=rows(200); // A newly built view with identical contents.
  const idle=next();
  assert.ok(!Object.hasOwn(idle.set,'drops'));
  client.read(idle);
  for(const mask of [2,1,0]){
    state.drops=rows(200);
    state.drops[155]={...row(155),locked:!!(mask&1),near:!!(mask&2)};
    const update=next();
    assert.deepEqual(update.set.drops,{flags:[155,mask]});
    assert.ok(Buffer.byteLength(JSON.stringify(update))<Buffer.byteLength(JSON.stringify(full.set.drops))/20);
    assert.deepEqual(client.read(update).drops,state.drops);
    assert.deepEqual(first.drops,rows(200));
  }
});

test('mass expiry sends the shorter list instead of hundreds of removed indices',()=>{
  const {client,state,next}=pair(rows(200));
  client.read(next());
  state.drops=state.drops.slice(-1);
  const update=next();
  assert.deepEqual(update.set.drops,state.drops);
  assert.deepEqual(client.read(update).drops,state.drops);
});

test('removals use old indexes, additions and flags use final indexes, and metadata stays current',()=>{
  const initial=rows(40).filter((_,i)=>i%2===0);
  const {client,state,next}=pair(initial);
  const first=client.read(next());
  const visible=initial.filter((_,i)=>i!==1&&i!==9);
  visible.splice(3,0,row(7));
  visible.splice(8,0,row(15));
  visible[1]={...visible[1],near:true};
  visible[9]={...visible[9],locked:true};
  state.drops=visible;
  const mixed=next();
  assert.deepEqual(mixed.set.drops,{remove:[1,9],add:[[3,row(7)],[8,row(15)]],flags:[1,2,9,1]});
  const second=client.read(mixed);
  assert.deepEqual(second.drops,visible);
  state.drops=visible.map((d,i)=>i===6?{...d,name:'วุ้นสไลม์',icon:'🟢',x:123,y:234}:d);
  assert.deepEqual(client.read(next()).drops,state.drops);
  assert.deepEqual(first.drops,initial);
  assert.deepEqual(second.drops,visible);
});

test('moving in and out of view preserves ground insertion order, including empty views',()=>{
  const ground=new Map(rows(80).map(d=>[d.id,d]));
  const {client,state,next}=pair([]);
  let seed=418;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
  for(let step=0;step<120;step++){
    if(step%7===0){
      ground.delete(ground.keys().next().value);
      const d=row(80+step);
      ground.set(d.id,d);
    }
    state.drops=step%25===0?[]:[...ground.values()].filter(()=>random()<.8).map(d=>{
      const r=random();
      return {...d,locked:r<.15,near:r>.85};
    });
    assert.deepEqual(client.read(next()).drops,state.drops,'frame '+step);
  }
  state.drops=state.drops.slice().reverse();
  assert.deepEqual(client.read(next()).drops,state.drops);
});

test('lost and stale updates and map switches recover with complete drop lists',()=>{
  const {client,state,next}=pair(rows(20));
  function baseline(){
    const frame=next();
    assert.equal(frame.base,0);
    assert.deepEqual(frame.set.drops,state.drops);
    assert.deepEqual(client.read(frame).drops,state.drops);
  }
  baseline();
  state.drops=state.drops.slice(1);
  const lost=next();
  assert.deepEqual(lost.set.drops,{remove:[0]});
  baseline();
  assert.throws(()=>client.read(lost));
  assert.equal(client.ack,0);
  baseline();
  state.world.map='field';
  baseline();
});

test('invalid drop patches reset the acknowledgement without altering an earlier snapshot',()=>{
  const {client,state,next}=pair(rows(10));
  for(const patch of [
    {remove:[10]}, {remove:[1,1]}, {add:[[11,row(15)]]},
    {add:[[0,row(3)]]}, {add:[[0,row(15)],[1,row(15)]]},
    {flags:[10,1]}, {flags:[0,4]}, {flags:[0]}, {flags:[0,2,-1,1]}, {flags:[1,2,1,0]}
  ]){
    const full=next();
    assert.equal(full.base,0);
    const previous=client.read(full);
    assert.throws(()=>client.read({base:full.frame,frame:full.frame+1,set:{drops:patch}}),JSON.stringify(patch));
    assert.equal(client.ack,0);
    assert.deepEqual(previous.drops,state.drops);
  }
});

test('omitting the capability preserves legacy full arrays on change and silence when idle',()=>{
  const {client,state,next}=pair(rows(20));
  client.read(next(false));
  state.drops=state.drops.slice(1);
  const changed=next(false);
  assert.deepEqual(changed.set.drops,state.drops);
  assert.deepEqual(client.read(changed).drops,state.drops);
  const idle=next(false);
  assert.ok(!Object.hasOwn(idle.set,'drops'));
  assert.deepEqual(client.read(idle).drops,state.drops);
});

test('enabling and disabling drop deltas midstream each send a fresh baseline',()=>{
  const {client,state,next}=pair(rows(20));
  client.read(next(false));
  for(const delta of [true,false,true]){
    const switched=next(delta);
    assert.equal(switched.base,0);
    assert.deepEqual(switched.set.drops,state.drops);
    assert.deepEqual(client.read(switched).drops,state.drops);
    state.drops=state.drops.slice(1);
    const update=next(delta);
    assert.equal(update.base,switched.frame);
    assert.deepEqual(update.set.drops,delta?{remove:[0]}:state.drops);
    assert.deepEqual(client.read(update).drops,state.drops);
  }
});
