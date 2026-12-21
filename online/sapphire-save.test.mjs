import test from 'node:test';
import assert from 'node:assert/strict';
import {createSolo,slotKey} from '../play/solo.js';
import {crabGear} from './public/stats.js';

test('solo derives the sapphire bonus once from saved gear across swaps, removal and reload',()=>{
  const data=new Map(),store={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
  const original=createSolo(store);
  const base=original.sync('',{token:original.token,seq:1}).progress;
  original.close();
  // A pre-set-bonus save contains just the items and their upgrades.
  const save=JSON.parse(store.getItem(slotKey)),bag=save.hero.bag;
  const ring={...crabGear.find(it=>it.slot==='ring'),id:'claw',plus:1};
  const armor={...crabGear.find(it=>it.slot==='armor'),id:'shell',stars:2};
  Object.assign(bag.equipped,{ring,armor});
  const ordinary=bag.slots.find(it=>it?.slot==='ring');
  store.setItem(slotKey,JSON.stringify(save));

  let solo,state,seq=0;
  function check(atk,def,action){
    if(!action){
      solo?.close();
      solo=createSolo(store);
    }
    const inventory=action&&{version:state.bagVersion,...action};
    state=solo.sync('',{token:solo.token,seq:++seq,inventory});
    assert.equal(state.self,save.hero.id);
    assert.deepEqual([state.progress.power-base.power,state.progress.defense-base.defense],[atk,def]);
  }
  const equip=id=>({type:'equip',id,from:state.bag.slots.findIndex(it=>it?.id===id)});
  check(8,9);
  check(ordinary.atk,7,equip(ordinary.id));
  check(ordinary.atk,7);
  check(8,9,equip(ring.id));
  check(6,0,{type:'unequip',slot:'armor',id:armor.id});
  check(6,0);
  check(8,9,equip(armor.id));
  check(8,9);
  solo.close();
  const saved=JSON.parse(store.getItem(slotKey)).hero.bag;
  assert.deepEqual(saved.equipped.ring,ring);
  assert.deepEqual(saved.equipped.armor,armor);
  assert.ok(!saved.slots.some(it=>it?.crabGear));
});
