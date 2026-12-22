import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh} from './progress.mjs';
import {emptyBag} from './loot.mjs';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {storage} from './stable.mjs';
import {createWorld,CONFIG} from './server.mjs';
import {study} from './skills.mjs';
import {backup} from './backup.mjs';
import {restoreCheck} from './restore-check.mjs';
import {recent} from './ledger.mjs';
import {receiver} from './public/wire.js';
import {makeGear} from './gear.mjs';
import {tmpdir} from 'node:os';
import {createSolo,slotKey} from '../play/solo.js';

const claim={skill:{type:'firstLearn',key:'spark'}};
const many=['mend','bloom','rally','ward','flow','renew','spring','shield'];
const fullbag=n=>Array.from({length:80},(_,i)=>({id:n+'_'+i,name:'วุ้นสไลม์',tier:1,icon:'🟢'}));
function local(t){
 let dir=mkdtempSync(join(tmpdir(),'fd-first-hunt-')),path=join(dir,'data.sqlite');
 let db=storage(path),sql=new DatabaseSync(path);
 t.after(()=>{sql.close();db.close();rmSync(dir,{force:true,recursive:true})});
 sql.exec(`INSERT INTO users(login) VALUES ('test')`);
 return {db,sql,dir,path};
}
async function memory(t){
 const db=storage(':memory:');
 t.after(()=>db.close());
 assert.equal(await db.auth({login:'test',password:'test-only'},true),'test');
 return db;
}
function init(db,slot,opts={}){
 assert.equal(db.create('test',{slot,name:'Hero'+slot,gender:'ชาย'}),true);
 const h=db.load('test',slot);
 h.info.xp=opts.xp??0;
 if(opts.n!=null)h.info.firstHunt=opts.n;
 if(opts.power)h.info.stats.STR=opts.power;
 if(opts.full){h.bag.slots=fullbag('bag'+slot);h.bag.vault=fullbag('vault'+slot)}
 for(const k of opts.skills??[])h.info=study(h.info,k).info;
 db.save(h);
 return h;
}
function play(db,rng=()=>.99){
 const w=createWorld(db.save,rng,db.savePair,db.exchange,db);
 const load=i=>db.load('test',i);
 const add=(i,map='field')=>w.join('Hero'+i,load(i),map);
 let now=Date.now(),seq=0;
 const tick=(ms=50)=>{now+=ms;w.tick(now)};
 const read=(p)=>w.state(p.token,now);
 const send=(p,cmd)=>{w.input(p.token,{seq:++seq,...cmd},now);return read(p)};
 const replay=(p,cmd)=>send(p,{seq,...cmd});
 function group(a,...rest){
  send(a,{social:{type:'create'}});
  for(const b of rest){
   send(a,{social:{type:'invite',peer:b.id}});
   send(b,{social:{type:'join',key:read(b).social.invite.key}});
   tick(900);
  }
  assert.equal(read(a).social.party.members.length,1+rest.length);
 }
 function move(p,x,steps){
  for(let i=0;i<steps;i++){send(p,{x});tick()}
  send(p,{});
 }
 return {w,load,add,tick,read,send,replay,group,move};
}
const checkPending=s=>assert.equal(s.progress.firstHunt,10);
const checkLearned=s=>{
 assert.equal(s.progress.firstHunt,undefined);
 const spark=s.skills.known.find(k=>k.key==='spark');
 assert.ok(spark);assert.equal(spark.xp,0);assert.equal(spark.level,1);
};

test('5-player independent eligibility, rollback in middle of real SQLite transaction, replay, full inventory, full bar, stats',async t=>{
 const db=await memory(t);
 for(let i=0;i<5;i++)init(db,i,{xp:92,n:9,full:i===2,skills:i===2?many:[]});
 const real=db.saveGroup;
 let fail=true,writes=0;
 db.saveGroup=(...heroes)=>{
  writes++;
  assert.equal(heroes.length,3);
  if(fail)heroes[2].id='nonexistent';
  real(...heroes);
 };
 const {read,load,add,tick,send,replay,group,move,w}=play(db,()=>0);
 const players=[0,1,2,3,4].map(i=>add(i)),[a,b,c,d,e]=players;
 const progress=()=>players.map(p=>read(p).progress.firstHunt);
 group(...players);send(d,{travel:'town'});move(e,-1,24);move(a,1,20);
 for(let i=0;i<5;i++){send(a,{attack:true});tick(600)}
 assert.equal(read(a).monster.hp,10);
 const before=players.map((_,i)=>load(i));
 send(a,{attack:true});replay(a,{attack:true});
 assert.equal(writes,1);assert.equal(read(a).monster.hp,10);
 assert.deepEqual(players.map((_,i)=>load(i)),before);
 assert.deepEqual(progress(),[9,9,9,9,9]);
 for(const p of players){assert.equal(read(p).progress.firstStats,undefined);assert.deepEqual(read(p).rewards,[])}
 fail=false;
 send(a,{attack:true});replay(a,{attack:true});
 assert.equal(writes,2);assert.equal(read(a).monster.hp,0);
 assert.deepEqual(players.map(p=>read(p).progress.gold),[2,2,1,0,0]);
 assert.deepEqual(players.map(p=>read(p).progress.xp),[1,0,0,92,92]);
 assert.deepEqual(players.map(p=>read(p).progress.points),[10,10,10,0,0]);
 assert.deepEqual(players.map(p=>read(p).progress.firstStats),[true,true,true,undefined,undefined]);
 assert.deepEqual(progress(),[10,10,10,9,9]);
 assert.deepEqual(players.map((p,i)=>load(i).info.firstHunt),[10,10,10,9,9]);
 assert.deepEqual(players.map((p,i)=>load(i).bag.slots.filter(Boolean).length),[1,0,80,0,0]);
 assert.equal(load(0).bag.slots[0].name,'วุ้นสไลม์');
 for(const p of [d,e]){
   assert.equal(send(p,claim).skills.known.length,0);
   assert.equal(read(p).progress.firstHunt,9);
 }
 for(const key of ['lunar','star','mend','toString','__proto__'])send(c,{skill:{type:'firstLearn',key}});
 assert.deepEqual(read(c).skills.bar,many);
 checkPending(read(c));assert.equal(read(c).skills.known.length,8);
 send(c,claim);replay(c,claim);send(c,claim);checkLearned(read(c));
 assert.deepEqual(read(c).skills.bar,many);
 assert.deepEqual(load(2).bag,before[2].bag);
 assert.equal(load(2).info.book.known.spark.xp,0);
 assert.equal(read(c).progress.firstStats,true);
 const plan={spend:{base:read(c).progress.stats,add:{STR:11}}};
 send(c,plan);assert.equal(read(c).progress.firstStats,true);assert.equal(read(c).progress.points,10);
 plan.spend.add.STR=3;send(c,plan);replay(c,plan);send(c,plan);
 assert.equal(read(c).progress.firstStats,undefined);
 assert.equal(load(2).info.points,7);
 assert.equal(load(2).info.stats.STR,3);
 w.leave(c.token);
 const c2=add(2,'town');checkLearned(send(c2,claim));
 assert.deepEqual(read(c2).skills.bar,many);
 assert.equal(read(c2).progress.firstStats,undefined);
 checkPending(read(b));
});

test('simultaneous area attack caps per hero and preserves real shared loot',async t=>{
 const db=await memory(t);
 init(db,0,{n:8,power:150,skills:['quake']});
 init(db,1,{n:8,xp:80});
 const {read,load,add,send,replay,group}=play(db,()=>0),a=add(0,'meadow'),b=add(1,'meadow');
 group(a,b);
 const attack={skill:{type:'cast',slot:0,key:'quake'},target:1};
 let result=send(a,attack);replay(a,attack);
 assert.equal(result.skills.known[0].xp,1);
 assert.equal(read(b).rewards.length,3);
 assert.equal(read(a).rewards.length,3);
 assert.equal(read(b).progress.firstHunt,10);
 assert.equal(read(b).progress.firstStats,true);
 assert.equal(load(1).info.firstHunt,10);
 assert.equal(load(1).info.gold+load(0).info.gold,15);
 assert.equal(load(1).bag.slots.concat(load(0).bag.slots).filter(Boolean).length,3);
 checkLearned(send(b,claim));
 assert.equal(read(a).skills.known.length,1);
 assert.equal(send(a,claim).skills.known.length,1);
});

test('12th field kill is only the 10th normal, no counter effect on boss, no free XP on reconnect',async t=>{
 const db=await memory(t);
 init(db,0,{power:200,n:0});
 const {w,read,load,add,tick,send,replay,move}=play(db),a=add(0);
 move(a,1,20);
 const expected=[1,2,3,4,4,5,6,7,8,8,9,10,10];
 for(let i=1;i<=13;i++){
  assert.equal(read(a).monster.boss,i%5===0);
  send(a,{attack:true});replay(a,{attack:true});
  assert.equal(read(a).monster.hp,0);
  assert.equal(read(a).progress.firstHunt,expected[i-1]);
  assert.equal(load(0).info.firstHunt,expected[i-1]);
  if(i<12)assert.equal(send(a,claim).skills.known.length,0);
  tick(CONFIG.respawnMs);
 }
 assert.equal(read(a).progress.gold,65);
 w.leave(a.token);
 const next=add(0,'town');checkPending(read(next));checkLearned(send(next,claim));
 const s=send(next,claim);
 assert.equal(s.skills.bar.indexOf('spark'),0);
 assert.equal(s.progress.gold,65);assert.equal(s.progress.mp,40);
});

test('independent backup restore before/after claim, failed stat save and claim SQL failures are retryable',t=>{
 const {db,dir,path,sql}=local(t);
 init(db,0,{xp:75,n:9,full:true});
 const {send,read,load,tick,add,move,replay}=play(db);
 const a=add(0);move(a,1,20);
 for(let i=0;i<6;i++){send(a,{attack:true});tick(600)}
 const base=load(0);assert.equal(base.info.firstHunt,10);assert.equal(base.info.firstStats,true);
 const stage=backup(path).target;
 sql.exec("CREATE TRIGGER fail BEFORE UPDATE ON heroes BEGIN SELECT RAISE(IGNORE); END");
 send(a,claim);replay(a,claim);
 checkPending(read(a));assert.equal(read(a).skills.known.length,0);
 const spend={spend:{base:read(a).progress.stats,add:{VIT:4}}};
 send(a,spend);
 assert.equal(read(a).progress.points,10);assert.equal(read(a).progress.firstStats,true);
 assert.deepEqual(load(0),base);
 sql.exec("DROP TRIGGER fail");
 send(a,claim);send(a,claim);checkLearned(read(a));
 send(a,spend);send(a,spend);
 assert.equal(read(a).progress.points,6);assert.equal(read(a).progress.firstStats,undefined);
 const after=load(0);
 assert.equal(after.info.stats.VIT,4);
 assert.deepEqual(after.bag,base.bag);
 assert.equal(after.info.book.known.spark.xp,0);
 const post=backup(path).target;
 for(const [copy,hero] of [[stage,base],[post,after]]){
   const restored=restoreCheck(copy,join(dir,'isolated'));
   assert.equal(restored.economy.items,160);assert.equal(restored.economy.walletGold,5);
   assert.equal(restored.heroes,1);
   const db2=storage(restored.target);
   try{
    assert.deepEqual(db2.load('test',0),hero);
    const r=play(db2),q=r.add(0,'town');
    if(hero===base){checkPending(r.read(q));assert.equal(r.read(q).progress.firstStats,true)}
    checkLearned(r.send(q,claim));checkLearned(r.send(q,claim));
    assert.deepEqual(db2.load('test',0).bag,base.bag);
    assert.equal(db2.load('test',0).info.gold,5);
   }finally{db2.close()}
 }
 assert.equal(recent(path).economy.filter(e=>e.action==='reward').length,1);
});

test('wire survives lost frame, stale replay; no leaked claim or stat flag in another player packet',async t=>{
 const db=await memory(t);
 init(db,0,{n:9,xp:75});init(db,1,{n:1});
 const {read,w,add,tick,move,send,replay}=play(db);
 const a=add(0),b=add(1),ca=receiver(),cb=receiver();
 const packet=(p,c)=>JSON.parse(JSON.stringify(w.state(p.token,Date.now(),undefined,undefined,new URLSearchParams({frame:''+c.ack,dropDelta:'1',motionDelta:'1',herdDelta:'1'}))));
 assert.equal(ca.read(packet(a,ca)).progress.firstHunt,9);
 assert.equal(cb.read(packet(b,cb)).progress.firstHunt,1);
 move(a,1,20);
 for(let i=0;i<6;i++){send(a,{attack:true});tick(600)}
 const earned=packet(a,ca);
 assert.equal(earned.set.progress.firstSpell,'spark');
 assert.equal(earned.set.progress.firstHunt,10);
 assert.equal(earned.set.progress.firstStats,true);
 const own=ca.read(earned);assert.equal(own.skills.known.length,0);
 const peer=packet(b,cb);
 assert.ok(!JSON.stringify(peer).includes('firstSpell'));
 assert.ok(!JSON.stringify(peer).includes('firstStats'));
 assert.equal(cb.read(peer).progress.firstHunt,1);
 send(a,claim);
 const lost=packet(a,ca);
 assert.equal(lost.set.progress.firstSpell,undefined);
 replay(a,claim);
 const repaired=packet(a,ca);
 assert.equal(repaired.base,0);checkLearned(ca.read(repaired));
 send(a,{spend:'STR'});
 const updated=ca.read(packet(a,ca));assert.equal(updated.progress.firstStats,undefined);
 assert.equal(updated.progress.stats.STR,1);
 assert.equal(read(a).skills.known[0].xp,0);
});
test('ordinary drop on the tenth kill preserved; no double grant by naturally learning the same spell',async t=>{
 const db=await memory(t);
 init(db,0,{n:9});
 const samples=[.01,.11,.01];const {read,load,add,tick,send,replay,move}=play(db,()=>samples.shift());
 const a=add(0);move(a,1,20);
 for(let i=0;i<6;i++){send(a,{attack:true});tick(600)}
 let s=read(a);checkPending(s);
 assert.equal(samples.length,0);assert.equal(s.drops[0].name,'ตำราประกายไฟ');
 const id=s.drops[0].id;
 s=send(a,{inventory:{type:'take',id}});
 s=send(a,{inventory:{type:'use',from:0,id,version:s.bagVersion},...claim});
 checkLearned(s);checkLearned(send(a,claim));checkLearned(replay(a,claim));
 assert.equal(load(0).info.book.known.spark.xp,0);
 assert.equal(load(0).bag.slots[0],null);
});
test('tenth while practicing and other spell after earning keep pending',async t=>{
 const db=await memory(t);
 init(db,0,{n:9});const q=init(db,1,{n:9});
 q.bag.slots[0]={name:'ตำราลำแสง',skill:'ray',tier:1,id:'early'};
 db.save(q);
 const {read,load,add,tick,send,move,group}=play(db);
 const a=add(0),b=add(1);group(a,b);
 const id=read(a).social.party.id;
 const practice=enabled=>({skill:{type:'practice',group:id,enabled}});
 send(b,practice(true));move(a,1,20);
 for(let i=0;i<6;i++){send(a,{attack:true});tick(600)}
 assert.equal(read(b).skills.practice,true);
 checkPending(send(b,claim));
 assert.equal(load(1).info.book?.known.spark,undefined);
 send(b,practice(false));
 checkPending(send(b,{inventory:{type:'use',from:0,id:'early',version:read(b).bagVersion}}));
 checkLearned(send(b,claim));
 assert.deepEqual(read(b).skills.bar.slice(0,2),['ray','spark']);
});
test('legacy characters, no preset count, start fresh only at level 1',async t=>{
 const db=await memory(t);
 const h=init(db,0);delete h.info.firstHunt;h.info.level=2;h.info.points=10;db.save(h);
 const novice=init(db,1);delete novice.info.firstHunt;db.save(novice);
 const {read,add,tick,send,move,group}=play(db);
 const a=add(0),b=add(1);group(a,b);
 assert.equal(read(a).progress.firstHunt,undefined);
 assert.equal(read(b).progress.firstHunt,0);
 move(a,1,20);for(let i=0;i<6;i++){send(a,{attack:true});tick(600)}
 assert.equal(read(a).progress.firstHunt,undefined);
 assert.equal(read(a).progress.firstStats,undefined);
 assert.equal(read(b).progress.firstHunt,1);
});
test('pet killing blow is correctly credited when owner is idle',async t=>{
 const db=await memory(t);
 const hero=init(db,0,{n:9});
 hero.team[0].attack=100;hero.team[0].hp=100;db.save(hero);
 const {add,read,send,move,tick}=play(db);const a=add(0);
 move(a,1,20);
 for(let i=0;i<5;i++){send(a,{attack:true});tick(600)}
 assert.equal(read(a).monster.hp,10);
 send(a,{pet:hero.team[0].id});
 for(let i=0;i<80&&read(a).monster.hp;i++){
  send(a,{});
  tick(100);
 }
 assert.equal(read(a).monster.hp,0);checkPending(read(a));checkLearned(send(a,claim));
});
test('weapon skill learned first then equipping weapon resolves eligibility',async t=>{
 const db=await memory(t);
 const hero=init(db,0,{n:7,skills:['wave']});
 hero.bag.slots[0]={id:'sword',...makeGear(0,1)};db.save(hero);
 const {add,read,move,send}=play(db);const a=add(0);
 assert.equal(read(a).progress.firstHunt,7);
 move(a,1,20);
 const s=send(a,{inventory:{type:'equip',from:0,id:'sword',version:0}});
 assert.equal(s.bag.equipped.weapon.weapon,'sword');
 const cast=send(a,{skill:{type:'cast',slot:0,key:'wave'}});
 assert.equal(cast.skills.known[0].xp,1);
 const u=send(a,{inventory:{type:'unequip',slot:'weapon',id:'sword',version:1}});
 assert.equal(u.bag.equipped.weapon,undefined);
 assert.equal(u.progress.firstHunt,undefined);
});

test('offline starter kit is excluded and a personal frost scroll survives resume and double tap',()=>{
 const files=new Map(),store={getItem:k=>files.get(k)??null,setItem:(k,v)=>files.set(k,v)};
 const seed=createSolo(store);
 seed.close();
 const record=JSON.parse(files.get(slotKey));
 const {info}=record.hero;
 assert.deepEqual(Object.keys(info.book.known),['spark','quake','leaf','wave']);
 info.xp=75;
 info.firstHunt=9;
 info.stats.STR=100;
 files.set(slotKey,JSON.stringify(record));
 const client=()=>{
   const game=createSolo(store);
   let seq=0;
   return {send:(cmd={})=>game.sync('',{token:game.token,seq:++seq,...cmd}),close:game.close};
 };
 let c=client();
 assert.equal(c.send().progress.firstHunt,9);
 const atTen=c.send({target:1,attack:true});
 assert.equal(atTen.progress.firstSpell,'frost');
 assert.equal(atTen.progress.firstStats,true);
 assert.equal(atTen.progress.points,10);
 assert.deepEqual(atTen.skills.bar,info.book.bar);
 c.close();
 c=client();
 checkPending(c.send(claim));
 const learn={skill:{type:'firstLearn',key:'frost'}};
 for(let i=0;i<2;i++){
   const s=c.send(learn);
   assert.equal(s.progress.firstHunt,undefined);
   assert.equal(s.skills.bar[4],'frost');
   assert.equal(s.skills.known.find(v=>v.key==='frost').xp,0);
   assert.deepEqual(s.bag,atTen.bag);
   assert.deepEqual(s.progress.stats,atTen.progress.stats);
 }
 c.close();
 c=client();
 assert.equal(c.send().skills.bar[4],'frost');
 assert.equal(c.send({skill:{type:'cast',key:'frost',slot:4},target:1}).progress.mp,35);
 c.close();
 assert.equal(JSON.parse(files.get(slotKey)).hero.info.book.known.frost.xp,1);
});

test('study before the tenth kill counts independent skills, not team or unheld weapons',()=>{
 for(const [key,finished] of [['leaf',true],['rush',true],['wave',false],['mend',false]]){
   const w=createWorld(),h={id:'new',info:{...fresh(),firstHunt:9},bag:emptyBag()};
   h.bag.slots[0]={name:'ตำรา',skill:key,tier:1,id:'normal'};
   const {token}=w.join('นักเดินทาง',h);
   w.input(token,{seq:1,inventory:{type:'use',from:0,id:'normal',version:0}});
   assert.equal(w.state(token).progress.firstHunt,finished?undefined:9);
   w.input(token,{seq:2,firstHunt:10,firstStats:true,...claim});
   assert.equal(w.state(token).progress.firstHunt,finished?undefined:9);
   assert.equal(w.state(token).progress.firstStats,undefined);
   assert.equal(w.state(token).skills.known.length,1);
 }
});
