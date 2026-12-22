import {combat} from './gear.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {fresh} from './progress.mjs';
import {itemUnits} from './commerce.mjs';
import {createLoot,emptyBag} from './loot.mjs';
import {createWorld} from './server.mjs';
import {scroll,study,bind,skillView,cast} from './skills.mjs';
import {storage} from './stable.mjs';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

function learn(...keys){
 return keys.reduce((info,key)=>study(info,key).info,fresh());
}
test('drop to bag, one-time consumption and duplicate mastery, rollback on save error',()=>{
 const rolls=[.2,.1,0,.2,.1,0];
 let fail=false;
 const l=createLoot(()=>{if(fail)throw Error('disk')},()=>rolls.shift());
 const p={id:'a',map:'field',x:1,y:1,info:fresh(),bag:emptyBag(),bagVersion:0};
 l.drop(p,p,0);l.drop(p,p,0);l.action(p,{type:'take'},1);
 for(let i=0;i<2;i++){
   const cmd={type:'use',from:0,id:p.bag.slots[0].id,version:p.bagVersion};
   fail=true;l.action(p,cmd,2);assert.equal(itemUnits(p.bag.slots[0]).length,2-i);
   fail=false;l.action(p,cmd,3);l.action(p,cmd,4);
   assert.equal(itemUnits(p.bag.slots[0]).length,1-i);
 }
 assert.equal(p.info.book.known.spark.xp,5);
 assert.equal(p.info.book.bar.filter(Boolean).length,1);
});
test('9 learned, 8 equipped, swap and clear without forgetting',()=>{
 const keys=Array.from({length:9},(_,i)=>scroll(()=>(i+.1)/9,false).skill);
 const info=learn(...keys);
 assert.equal(Object.keys(info.book.known).length,9);
 assert.deepEqual(info.book.bar,keys.slice(0,8));
 for(const [slot,key] of [[8,'spark'],[-1,'spark'],[0,'constructor'],[1,'fake']])
   assert.equal(bind(info,{slot,key}),false);
 bind(info,{slot:0,key:keys[1]});
 assert.equal(info.book.bar[1],keys[0]);
 bind(info,{slot:7,key:keys[8]});
 bind(info,{slot:0,key:null});
 assert.equal(info.book.bar[7],keys[8]);
 assert.equal(Object.keys(info.book.known).length,9);
});
test('separate cooldowns, failed attacks do not spend MP, skill kill awards only once',()=>{
 const w=createWorld(),a=w.join('A',{id:'1',info:learn('spark','frost','ray','rush')});
 const now=Date.now();
 let seq=0;
 const use=(slot,key)=>w.input(a.token,{seq:seq++,skill:{type:'cast',slot,key}},now);
 use(3,'rush');use(0,'fake');
 assert.equal(w.state(a.token).progress.mp,40);
 use(0,'spark');use(0,'spark');use(1,'frost');
 const s=w.state(a.token,now);
 assert.equal(s.monster.hp,31);assert.equal(s.progress.mp,29);
 assert.equal(s.skills.known[0].xp,1);
 use(2,'ray');
 w.input(a.token,{seq:seq++,skill:{type:'cast',slot:0,key:'spark'}},now+3000);
 w.input(a.token,{seq:seq++,skill:{type:'cast',slot:1,key:'frost'}},now+3100);
 assert.equal(w.state(a.token).progress.xp,25);
 assert.equal(w.state(a.token).progress.gold,5);
});
test('weapon, healing, mana and town restrictions, level scaling',()=>{
 const p={map:'town',info:learn('leaf','wave','spark'),bag:emptyBag(),x:0,y:0};
 const m={hp:60,x:1,y:1};
 const use=(slot,key)=>cast(p,m,{slot,key},5000);
 assert.ok(use(0,'leaf').error);assert.ok(use(2,'spark').error);
 p.info.hp=70;use(0,'leaf');assert.equal(p.info.hp,94);
 p.map='field';assert.ok(use(1,'wave').error);
 p.bag.equipped.weapon={weapon:'sword',atk:3,def:0};
 p.info.mp=0;assert.ok(use(1,'wave').error);assert.equal(m.hp,60);
 p.info.mp=40;use(1,'wave');assert.equal(m.hp,32);
 const high=learn('spark','spark','spark');
 const v=skillView(high,0).known[0];
 assert.equal(v.level,2);assert.ok(v.cooldown<3000&&v.power>16);
});
test('moving, resting and restarting server preserve cooldown per character',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'fd7-')),path=join(dir,'test.sqlite');
 let db=storage(path);
 t.after(()=>{db.close();rmSync(dir,{recursive:true})});
 await db.auth({login:'player',password:'test-only'},true);
 for(let slot=0;slot<2;slot++)db.create('player',{name:'Hero',gender:'หญิง',slot});
 const hero=db.load('player',0);hero.info=learn('spark');
 let w=createWorld(db.save),a=w.join('Hero',hero);
 const now=Date.now();
 w.input(a.token,{seq:0,skill:{type:'cast',slot:0,key:'spark'}},now);
 w.input(a.token,{seq:1,skill:{type:'bind',slot:7,key:'spark'}},now+1);
 db.close();db=storage(path);
 assert.equal(db.load('player',1).info.book,undefined);
 w=createWorld(db.save);a=w.join('Hero',db.load('player',0));
 assert.equal(w.state(a.token,now).progress.mp,34);
 w.input(a.token,{seq:0,skill:{type:'rest'}},now+10);
 assert.equal(w.state(a.token).progress.mp,34);
 w.input(a.token,{seq:1,travel:'town'},now+11);
 w.input(a.token,{seq:2,skill:{type:'rest'}},now+12);
 w.input(a.token,{seq:3,travel:'field'},now+13);
 const skill={type:'cast',slot:7,key:'spark'};
 w.input(a.token,{seq:4,skill},now+2999);
 assert.equal(w.state(a.token).monster.hp,60);
 w.input(a.token,{seq:5,skill},now+3000);
 assert.equal(w.state(a.token).monster.hp,44);
 assert.equal(w.state(a.token).skills.known[0].xp,2);
});

test('skill cards match actual casts across all nine skills, including equipment bonuses',()=>{
 for(let i=0;i<9;i++){
  const key=scroll(()=>(i+.1)/9,false).skill;
  const info=learn(key);
  info.stats.INT=9;info.hp=1;info.book.known[key].level=3;
  const p={info,bag:emptyBag(),map:'field',x:0,y:0};
  p.bag.equipped.weapon={weapon:key==='star'?'staff':'sword',atk:13,def:0};
  const attr=combat(p);
  const card=skillView(info,1,attr).known[0];
  const before=info.mp;
  const hit=cast(p,{hp:500,x:0,y:0},{slot:0,key},1);
  assert.equal(hit.amount,card.amount,key);
  assert.equal(before-info.mp,card.mp);
  assert.equal(info.book.known[key].ready,card.cooldown+1);
 }
});

test('normal monsters offer 18 skills online but only the original nine in solo play',()=>{
 const drops=(count,online)=>Array.from({length:count},(_,i)=>scroll(()=>(i+.5)/count,online).skill);
 const all=drops(18,true),base=drops(9,false);
 assert.deepEqual(all,[...base,'mend','bloom','rally','ward','flow','renew','spring','shield','cleanse']);
 const info=learn(...all);
 info.stats.INT=20;
 assert.deepEqual(info.book.bar,base.slice(0,8));
 assert.equal(Object.keys(info.book.known).length,18);
 for(const [slot,key] of all.slice(9,17).entries())assert.ok(bind(info,{slot,key}));
 assert.equal(bind(info,{slot:8,key:'cleanse'}),false);
 assert.ok(bind(info,{slot:4,key:'cleanse'}));
 const first=skillView(info,0).known.slice(9);
 let raised=info;
 for(const {key} of first)for(let i=0;i<9;i++)raised=study(raised,key).info;
 const upgraded=skillView(raised,0).known.slice(9);
 for(const [i,card] of upgraded.entries()){
   assert.equal(card.level,4);
   assert.ok(card.cooldown<first[i].cooldown);
   if(card.key==='flow')assert.equal(card.amount,10);
   else if(card.key==='spring')assert.equal(card.amount,2);
   else if(card.key==='cleanse')assert.equal(card.amount,0);
   else assert.ok(card.amount>first[i].amount);
 }
 assert.deepEqual(raised.book.bar,['mend','bloom','rally','ward','cleanse','renew','spring','shield']);
 assert.ok(raised.book.known.flow);
});

test('switching practice kits replaces only flow, rejects stale slots and preserves learned cooldowns',()=>{
 const w=createWorld(),now=Date.now();
 const a=w.join('Lead',{id:'a',info:learn('cleanse','dew')}),b=w.join('Guest');
 const read=p=>w.state(p.token,now);
 let seq=0;
 const send=(p,cmd)=>w.input(p.token,{...cmd,seq:++seq},now);
 send(a,{social:{type:'meetInvite',group:null,peer:b.id}});
 send(b,{social:{type:'join',key:read(b).social.invite.key}});
 const group=read(a).social.party.id;
 const skill=(p,cmd)=>send(p,{skill:{group,...cmd}});
 const kit=(p,cleanse)=>skill(p,{type:'practice',enabled:true,cleanse});
 const saved=read(a).skills.bar;
 kit(a,false);kit(b,false);
 const standard=read(a).skills.bar;
 const trial={type:'cast',key:'cleanse',slot:4,practice:true};
 skill(b,{type:'cast',slot:2,key:'rally',practice:true});
 assert.equal(read(b).progress.mp,32);
 skill(b,{type:'drill',status:'root'});
 skill(a,trial);
 assert.equal(read(a).progress.mp,40);
 assert.ok(read(b).progress.ailments.root);
 skill(a,{type:'drill',status:'slow'});
 kit(a,true);
 assert.ok(read(a).progress.ailments.slow);
 const {bar,known}=read(a).skills;
 assert.deepEqual(bar,standard.map(k=>k==='flow'?'cleanse':k));
 assert.deepEqual(known.map(k=>k.key),bar);
 const card=known[4];
 assert.deepEqual([card.target,card.range,card.mp,card.cooldown],['party',250,8,12000]);
 skill(a,{...trial,key:'flow',ally:b.id});
 assert.equal(read(a).progress.mp,40);
 assert.equal(read(b).progress.mp,32);
 skill(a,{type:'practice',enabled:false});
 assert.equal(read(a).progress.ailments,undefined);
 assert.deepEqual(read(a).skills.bar,saved);
 skill(a,{type:'cast',slot:0,key:'cleanse'});
 assert.equal(read(b).progress.ailments,undefined);
 assert.equal(read(a).skills.known[0].xp,0);
 assert.equal(read(a).progress.mp,32);
 kit(a,true);
 assert.equal(read(a).skills.known[4].wait,12);
 kit(a,false);
 assert.equal(read(a).skills.known[4].wait,0);
 kit(a,true);
 skill(b,{type:'drill',status:'slow'});
 skill(a,trial);
 assert.equal(read(a).progress.mp,32);
 assert.ok(read(b).progress.ailments.slow);
});

test('learned and temporary team skills share timers but only learned casts earn mastery',()=>{
 const world=createWorld(()=>{}),a=world.join('Aaa',{id:'a',info:learn('dew','rally','ward')}),b=world.join('Bbb',{id:'b',info:fresh()});
 const now=Date.now(),read=p=>world.state(p.token,now);
 let seq=0;
 const send=(p,cmd)=>world.input(p.token,{...cmd,seq:++seq},now);
 send(a,{social:{type:'meetInvite',peer:b.id,group:null}});
 send(b,{social:{type:'join',key:read(b).social.invite.key}});
 const group=read(a).social.party.id,book=read(a).skills.bar;
 const cmd=params=>send(a,{skill:{group,...params}});
 const toggle=enabled=>cmd({type:'practice',enabled});
 const rally={type:'cast',slot:1,key:'rally'},ward={type:'cast',slot:3,key:'ward',practice:true};
 cmd(rally);
 toggle(true);
 assert.ok(read(a).skills.known[2].wait>0);
 assert.equal(read(a).skills.known[2].xp,0);
 cmd(ward);
 toggle(false);
 const s=read(a);
 assert.deepEqual(s.skills.bar,book);
 assert.equal(s.skills.known[1].xp,1);
 assert.equal(s.skills.known[2].xp,0);
 assert.ok(s.skills.known[2].wait>0);
 assert.equal(s.progress.mp,24);
 cmd(ward);
 toggle(true);
 assert.ok(read(a).skills.known[3].wait>0);
 cmd(rally);
 assert.equal(read(a).progress.mp,24);
});

test('renew scales with INT per interval, spring keeps its fixed output and each slot is unique',()=>{
 const info=learn('renew','spring');
 info.stats.INT=14;
 const {known}=skillView(info,0);
 assert.deepEqual(known.map(k=>[k.key,k.amount,k.interval,k.duration,k.range]),
   [['renew',7,2000,10000,250],['spring',2,2000,10000,250]]);
 const trial=skillView(info,0,undefined,{info,practice:true});
 assert.deepEqual(trial.bar,['mend','bloom','rally','ward','flow','renew','spring','shield']);
 assert.deepEqual(trial.known.slice(5,7),known);
 assert.deepEqual(info.book.bar,['renew','spring',null,null,null,null,null,null]);
});

test('SQLite keeps the learned shield, MP and cooldown across restart but no temporary shields',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'fd-shield-')),file=join(dir,'test.sqlite');
 let db=storage(file);
 t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true})});
 await db.auth({login:'group',password:'test-only'},true);
 const slots=[0,1,2,3,4];
 for(const slot of slots)db.create('group',{name:'Hero'+slot,gender:'หญิง',slot});
 const hero=db.load('group',0);
 hero.info=learn('shield');
 bind(hero.info,{slot:7,key:'shield'});
 db.save(hero);
 let now=Date.now(),seq=0;
 function connect(){
   const world=createWorld(db.save,Math.random,db.savePair,db.exchange,db);
   const members=slots.map(slot=>{
     const character=db.load('group',slot);
     return world.join(character.name,character,'meadow');
   });
   const [a,...allies]=members;
   const read=p=>world.state(p.token,now);
   const send=(p,cmd)=>world.input(p.token,{...cmd,seq:++seq},now);
   for(const q of allies){
     now+=900;
     send(a,{social:{type:'meetInvite',peer:q.id,group:read(a).social.party?.id??null}});
     send(q,{social:{type:'join',key:read(q).social.invite.key}});
   }
   const group=read(a).social.party.id;
   const cast=()=>send(a,{skill:{type:'cast',key:'shield',slot:7,group}});
   return {members,read,cast};
 }
 const first=connect(),at=now;
 first.cast();
 for(const p of first.members){
   assert.deepEqual(first.read(p).partyVitals.map(v=>v.shield),slots.map(()=>[18,12]));
 }
 db.close();db=storage(file);
 const second=connect();
 second.cast();
 const state=second.read(second.members[0]);
 assert.equal(state.progress.mp,30);
 assert.equal(state.skills.bar[7],'shield');
 assert.equal(state.skills.known[0].xp,1);
 assert.equal(state.skills.known[0].wait,(at+20000-now)/1000);
 assert.equal(state.partyVitals.length,5);
 assert.ok(state.partyVitals.every(v=>!v.shield));
});
