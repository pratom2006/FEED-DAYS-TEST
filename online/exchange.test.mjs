import {recent} from './ledger.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {storage} from './stable.mjs';
import {createWorld} from './server.mjs';
import {makeGear} from './gear.mjs';

const gear={...makeGear(0,4),id:'unique',plus:8,stars:3,special:'boss',affixes:[{stat:'atk',value:4},{stat:'def',value:3}]};
async function setup(t){
 const dir=mkdtempSync(join(tmpdir(),'fd-ex-')),path=join(dir,'data');
 let db=storage(path),w,seq=0;
 t.after(()=>{db.close();rmSync(dir,{recursive:true})});
 await db.auth({login:'test',password:'demo-only'},true);
 for(let slot=0;slot<4;slot++){
   db.create('test',{slot,name:'Hero'+slot,gender:'ชาย'});
   const p=db.load('test',slot);
   p.info.gold=100;
   p.bag.slots[0]=slot===0?gear:{...makeGear(1,2),id:'staff'+slot};
   for(let i=1;i<14;i++)p.bag.slots[i]={...makeGear(0,1),id:slot+'-'+i};
   db.save(p);
 }
 function restart(){db.close();db=storage(path);w=createWorld(db.save,Math.random,db.savePair,db.exchange)}
 restart();
 function enter(slot){
   const hero=db.load('test',slot),{token}=w.join(hero.name,hero,'town');
   const read=(params={})=>w.state(token,Date.now(),undefined,undefined,new URLSearchParams({exchange:'',...params}));
   const send=data=>w.input(token,{seq:seq++,...data});
   const act=cmd=>send({stall:{channel:'exchange',version:read().bagVersion,...cmd}});
   const list=(price=40,from=0)=>act({type:'list',from,price,itemId:read().bag.slots[from]?.id});
   return {read,act,list,send};
 }
 return {enter,restart,path};
}
test('offline seller across restarts, competing buyers, resale and exactly one payout',async t=>{
 const {enter,restart,path}=await setup(t);
 const a=enter(0);a.list();
 assert.equal(a.read().bag.slots[0],null);
 restart();
 const b=enter(1),c=enter(2);
 const {id,price}=b.read().exchange.offers[0];
 const buy={type:'buy',id,price};
 b.act(buy);c.act(buy);b.act(buy);
 assert.equal(b.read().progress.gold,60);
 assert.equal(c.read().progress.gold,100);
 assert.equal(c.read().bag.slots[14],null);
 assert.equal(c.read().exchange.offers.length,0);
 b.act({...buy,type:'claim'});
 assert.equal(b.read().progress.gold,60);
 b.list(75,14);
 assert.equal(c.read().exchange.offers.length,1);
 restart();
 const seller=enter(0);
 assert.equal(seller.read().exchange.mine[0].sold,true);
 seller.act({type:'cancel',id,price});
 seller.act({type:'claim',id,price});seller.act({type:'claim',id,price});
 restart();
 assert.equal(enter(0).read().progress.gold,140);
 const next=enter(1),row=next.read().exchange.mine[0];
 next.act({type:'cancel',id:row.id,price:row.price});
 const {offers,total,...rest}=next.read().bag.slots[14];
 assert.deepEqual(rest,gear);
 assert.equal(next.read().exchange.mine.length,0);
 const records=recent(path).economy.filter(x=>x.listing===id).reverse();
 assert.deepEqual(records.map(x=>x.action),['exchange.list','exchange.buy','exchange.claim']);
 assert.deepEqual(records.map(x=>x.balance-x.prior),[0,-40,40]);
 assert.equal(records[0].hero,records[2].hero);
 assert.notEqual(records[0].hero,records[1].hero);
});
test('filter by name and tier, sort ascending, paginate, limit and skip unchanged queries',async t=>{
 const {enter}=await setup(t);
 const a=enter(0),b=enter(1),c=enter(2);
 for(let i=0;i<13;i++){a.list(50-i,i);b.list(20-i,i)}
 assert.equal(a.read().exchange.mine.length,12);
 assert.ok(a.read().bag.slots[12]);
 const page=c.read().exchange;
 assert.equal(page.offers.length,20);assert.equal(page.more,true);
 assert.equal(c.read({page:1}).exchange.offers.length,4);
 assert.equal(c.read({exchange:page.tag}).exchange,undefined);
 const prices=page.offers.map(x=>x.price);
 assert.deepEqual(prices,[...prices].sort((a,b)=>a-b));
 assert.equal(c.read({q:'ดาบ',tier:4}).exchange.offers[0].item.id,'unique');
 assert.equal(c.read({q:'ดาบ',tier:2}).exchange.offers.length,0);
 assert.equal(c.read({q:'%'}).exchange.offers.length,0);
});
test('reject tampered prices, stale versions, double listing, unavailable funds and non-owners',async t=>{
 const {enter}=await setup(t);
 const a=enter(0),b=enter(1);
 for(const price of [0,1.5,-3,'5',Number.MAX_SAFE_INTEGER+1])a.list(price);
 a.send({stall:{type:'list',from:0,itemId:gear.id,version:0,price:2}});
 a.list();assert.equal(a.read().exchange.mine.length,0);
 a.send({stall:{type:'close'}});
 a.list(110);
 const {id,price}=b.read().exchange.offers[0];
 a.act({type:'buy',id,price});
 b.act({type:'cancel',id,price});b.act({type:'buy',id,price:1});b.act({type:'buy',id,price});
 assert.equal(b.read().progress.gold,100);
 assert.equal(a.read().exchange.mine.length,1);
 a.act({type:'cancel',id,price,version:0});
 assert.equal(a.read().bag.slots[0],null);
 a.send({travel:'field'});a.act({type:'cancel',id,price});
 assert.equal(a.read().exchange,undefined);assert.equal(a.read().bag.slots[0],null);
});
test('database failure after changing listing rolls back buyer, seller and escrow',async t=>{
 const {enter,path}=await setup(t);
 const a=enter(0),b=enter(1);
 a.list();
 const {id,price}=b.read().exchange.offers[0];
 const db=new DatabaseSync(path);
 db.exec("CREATE TRIGGER fail BEFORE UPDATE ON heroes BEGIN SELECT RAISE(ABORT,'disk'); END");
 b.act({type:'buy',id,price});
 assert.match(b.read().notice,/บันทึกไม่ได้/);
 assert.equal(b.read().progress.gold,100);
 assert.equal(a.read().exchange.mine[0].sold,false);
 db.exec('DROP TRIGGER fail');db.close();
 b.act({type:'buy',id,price});
 assert.equal(b.read().progress.gold,60);
});
test('full bags cannot purchase or withdraw, and sold items can be claimed without bag space',async t=>{
 const {enter,path,restart}=await setup(t);
 enter(0).list();
 const db=storage(path);
 const fill=slot=>{
   const hero=db.load('test',slot),bag=hero.bag;
   bag.slots=bag.slots.map((it,i)=>it??{id:'extra'+slot+'-'+i,name:'วุ้นสไลม์',tier:1});
   db.save(hero);
 };
 fill(0);fill(1);db.close();restart();
 const a=enter(0),b=enter(1),c=enter(2);
 const {id,price}=b.read().exchange.offers[0];
 a.act({type:'cancel',id,price});b.act({type:'buy',id,price});
 assert.equal(b.read().progress.gold,100);
 assert.equal(a.read().exchange.mine[0].sold,false);
 c.act({type:'buy',id,price});
 a.act({type:'claim',id,price});
 assert.equal(a.read().progress.gold,140);
 assert.equal(a.read().bag.slots.filter(Boolean).length,80);
});
