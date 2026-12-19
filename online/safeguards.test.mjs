import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync,readdirSync,readFileSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {storage} from './stable.mjs';
import {createWorld} from './server.mjs';
import {recent} from './ledger.mjs';
import {backup} from './backup.mjs';
import {rotate,schedule,runBackup} from './automatic.mjs';

function setup(t){
 const dir=mkdtempSync(join(tmpdir(),'fd19-')),path=join(dir,'test.sqlite');
 const db=storage(path),sql=new DatabaseSync(path);
 t.after(()=>{sql.close();db.close();rmSync(dir,{recursive:true,force:true})});
 sql.exec("INSERT INTO users(login) VALUES('tester')");
 const [a,b]=[0,1].map(slot=>{
   db.create('tester',{slot,name:'Hero'+slot,gender:'ชาย'});
   const hero=db.load('tester',slot);
   hero.info.gold=100;
   db.save(hero);
   return hero;
 });
 const world=createWorld(db.save,Math.random,db.savePair,db.exchange,db);
 return {db,path,sql,a,b,world};
}
test('movement bounds and attack cooldown hold under repeated input, alerts are limited',t=>{
 const {world:w,a,path}=setup(t),{token}=w.join(a.name,a);
 const now=Date.now();
 w.input(token,{seq:1,x:999,speed:999,gold:500,damage:900},now);
 for(let i=1;i<=8;i++)w.tick(now+i*50);
 assert.equal(w.state(token).players[0].x,425+8*6.75);
 for(let seq=2;seq<=50;seq++)w.input(token,{seq,attack:true,damage:900,speed:1e6},now+400+seq);
 const s=w.state(token);
 assert.equal(s.monster.hp,50);
 assert.equal(s.progress.gold,100);
 assert.deepEqual(recent(path).alerts.map(x=>x.reason).sort(),['attack_rate','combat_override','movement','state_override']);
 assert.ok(!JSON.stringify(recent(path)).includes(token));
});
test('ordinary held attack, combined keyboard and stick, and request replay do not flag',t=>{
 const {world:w,a,path}=setup(t),{token}=w.join(a.name,a),now=Date.now();
 for(let seq=0;seq<50;seq++){
   const cmd={seq,attack:true,x:2,y:1};
   w.input(token,cmd,now+seq*80);w.input(token,cmd,now+seq*80);
 }
 assert.equal(recent(path).alerts.length,0);
});
test('reject forged inventory data, invalid balances and duplicate item IDs',t=>{
 const {world:w,db,a,path}=setup(t),{token}=w.join(a.name,a,'town');
 w.input(token,{seq:1,inventory:{type:'buy',price:10,version:0,sku:'potion',items:[{}]}});
 assert.equal(w.state(token).progress.gold,100);
 assert.equal(recent(path).alerts[0].reason,'inventory_override');
 for(const gold of [-1,0.1,NaN,2**53])assert.throws(()=>db.save({...a,info:{...a.info,gold}}));
 const bad=structuredClone(a);
 bad.bag.slots[0]={id:'same'};bad.bag.vault=[{id:'same'}];
 assert.throws(()=>db.save(bad));
 assert.equal(db.load('tester',0).info.gold,100);
});
test('shop purchase only logged once and both sides of a stall sale share one transaction',t=>{
 const {world:w,a,b,path}=setup(t);
 const seller=w.join(a.name,a,'town').token,buyer=w.join(b.name,b,'town').token;
 const cmd={seq:1,inventory:{type:'buy',sku:'potion',price:10,version:0}};
 w.input(seller,cmd);w.input(seller,cmd);
 const entry=recent(path,a.id).economy[0];
 assert.deepEqual([entry.action,entry.prior,entry.balance],['buy',100,90]);
 assert.equal(recent(path,a.id).economy.filter(x=>x.action==='buy').length,1);
 const itemId=entry.changes[0].id;
 w.input(seller,{seq:2,stall:{type:'list',itemId,price:15,from:0,version:1}});
 const key=w.state(seller).market.stores[0].items[0].key;
 w.input(buyer,{seq:1,stall:{type:'buy',seller:a.id,key,price:15,version:0}});
 const [x,y]=recent(path).economy;
 assert.equal(x.tx,y.tx);assert.equal(x.action,'stall');
 assert.equal(x.balance+y.balance,190);
 for(const row of [x,y])assert.equal(row.changes[0].id,itemId);
});
test('failure of second ledger entry rolls back both heroes and all audit rows',t=>{
 const {db,a,b,sql,path}=setup(t),prior=recent(path);
 sql.exec("CREATE TRIGGER stop BEFORE INSERT ON economy_log WHEN NEW.balance=120 BEGIN SELECT RAISE(ABORT,'test'); END");
 a.info.gold=80;b.info.gold=120;
 assert.throws(()=>db.savePair(a,b));
 assert.deepEqual(recent(path),prior);
 for(const i of [0,1])assert.equal(db.load('tester',i).info.gold,100);
});
test('automatic backups run in worker and rotate only their 12 slots',async t=>{
 const {path}=setup(t);
 const manual=backup(path),bytes=readFileSync(manual.target);
 const copy=await runBackup(path);
 assert.equal(copy.heroes,2);
 for(let i=0;i<13;i++)rotate(path);
 assert.equal(readdirSync(dirname(copy.target)).length,12);
 assert.deepEqual(readFileSync(manual.target),bytes);
 assert.equal(recent(copy.target).economy.length,2);
});
test('scheduler skips overlap, reports failure, recovers, and stops',async()=>{
 const events=[];let count=0,release;
 const job=schedule('fake',{run:async()=>{
   count++;
   if(count===1)await new Promise(r=>release=r);
   if(count===2)throw Error('write failure');
 },report:status=>events.push(status)});
 await job.attempt();assert.equal(count,1);
 release();await new Promise(r=>setImmediate(r));
 await job.attempt();await job.attempt();job.stop();await job.attempt();
 assert.equal(count,3);
 assert.deepEqual(events,['Backup verified','Backup failed','Backup verified']);
});
test('failed backup verification leaves the previous verified snapshot intact',t=>{
 const {sql,path}=setup(t);
 const first=rotate(path);
 const bytes=readFileSync(first.target);
 sql.exec("UPDATE heroes SET bag='bad json' WHERE slot=0");
 assert.throws(()=>rotate(path));
 assert.deepEqual(readFileSync(first.target),bytes);
 assert.equal(readdirSync(dirname(first.target)).length,1);
});

import {verifyEconomy} from './verify-economy.mjs';
test('read-only snapshot audit detects duplicate items across heroes, and Gold discrepancies',t=>{
 const {db,a,b,path,sql}=setup(t);
 const item={name:'test',id:'same-id',tier:1};
 a.bag.slots[0]=item;db.save(a);
 assert.equal(verifyEconomy(path).items,1);
 b.bag.vault=[item];db.save(b);
 assert.throws(()=>verifyEconomy(path),/Duplicate/);
 b.bag.vault=[];db.save(b);
 const before=readFileSync(path);
 assert.equal(verifyEconomy(path).heroes,2);
 assert.deepEqual(readFileSync(path),before);
 sql.prepare('UPDATE heroes SET progress=? WHERE id=?').run(JSON.stringify({...a.info,gold:1}),a.id);
 assert.throws(()=>verifyEconomy(path),/match ledger/);
});
test('economy verifier counts unsold listings, excludes sold receipts, and checks paid transfers',t=>{
 const {db,a,b,path,world:w}=setup(t);
 const item={name:'วุ้นสไลม์',id:'s1',tier:1};
 a.bag.slots[0]=item;db.save(a);
 const seller=w.join(a.name,a,'town').token,buyer=w.join(b.name,b,'town').token;
 w.input(seller,{seq:1,stall:{channel:'exchange',type:'list',price:8,version:0,from:0,itemId:item.id}});
 const audit=verifyEconomy(path);
 assert.equal(audit.items,1);assert.equal(audit.listings,1);
 const id=w.state(buyer,Date.now(),null,null,new URLSearchParams('exchange=')).exchange.offers[0].id;
 w.input(buyer,{seq:1,stall:{channel:'exchange',type:'buy',id,price:8,version:0}});
 const sold=verifyEconomy(path);
 assert.equal(sold.items,1);assert.equal(sold.unclaimed,1);
 w.input(seller,{seq:2,stall:{channel:'exchange',type:'claim',id,price:8,version:1}});
 assert.equal(verifyEconomy(path).unclaimed,0);
 assert.equal(db.load('tester',0).info.gold+db.load('tester',1).info.gold,200);
});
test('read-only audit flags inconsistent paired transfers and broken balance history',t=>{
 const {sql,path}=setup(t);
 sql.exec("UPDATE economy_log SET action='trade'");
 assert.throws(()=>verifyEconomy(path),/Unbalanced/);
 sql.exec("UPDATE economy_log SET action='save'; INSERT INTO economy_log(tx,at,hero,action,prior,balance,changes) SELECT 'new',0,hero,'save',1,100,'[]' FROM economy_log LIMIT 1");
 assert.throws(()=>verifyEconomy(path),/discontinuity/);
});
