import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld} from './server.mjs';
import {storage} from './stable.mjs';
import {emptyBag} from './loot.mjs';
import {fresh} from './progress.mjs';
import {makeGear} from './gear.mjs';

function hero(id){
 const bag=emptyBag();
 bag.slots[0]={...makeGear(0,4),id,plus:7,stars:3,affixes:[{stat:'atk',value:1},{stat:'def',value:3}]};
 return {id,bag,info:{...fresh(),gold:100}};
}
function setup(a=hero('a'),b=hero('b'),savePair=()=>{}){
 const w=createWorld(()=>{},Math.random,savePair);
 const A=w.join('A',a,'town').token,B=w.join('B',b,'town').token;
 const now=Date.now();
 let seq=0;
 const state=p=>w.state(p,now);
 const input=(p,data)=>w.input(p,{seq:seq++,...data},now);
 const send=(p,type,extra={})=>{
   const t=state(p).trade;
   input(p,{trade:{id:t?.id,revision:t?.revision,type,...extra}});
 };
 send(A,'invite',{peer:b.id});
 assert.equal(state(B).trade.phase,'incoming');
 send(A,'accept');
 assert.equal(state(A).trade.phase,'waiting');
 send(B,'accept');
 const item=p=>send(p,'toggle',{from:0,itemId:state(p).bag.slots[0].id,version:0});
 return {A,B,w,now,input,state,send,item};
}
test('both confirm a mixed trade, persisted once with original stats and Gold conserved',async t=>{
 const db=storage(':memory:');t.after(()=>db.close());
 await db.auth({login:'test',password:'demo-only'},true);
 const [a,b]=[0,1].map(slot=>{
   db.create('test',{slot,name:'Hero'+slot,gender:'ชาย'});
   const h=db.load('test',slot);
   Object.assign(h,hero(h.id));db.save(h);return h;
 });
 const {A,B,send,state,item,input}=setup(a,b,db.savePair);
 item(A);item(B);send(A,'gold',{gold:40});send(B,'gold',{gold:10});
 send(A,'confirm');send(A,'confirm');
 assert.equal(state(A).progress.gold,100);
 assert.equal(state(B).trade.theirs.ready,true);
 const {id,revision}=state(B).trade;
 send(B,'confirm');input(B,{trade:{type:'confirm',id,revision}});
 assert.equal(state(A).trade,null);
 assert.equal(state(A).bagVersion,1);
 assert.equal(state(B).bagVersion,1);
 assert.equal(db.load('test',0).info.gold,70);
 assert.equal(db.load('test',1).info.gold,130);
 assert.deepEqual(db.load('test',1).bag.slots[0],a.bag.slots[0]);
 assert.deepEqual(db.load('test',0).bag.slots[0],b.bag.slots[0]);
});
test('offer edits clear confirmations and reject old confirmations or invalid amounts',()=>{
 const {A,B,send,state,item}=setup();
 item(A);send(B,'confirm');
 const old=state(B).trade.revision;
 send(A,'gold',{gold:15});
 assert.equal(state(B).trade.mine.ready,false);
 send(B,'confirm',{revision:old});
 for(const gold of [-1,101,1.2,'5'])send(A,'gold',{gold});
 assert.equal(state(A).trade.mine.gold,15);
 send(A,'confirm');item(B);
 assert.equal(state(A).trade.mine.ready,false);
 assert.equal(state(B).trade.mine.ready,false);
 send(B,'cancel');
 assert.equal(state(A).trade,null);
 assert.equal(state(B).progress.gold,100);
});
test('full inventory blocks incoming item but allows swaps using vacated slots',()=>{
 const b=hero('b');b.bag.slots.fill({name:'x',id:'x'},1);
 for(const swap of [false,true]){
   const {A,B,send,state,item}=setup(hero('a'),b);
   item(A);if(swap)item(B);
   send(B,'gold',{gold:100});send(A,'confirm');send(B,'confirm');
   assert.equal(state(A).progress.gold,swap?200:100);
   assert.equal(state(B).bag.slots[0].id,swap?'a':'b');
 }
});
test('travel, inventory change, leave, rejoin, idle and timeout end the trade safely',()=>{
 for(const stop of [
   x=>x.input(x.A,{travel:'field'}),
   x=>x.input(x.A,{inventory:{type:'sort',version:0}}),
   x=>x.w.leave(x.A),
   x=>x.w.join('A',hero('a'),'town'),
   x=>x.w.tick(x.now+15001),
   x=>x.w.tick(x.now+120001)
 ]){
   const x=setup();
   x.item(x.A);x.send(x.A,'confirm');stop(x);
   assert.equal(x.state(x.B).trade,null);
   assert.equal(x.state(x.B).bag.slots[0].id,'b');
   assert.equal(x.state(x.B).progress.gold,100);
 }
});
test('failed second SQLite write rolls back first and neither live player changes',async t=>{
 const db=storage(':memory:');t.after(()=>db.close());
 await db.auth({login:'test',password:'demo-only'},true);
 db.create('test',{slot:0,name:'Hero',gender:'ชาย'});
 const a=db.load('test',0);Object.assign(a,hero(a.id));db.save(a);
 const {A,B,state,send,item}=setup(a,hero('missing'),db.savePair);
 item(A);send(B,'gold',{gold:20});send(A,'confirm');send(B,'confirm');
 assert.match(state(A).notice,/บันทึกไม่ได้/);
 assert.equal(state(B).progress.gold,100);
 assert.equal(state(A).bagVersion,0);
 assert.deepEqual(db.load('test',0).bag,a.bag);
 assert.equal(db.load('test',0).info.gold,100);
});
test('outsiders cannot join or alter a trade and unoffered inventory is private',()=>{
 const {A,B,state,send,w}=setup();
 const C=w.join('C',hero('c'),'town').token;
 const {id,revision}=state(A).trade;
 send(C,'gold',{id,revision,gold:10});
 send(C,'invite',{peer:'a'});
 assert.equal(state(C).trade,null);
 assert.equal(state(A).trade.mine.gold,0);
 assert.deepEqual(state(B).trade.theirs.items,[]);
 send(A,'toggle',{from:0,itemId:'b',version:0});
 assert.equal(state(A).trade.mine.items.length,0);
});
test('pending invitation expires, ignored old id cannot confirm a new trade',()=>{
 const w=createWorld(),now=Date.now();
 const a=w.join('a',hero('a'),'town'),b=w.join('b',hero('b'),'town');
 const invite={type:'invite',peer:b.id};
 w.input(a.token,{seq:1,trade:invite},now);
 const old=w.state(b.token,now).trade;
 for(const dt of [10000,20000,30000]){
   for(const x of [a,b])w.state(x.token,now+dt);
 }
 assert.equal(w.state(b.token,now+30000).trade,null);
 w.input(a.token,{seq:2,trade:invite},now+30001);
 w.input(b.token,{seq:1,trade:{type:'accept',id:old.id,revision:0}},now+30002);
 assert.equal(w.state(b.token,now+30002).trade.phase,'incoming');
});
test('offer excludes eggs, scrolls and pet equipment, item count limit enforced',()=>{
 const a=hero('a');
 for(let i=1;i<=8;i++)a.bag.slots[i]={id:String(i),name:'ผลึกน้ำค้าง'};
 for(const [i,key] of ['egg','skill','petSlot'].entries())a.bag.slots[9+i]={id:String(9+i),[key]:'yes'};
 const {A,state,send}=setup(a);
 for(let i=11;i>0;i--)send(A,'toggle',{from:i,itemId:String(i),version:0});
 assert.equal(state(A).trade.mine.items.length,8);
 assert.ok(state(A).trade.mine.items.every(x=>x.from<=8));
 send(A,'toggle',{from:0,itemId:'a',version:0});
 assert.equal(state(A).trade.mine.items.length,8);
});
