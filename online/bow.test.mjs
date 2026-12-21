import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld} from './server.mjs';
import {makeGear} from './gear.mjs';
import {fresh} from './progress.mjs';
import {emptyBag} from './loot.mjs';
import {receiver} from './public/wire.js';

const bow=15,sword=0;
const gear=i=>({...makeGear(i,1),id:'gear-'+i});
const equip=(i,version)=>({inventory:{type:'equip',from:0,id:gear(i).id,version}});
function archer(id,stats={},index=bow){
  const bag=emptyBag(),info=fresh();
  Object.assign(info.stats,stats);
  bag.equipped.weapon=gear(index);
  bag.slots[0]=gear(index===bow?sword:bow);
  return {id,bag,info};
}
const player=(s,id='a')=>s.players.find(p=>p.id===id);
const hp=(s,id)=>s.herd.find(m=>m[0]===id)?.[4];
function scene(map='field',hero=archer('a'),save){
  const w=createWorld(save,()=>.75);
  const {token}=w.join('A',hero,map);
  const start=Date.now();
  let seq=0;
  const state=t=>w.state(token,start+t);
  function send(t,cmd){
    w.input(token,{seq:++seq,...cmd},start+t);
    return state(t);
  }
  function tick(t){w.tick(start+t);return state(t)}
  return {w,token,start,state,send,tick};
}

test('bow purchase and equip give DEX primary scaling and a single weapon slot',()=>{
  const info=fresh();info.gold=50;info.stats.DEX=9;info.stats.STR=5;
  const {send}=scene('town',{id:'a',info});
  const purchase=send(0,{inventory:{type:'buy',sku:'bow',price:50,version:0}});
  const item=purchase.bag.slots[0];
  assert.equal(item.name,'ธนูใบหลิว');
  assert.equal(purchase.progress.gold,0);
  const s=send(1,{inventory:{type:'equip',from:0,id:item.id,version:1},attack:true});
  assert.deepEqual(Object.keys(s.bag.equipped),['weapon']);
  assert.equal(s.progress.power,10+9+2+3);
  assert.equal(s.progress.normalScale,1.2);
  assert.equal(s.progress.cooldown,720);
  assert.equal(s.progress.attackRange,240);
  assert.equal(player(s).shot,undefined);
});

test('bow range is inclusive at 240, damage is delayed and client overrides cannot bypass cooldown',()=>{
  const {tick,send,state,w,start,token}=scene();
  // Refresh the walking command before its input timeout.
  const go={destination:{map:'field',id:1,x:329,y:330}};
  for(let i=0;i<16;i++){
    if(i%8===0)send(i*50,go);
    tick((i+1)*50);
  }
  assert.equal(player(state(800)).x,329);
  assert.equal(state(800).castDistance,241);
  const spoof={attack:true,range:999,attackRange:999,damage:999,cooldown:0,shot:[1,0,570,330,0]};
  assert.equal(player(send(800,spoof)).shot,undefined);
  send(801,{destination:{map:'field',id:2,x:330,y:330}});
  const p=player(tick(851));
  assert.equal(Math.hypot(570-p.x,330-p.y),240);
  const fire=send(851,spoof);
  assert.equal(fire.castDistance,undefined);
  assert.equal(fire.monster.hp,60);
  assert.ok(Array.isArray(player(fire).shot));
  assert.equal(tick(1011).monster.hp,60);
  assert.equal(tick(1250).monster.hp,60);
  const hit=tick(1251);
  assert.equal(hit.monster.hp,44);
  assert.equal(player(hit).shot,undefined);
  assert.equal(player(send(1570,spoof)).shot,undefined);
  w.input(token,{seq:1,attack:true},start+1571);
  assert.equal(player(state(1571)).shot,undefined);
  assert.ok(player(send(1571,{attack:true})).shot);
  tick(1731);
  assert.equal(tick(1971).monster.hp,28);
  assert.equal(tick(2500).monster.hp,28);
});

test('moving archer aims at the locked mob and retains the original target during flight',()=>{
  const {send,tick}=scene('meadow');
  const far=send(0,{target:4,attack:true});
  assert.equal(far.targetInRange,false);
  assert.equal(player(far).shot,undefined);
  const first=send(1,{target:2,attack:true,x:-1});
  assert.equal(first.targetInRange,true);
  const start=player(first);
  assert.equal(start.shot[1],2);
  assert.equal(start.dx,1);
  for(let t=51;t<=201;t+=50)tick(t);
  const released=send(202,{target:1,x:-1});
  assert.equal(released.target,1);
  assert.ok(player(released).x<start.x);
  assert.equal(player(released).dx,1);
  assert.equal(player(released).shot[2],Math.round(player(released).x));
  const impact=tick(401);
  assert.equal(hp(impact,1),60);
  assert.equal(hp(impact,2),44);
  assert.equal(player(impact).shot,undefined);
});

test('a weapon swap cancels drawing but cannot change damage after release',()=>{
  // The 160 ms threshold may pass between two simulation ticks.
  for(const elapsed of [159,160,161,201]){
    const released=elapsed>=160;
    const {send,tick}=scene('field',archer('a',{DEX:10},sword));
    assert.equal(player(send(0,{weapon:'bow',attack:true})).shot,undefined);
    const fire=send(1,{...equip(bow,0),attack:true});
    assert.ok(player(fire).shot);
    tick(elapsed>200?201:151);
    const swap=send(elapsed+1,equip(sword,1));
    assert.equal(player(swap).weapon,'sword');
    assert.equal(!!player(swap).shot,released);
    if(released)assert.equal(player(swap).shot[5],1);
    assert.equal(tick(401).monster.hp,released?32:60);
  }
});

test('high AGI cannot overwrite a pending shot if an impact tick is late',()=>{
  const {send,tick}=scene('field',archer('a',{AGI:10000}));
  const fire=send(0,{attack:true});
  const {cooldown}=fire.progress;
  assert.ok(cooldown>=420&&cooldown<450);
  tick(200);
  const held=send(cooldown,{attack:true});
  assert.equal(player(held).shot[0],player(fire).shot[0]);
  assert.equal(tick(450).monster.hp,44);
  const second=send(451,{attack:true});
  assert.notEqual(player(second).shot[0],player(fire).shot[0]);
  assert.equal(tick(851).monster.hp,28);
});

test('observer receives draw, release, resync and removal without replaying a shot',()=>{
  const {w,start,send,tick}=scene();
  const peer=w.join('B'),client=receiver();
  const packet=t=>JSON.parse(JSON.stringify(w.state(peer.token,start+t,null,null,new URLSearchParams('frame='+client.ack))));
  const read=t=>player(client.read(packet(t)));
  assert.equal(read(0).shot,undefined);
  const fire=send(1,{attack:true});
  assert.deepEqual(read(1).shot,player(fire).shot);
  const same=packet(50);
  assert.equal(same.meta,undefined);
  client.read(same);
  const release=tick(201);
  assert.equal(player(release).shot[5],1);
  packet(201); // Simulate a lost release response.
  const repair=packet(202);
  assert.equal(repair.base,0);
  assert.deepEqual(player(client.read(repair)).shot,player(release).shot);
  tick(401);
  assert.equal(read(401).shot,undefined);
  assert.equal(read(402).shot,undefined);
});

test('travel and disconnect discard arrows even when the player returns before impact',()=>{
  for(const travel of [true,false]){
    const {w,token,send,tick,start}=scene();
    const peer=w.join('B');
    send(0,{attack:true});tick(200);
    if(travel){
      send(201,{travel:'town'});
      assert.equal(player(send(202,{travel:'field'})).shot,undefined);
    }else{
      w.leave(token);
      w.join('A',archer('a'));
    }
    w.tick(start+400);
    assert.equal(w.state(peer.token,start+400).monster.hp,60);
  }
});

test('two lethal shots on one monster pay once and never redirect the second arrow',()=>{
  const {w,send,tick,start}=scene('meadow',archer('a',{DEX:60}));
  const b=w.join('B',archer('b',{DEX:60}),'meadow');
  send(0,{target:1,attack:true});
  w.input(b.token,{seq:1,target:1,attack:true},start);
  const flight=tick(200);
  assert.ok(player(flight).shot&&player(flight,'b').shot);
  tick(250);
  const end=tick(400);
  assert.equal(hp(end,1),undefined);
  assert.equal(hp(end,2),60);
  assert.equal(hp(end,3),60);
  assert.equal(end.progress.gold,5);
  assert.equal(end.progress.xp,25);
  assert.equal(w.state(b.token,start+400).progress.xp,0);
  assert.ok(end.players.every(p=>!p.shot));
});

test('failed reward save restores the target and consumes the arrow without a retry',()=>{
  let attempts=0;
  const {send,tick}=scene('field',archer('a',{DEX:60}),()=>{attempts++;throw Error('disk')});
  send(0,{attack:true});tick(200);tick(400);
  const s=tick(500);
  assert.equal(s.monster.hp,60);
  assert.equal(s.progress.gold,0);
  assert.equal(s.progress.xp,0);
  assert.equal(s.fx.length,0);
  assert.equal(player(s).shot,undefined);
  assert.equal(attempts,1);
});
