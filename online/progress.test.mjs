import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createWorld} from './server.mjs';
import {storage,demoTeam} from './stable.mjs';
import {fresh,spend,derived} from './progress.mjs';

function approach(w,a,now){
  w.input(a.token,{seq:0,x:1},now);
  for(let i=1;i<=24;i++){
    if(i===8||i===16)w.input(a.token,{seq:i,x:1},now+i*50);
    w.tick(now+i*50);
  }
  w.input(a.token,{seq:25},now+1250);
}
test('two players, last hit credited once, no client reward or stat injection',()=>{
 const w=createWorld(),a=w.join('A'),b=w.join('B'),start=Date.now();
 approach(w,a,start);approach(w,b,start+1300);
 const now=start+3000;
 for(let i=0;i<5;i++)w.input(a.token,{seq:30+i,attack:true},now+i*600);
 const cmd={seq:40,attack:true,gold:500,xp:900,level:80,spend:'STR'};
 w.input(b.token,cmd,now+3000);
 w.input(a.token,cmd,now+3000);
 w.input(b.token,cmd,now+3000);
 const v=w.state(b.token).progress;
 assert.deepEqual([v.gold,v.xp,v.level,v.stats.STR],[5,25,1,0]);
 assert.equal(w.state(a.token).progress.gold,0);
 assert.equal(w.state(a.token).progress.hp,80);
});
test('pet finisher awards owner',()=>{
 const w=createWorld(),a=w.join('A'),start=Date.now();
 approach(w,a,start);
 const pet=w.state(a.token).team[0].id;
 for(let i=0;i<5;i++)w.input(a.token,{seq:30+i,attack:true},start+2000+i*600);
 for(let i=0;i<2;i++){
   w.input(a.token,{seq:40+i,pet},start+5000+i*1200);
   w.tick(start+5000+i*1200);
 }
 assert.equal(w.state(a.token).progress.xp,25);
});
test('six stats, valid points only, different weapon bonuses',()=>{
 const info=fresh();info.points=7;
 for(const key of ['__proto__','constructor',['AGI'],null])assert.equal(spend(info,key),false);
 for(const key of Object.keys(info.stats))assert.ok(spend(info,key));
 assert.ok(spend(info,'INT'));
 assert.equal(spend(info,'VIT'),false);
 const d=derived(info,'sword');
 assert.ok(d.cooldown<600&&d.crit>0);
 assert.deepEqual([d.power,derived(info,'staff').power,info.hp,info.mp],[11,12,105,46]);
});
test('upgrade 0.3 save, level up, spend and reopen SQLite without losing pets',t=>{
 const dir=mkdtempSync(join(tmpdir(),'fd4-')),path=join(dir,'db');
 const old=new DatabaseSync(path),team=demoTeam();
 old.exec('CREATE TABLE heroes(id TEXT PRIMARY KEY,login TEXT,slot INTEGER,name TEXT,gender TEXT,team TEXT, UNIQUE(login,slot))');
 old.prepare('INSERT INTO heroes VALUES(?,?,?,?,?,?)').run('id','user',0,'Hero','ชาย',JSON.stringify(team));
 old.close();
 let db=storage(path);
 t.after(()=>{db.close();rmSync(dir,{recursive:true})});
 const hero=db.load('user',0);
 assert.deepEqual(hero.info,fresh());
 hero.info.xp=75;
 const w=createWorld(db.save),a=w.join('Hero',hero),start=Date.now();
 approach(w,a,start);
 for(let i=0;i<6;i++)w.input(a.token,{seq:30+i,attack:true},start+2000+i*600);
 for(let i=0;i<2;i++)w.input(a.token,{seq:36,spend:'STR'},start+6000);
 db.close();db=storage(path);
 const data=db.load('user',0),v=data.info;
 assert.deepEqual(data.team,team);
 assert.deepEqual([v.level,v.xp,v.gold,v.points,v.stats.STR,v.hp],[2,0,5,9,1,100]);
});
test('defeat returns player to town without losing progress',()=>{
 const w=createWorld(),info=fresh();
 info.hp=4;info.xp=50;
 const a=w.join('A',{id:'1',info}),now=Date.now();
 approach(w,a,now);
 w.input(a.token,{seq:30,attack:true},now+2000);
 const s=w.state(a.token);
 assert.deepEqual([s.world.map,s.progress.hp,s.progress.xp],['town',100,50]);
});
test('solo player reaches level 2 in four full fights without dying',()=>{
 const w=createWorld(),a=w.join('Solo'),now=Date.now();
 approach(w,a,now);
 for(let i=0;i<4;i++){
   const start=now+2000+i*9000;
   w.tick(start);
   for(let j=0;j<6;j++)w.input(a.token,{seq:30+i*6+j,attack:true},start+j*600);
   assert.equal(w.state(a.token).world.map,'field');
 }
 const v=w.state(a.token).progress;
 assert.deepEqual([v.level,v.points,v.hp,v.gold],[2,10,100,20]);
});

import {spendPlan} from './progress.mjs';
test('multi-stat plan has the same effect as individual spends and cannot be repeated',()=>{
 const info={...fresh(),points:10,hp:60,mp:12};
 const expected=structuredClone(info);
 const plan={base:{...info.stats},add:{STR:1,AGI:1,VIT:2,DEX:2,INT:3,LUX:1}};
 for(const [key,n] of Object.entries(plan.add))for(let i=0;i<n;i++)spend(expected,key);
 assert.ok(spendPlan(info,plan));
 assert.deepEqual(info,expected);
 info.points=10;
 assert.equal(spendPlan(info,plan),false);
 assert.equal(info.points,10);
});
test('invalid allocations are rejected in full without charging any points',()=>{
 const info={...fresh(),points:6};
 const copy=structuredClone(info);
 for(const add of [{VIT:3,STR:4},{INT:1,AGI:-1},{DEX:1.5},{STR:'2'},{VIT:1,gold:1},{constructor:1},[],{},null]){
   assert.equal(spendPlan(info,{base:{...info.stats},add}),false);
   assert.deepEqual(info,copy);
 }
});
test('stat batch rolls back on failed save and ignores duplicate input',()=>{
 let fail=true;
 const world=createWorld(()=>{if(fail)throw Error('disk')});
 const info={...fresh(),points:5};
 const a=world.join('Test',{info,id:'test'});
 const spend={base:{...info.stats},add:{INT:1,VIT:2}};
 world.input(a.token,{seq:1,spend});
 assert.equal(world.state(a.token).progress.points,5);
 fail=false;
 for(const seq of [2,2,3])world.input(a.token,{seq,spend});
 const v=world.state(a.token).progress;
 assert.deepEqual([v.points,v.hp,v.mp],[2,110,43]);
});
