import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld} from './server.mjs';
import {demoTeam,RECOVERY} from './stable.mjs';
import {receiver} from './public/wire.js';

const favorite=(petId,enabled)=>({skill:{type:'petFavorite',petId,enabled}});
function scene(save){
  const team=demoTeam(),world=createWorld(save,()=>.9);
  const owner=world.join('Owner',{team});
  let now=Date.now(),seq=0;
  const send=cmd=>{world.input(owner.token,{seq:++seq,...cmd},now);return seq};
  const read=(who=owner)=>world.state(who.token,now);
  const frame=(who,ack)=>world.state(who.token,now,'0',undefined,new URLSearchParams({frame:String(ack)}));
  const tick=ms=>{now+=ms;world.tick(now)};
  return {owner,world,send,read,frame,tick,team,now};
}

test('stars follow individual pets including resting twins and mounts without summoning them',()=>{
  const {send,read,team:[wolf,twin,horse],now}=scene();
  Object.assign(twin,{name:wolf.name,nickname:'หมอก',hp:0,readyAt:now+RECOVERY});
  const before=read();
  send(favorite(twin.id,true));
  send(favorite(horse.id,true));
  send({pet:twin.id});
  const after=read();
  assert.equal(after.companion,null);
  assert.deepEqual(after.team,[before.team[0],{...before.team[1],favorite:true},
    {...before.team[2],favorite:true}]);
  assert.equal(after.team[1].wait,600);
  assert.deepEqual(after.progress,before.progress);
  assert.deepEqual(after.bag,before.bag);
  assert.equal(after.bagVersion,before.bagVersion);
  send({pet:horse.id});
  send(favorite(twin.id,false));
  const riding=read();
  assert.equal(riding.companion.petId,horse.id);
  assert.equal(riding.team[2].favorite,true);
  assert.deepEqual(riding.team[1],before.team[1]);
});

test('reject foreign IDs and invalid values, deduplicate settings and ignore stale sequences',()=>{
  const writes=[];
  const {world,send,read,team:[wolf]}=scene(p=>writes.push([p.operation,{...p.team[0]}]));
  const peer=world.join('Peer'),foreign=read(peer).team[0].id;
  for(const id of [foreign,null,undefined,{},[wolf.id],wolf.name])send(favorite(id,true));
  for(const value of [undefined,null,0,1,'true','false',{},[true]])send(favorite(wolf.id,value));
  send(favorite(wolf.id,false));
  assert.deepEqual(writes,[]);
  const first=send(favorite(wolf.id,true));
  send({...favorite(wolf.id,false),seq:first});
  send(favorite(wolf.id,true));
  assert.equal(read().team[0].favorite,true);
  assert.equal(read(peer).team[0].favorite,undefined);
  send(favorite(wolf.id,false));
  send(favorite(wolf.id,false));
  send({...favorite(wolf.id,true),seq:first});
  assert.equal(Object.hasOwn(read().team[0],'favorite'),false);
  assert.deepEqual(writes.map(([op])=>op),['petFavorite','petFavorite']);
  assert.equal(writes[0][1].favorite,true);
  assert.equal(Object.hasOwn(writes[1][1],'favorite'),false);
});

test('failed star edits roll back and retries preserve active identity, cooldowns and combat',()=>{
  let fail=true;
  const activeRefs=[];
  const {send,read,tick,team:[wolf,fox],now}=scene(p=>{
    if(p.operation!=='petFavorite')return;
    activeRefs.push(p.active===p.team[0]);
    if(fail)throw Error('disk');
  });
  Object.assign(wolf,{autoSkill:true,skillUses:3,bond:20,autoPotion:30,potionReady:now+5000});
  send({x:1});
  for(let i=0;i<8;i++)tick(50);
  send({pet:wolf.id});tick(0);
  const cast=read();
  assert.equal(cast.companion.wait,8);
  send(favorite(wolf.id,true));
  assert.deepEqual(read().team,cast.team);
  assert.deepEqual(read().companion,cast.companion);
  fail=false;
  send(favorite(wolf.id,true));
  send(favorite(fox.id,true));
  fail=true;
  send(favorite(wolf.id,false));
  const starred=read();
  assert.deepEqual(activeRefs,[true,true,true,true]);
  assert.deepEqual(starred.companion,cast.companion);
  assert.deepEqual(starred.team,[{...cast.team[0],favorite:true},{...cast.team[1],favorite:true},cast.team[2]]);
  tick(50);
  assert.equal(read().monster.hp,cast.monster.hp);
  tick(1150);send({});tick(0);
  const next=read();
  assert.equal(next.monster.hp,cast.monster.hp-cast.team[0].attack);
  assert.equal(next.team[0].hp,cast.team[0].hp-5);
  assert.equal(next.team[0].favorite,true);
  assert.equal(next.companion.key,'wolf');
});

test('stars stay in owner team deltas and a fresh baseline repairs a lost edit',()=>{
  const {owner,world,send,read,frame,team:[wolf]}=scene();
  const peer=world.join('Peer'),client=receiver(),observer=receiver();
  send({pet:wolf.id});
  client.read(frame(owner,0));observer.read(frame(peer,0));
  send(favorite(wolf.id,true));
  const lost=frame(owner,client.ack);
  assert.equal(lost.set.team[0].favorite,true);
  assert.equal(lost.meta,undefined);
  assert.equal(lost.once.bag,undefined);
  assert.equal(lost.set.companion,undefined);
  const delta=frame(peer,observer.ack);
  assert.equal(delta.meta,undefined);
  assert.equal(observer.read(delta).players.find(p=>p.id===owner.id).pet,'หมาป่า');
  for(const packet of [delta,frame(peer,0),read(peer)]){
    const data=JSON.stringify(packet);
    assert.ok(!data.includes('"favorite"'));
    assert.ok(!data.includes(wolf.id));
  }
  const repaired=frame(owner,client.ack);
  assert.equal(repaired.base,0);
  assert.equal(client.read(repaired).team[0].favorite,true);
  const quiet=frame(owner,client.ack);
  assert.equal(quiet.set.team,undefined);
  assert.equal(client.read(quiet).team[0].favorite,true);
  send(favorite(wolf.id,false));
  assert.equal(Object.hasOwn(client.read(frame(owner,client.ack)).team[0],'favorite'),false);
});
