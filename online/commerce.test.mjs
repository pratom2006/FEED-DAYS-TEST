import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {makeGear} from './gear.mjs';
import {createLoot,emptyBag} from './loot.mjs';
import {fresh} from './progress.mjs';
import {storage} from './stable.mjs';
import {egg} from './pets.mjs';
import {scroll} from './skills.mjs';

function player(){
  const bag=emptyBag();
  bag.slots[0]={...makeGear(0,4),id:'rare',plus:8,stars:3,affixes:[{stat:'atk',value:3},{stat:'def',value:4}]};
  bag.job={id:'job',ready:123};
  return {bag,info:{...fresh(),gold:100},map:'town',bagVersion:0};
}
const deposit={type:'deposit',id:'rare',from:0,version:0};
const withdraw={...deposit,type:'withdraw',version:1};
const buy={type:'buy',sku:'potion',price:10,version:0};
const sell={...deposit,type:'sell',price:42,confirm:true};
const loot=createLoot(()=>{});
function unchanged(p,cmd,l=loot){
  const before=structuredClone(p);
  l.action(p,cmd);
  assert.deepEqual(p,before);
}
test('vault roundtrip persists across restart, isolates characters and preserves special effects',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'fd-bank-')),path=join(dir,'db');
  let db=storage(path);
  t.after(()=>{db.close();rmSync(dir,{recursive:true})});
  await db.auth({login:'user',password:'demo-only'},true);
  for(const slot of [0,1])db.create('user',{slot,name:'Hero'+slot,gender:'ชาย'});
  const p={...db.load('user',0),...player()};
  p.bag.slots[0].special='boss';
  const original=structuredClone(p.bag);
  createLoot(db.save).action(p,deposit);
  db.close();db=storage(path);
  const a={...db.load('user',0),map:'town',bagVersion:0};
  const b={...db.load('user',1),map:'town',bagVersion:0};
  assert.equal(a.bag.slots[0],null);
  assert.deepEqual(a.bag.vault,[original.slots[0]]);
  assert.equal(b.bag.vault,undefined);
  unchanged(b,{...withdraw,version:0});
  const l=createLoot(db.save);
  assert.deepEqual(l.view(a,0).bag.vault[0].total,{atk:20,def:4});
  l.action(a,{...withdraw,version:0});
  assert.deepEqual(db.load('user',0).bag,{...original,vault:[]});
  assert.equal(a.info.gold,100);
});
test('buy and sell once per revision, unique ids and lower resale price',()=>{
  const p=player();
  loot.action(p,buy);
  unchanged(p,buy);
  loot.action(p,{...buy,version:1});
  assert.equal(p.info.gold,80);
  const a=p.bag.slots[1],b=a.stackIds[0];
  assert.equal(a.heal,25);
  assert.notEqual(a.id,b);
  assert.equal(p.bag.slots[2],null);
  const cmd={...sell,id:a.id,from:1,price:3,version:2};
  loot.action(p,cmd);
  unchanged(p,cmd);
  assert.equal(p.info.gold,83);
  assert.equal(p.bag.slots[1].id,b);
  assert.equal(p.bag.slots[1].stackIds,undefined);
  loot.action(p,{...sell,version:3});
  assert.equal(p.info.gold,125);
  assert.equal(p.bag.slots[0],null);
});
test('reject stale selection, incorrect price, insufficient funds and restricted items',()=>{
  const p=player();
  for(const cmd of [{...sell,confirm:false},{...sell,price:1000},{...deposit,id:'wrong'},
    {...buy,sku:'egg'},{...buy,price:0},{...deposit,from:'0'}])unchanged(p,cmd);
  p.info.gold=9;
  unchanged(p,buy);
  for(const item of [egg(.9),scroll(()=>0),{name:'ผลึกน้ำค้าง'}, {...makeGear(1,2),special:'boss'}]){
    p.bag.slots[0]={...item,id:'rare'};
    assert.equal(loot.view(p,0).shop.prices[0],null);
    unchanged(p,{...sell,price:null});
  }
});
test('full bag and full vault reject transfers without losses',()=>{
  const p=player();
  p.bag.vault=Array.from({length:80},(_,i)=>({id:'v'+i,name:'วุ้นสไลม์'}));
  unchanged(p,deposit);
  p.bag.slots.fill({id:'other'},1);
  unchanged(p,buy);
  unchanged(p,{...withdraw,id:'v0',version:0});
});
test('all operations are town-only and roll back on database failure',()=>{
  for(const cmd of [buy,sell,deposit,withdraw]){
    const p=player();
    if(cmd===withdraw)loot.action(p,deposit);
    p.map='field';unchanged(p,cmd);
    p.map='town';
    let writes=0;
    unchanged(p,cmd,createLoot(()=>{writes++;throw Error('disk')}));
    assert.equal(writes,1);
  }
});
test('shop quotes and bought gear match server stats; unchanged snapshots skip shop',()=>{
  const p=player();
  assert.equal(loot.view(p,0,'0').shop,undefined);
  for(const product of loot.view(p,0).shop.stock){
    const hero=player();
    const {sku,price,item}=product;
    loot.action(hero,{...buy,sku,price});
    const {id,...bought}=hero.bag.slots[1];
    assert.ok(id);
    assert.deepEqual(bought,item);
    assert.ok(loot.view(hero,0).shop.prices[1]<price);
  }
});
