import test from 'node:test';
import assert from 'node:assert/strict';
import {createLoot,emptyBag} from './loot.mjs';
import {fresh} from './progress.mjs';
import {rollGear,combat} from './gear.mjs';
import {storage} from './stable.mjs';
import {offers,crystal} from './forge.mjs';

function player(extra={}){
  const bag=emptyBag(),item=rollGear(()=>0);
  bag.slots[0]={...item,id:'a',...extra};
  bag.slots[1]={...item,id:'b'};
  bag.slots[2]={id:'c',name:crystal,tier:2};
  return {bag,map:'town',info:{...fresh(),gold:500},bagVersion:0};
}
const upgrade={type:'forge',id:'a',from:0,version:0,mode:'upgrade'};
const star={...upgrade,mode:'star',material:'b'};
const reroll={...upgrade,mode:'reroll',lock:0};
const loot=(r=0)=>createLoot(()=>{},()=>r);

test('quotes match guaranteed levels, taper and stop at ten',()=>{
  const rates=Array.from({length:11},(_,i)=>offers({plus:i,stars:i}));
  assert.deepEqual(rates.map(x=>x.upgrade?.chance),[100,100,100,100,100,80,65,50,35,20,undefined]);
  assert.deepEqual(rates.map(x=>x.star?.chance),[100,100,100,100,100,100,100,75,50,25,undefined]);
  const p=player({plus:10,stars:10}),before=structuredClone(p);
  for(const cmd of [upgrade,star])loot().action(p,cmd);
  assert.deepEqual(p,before);
});
test('upgrading old gear consumes one crystal and charges once even if replayed',()=>{
  const p=player(),l=loot(.99);
  assert.equal(l.view(p,0).bag.slots[0].offers.upgrade.gold,10);
  assert.equal(p.bag.slots[0].offers,undefined);
  l.action(p,upgrade);l.action(p,upgrade);
  assert.equal(p.info.gold,490);
  assert.equal(p.bag.slots[0].plus,1);
  assert.equal(p.bag.slots[2],null);
  assert.equal(p.bagVersion,1);
});
test('failed +6 destroys main, not the spare',()=>{
  const p=player({plus:5});
  loot(.8).action(p,{...upgrade,chance:100,gold:0});
  assert.equal(p.bag.slots[0],null);
  assert.equal(p.bag.slots[1].id,'b');
  assert.equal(p.bag.slots[2],null);
  assert.equal(p.info.gold,440);
});
test('star consumes selected copy and fee on either outcome, retains main',()=>{
  for(const r of [.74,.75]){
    const p=player({stars:7,plus:4});
    loot(r).action(p,star);
    assert.equal(p.bag.slots[0].stars,r<.75?8:7);
    assert.equal(p.bag.slots[0].plus,4);
    assert.equal(p.bag.slots[1],null);
    assert.equal(p.bag.slots[2].id,'c');
    assert.equal(p.info.gold,380);
  }
});
test('invalid selection, materials, location, balance and save error leave state intact',()=>{
  for(const [cmd,edit] of [
    [upgrade,p=>p.map='field'],[upgrade,p=>p.info.gold=9],[upgrade,p=>p.bag.slots[2]=null],
    [star,p=>p.bag.slots[1].tier++],[star,p=>p.bag.slots[1].name='other'],
    [{...star,material:'a'}],[{...star,id:'b'}],[{...upgrade,version:1}],[reroll]
  ]){
    const p=player();edit?.(p);
    const before=structuredClone(p);
    loot().action(p,cmd);
    assert.deepEqual(p,before);
  }
  const p=player({plus:6}),before=structuredClone(p);
  createLoot(()=>{throw Error()},()=>0).action(p,upgrade);
  assert.deepEqual(p,before);
});
test('+7 unlocks two affixes, reroll preserves special and locked stat, combat uses total',()=>{
  const p=player({plus:6,stars:2,special:'boss'});
  loot().action(p,upgrade);
  const first=p.bag.slots[0];
  assert.equal(first.affixes.length,2);
  loot(.99).action(p,{...reroll,version:1,lock:2});
  assert.equal(p.bagVersion,1);
  loot(.99).action(p,{...reroll,version:1});
  const item=p.bag.slots[0];
  assert.equal(item.special,'boss');
  assert.deepEqual(item.affixes,[first.affixes[0],{stat:'def',value:4}]);
  assert.equal(p.info.gold,370);
  loot().action(p,{type:'equip',version:2,id:'a',from:0});
  assert.equal(combat(p).power,23);
  assert.equal(combat(p).defense,4);
});
test('SQLite reload preserves both deductions and enhanced item',async t=>{
  const db=storage(':memory:');t.after(()=>db.close());
  await db.auth({login:'user',password:'test-only'},true);
  db.create('user',{slot:0,name:'Hero',gender:'ชาย'});
  const p={...db.load('user',0),...player({plus:6})};
  createLoot(db.save,()=>0).action(p,upgrade);
  const saved=db.load('user',0);
  assert.equal(saved.info.gold,430);
  assert.deepEqual(saved.bag,p.bag);
  assert.equal(saved.bag.slots[0].affixes.length,2);
});
