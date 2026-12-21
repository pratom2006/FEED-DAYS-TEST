import test from 'node:test';
import assert from 'node:assert/strict';
import {crabGear} from './public/stats.js';
import {combat,gearStats,makeGear} from './gear.mjs';
import {emptyBag} from './loot.mjs';
import {fresh} from './progress.mjs';
import {CONFIG,createWorld} from './server.mjs';

const [ring,armor]=crabGear.map(item=>({...item,id:item.slot}));
const stats=({power,defense})=>[power,defense];

test('the sapphire pair needs both originals equipped in their own slots',()=>{
  const bag=emptyBag(),info=fresh();
  bag.slots[0]={...ring,id:'spare-ring'};
  bag.slots[1]={...armor,id:'spare-armor'};
  const wearing=equipped=>stats(combat({info,bag:{...bag,equipped}}));
  assert.deepEqual(wearing({}),[10,0]);
  assert.deepEqual(wearing({ring}),[15,0]);
  assert.deepEqual(wearing({armor}),[10,5]);
  assert.deepEqual(wearing({ring,armor:{...armor,crabGear:false}}),[15,5]);
  assert.deepEqual(wearing({armor,ring:{...ring,name:'แหวนทองแดง'}}),[15,5]);
  assert.deepEqual(wearing({armor,ring:{...ring,slot:'neck'}}),[15,5]);
  assert.deepEqual(wearing({armor,neck:ring}),[15,5]);
  assert.deepEqual(wearing({ring,armor}),[17,7]);
});

test('upgrades, stars and timed buffs stack with the set exactly once',()=>{
  const equipped={
    ring:{...ring,plus:7,stars:2,affixes:[{stat:'def',value:3},{stat:'atk',value:1}]},
    armor:{...armor,plus:3,stars:1}
  };
  const buffs={rally:{amount:5,until:100},ward:{amount:6,until:150}};
  const hero={info:fresh(),bag:{equipped},buffs};
  const before=structuredClone(hero);
  for(const now of [0,50,99])assert.deepEqual(stats(combat(hero,now)),[32,20]);
  assert.deepEqual(stats(combat(hero,100)),[27,20]);
  assert.deepEqual(stats(combat(hero,150)),[27,14]);
  assert.deepEqual(hero,before);
  assert.deepEqual(gearStats(equipped.ring),{atk:15,def:3});
  assert.deepEqual(gearStats(equipped.armor),{atk:0,def:9});
});

test('a saved ring swap updates damage dealt to and taken from the Sapphire Crab King',()=>{
  let fail=false,now=Date.now(),seq=0;
  const world=createWorld(()=>{if(fail)throw Error('save failed')},()=>.9);
  const bag=emptyBag();
  bag.equipped={ring,armor};
  // Same base ATK. Only the set bonus changes when swapping rings.
  bag.slots[0]={...makeGear(8,5),id:'copper'};
  const {token}=world.join('ดาว',{bag,info:fresh()},'cove');
  const read=()=>world.state(token,now);
  const send=cmd=>world.input(token,{seq:++seq,...cmd},now);
  const [x,y]=read().bossState;
  const destination={map:'cove',id:1,x,y};
  for(let i=0;i<220&&read().progress.hp===100;i++){
    if(i%5===0)send({destination});
    world.tick(now+=CONFIG.tickMs);
  }
  const first=read();
  assert.equal(first.progress.hp,92); // floor(15 * 10 / 17)
  const [target]=first.herd.find(row=>row[1]===3);
  send({attack:true,target,targetLife:1});
  assert.equal(read().bossState[2],first.bossState[2]-17);

  const swap={type:'equip',from:0,id:'copper',version:0,crabGear:true,atk:999};
  fail=true;
  send({inventory:swap});
  assert.equal(read().bagVersion,0);
  assert.match(read().notice,/บันทึกไม่ได้/);
  assert.deepEqual(stats(read().progress),[17,7]);
  fail=false;
  send({inventory:swap});
  assert.match(read().notice,/โบนัสเซตไพลินสิ้นสุด/);
  send({inventory:swap});
  assert.equal(read().bagVersion,1);
  assert.deepEqual(stats(read().progress),[15,5]);
  for(let i=0;i<40&&read().progress.hp===92;i++)world.tick(now+=CONFIG.tickMs);
  assert.equal(read().progress.hp,82); // floor(15 * 10 / 15)
  send({attack:true,expectTarget:target,targetLife:1});
  assert.equal(read().bossState[2],first.bossState[2]-17-15);
  send({inventory:{type:'equip',from:0,id:ring.id,version:1}});
  assert.deepEqual(stats(read().progress),[17,7]);
  assert.match(read().notice,/เซตไพลินครบ โจมตี \+2 ป้องกัน \+2/);
});
