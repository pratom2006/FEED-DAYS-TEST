import test from 'node:test';
import assert from 'node:assert/strict';
import {copyFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {storage} from './stable.mjs';
import {createWorld} from './server.mjs';
import {crabGear} from './public/stats.js';
import {backup} from './backup.mjs';
import {schedule} from './automatic.mjs';
import {restoreCheck} from './restore-check.mjs';
import {verifyEconomy} from './verify-economy.mjs';

const ring={...crabGear[0],id:'ring-1',plus:3,stars:2};
function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'fd-exchange-'));
 let path=join(dir,'live.sqlite'),db=storage(path),world;
 const online=new Map();
 t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true})});
 const users=['seller','buyer'];
 const sql=new DatabaseSync(path);
 try{sql.exec("INSERT INTO users(login) VALUES ('seller'),('buyer')")}finally{sql.close()}
 for(const login of users){
   db.create(login,{slot:0,name:login,gender:'ชาย'});
   const p=db.load(login,0);
   p.info.gold=100;
   if(login==='seller')p.bag.slots[0]=ring;
   db.save(p);
 }
 function restart(file=path){
   db.close();
   online.clear();
   path=file;
   db=storage(path);
   world=createWorld(db.save,Math.random,db.savePair,db.exchange,db);
 }
 restart();
 function enter(login){
   const {token}=world.join(login,db.load(login,0),'town');
   const read=()=>world.state(token,Date.now(),null,null,new URLSearchParams('exchange='));
   online.set(login,read);
   let seq=0;
   function act(type,fields){
     world.input(token,{seq:++seq,stall:{channel:'exchange',type,version:read().bagVersion,...fields}});
   }
   function list(price){
     act('list',{from:0,itemId:ring.id,price});
     const offer=read().exchange.mine.find(row=>!row.sold);
     assert.equal(offer?.item.id,ring.id);
     return {id:offer.id,price};
   }
   return {act,list,exchange:()=>read().exchange};
 }
 function check(balances,owner,listings,count,gold){
   const heroes=users.map(login=>db.load(login,0));
   assert.deepEqual(heroes.map(p=>p.info.gold),balances);
   for(const hero of heroes){
     const items=hero.login===owner?[ring]:[];
     assert.deepEqual(hero.bag.slots.filter(Boolean),items);
     const live=online.get(hero.login)?.();
     if(live){
       assert.equal(live.progress.gold,hero.info.gold);
       assert.deepEqual(live.bag.slots.filter(Boolean).map(it=>it.id),items.map(it=>it.id));
     }
   }
   const audit=verifyEconomy(path);
   assert.deepEqual([audit.items,audit.listings,audit.unclaimed,audit.unclaimedGold],[1,listings,count,gold]);
   assert.equal(balances[0]+balances[1]+audit.unclaimedGold,200);
 }
 function run(statement){
   const sql=new DatabaseSync(path);
   try{sql.exec(statement)}finally{sql.close()}
 }
 return {dir,enter,restart,check,run,snapshot:()=>backup(path).target};
}

test('an upgraded ring survives cancellation, resale, restoring two unpaid receipts and retrying claims',t=>{
 const {dir,enter,restart,check,snapshot}=fixture(t);
 const seller=enter('seller'),buyer=enter('buyer');
 const first=seller.list(35);
 check([100,100],null,1,0,0);
 assert.equal(seller.exchange().pendingGold,0);
 buyer.act('buy',first);buyer.act('buy',first);
 check([100,65],'buyer',1,1,35);
 assert.equal(seller.exchange().pendingGold,35);
 assert.equal(seller.exchange().review,false);
 const cancelled=buyer.list(40);
 check([100,65],null,2,1,35);
 buyer.act('cancel',cancelled);buyer.act('cancel',cancelled);
 check([100,65],'buyer',1,1,35);
 const second=buyer.list(40);
 seller.act('buy',cancelled);
 seller.act('buy',second);
 check([60,65],'seller',2,2,75);
 const saved=snapshot();
 seller.act('claim',first);
 check([95,65],'seller',1,1,40);
 const restored=restoreCheck(saved,join(dir,'rehearsal'));
 assert.equal(restored.economy.unclaimedGold,75);
 restart(restored.target);
 check([60,65],'seller',2,2,75);
 const b=enter('buyer');
 assert.equal(b.exchange().pendingGold,40);
 b.act('claim',first);b.act('claim',second);b.act('claim',second);
 check([60,105],'seller',1,1,35);
 assert.equal(b.exchange().pendingGold,0);
 restart();
 enter('buyer').act('claim',second);
 const a=enter('seller');
 a.act('claim',first);a.act('claim',first);
 restart();
 check([95,105],'seller',0,0,0);
 assert.equal(verifyEconomy(saved).unclaimedGold,75);
});

test('ignored SQLite writes cannot strand an item or pay a receipt twice',t=>{
 const {enter,check,run}=fixture(t);
 const seller=enter('seller'),buyer=enter('buyer');
 const list=()=>seller.act('list',{from:0,itemId:ring.id,price:35});
 function ignored(event,action){
   run('CREATE TRIGGER skip BEFORE '+event+' BEGIN SELECT RAISE(IGNORE); END');
   try{action()}finally{run('DROP TRIGGER skip')}
 }
 const ledger='INSERT ON economy_log',remove='DELETE ON exchange_items';
 for(const event of ['INSERT ON exchange_items',ledger]){
   ignored(event,list);
   check([100,100],'seller',0,0,0);
 }
 const offer=seller.list(35);
 ignored(remove,()=>seller.act('cancel',offer));
 check([100,100],null,1,0,0);
 ignored(ledger,()=>buyer.act('buy',offer));
 check([100,100],null,1,0,0);
 buyer.act('buy',offer);
 for(const event of [remove,ledger]){
   ignored(event,()=>seller.act('claim',offer));
   check([100,65],'buyer',1,1,35);
 }
 seller.act('claim',offer);
 check([135,65],'buyer',0,0,0);
});

test('changing a live price or payee cannot redirect Gold or complete a sale at a changed price',t=>{
 const {enter,check,run}=fixture(t);
 const seller=enter('seller'),buyer=enter('buyer');
 const offer=seller.list(35),altered={...offer,price:36};
 run('UPDATE exchange_items SET price=36');
 assert.equal(buyer.exchange().offers.length,0);
 buyer.act('buy',altered);
 run('UPDATE exchange_items SET price=35');
 check([100,100],null,1,0,0);
 buyer.act('buy',offer);
 run('UPDATE exchange_items SET price=36');
 assert.equal(seller.exchange().pendingGold,null);
 assert.equal(seller.exchange().review,true);
 seller.act('claim',altered);
 run('UPDATE exchange_items SET price=35');
 check([100,65],'buyer',1,1,35);
 run("UPDATE exchange_items SET seller=(SELECT id FROM heroes WHERE login='buyer')");
 for(const person of [seller,buyer]){
   const {review,pendingGold,mine}=person.exchange();
   assert.equal(review,true);
   assert.equal(pendingGold,null);
   assert.equal(mine.length,0);
 }
 buyer.act('claim',offer);
 run("UPDATE exchange_items SET seller=(SELECT id FROM heroes WHERE login='seller')");
 check([100,65],'buyer',1,1,35);
 assert.equal(seller.exchange().pendingGold,35);
 assert.equal(seller.exchange().review,false);
 seller.act('claim',offer);
 check([135,65],'buyer',0,0,0);
});

test('the audit rejects lost escrow, altered receipts and missing purchased items in isolated copies',async t=>{
 const {dir,enter,snapshot}=fixture(t);
 const seller=enter('seller'),buyer=enter('buyer');
 const first=seller.list(35);
 const listed=snapshot();
 buyer.act('buy',first);
 const sold=snapshot();
 seller.act('claim',first);
 const paid=snapshot();
 for(const [file,description,statement] of [
   [listed,'ring missing from unsold escrow','DELETE FROM exchange_items'],
   [listed,'altered price before first sale','UPDATE exchange_items SET price=36'],
   [listed,'ring attributes changed in escrow',"UPDATE exchange_items SET item=json_set(item,'$.atk',0)"],
   [sold,'missing 35 Gold payout','DELETE FROM exchange_items WHERE sold=1'],
   [sold,'price differs from debit','UPDATE exchange_items SET price=36'],
   [sold,'receipt belongs to wrong hero',"UPDATE exchange_items SET seller=(SELECT id FROM heroes WHERE login='buyer')"],
   [sold,'sold receipt turned back into stock','UPDATE exchange_items SET sold=0'],
   [sold,'wrong receipt item',"UPDATE exchange_items SET itemId='other',item=json_set(item,'$.id','other')"],
   [sold,'missing list event',"DELETE FROM economy_log WHERE action='exchange.list'"],
   [sold,'buyer lost the ring',"UPDATE heroes SET bag=json_set(bag,'$.slots[0]',NULL) WHERE login='buyer'"],
   [sold,'buyer lost the ring upgrades',"UPDATE heroes SET bag=json_set(bag,'$.slots[0].plus',0) WHERE login='buyer'"],
   [paid,'buyer lost the ring after seller collected',"UPDATE heroes SET bag=json_set(bag,'$.slots[0]',NULL) WHERE login='buyer'"],
   [paid,'previously paid receipt reappears','INSERT INTO exchange_items SELECT * FROM beforeClaim.exchange_items'],
   [paid,'debit unlinked from sale',"UPDATE economy_log SET listing='other' WHERE action='exchange.buy'"],
   [paid,'claim misreported as cancellation',"UPDATE economy_log SET action='exchange.cancel' WHERE action='exchange.claim'"]
 ]){
   await t.test(description,()=>{
     const damaged=join(dir,'damaged.sqlite');
     copyFileSync(file,damaged);
     const sql=new DatabaseSync(damaged);
     try{
       if(statement.includes('beforeClaim'))sql.prepare('ATTACH DATABASE ? AS beforeClaim').run(sold);
       assert.equal(sql.prepare(statement).run().changes,1);
     }finally{sql.close()}
     assert.throws(()=>verifyEconomy(damaged));
     assert.throws(()=>restoreCheck(damaged,join(dir,'rehearsal')));
   });
 }
});

test('4.99 listings without recorded ask or extra attributes reconcile against the actual buyer debit',t=>{
 const {enter,run,check,restart,snapshot,dir}=fixture(t);
 const seller=enter('seller'),buyer=enter('buyer');
 const offer=seller.list(35);
 // Recreate the pre-5.1 shape of this single-item fixture, retaining every original event.
 const legacy=()=>run(`UPDATE economy_log SET changes=json_remove(changes,
    '$[0].from.details','$[0].to.details','$[0].price')`);
 legacy();
 check([100,100],null,1,0,0);
 buyer.act('buy',offer);
 legacy();
 check([100,65],'buyer',1,1,35);
 const recovered=restoreCheck(snapshot(),join(dir,'older'));
 restart(recovered.target);
 const owner=enter('seller');
 assert.equal(owner.exchange().pendingGold,35);
 run('UPDATE exchange_items SET price=31');
 assert.throws(snapshot,/mismatch/);
 owner.act('claim',{...offer,price:31});
 run('UPDATE exchange_items SET price=35');
 owner.act('claim',offer);
 check([135,65],'buyer',0,0,0);
});

test('an omitted receipt shows review instead of zero, and a stale wallet cannot overwrite a save',t=>{
 const {enter,run,snapshot}=fixture(t);
 const seller=enter('seller'),buyer=enter('buyer'),offer=seller.list(35);
 buyer.act('buy',offer);
 run("UPDATE heroes SET progress=json_set(progress,'$.gold',99) WHERE login='seller'");
 seller.act('claim',offer);
 assert.equal(seller.exchange().pendingGold,35);
 assert.throws(snapshot,/match ledger/);
 run("UPDATE heroes SET progress=json_set(progress,'$.gold',100) WHERE login='seller'; DELETE FROM exchange_items");
 assert.equal(seller.exchange().review,true);
 assert.equal(seller.exchange().pendingGold,null);
 assert.throws(snapshot,/Missing exchange/);
});

test('the background backup reports verified totals only, with no player names or file paths',async t=>{
 const {dir,enter}=fixture(t);
 const seller=enter('seller'),buyer=enter('buyer');
 buyer.act('buy',seller.list(35));
 const {promise,resolve}=Promise.withResolvers();
 const worker=schedule(join(dir,'live.sqlite'),{report:(status,details)=>resolve({status,details})});
 try{
   const {status,details}=await promise;
   assert.equal(status,'Backup verified');
   assert.deepEqual(JSON.parse(details),{heroes:2,items:1,unclaimed:1,unclaimedGold:35});
 }finally{worker.stop()}
});
