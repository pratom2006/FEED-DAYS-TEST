import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {backup} from './backup.mjs';
import {storage} from './stable.mjs';
import {createWorld} from './server.mjs';
import {fresh} from './progress.mjs';
import {itemUnits} from './commerce.mjs';

test('live SQLite backup restores a purchase once, later changes stay separate',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'fd-backup-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const path=join(dir,'game.sqlite');
 assert.throws(()=>backup(path));
 assert.equal(existsSync(path),false);
 const db=storage(path);
 try{
   await db.auth({login:'demo',password:'test-only'},true);
   db.create('demo',{name:'Hero',gender:'ชาย',slot:0});
   const hero=db.load('demo',0);
   hero.info.gold=40;db.save(hero);
   const w=createWorld(db.save),a=w.join('Hero',hero,'town');
   const cmd={seq:1,inventory:{type:'buy',sku:'potion',price:10,version:0}};
   w.input(a.token,cmd);w.input(a.token,cmd);
   const first=backup(path);
   assert.equal(first.heroes,1);
   w.input(a.token,{seq:2,inventory:{...cmd.inventory,version:1}});
   const second=backup(path);
   assert.notEqual(second.target,first.target);
   for(const [file,n] of [[first.target,1],[second.target,2]]){
     const restored=storage(file);
     try{
       assert.equal(await restored.auth({login:'demo',password:'test-only'},false),'demo');
       const saved=restored.load('demo',0);
       assert.equal(saved.info.gold,40-10*n);
       assert.equal(saved.bag.slots.filter(Boolean).length,1);
       assert.equal(saved.bag.slots.flatMap(itemUnits).length,n);
     }finally{restored.close()}
   }
 }finally{db.close()}
});
test('failed hero save restores stat and a lethal hit, next attempt rewards only once',()=>{
 let fail=true;
 const w=createWorld(()=>{if(fail)throw Error('disk')},()=>1);
 const {token}=w.join('A',{id:'A',info:{...fresh(),points:2}});
 const now=Date.now();
 w.input(token,{seq:0,spend:'STR',x:1},now);
 assert.equal(w.state(token).progress.points,2);
 w.input(token,{seq:1,x:1},now);
 for(let i=1;i<=8;i++)w.tick(now+i*50);
 fail=false;
 for(let seq=2;seq<=6;seq++)w.input(token,{seq,attack:true},now+seq*700);
 fail=true;
 w.input(token,{seq:7,attack:true},now+4900);
 let s=w.state(token,now+4901);
 assert.equal(s.monster.hp,10);assert.equal(s.monster.count,0);
 assert.equal(s.progress.gold,0);assert.match(s.notice,/บันทึก/);
 fail=false;
 w.input(token,{seq:8,attack:true},now+5600);
 s=w.state(token,now+5601);
 assert.equal(s.progress.gold,5);assert.equal(s.monster.count,1);
});
test('pet tick survives write failure and restores both combatants',()=>{
 let fail=false;
 const w=createWorld(()=>{if(fail)throw Error('disk')});
 const {token}=w.join('A'),now=Date.now(),pet=w.state(token).team[0];
 w.input(token,{seq:1,pet:pet.id,x:1},now);
 fail=true;
 for(let i=1;i<=8;i++)w.tick(now+i*50);
 const s=w.state(token,now+400);
 assert.equal(s.team[0].hp,pet.hp);assert.equal(s.team[0].active,true);
 assert.equal(s.monster.hp,60);
 fail=false;w.tick(now+450);
 assert.ok(w.state(token).monster.hp<60);
});

test('two simulated hours, intermittent lost replies, reconnect and idle expiry',async()=>{
 const {receiver}=await import('./public/wire.js');
 const w=createWorld(),{token}=w.join('LongRun'),client=receiver();
 const start=Date.now(),q=new URLSearchParams('bag=0&social=0');
 let seq=0;
 for(let step=0;step<144000;step++){
   const now=start+step*50;
   if(step%2===0){
     const cmd={seq:seq++,x:step%400<200?1:-1};
     w.input(token,cmd,now);
     q.set('frame',String(client.ack));
     if(step%600===0){
       w.state(token,now,'0',null,q);
       w.input(token,cmd,now);
     }
     const s=client.read(w.state(token,now,'0',null,q));
     assert.equal(s.players.length,1);
     assert.equal(s.players[0].id,s.self);
   }
   w.tick(now);
 }
 assert.equal(seq,72000);
 w.tick(start+7200000+1800001);
 assert.equal(w.state(token),null);
});
