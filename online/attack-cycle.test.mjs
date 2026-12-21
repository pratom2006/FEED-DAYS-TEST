import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld} from './server.mjs';
import {makeGear} from './gear.mjs';
import {emptyBag} from './loot.mjs';
import {fresh} from './progress.mjs';
import {study} from './skills.mjs';
import {receiver} from './public/wire.js';

const attack={attack:true,target:1};
const gear=index=>({...makeGear(index,1),id:'gear-'+index});
const slime=s=>s.herd.find(row=>row[0]===1)[4];
function scene({map='meadow',info=fresh(),bag=emptyBag(),save,solo=false}={}){
  const world=createWorld(save,()=>.9,undefined,undefined,undefined,{solo});
  const {token}=world.join('A',{id:'A',info,bag},map);
  const start=Date.now();
  const read=(ms,who=token)=>world.state(who,start+ms);
  const send=(ms,seq,cmd=attack,who=token)=>{
    assert.ok(world.input(who,{seq,...cmd},start+ms));
    return read(ms,who);
  };
  const packet=(ms,client,who=token)=>{
    const query=new URLSearchParams({frame:client.ack,dropDelta:1,motionDelta:1,herdDelta:1});
    return JSON.parse(JSON.stringify(world.state(who,start+ms,null,null,query)));
  };
  const tick=ms=>world.tick(start+ms);
  return {world,send,read,packet,tick};
}

test('a normal attack is private and sent once per accepted input, even across a lost reply',()=>{
  const {world,send,read,packet}=scene();
  const peer=world.join('B',{id:'B'},'meadow').token;
  const client=receiver();
  assert.equal(client.read(packet(0,client)).attackCycle,undefined);
  assert.deepEqual(send(10,7).attackCycle,[7,600,600]);
  const lost=packet(35,client);
  assert.deepEqual(lost.once.attackCycle,[7,600,575]);
  assert.equal('attackCycle' in lost.set,false);
  assert.doesNotMatch(JSON.stringify(read(40,peer)),/attackCycle/);
  assert.doesNotMatch(JSON.stringify(packet(40,receiver(),peer)),/attackCycle/);
  const retry=packet(110,client);
  assert.equal(retry.base,0);
  assert.deepEqual(client.read(retry).attackCycle,[7,600,500]);
  const next=packet(160,client);
  assert.ok(next.base);
  assert.doesNotMatch(JSON.stringify(next),/attackCycle/);
  assert.equal(client.read(next).attackCycle,undefined);
  const reconnected=receiver();
  assert.deepEqual(reconnected.read(packet(410,reconnected)).attackCycle,[7,600,200]);
  assert.deepEqual(send(609,8).attackCycle,[7,600,1]);
  assert.equal(reconnected.read(packet(609,reconnected)).attackCycle,undefined);
  assert.equal(read(610).attackCycle,undefined);
  assert.equal(send(610,8).attackCycle,undefined); // Replayed input.
  send(610,9);
  assert.deepEqual(reconnected.read(packet(610,reconnected)).attackCycle,[9,600,600]);
  reconnected.reset();
  assert.equal(reconnected.read(packet(1210,reconnected)).attackCycle,undefined);
});

test('a distant swing and a successful spell cannot start a normal attack cycle',()=>{
  const {send}=scene({map:'field',info:study(fresh(),'spark').info});
  const miss=send(0,1,{attack:true,attackCycle:[1,600,600]});
  assert.ok(miss.castDistance>miss.progress.attackRange);
  assert.equal(miss.attackCycle,undefined);
  const cast=send(1,2,{attack:true,skill:{type:'cast',slot:0,key:'spark'}});
  assert.ok(cast.monster.hp<miss.monster.hp);
  assert.equal(cast.attackCycle,undefined);
});

test('solo keeps the original weapon cadence through a swap and hides it in town',()=>{
  const bag=emptyBag();
  bag.equipped.weapon=gear(13); // Greatsword.
  bag.slots[0]=gear(11); // Dagger.
  const {send,packet}=scene({bag,solo:true});
  const first=send(0,1);
  assert.deepEqual(first.attackCycle,[1,840,840]);
  const swap=send(150,2,{inventory:{type:'equip',from:0,id:bag.slots[0].id,version:0}});
  assert.equal(swap.progress.cooldown,480);
  assert.deepEqual(swap.attackCycle,[1,840,690]);
  assert.equal(slime(send(839,3)),slime(first));
  const second=send(840,4);
  assert.ok(slime(second)<slime(first));
  assert.deepEqual(second.attackCycle,[4,480,480]);
  const client=receiver();
  assert.deepEqual(client.read(packet(900,client)).attackCycle,[4,480,420]);
  const town=send(910,5,{travel:'town'});
  assert.equal(town.world.map,'town');
  assert.equal(town.attackCycle,undefined);
  assert.equal(client.read(packet(910,client)).attackCycle,undefined);
});

test('a bow uses the archer’s AGI at draw time and impact does not restart the cycle',()=>{
  const bag=emptyBag(),info=fresh();
  bag.equipped.weapon=gear(15);
  info.stats.AGI=25;
  const {send,tick,read}=scene({map:'field',bag,info});
  const draw=send(0,1,{attack:true,cooldown:0});
  assert.deepEqual(draw.attackCycle,[1,570,570]);
  assert.equal(draw.monster.hp,60);
  const impact=160+draw.players[0].shot[4];
  tick(impact-1);
  assert.equal(read(impact-1).monster.hp,60);
  tick(impact);
  const hit=read(impact);
  assert.ok(hit.monster.hp<60);
  assert.deepEqual(hit.attackCycle,[1,570,570-impact]);
});

test('slow expiring between hits changes only the next attack duration',()=>{
  const {world,send,tick,read}=scene({map:'field'});
  const peer=world.join('B',{id:'B'},'field').token;
  send(0,1,{x:1});
  for(let ms=50;ms<=400;ms+=50)tick(ms);
  send(400,2,{social:{type:'meetInvite',peer:'B',group:null}});
  const key=read(400,peer).social.invite.key;
  send(400,1,{social:{type:'join',key}},peer);
  const group=read(400).social.party.id;
  send(400,3,{skill:{type:'practice',group,enabled:true}});
  send(400,4,{skill:{type:'drill',group,status:'slow'}});
  assert.deepEqual(send(4300,5).attackCycle,[5,900,900]);
  tick(4500);
  const recovered=read(4500);
  assert.equal(recovered.progress.cooldown,600);
  assert.deepEqual(recovered.attackCycle,[5,900,700]);
  assert.deepEqual(send(5200,6).attackCycle,[6,600,600]);
});

test('a failed melee save rolls back both the attack and its timer',()=>{
  let fail=true;
  const {send,packet}=scene({save(){if(fail)throw Error('disk')}});
  const client=receiver();
  const rejected=send(0,1);
  assert.equal(slime(rejected),60);
  assert.equal(rejected.attackCycle,undefined);
  assert.equal(client.read(packet(0,client)).attackCycle,undefined);
  fail=false;
  assert.ok(slime(send(1,2))<60);
  assert.deepEqual(client.read(packet(1,client)).attackCycle,[2,600,600]);
});
