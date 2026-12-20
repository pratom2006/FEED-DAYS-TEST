import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,CONFIG} from './server.mjs';
import {createLoot,emptyBag,limits} from './loot.mjs';
import {meadowMap} from './meadow.mjs';
import {sender} from './stream.mjs';
import {receiver} from './public/wire.js';

function read(wire,raw,full){
  const packet=JSON.parse(JSON.stringify(raw));
  const view=wire.read(packet);
  assert.deepEqual(view.drops,full.drops);
  assert.deepEqual(view.bag,full.bag);
  assert.equal(view.bagVersion,full.bagVersion);
  if(!packet.base)assert.ok(Array.isArray(packet.set.drops));
  return {view,changes:packet.set.drops};
}

test('two live sessions share drops only after unlock and commit each pickup once',()=>{
  const attempts=[],commits=[];
  let fail=true;
  const world=createWorld(p=>{
    if(p.operation!=='take')return;
    attempts.push(p.id);
    if(fail)throw Error('disk');
    commits.push(p.id);
  },()=>0);
  let now=Date.now();
  function join(name){
    const {token,id}=world.join(name),wire=receiver();
    let seq=0;
    const input=cmd=>world.input(token,{seq:++seq,...cmd},now);
    function poll(){
      const params=new URLSearchParams('frame='+wire.ack+'&dropDelta=1');
      const packet=world.state(token,now,null,null,params);
      return read(wire,packet,world.state(token,now));
    }
    return {id,input,poll,take:id=>input({inventory:{type:'take',id}})};
  }
  const owner=join('Owner'),peer=join('Peer');
  for(let i=0;i<25;i++,now+=CONFIG.tickMs){
    owner.input({x:1});peer.input({x:1});world.tick(now);
  }
  function defeat(){
    for(let i=0;i<6;i++,now+=600)owner.input({attack:true});
  }
  defeat();
  const unlock=now+limits.ownerMs;
  now+=CONFIG.respawnMs;
  world.tick(now);
  defeat();
  const {drops}=owner.poll().view;
  assert.equal(drops.length,2);
  assert.ok(drops.every(d=>d.near&&!d.locked));
  assert.ok(peer.poll().view.drops.every(d=>d.locked&&!d.near));
  const [first,second]=drops;
  peer.take(first.id);
  assert.equal(peer.poll().changes,undefined);
  assert.deepEqual(attempts,[]);
  owner.take(first.id);
  const failed=owner.poll();
  assert.deepEqual(attempts,[owner.id]);
  assert.equal(failed.changes,undefined);
  assert.equal(failed.view.bagVersion,0);
  assert.deepEqual(failed.view.drops,drops);

  fail=false;
  now=unlock;
  const unlocked=peer.poll();
  assert.ok(unlocked.changes&&!Array.isArray(unlocked.changes));
  assert.deepEqual(unlocked.view.drops.map(d=>[d.locked,d.near]),[[false,true],[true,false]]);
  assert.equal(owner.poll().changes,undefined);
  // Both clients submit the same visible ID in one tick before either polls.
  peer.take(first.id);owner.take(first.id);peer.take(first.id);
  const a=owner.poll().view,b=peer.poll().view;
  assert.deepEqual(a.drops,[second]);
  assert.deepEqual(b.drops.map(d=>d.id),[second.id]);
  assert.equal(a.bagVersion,0);
  assert.equal(b.bagVersion,1);
  assert.deepEqual(b.bag.slots.filter(Boolean).map(d=>d.id),[first.id]);
  owner.take(second.id);
  const end=owner.poll().view;
  assert.deepEqual(end.bag.slots.filter(Boolean).map(d=>d.id),[second.id]);
  assert.deepEqual(end.drops,[]);
  assert.deepEqual(peer.poll().view.drops,[]);
  assert.deepEqual(attempts,[owner.id,peer.id,owner.id]);
  assert.deepEqual(commits,[peer.id,owner.id]);
});

test('meadow stream follows pickup range, camera re-entry and expiry without stale drops',()=>{
  const loot=createLoot(()=>{},()=>0),send=sender(),wire=receiver();
  const p={id:'a',name:'Hero',map:'meadow',x:200,y:300,dx:1,dy:0,level:1,bag:emptyBag(),bagVersion:0};
  loot.drop(p,p,0);
  loot.drop(p,{x:960,y:300},1000);
  function poll(now){
    const full=loot.view(p,now);
    const state={self:p.id,world:meadowMap,players:[p],...full};
    return read(wire,send(state,String(wire.ack),true),full);
  }
  const [first,anchor]=poll(1000).view.drops;
  p.x=first.x+limits.range;
  assert.equal(poll(1001).view.drops[0].near,true);
  p.x++;
  loot.action(p,{type:'take',id:first.id},1002);
  const outside=poll(1002);
  assert.equal(outside.view.drops[0].near,false);
  assert.equal(outside.view.bagVersion,0);
  p.x=1850;
  assert.deepEqual(poll(1003).view.drops,[anchor]);
  p.x=200;
  assert.deepEqual(poll(limits.lifeMs-1).view.drops,[first,anchor]);
  loot.expire(limits.lifeMs);
  assert.deepEqual(poll(limits.lifeMs).view.drops,[anchor]);
  assert.equal(poll(limits.lifeMs+1).changes,undefined);
  loot.expire(limits.lifeMs+1000);
  assert.deepEqual(poll(limits.lifeMs+1000).view.drops,[]);
});
