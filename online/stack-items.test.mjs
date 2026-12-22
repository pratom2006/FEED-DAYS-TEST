import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {potion,petPotion,putItem,takeItem,itemUnits,compactStacks,stackLimit} from './commerce.mjs';
import {ordinaryScroll} from './skills.mjs';
import {createLoot,emptyBag} from './loot.mjs';
import {createWorld} from './server.mjs';
import {fresh} from './progress.mjs';
import {storage,demoTeam} from './stable.mjs';
import {possessions,recent} from './ledger.mjs';
import {verifyEconomy} from './verify-economy.mjs';
import {backup,verifySnapshot} from './backup.mjs';
import {stalls} from './stalls.mjs';
import {trading} from './trade.mjs';
import {rewardBatch} from './rewards.mjs';
import {givePetPotion,afterPetHit} from './care.mjs';
import {createSolo,slotKey} from '../play/solo.js';

const bottle=(id,template=potion)=>({...template,id});
const book=(id,key='spark')=>bottle(id,ordinaryScroll(key));
const ids=slot=>itemUnits(slot).map(x=>x.id);
const filler=i=>({id:'f'+i,name:'วัสดุ',tier:1});
function player(id='p'){
 return {id,name:id,map:'town',bag:emptyBag(),bagVersion:0,info:{...fresh(),gold:100,hp:40},team:demoTeam(),lastSeen:Date.now()};
}
function full(p){p.bag.slots=p.bag.slots.map((it,i)=>it??filler(i));return p}
const inventory=(p,type,from=0,extra={})=>({type,from,id:p.bag.slots[from]?.id,version:p.bagVersion,...extra});
test('99 per slot, preserve each ID, separate potions and each ordinary spell; no invalid variants stack',()=>{
 const slots=Array(80).fill(null);
 for(let i=0;i<100;i++)assert.equal(putItem(slots,bottle('p'+i)),Math.floor(i/99));
 assert.equal(stackLimit,99);assert.equal(ids(slots[0]).length,99);
 assert.deepEqual(ids(slots[1]),['p99']);
 assert.equal(putItem(slots,bottle('pet',petPotion)),2);
 assert.equal(putItem(slots,book('s1')),3);assert.equal(putItem(slots,book('s2')),3);
 assert.equal(putItem(slots,book('q','quake')),4);
 assert.equal(putItem(slots,{...potion,id:'rare',locked:true}),5);
 assert.equal(putItem(slots,{name:'ตำราจันทราถล่ม',skill:'lunar',icon:'📜',tier:1,id:'u1'}),6);
 assert.equal(putItem(slots,{name:'ตำราจันทราถล่ม',skill:'lunar',icon:'📜',tier:1,id:'u2'}),7);
 const old=slots[0];assert.equal(takeItem(slots,0).id,'p0');
 assert.equal(slots[0].id,'p1');assert.equal(ids(old).length,99);
 assert.throws(()=>itemUnits({...potion,id:'x',stackIds:['x']}));
 assert.throws(()=>putItem(slots,old));
});
test('full bags accept compatible purchases and ground loot, fail for incompatible overflow and preserve contents on failed save',()=>{
 const p=full(player());p.bag.slots[0]=bottle('p0');
 let fail=false;
 const l=createLoot(()=>{if(fail)throw Error('disk')});
 l.action(p,inventory(p,'buy',0,{sku:'potion',price:10}));
 assert.equal(ids(p.bag.slots[0]).length,2);assert.equal(p.info.gold,90);
 const before=structuredClone(p);
 l.action(p,inventory(p,'buy',0,{sku:'petPotion',price:8}));assert.deepEqual(p,before);
 fail=true;l.action(p,inventory(p,'buy',0,{sku:'potion',price:10}));assert.deepEqual(p,before);
 p.map='field';p.x=500;p.y=300;
 l.place(p,p,0,book('overflow'));l.place(p,p,0,bottle('p1'));
 l.action(p,{type:'take'},1);assert.equal(ids(p.bag.slots[0]).length,2);
 assert.equal(l.view(p,1).drops.length,2);
 fail=false;l.action(p,{type:'take'},2);assert.equal(ids(p.bag.slots[0]).length,3);
 assert.equal(l.view(p,2).drops.length,1);
 assert.equal(l.view(p,2).drops[0].id,'overflow');
});
test('consume one potion or scroll at a time, stale revisions cannot use twice, learn then train +5 XP',()=>{
 const p=player();putItem(p.bag.slots,bottle('p1'));putItem(p.bag.slots,bottle('p2'));
 putItem(p.bag.slots,book('s1'));putItem(p.bag.slots,book('s2'));
 const l=createLoot(()=>{});const cmd=inventory(p,'use',0);
 l.action(p,cmd);l.action(p,cmd);
 assert.equal(p.info.hp,65);assert.deepEqual(ids(p.bag.slots[0]),['p2']);
 l.action(p,inventory(p,'use',0));assert.equal(p.info.hp,90);assert.equal(p.bag.slots[0],null);
 l.action(p,inventory(p,'use',1));assert.equal(p.info.book.known.spark.level,1);
 assert.deepEqual(ids(p.bag.slots[1]),['s2']);l.action(p,inventory(p,'use',1));
 assert.equal(p.info.book.known.spark.xp,5);assert.equal(p.bag.slots[1],null);
});
test('full vault permits a matching bottle and book; deposit, withdraw and NPC sale each move one',()=>{
 const p=full(player());
 p.bag.slots[0]=bottle('p0');putItem(p.bag.slots,bottle('p1'));
 p.bag.slots[1]=book('s0');putItem(p.bag.slots,book('s1'));
 p.bag.vault=Array.from({length:80},(_,i)=>({id:'v'+i,name:'วัสดุ',tier:1}));
 p.bag.vault[0]=bottle('v0');p.bag.vault[1]=book('v1');
 const l=createLoot(()=>{});
 l.action(p,inventory(p,'deposit',0));l.action(p,inventory(p,'deposit',1));
 assert.deepEqual(ids(p.bag.vault[0]),['v0','p0']);assert.deepEqual(ids(p.bag.vault[1]),['v1','s0']);
 l.action(p,{type:'withdraw',from:0,id:'v0',version:p.bagVersion});
 l.action(p,{type:'withdraw',from:1,id:'v1',version:p.bagVersion});
 assert.deepEqual(ids(p.bag.slots[0]),['p1','v0']);assert.deepEqual(ids(p.bag.slots[1]),['s1','v1']);
 assert.equal(p.bag.slots.filter(Boolean).length,80);assert.equal(p.bag.vault.length,80);
 l.action(p,inventory(p,'sell',0,{price:3,confirm:true}));assert.deepEqual(ids(p.bag.slots[0]),['v0']);assert.equal(p.info.gold,103);
});
test('pet manual and automatic medicine each consumes one bottle, not the stack',()=>{
 const p=player();p.team[0].hp=2;p.active=p.team[0];
 putItem(p.bag.slots,bottle('pet1',petPotion));putItem(p.bag.slots,bottle('pet2',petPotion));
 givePetPotion(p,inventory(p,'petPotion',0,{petId:p.active.id}),1000,()=>{});
 assert.equal(p.active.hp,22);assert.deepEqual(ids(p.bag.slots[0]),['pet2']);
 const old=structuredClone(p.bag);p.active.hp=1;p.active.autoPotion=90;p.map='field';
 const action={};const bag=afterPetHit(p,6001,{hero:{active:{hp:25}}},action,p.bag);
 assert.equal(action.petHeal,20);assert.equal(bag.slots[0],null);assert.deepEqual(p.bag,old);
});
test('a party recipient with a full bag stores an allocated matching bottle',()=>{
 const a=full(player('a')),b=full(player('b'));a.bag.slots[0]=bottle('a0');b.bag.slots[0]=bottle('b0');
 for(const p of [a,b])p.s={rewards:[]};
 const batch=rewardBatch({ids:['a','b'],turns:{}},{rollDrops:()=>[bottle('drop')]},()=>0);
 batch.add(a,{boss:false,id:1},[a,b],{xp:2,gold:2});
 const grant=batch.grants.get(a);assert.deepEqual(ids(grant.bag.slots[0]),['a0','drop']);assert.equal(grant.drops[0].ground,false);
 assert.deepEqual(ids(a.bag.slots[0]),['a0']);
});
test('compaction retains every legacy ID and does not merge unrelated gear; SQLite and market restore audit',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'fd-stack-')),path=join(dir,'db');let db=storage(path);
 t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true})});
 await db.auth({login:'stacktest',password:'test-only'},true);
 for(let slot=0;slot<2;slot++){
  db.create('stacktest',{slot,name:'Hero'+slot,gender:'ชาย'});
  const hero=db.load('stacktest',slot);hero.info.gold=100;
  hero.bag.slots[0]=bottle('p'+slot+'a');hero.bag.slots[3]=bottle('p'+slot+'b');
  hero.bag.slots[4]=book('s'+slot+'a');hero.bag.slots[5]=book('s'+slot+'b');
  hero.bag.vault=[book('v'+slot+'a'),book('v'+slot+'b')];
  if(slot===1)full(hero); // unique filler IDs only in this character
  db.save(hero);
 }
 const pre=verifyEconomy(path);const original=db.load('stacktest',0);
 const compacted=compactStacks(original.bag);
 assert.deepEqual([...possessions(original.bag,original.team).keys()].sort(),[...possessions(compacted,original.team).keys()].sort());
 let world=createWorld(db.save,Math.random,db.savePair,db.exchange),seq=0;
 const enter=slot=>{const h=db.load('stacktest',slot);return world.join(h.name,h,'town')};
 let a=enter(0),b=enter(1);
 const read=p=>world.state(p.token,Date.now(),undefined,undefined,new URLSearchParams('exchange='));
 const act=(p,cmd)=>world.input(p.token,{seq:++seq,stall:{channel:'exchange',version:read(p).bagVersion,...cmd}});
 assert.deepEqual(ids(read(a).bag.slots[0]),['p0a','p0b']);
 assert.equal(read(a).bag.slots[3],null);assert.deepEqual(ids(read(a).bag.vault[0]),['v0a','v0b']);
 assert.equal(verifyEconomy(path).items,pre.items);
 const grouped=recent(path,a.id).economy.find(r=>r.action==='stackItems');
 assert.ok(grouped.changes.every(c=>c.from&&c.to));
 act(a,{type:'list',from:0,itemId:'p0a',price:7});assert.deepEqual(ids(read(a).bag.slots[0]),['p0b']);
 const row=read(b).exchange.offers[0];assert.equal(row.item.id,'p0a');assert.equal(row.item.stackIds,undefined);
 act(b,{type:'buy',id:row.id,price:7});act(b,{type:'buy',id:row.id,price:7});
 assert.deepEqual(ids(read(b).bag.slots[0]),['p1a','p1b','p0a']);
 assert.equal(read(b).progress.gold,93);
 const snap=backup(path,join(dir,'copies'));assert.equal(verifySnapshot(snap.target).items,pre.items);
 db.close();db=storage(path);world=createWorld(db.save,Math.random,db.savePair,db.exchange);
 a=enter(0);b=enter(1);assert.deepEqual(ids(read(b).bag.slots[0]),['p1a','p1b','p0a']);
 act(a,{type:'claim',id:row.id,price:7});act(a,{type:'claim',id:row.id,price:7});
 assert.equal(read(a).progress.gold,107);assert.equal(verifyEconomy(path).items,pre.items);
});
test('a failed legacy normalization leaves original single-slot objects and keeps a retry safe',()=>{
 const hero=player();hero.bag.slots[0]=book('a');hero.bag.slots[1]=book('b');
 let fail=true;const world=createWorld(()=>{if(fail)throw Error('disk')});
 let p=world.join(hero.name,hero,'town');assert.equal(world.state(p.token).bag.slots[1].id,'b');
 fail=false;p=world.join(hero.name,hero,'town');assert.deepEqual(ids(world.state(p.token).bag.slots[0]),['a','b']);
});
test('stall listing and transfer move one unit and full recipient accepts a matching stack',()=>{
 const a=player('a'),b=full(player('b'));putItem(a.bag.slots,bottle('one'));putItem(a.bag.slots,bottle('two'));b.bag.slots[0]=bottle('existing');
 const now=Date.now(),market=stalls(()=>{},()=>{});
 market.action(a,{type:'list',from:0,itemId:'one',price:7,version:0},now);
 const row=market.view(a,now).stores[0].items[0];assert.equal(row.item.stackIds,undefined);
 market.action(b,{type:'buy',seller:'a',key:row.key,price:7,version:0},now);
 assert.deepEqual(ids(a.bag.slots[0]),['two']);assert.deepEqual(ids(b.bag.slots[0]),['existing','one']);assert.equal(a.info.gold,107);
});
test('direct trade offers one unit, preserves other units and works without empty slot',()=>{
 const a=player('a'),b=full(player('b'));putItem(a.bag.slots,bottle('one'));putItem(a.bag.slots,bottle('two'));b.bag.slots[0]=bottle('existing');
 const now=Date.now(),trades=trading(new Map([['a',a],['b',b]]),()=>{},()=>{});
 trades.action(a,{type:'invite',peer:'b'},now);let t=trades.view(a,now);
 const act=(p,type,extra={})=>trades.action(p,{id:t.id,revision:t.revision,type,...extra},now);
 act(b,'accept');t=trades.view(a,now);act(a,'toggle',{from:0,itemId:'one',version:0});t=trades.view(a,now);
 assert.equal(t.mine.items[0].item.stackIds,undefined);
 act(a,'confirm');act(b,'confirm');
 assert.deepEqual(ids(a.bag.slots[0]),['two']);assert.deepEqual(ids(b.bag.slots[0]),['existing','one']);
});

test('solo uses shared stacking, persists individual IDs after reload and preserves a corrupt save unchanged',()=>{
 const map=new Map(),store={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
 const initial=createSolo(store);initial.close();
 const old=JSON.parse(map.get(slotKey));
 old.hero.bag.slots[40]=book('solo-s1','frost');old.hero.bag.slots[41]=book('solo-s2','frost');
 old.hero.bag.slots[42]=bottle('solo-p1');old.hero.bag.slots[43]=bottle('solo-p2');
 map.set(slotKey,JSON.stringify(old));
 let s=createSolo(store),seq=0;
 const sync=(inventory)=>s.sync('',{token:s.token,seq:++seq,inventory});
 let state=sync();
 assert.deepEqual(ids(state.bag.slots[40]),['solo-s1','solo-s2']);assert.equal(state.bag.slots[41],null);
 state=sync({type:'use',from:40,id:'solo-s1',version:state.bagVersion});
 assert.deepEqual(ids(state.bag.slots[40]),['solo-s2']);
 s.close();assert.equal(JSON.parse(map.get(slotKey)).schema,2);s=createSolo(store);state=sync();
 assert.deepEqual(ids(state.bag.slots[40]),['solo-s2']);assert.deepEqual(ids(state.bag.slots[42]),['solo-p1','solo-p2']);
 s.close();
 const corrupt=JSON.parse(map.get(slotKey));corrupt.hero.bag.slots[42].stackIds=['solo-p1'];
 const raw=JSON.stringify(corrupt);map.set(slotKey,raw);
 const invalid=createSolo(store);assert.equal(invalid.label,'เซฟชั่วคราว');invalid.close();assert.equal(map.get(slotKey),raw);
});
