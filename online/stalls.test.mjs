import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld} from './server.mjs';
import {makeGear} from './gear.mjs';
import {fresh} from './progress.mjs';
import {emptyBag} from './loot.mjs';

function setup(savePair=()=>{},full=false){
 const w=createWorld(()=>{},()=>0,savePair),now=Date.now();
 const gear={...makeGear(0,4),id:'sword',stars:5,plus:7,special:'boss',affixes:[{stat:'atk',value:2},{stat:'def',value:3}]};
 function enter(id){
   const bag=emptyBag();
   if(id==='a'){
     bag.slots[0]=gear;
     bag.slots[1]={name:'ผลึกน้ำค้าง',id:'listed'};
     bag.slots[2]={name:'ผลึกน้ำค้าง',id:'free'};
     bag.slots[3]={name:'ไข่',egg:'pet',id:'egg'};
   }else if(full)bag.slots.fill({name:'x',id:'x'});
   return w.join(id,{id,bag,info:{...fresh(),gold:100}},'town').token;
 }
 const a=enter('a'),b=enter('b'),c=enter('c');
 let seq=0;
 const state=t=>w.state(t,now);
 const input=(t,cmd)=>w.input(t,{seq:seq++,...cmd},now);
 const act=(t,stall)=>input(t,{stall:{version:0,...stall}});
 const list=(price=45)=>act(a,{type:'list',from:0,itemId:gear.id,price});
 const key=()=>state(b).market.stores[0].items[0].key;
 const purchase=()=>({type:'buy',seller:'a',key:key(),price:45});
 return {w,a,b,c,state,input,act,list,key,purchase,gear,now};
}
test('one listing sells once, even with competing buyers and retries',()=>{
 let writes=0;
 const {a,b,c,state,act,list,purchase,gear}=setup(()=>writes++);
 list();const buy=purchase();
 act(b,buy);act(c,buy);act(b,buy);
 assert.equal(writes,1);
 assert.equal(state(a).progress.gold,145);
 assert.equal(state(b).progress.gold,55);
 assert.equal(state(c).progress.gold,100);
 assert.equal(state(c).bag.slots[0],null);
 assert.equal(state(a).bag.slots[0],null);
 assert.equal(state(b).bag.slots[0].special,gear.special);
 assert.deepEqual(state(b).bag.slots[0].affixes,gear.affixes);
 assert.equal(state(b).bag.receipts[0].delta,-45);
 assert.equal(state(a).bag.receipts[0].key,buy.key);
 assert.equal(state(c).bag.receipts,undefined);
 assert.equal(state(a).market.stores.length,0);
});
test('withdraw and relist invalidates earlier quote; reject bad prices, self purchase and non-owner removal',()=>{
 const {a,b,act,state,list,purchase,key}=setup();
 for(const price of [-1,0,1.1,'5',Number.MAX_SAFE_INTEGER+1])list(price);
 act(a,{type:'list',from:3,itemId:'egg',price:1});
 assert.equal(state(b).market.stores.length,0);
 list();list();const buy=purchase();
 act(b,{type:'remove',key:buy.key});
 act(a,buy);act(b,{...buy,price:1});
 assert.equal(state(a).market.stores[0].items.length,1);
 act(a,{type:'remove',key:buy.key});list(105);
 assert.notEqual(key(),buy.key);
 act(b,buy);act(b,{...purchase(),price:105});
 assert.equal(state(a).progress.gold,100);
 assert.equal(state(b).bagVersion,0);
});
test('sale rollback and full bag leave stock and both balances intact',()=>{
 for(const full of [true,false]){
   const {a,b,act,list,purchase,state}=setup(()=>{throw Error('disk')},full);
   list();act(b,purchase());
   assert.match(state(b).notice,full?/เต็ม/:/บันทึก/);
   for(const p of [a,b]){
     assert.equal(state(p).bagVersion,0);
     assert.equal(state(p).progress.gold,100);
     assert.equal(state(p).bag.receipts,undefined);
   }
   assert.equal(state(b).market.stores.length,1);
 }
});
test('listed goods cannot be moved out of inventory or traded; forging skips reserved crystals',()=>{
 const {a,b,state,input,list,act}=setup();
 list();
 for(const type of ['equip','deposit','forge'])input(a,{inventory:{type,mode:'upgrade',from:0,id:'sword',version:0}});
 input(b,{trade:{type:'invite',peer:'a'}});
 assert.equal(state(a).trade,null);
 assert.equal(state(a).bagVersion,0);
 act(a,{type:'close'});
 act(a,{type:'list',itemId:'listed',from:1,price:25});
 input(a,{inventory:{type:'forge',mode:'upgrade',from:0,id:'sword',version:0}});
 assert.equal(state(a).bag.slots[0].plus,8);
 assert.equal(state(a).bag.slots[1].id,'listed');
 assert.equal(state(a).bag.slots[2],null);
});
test('leave, travel and disconnect invalidate listings, unchanged snapshots omit shop data',()=>{
 for(const mode of ['leave','travel','timeout']){
   const {a,b,list,state,w,input,now}=setup();
   list();
   const version=state(a).market.revision;
   assert.equal(w.state(b,now,'0',String(version)).market,undefined);
   if(mode==='leave')w.leave(a);
   if(mode==='travel')input(a,{travel:'field'});
   if(mode==='timeout')w.tick(now+15001);
   assert.equal(w.state(b,now+15002).market.stores.length,0);
   if(mode!=='leave')assert.equal(state(a).bag.slots[0].id,'sword');
 }
});
