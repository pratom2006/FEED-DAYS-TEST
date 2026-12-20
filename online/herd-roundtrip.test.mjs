import test from 'node:test';
import assert from 'node:assert/strict';
import {sender} from './stream.mjs';
import {receiver} from './public/wire.js';

const spawn=id=>[id,id%4,300+id*20,400+id,600,false];
const bytes=value=>Buffer.byteLength(JSON.stringify(value));
function session(){
  const send=sender(),client=receiver();
  const state={world:{map:'meadow',width:1920,height:1280},self:'a',
    players:[{id:'a',name:'A',level:1,x:200,y:200,dx:0,dy:1,moving:false,attacking:false}]};
  return rows=>{
    // Both ends can still be rendering the preceding snapshot.
    const herd=Object.freeze(rows.map(row=>Object.freeze([...row])));
    const packet=JSON.parse(JSON.stringify(send({...state,herd},String(client.ack),true,true,true)));
    const result=client.read(packet);
    assert.deepEqual(result.herd,herd,'frame '+packet.frame);
    for(const row of result.herd)Object.freeze(row);
    Object.freeze(result.herd);
    return packet.set.herd;
  };
}

test('one moving monster or changing HP costs less than a full roster and idle frames omit it',()=>{
  const poll=session(),rows=Array.from({length:37},(_,i)=>spawn(i+1));
  assert.deepEqual(poll(rows),rows);
  assert.equal(poll(rows),undefined);
  for(const values of [[1041,437,600,false],[1041,437,1,false],[1041,437,1,true],[0,0,600,false]]){
    rows[36]=[37,1,...values];
    const patch=poll(rows);
    assert.equal(typeof patch,'string');
    assert.ok(bytes(patch)<bytes(rows[36]));
    assert.equal(poll(rows),undefined);
  }
});

test('sparse patrols, damage, alert, death and respawn match the full sorted view on every frame',()=>{
  const poll=session(),ids=[1,2,7,11,16,31,32,37,63];
  let seed=423;
  function random(n){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return Math.floor(seed/2**32*n);
  }
  const steps=[-33,-32,-4,-3,-1,0,1,3,4,31,32];
  const move=x=>Math.max(0,Math.min(1900,x+steps[random(steps.length)]));
  const live=new Map(ids.map(id=>[id,spawn(id)]));
  for(let i=0;i<160;i++){
    for(const id of ids){
      if(i%31===0||random(7)===0){live.delete(id);continue}
      if(!live.has(id)){live.set(id,spawn(id));continue}
      const row=live.get(id);
      if(random(2))row[2]=move(row[2]);
      if(random(2))row[3]=move(row[3]);
      if(random(3)===0)row[4]=1+random(600);
      if(random(3)===0)row[5]=!row[5];
    }
    poll(ids.filter(id=>live.has(id)).map(id=>live.get(id)));
  }
});

test('values outside the compact range survive full fallback without poisoning the next view',()=>{
  const poll=session(),rows=[spawn(1),spawn(37)];
  poll(rows);
  for(const field of [0,2,3,4]){
    const changed=spawn(37);
    changed[field]=1_000_000;
    const wide=[spawn(1),changed];
    assert.deepEqual(poll(wide),wide);
    poll(rows);
    const moved=[spawn(1),spawn(37)];
    moved[0][2]++;
    assert.equal(typeof poll(moved),'string');
    poll(rows);
  }
});

test('invalid herd edits reset the acknowledgement without changing the prior scene',()=>{
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const patch=(...values)=>values.map(n=>alphabet[n]).join('');
  const original=[[1,0,0,0,60,false],[3,1,4095,4095,4095,true]];
  const state={world:{map:'meadow',width:1920,height:1280},self:'a',herd:original,
    players:[{id:'a',name:'A',level:1,x:100,y:200,dx:0,dy:1}]};
  const send=sender(),client=receiver();
  const poll=()=>JSON.parse(JSON.stringify(send(state,String(client.ack),true,true,true)));
  for(const bad of [
    '', '!', {}, patch(0), patch(1,1,53,1), // missing final HP digit
    patch(1,1,49,1), patch(1,2,49), patch(2,3,49,1,49), patch(2,1,49,1,49),
    patch(1,1,50,0,0,0,0,0,0,1), patch(1,1,53,0,0), // duplicate ID, zero HP
    patch(1,1,0), patch(1,3,48), patch(1,1,63) // grid underflow, overflow, unknown tag
  ]){
    const baseline=poll();
    assert.equal(baseline.base,0);
    const scene=client.read(baseline);
    const damaged=poll();
    damaged.set.herd=bad;
    assert.throws(()=>client.read(damaged),/herd|monster/i);
    assert.equal(client.ack,0);
    assert.deepEqual(scene.herd,original);
  }
  const repaired=poll();
  assert.throws(()=>client.read({...repaired,set:{...repaired.set,herd:patch(1,1,49)}}),/baseline/);
  assert.deepEqual(client.read(poll()).herd,original);
});

test('a mass disappearance sends the smaller full array and keeps a valid next baseline',()=>{
  const poll=session(),rows=Array.from({length:63},(_,i)=>spawn(i+1));
  poll(rows);
  for(const row of rows)row[2]++;
  assert.equal(typeof poll(rows),'string');
  const last=rows.slice(-1);
  assert.deepEqual(poll(last),last);
  last[0][4]--;
  assert.equal(typeof poll(last),'string');
  assert.deepEqual(poll([]),[]);
  assert.equal(poll([]),undefined);
  assert.deepEqual(poll(rows),rows);
});

test('the private baseline retains values even if a source row is reused',()=>{
  const send=sender(),view=receiver(),row=spawn(1);
  const state={world:{map:'meadow',width:1920,height:1280},self:'a',herd:[row],
    players:[{id:'a',name:'A',level:1,x:100,y:200,dx:0,dy:1}]};
  const packet=()=>JSON.parse(JSON.stringify(send(state,String(view.ack),true,true,true)));
  const original=view.read(packet());
  for(let k=0;k<20;k++){
    row[2]++;row[4]--;
    const change=packet();
    assert.equal(typeof change.set.herd,'string');
    assert.deepEqual(view.read(change).herd,[row]);
  }
  assert.deepEqual(original.herd,[spawn(1)]);
});
