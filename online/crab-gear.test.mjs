import test from 'node:test';
import assert from 'node:assert/strict';
import {createSolo,slotKey} from '../play/solo.js';
import {crystal} from './forge.mjs';
import {createLoot} from './loot.mjs';
import {catalog} from './gear.mjs';

test('only the cove king rolls extra gear, independently of the 40% egg table',()=>{
  const king={map:'cove',boss:true,kind:3};
  const rolls=[];
  const loot=createLoot(()=>{},()=>{assert.ok(rolls.length);return rolls.shift()});
  // Sweep both axes, including the exact 10%, 20% and 40% cutoffs.
  const counts={ring:0,armor:0,egg:0,both:0,none:0};
  for(let egg=0;egg<10;egg++)for(let gear=0;gear<100;gear++){
    rolls.push(egg/10);
    if(egg<4)rolls.push(.5);
    rolls.push(gear/100);
    const items=loot.rollDrops(king);
    assert.equal(rolls.length,0);
    assert.equal(items.filter(it=>it.egg).length,Number(egg<4));
    const slots=items.filter(it=>it.crabGear).map(it=>it.slot);
    assert.deepEqual(slots,gear<10?['ring']:gear<20?['armor']:[]);
    assert.equal(new Set(items.map(it=>it.id)).size,items.length);
    if(slots.length)counts[slots[0]]++;
    if(items.some(it=>it.egg))counts.egg++;
    if(items.length===2)counts.both++;
    if(!items.length)counts.none++;
  }
  assert.deepEqual(counts,{ring:100,armor:100,egg:400,both:80,none:480});
  for(const m of [{...king,map:'meadow'},{boss:true},{...king,kind:0},{...king,boss:false},{map:'cove',kind:2}]){
    rolls.push(0,0);
    const items=loot.rollDrops(m);
    assert.equal(items.length,1);
    assert.ok(!items[0].crabGear);
    assert.equal(rolls.length,0);
  }
  assert.ok(!catalog.some(([,name])=>name==='แหวนก้ามไพลิน'||name==='เกราะกระดองไพลิน'));
});

for(const [roll,slot,name,stat] of [
  [0,'ring','แหวนก้ามไพลิน','power'],
  [.15,'armor','เกราะกระดองไพลิน','defense']
]){
  test('solo picks up, equips, upgrades and reloads the sapphire crab '+slot,t=>{
    const data=new Map(),store={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
    createSolo(store).close();
    const save=JSON.parse(store.getItem(slotKey));
    save.hero.info.stats.STR=1000; // End the fight with one attack.
    const bag=save.hero.bag;
    bag.auto=false;
    bag.slots[bag.slots.indexOf(null)]={id:'material',name:crystal,tier:2,icon:'💎'};
    store.setItem(slotKey,JSON.stringify(save));

    // createSolo captures the RNG when constructing the local world.
    const rng=t.mock.method(Math,'random',()=>roll);
    const solo=createSolo(store);
    rng.mock.restore();
    let seq=0,now=Date.now();
    const sync=cmd=>solo.sync('',{token:solo.token,seq:++seq,...cmd},now);
    const {bossState:[x,y]}=sync({travel:'cove'});
    const destination={id:1,map:'cove',x,y};
    let state=sync({destination});
    for(let i=0;i<60&&state.walking!==null;i++){
      for(let j=0;j<5;j++)solo.tick(now+=50);
      state=sync({destination});
    }
    const [target]=state.herd.find(row=>row[1]===3);
    const won=sync({attack:true,target,targetLife:1});
    assert.equal(won.bossState[2],0);
    assert.equal(won.drops.length,2);
    const {id,crabSlot}=won.drops.find(d=>d.name===name);
    assert.equal(crabSlot,slot);
    assert.ok(won.notice.includes(name));
    const picked=sync({inventory:{type:'take'}});
    assert.deepEqual(picked.drops,[]);
    assert.ok(picked.notice.includes(name));
    assert.equal(picked.bag.slots.filter(it=>it?.egg).length,1);
    assert.equal(picked.bag.slots.filter(it=>it?.crabGear).length,1);
    const from=picked.bag.slots.findIndex(it=>it?.id===id);
    const item=picked.bag.slots[from];
    assert.deepEqual([item.name,item.slot,item.tier,item.crabGear],[name,slot,4,true]);

    const use=(s,type,extra)=>sync({inventory:{version:s.bagVersion,id,type,...extra}});
    const equipped=use(picked,'equip',{from});
    assert.equal(equipped.progress[stat],picked.progress[stat]+5);
    const town=sync({travel:'town'});
    const removed=use(town,'unequip',{slot});
    assert.equal(removed.progress[stat],picked.progress[stat]);
    const index=removed.bag.slots.findIndex(it=>it?.id===id);
    const forged=use(removed,'forge',{from:index,mode:'upgrade'});
    assert.ok(!forged.bag.slots.some(it=>it?.id==='material'));
    const upgraded=use(forged,'equip',{from:index});
    assert.equal(upgraded.progress[stat],picked.progress[stat]+6);
    solo.close();

    const resumed=createSolo(store);
    const loaded=resumed.sync('',{token:resumed.token,seq:1},now);
    const gear=loaded.bag.equipped[slot];
    assert.deepEqual([gear.id,gear.name,gear.plus,gear.crabGear],[id,name,1,true]);
    assert.equal(loaded.progress[stat],upgraded.progress[stat]);
    assert.ok(!loaded.bag.slots.some(it=>it?.id===id));
    resumed.close();
  });
}
