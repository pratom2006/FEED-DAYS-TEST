import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld} from './server.mjs';
import {receiver} from './public/wire.js';
import {createMeadow} from './meadow.mjs';
import {createLoot,emptyBag} from './loot.mjs';
import {makeGear} from './gear.mjs';
import {fresh} from './progress.mjs';
import {study} from './skills.mjs';

const sword=0,spear=14;
const weapon=index=>({...makeGear(index,1),id:'gear-'+index});
function scene(index,map='field',info=fresh()){
  const world=createWorld(()=>{},()=>.75);
  const bag=emptyBag();
  if(index!==null)bag.equipped.weapon=weapon(index);
  bag.slots[0]=weapon(index===spear?sword:spear);
  // Reserve the first meadow spawn so the next hero starts 127 units from slime 1.
  if(map==='meadow')world.join('B',{id:'b'},map);
  const {token}=world.join('A',{id:'a',bag,info},map);
  let now=Date.now(),seq=0;
  const read=()=>world.state(token,now);
  function input(cmd,elapsed=0){
    now+=elapsed;
    world.input(token,{seq:++seq,...cmd},now);
    return read();
  }
  function tick(){
    now+=50;
    world.tick(now);
  }
  function standAt(distance){
    const {monster}=read();
    input({destination:{map,id:seq+1,x:monster.x-distance,y:monster.y}});
    for(let i=0;i<8;i++)tick();
    const me=read().players.find(p=>p.id==='a');
    assert.equal(Math.hypot(monster.x-me.x,monster.y-me.y),distance);
  }
  return {read,input,tick,standAt};
}

test('training: spear reaches exactly 135, other melee attacks stop at 95',()=>{
  for(const index of [null,sword,1,11,12,13,spear]){
    const range=index===spear?135:95;
    const {standAt,input,read}=scene(index);
    assert.equal(read().progress.attackRange,range);
    standAt(range+1);
    assert.equal(read().castDistance,range+1);
    const spoof={attack:true,weapon:'spear',attackRange:999,range:999};
    assert.equal(input(spoof).monster.hp,60);
    standAt(range);
    assert.equal(read().castDistance,undefined);
    assert.ok(input({attack:true}).monster.hp<60);
  }
});

test('a same-command swap grants or removes spear reach immediately',()=>{
  const {standAt,input}=scene(sword);
  standAt(120);
  const swap=(index,version)=>({inventory:{type:'equip',from:0,id:weapon(index).id,version},attack:true});
  const equipped=input(swap(spear,0));
  assert.equal(equipped.progress.attackRange,135);
  assert.equal(equipped.castDistance,undefined);
  assert.ok(equipped.monster.hp<60);
  const removed=input(swap(sword,1),equipped.progress.cooldown+1);
  assert.equal(removed.progress.attackRange,95);
  assert.equal(removed.castDistance,120);
  assert.equal(removed.monster.hp,equipped.monster.hp);
});

test('meadow: automatic and locked targeting respect reach and never redirect a distant lock',()=>{
  const hp=(s,id)=>s.herd.find(m=>m[0]===id)[4];
  for(const index of [sword,spear])for(const explicit of [false,true]){
    const {input,read}=scene(index,'meadow');
    const s=read(),p=s.players.find(q=>q.id==='a'),m=s.herd.find(row=>row[0]===1);
    assert.equal(Math.hypot(p.x-m[2],p.y-m[3]),127);
    const far=input({target:2,attack:true});
    assert.equal(far.target,2);
    assert.equal(hp(far,1),60);
    assert.equal(hp(far,2),60);
    const hit=input({target:explicit?1:null,attack:true});
    assert.equal(hit.target,explicit?1:null);
    assert.equal(hp(hit,1)<60,index===spear);
    assert.equal(hp(hit,2),60);
  }
});

test('a companion still requires 95 units when its owner has a spear',()=>{
  const {standAt,input,tick,read}=scene(spear);
  standAt(96);
  input({pet:read().team[0].id});tick();
  assert.equal(read().monster.hp,60);
  standAt(95);
  assert.ok(read().monster.hp<60);
});

test('spear neither extends rush nor shortens spark nor unlocks sword-only wave',()=>{
  const info=['rush','wave','spark'].reduce((v,key)=>study(v,key).info,fresh());
  const {standAt,input,read}=scene(spear,'field',info);
  const cast=(slot,key)=>input({skill:{type:'cast',slot,key}});
  assert.ok(cast(2,'spark').monster.hp<60); // Initial distance exceeds 135.
  standAt(120);
  const before=read();
  assert.equal(cast(0,'rush').monster.hp,before.monster.hp);
  assert.equal(cast(1,'wave').monster.hp,before.monster.hp);
  assert.equal(read().progress.mp,before.progress.mp);
  assert.ok(input({attack:true}).monster.hp<before.monster.hp);
});

test('spear normal attack uses one item, respects cooldown and aims independently of movement',()=>{
 const p={map:'town',bag:emptyBag(),info:fresh(),bagVersion:0};p.info.gold=50;
 const loot=createLoot(()=>{});
 loot.action(p,{type:'buy',sku:'spear',price:50,version:0},0);
 const item=p.bag.slots[0];assert.equal(item.weapon,'spear');assert.equal(p.info.gold,0);
 loot.action(p,{type:'equip',from:0,version:1,id:item.id},0);
 assert.deepEqual(Object.keys(p.bag.equipped),['weapon']);
 const w=createWorld(),a=w.join('A',{id:'a',bag:p.bag,info:p.info}),b=w.join('B'),now=Date.now();
 w.input(a.token,{seq:0,x:1},now);
 for(let i=1;i<=4;i++)w.tick(now+50*i);
 const start=w.state(a.token,now+200);
 assert.equal(start.progress.cooldown,660);
 w.input(a.token,{seq:1,x:-1,attack:true},now+201);
 const observer=receiver();
 const read=t=>observer.read(JSON.parse(JSON.stringify(w.state(b.token,now+t,null,null,new URLSearchParams('frame='+observer.ack))))).players.find(q=>q.id==='a');
 const hit=read(201);assert.equal(hit.dx,1);assert.equal(hit.weapon,'spear');
 w.tick(now+250);
 const moving=read(250);assert.ok(moving.x<hit.x);assert.equal(moving.dx,1);
 assert.equal(read(501).dx,-1);
 w.input(a.token,{seq:2,attack:true},now+860);
 assert.equal(w.state(a.token,now+860).monster.hp,46);
 w.input(a.token,{seq:3,attack:true},now+861);
 assert.equal(w.state(a.token,now+861).monster.hp,32);
});

test('target hint uses exact distance near the rounded row boundary',()=>{
 const meadow=createMeadow();
 for(const [index,range] of [[sword,95],[spear,135]]){
  const p={target:1,x:310-range,y:235,bag:{equipped:{weapon:weapon(index)}}};
  assert.equal(meadow.view(p).targetInRange,true);
  p.x-=.01;assert.equal(meadow.view(p).targetInRange,false);
 }
});
