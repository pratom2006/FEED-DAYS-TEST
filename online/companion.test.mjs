import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createWorld} from './server.mjs';
import {demoTeam,storage} from './stable.mjs';
import {fresh} from './progress.mjs';

function field({hero,db,save=db?.save,start=Date.now()}={}){
  const w=createWorld(save,()=>.5,db?.savePair,db?.exchange,db);
  const owner=w.join('Owner',hero);
  let now=start,seq=0;
  const read=(p=owner)=>w.state(p.token,now);
  const send=cmd=>w.input(owner.token,{seq:++seq,...cmd},now);
  const auto=(petId,enabled)=>send({skill:{type:'petAuto',petId,enabled}});
  const wait=ms=>{now+=ms};
  function tick(ms=0){
    wait(ms);w.tick(now);
    return read();
  }
  function approach(){
    send({x:1});
    for(let i=0;i<8;i++)tick(50);
    send({});
  }
  function hit(ms=0){
    wait(ms);send({});
    return tick();
  }
  const [wolf,fox]=read().team.map(c=>c.id);
  return {w,owner,read,send,auto,wait,tick,approach,hit,wolf,fox,time:()=>now};
}
const amounts=(s,kind)=>s.fx.filter(e=>e[5]===kind).map(e=>e[4]);

test('auto skill is private, off by default and requires the active pet and a boolean',()=>{
  const {w,owner,read,send,auto,wolf,fox}=field();
  const peer=w.join('Peer'),foreign=read(peer).team[0].id;
  assert.equal(read().companion,null);
  auto(wolf,true);
  send({pet:wolf});
  const c=read().companion;
  assert.deepEqual([c.petId,c.key,c.enabled,c.cooldown,c.wait],[wolf,'wolf',false,8,0]);
  assert.ok(c.name&&c.description);
  for(const value of [1,'true',[],{},null,undefined])auto(wolf,value);
  for(const id of [fox,foreign,null,undefined])auto(id,true);
  assert.deepEqual(read().companion,c);
  send({pet:fox});
  assert.equal(read().companion.enabled,false);
  auto(wolf,true);
  send({pet:wolf});
  assert.equal(read().companion.enabled,false);
  auto(wolf,true);
  assert.equal(read().companion.enabled,true);
  const other=read(peer);
  assert.equal(other.companion,null);
  assert.equal(other.players.find(p=>p.id===owner.id).pet,'หมาป่า');
  assert.ok(!JSON.stringify(other).includes(wolf));
  send({pet:null});
  assert.equal(read().companion,null);
});

test('owner stream sends whole-second changes and a recall, observers receive no skill state',()=>{
  const {w,owner,send,auto,wolf,approach,hit,wait,time}=field();
  const peer=w.join('Peer');
  function frame(p,ack=0){
    const params=new URLSearchParams({frame:String(ack)});
    return w.state(p.token,time(),undefined,undefined,params);
  }
  approach();send({pet:wolf});auto(wolf,true);
  const cast=hit();
  const first=frame(owner);
  assert.deepEqual(first.set.companion,cast.companion);
  assert.equal(first.set.companion.wait,8);
  const other=frame(peer);
  assert.equal(other.set.companion,null);
  assert.ok(!JSON.stringify(other).includes(wolf));
  wait(999);
  const steady=frame(owner,first.frame);
  assert.ok(!Object.hasOwn(steady.set,'companion'));
  wait(1);
  const next=frame(owner,steady.frame);
  assert.equal(next.set.companion.wait,7);
  assert.ok(!Object.hasOwn(next.set,'team'));
  assert.ok(!Object.hasOwn(frame(peer,other.frame).set,'companion'));
  send({pet:null});
  assert.equal(frame(owner,next.frame).set.companion,null);
});

test('wolf doubles its equipped attack, retaining its deadline through recall, switching and toggles',()=>{
  const team=demoTeam();
  team[0].gear={weapon:{id:'tooth',name:'เขี้ยวสัตว์',petSlot:'weapon'}};
  const {read,send,auto,approach,wolf,fox,hit,wait}=field({hero:{id:'A',team}});
  approach();
  const before=read();
  send({pet:wolf});
  const plain=hit();
  assert.deepEqual([plain.monster.hp,plain.team[0].hp],[51,25]);
  assert.deepEqual(amounts(plain,'fang'),[]);
  auto(wolf,true);
  const first=hit(1200);
  assert.deepEqual([first.monster.hp,first.team[0].hp,first.companion.wait],[33,20,8]);
  assert.deepEqual(amounts(first,'fang'),[18]);
  send({pet:null});send({pet:fox});
  assert.deepEqual([read().companion.key,read().companion.enabled],['fox',false]);
  send({pet:wolf});
  assert.equal(read().companion.enabled,true);
  auto(wolf,false);
  assert.equal(read().companion.enabled,false);
  auto(wolf,true);
  const next=hit(1200);
  assert.deepEqual([next.monster.hp,next.companion.wait],[24,7]);
  assert.deepEqual(amounts(next,'fang'),[]);
  wait(6799);
  assert.equal(read().companion.wait,1);
  const ready=hit(1);
  assert.deepEqual([ready.monster.hp,ready.companion.wait],[6,8]);
  assert.deepEqual(amounts(ready,'fang'),[18]);
  assert.equal(ready.progress.mp,before.progress.mp);
  assert.deepEqual(ready.skills,before.skills);
});

test('wolf needs a fresh input in range and a ready basic attack even when its skill becomes ready',()=>{
  const {send,auto,read,approach,wolf,hit,tick}=field();
  send({pet:wolf});auto(wolf,true);
  assert.equal(tick(50).monster.hp,60);
  send({pet:null});
  approach();
  send({pet:wolf});
  assert.equal(tick(451).monster.hp,60);
  assert.equal(read().companion.wait,0);
  assert.equal(hit().monster.hp,48);
  const early=hit(7999);
  assert.deepEqual([early.monster.hp,early.companion.wait],[42,1]);
  const ready=tick(1);
  assert.deepEqual([ready.monster.hp,ready.companion.wait],[42,0]);
  assert.deepEqual(amounts(hit(1199),'fang'),[12]);
});

test('failed opt-in and lethal wolf saves roll back, then retry pays once and shows actual damage',()=>{
  let fail=false;
  const info=fresh();info.stats.STR=40;
  const save=()=>{if(fail)throw Error('disk')};
  const {send,auto,read,approach,wolf,wait,tick}=field({hero:{id:'A',info},save});
  approach();send({attack:true});wait(900);
  assert.equal(read().monster.hp,10);
  send({pet:wolf});
  fail=true;auto(wolf,true);
  assert.equal(read().companion.enabled,false);
  fail=false;auto(wolf,true);
  const before=read();
  fail=true;
  const failed=tick();
  for(const key of ['monster','progress','team','companion','drops','fx','reactions']){
    assert.deepEqual(failed[key],before[key],key);
  }
  fail=false;
  const killed=tick(50);
  assert.deepEqual([killed.monster.hp,killed.monster.count,killed.companion.wait],[0,1,8]);
  assert.deepEqual(amounts(killed,'fang'),[10]);
  assert.deepEqual([killed.progress.xp,killed.progress.gold,killed.team[0].xp],[25,5,10]);
  const again=tick(50);
  assert.deepEqual(again.progress,killed.progress);
  assert.deepEqual(again.team,killed.team);
  assert.deepEqual(amounts(again,'fang'),[10]);
});

test('fox keeps attacking at full HP without spending its heal and caps healing at missing HP',()=>{
  const {send,auto,approach,fox,hit}=field();
  approach();send({pet:fox});auto(fox,true);
  const full=hit();
  assert.deepEqual([full.companion.key,full.companion.cooldown,full.companion.wait],['fox',10,0]);
  assert.deepEqual([full.monster.hp,full.team[1].hp],[54,25]);
  assert.deepEqual(amounts(full,'foxHeal'),[]);
  send({attack:true});
  const healed=hit(1200);
  assert.deepEqual([healed.progress.hp,healed.companion.wait,healed.monster.hp],[100,10,38]);
  assert.deepEqual(amounts(healed,'foxHeal'),[4]);
});

test('fox healing and damage commit together, scale with pet attack and consume no owner MP',()=>{
  let fail=false;
  const team=demoTeam();team[1].str=3;
  const hero={id:'A',team,info:{...fresh(),hp:35,mp:0}};
  const {send,read,auto,approach,fox,hit,tick}=field({hero,save:()=>{if(fail)throw Error('disk')}});
  approach();send({pet:fox});auto(fox,true);
  const before=read();
  fail=true;
  const failed=tick();
  for(const key of ['monster','progress','team','companion','fx','reactions']){
    assert.deepEqual(failed[key],before[key],key);
  }
  fail=false;
  const healed=tick(50);
  assert.deepEqual([healed.progress.hp,healed.monster.hp,healed.companion.wait],[54,51,10]);
  assert.deepEqual(amounts(healed,'foxHeal'),[19]);
  const plain=hit(1200);
  assert.deepEqual([plain.progress.hp,plain.monster.hp,plain.companion.wait],[54,42,9]);
  assert.deepEqual(amounts(plain,'foxHeal'),[]);
  const again=hit(8800);
  assert.deepEqual([again.progress.hp,again.progress.mp,again.monster.hp],[73,0,33]);
  assert.deepEqual(amounts(again,'foxHeal'),[19]);
  assert.deepEqual(again.skills,before.skills);
});

test('SQLite restart preserves per-pet opt-in and the absolute cooldown without auto-summoning',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'fd-companion-')),path=join(dir,'test.sqlite');
  let db=storage(path);
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true})});
  await db.auth({login:'owner',password:'test-only'},true);
  db.create('owner',{name:'Owner',gender:'ชาย',slot:0});
  const load=()=>db.load('owner',0);
  const a=field({hero:load(),db});
  a.approach();a.send({pet:a.wolf});a.auto(a.wolf,true);
  assert.deepEqual(amounts(a.hit(),'fang'),[12]);
  const at=a.time();
  db.close();db=storage(path);
  const hero=load();
  assert.equal(hero.team[0].autoSkill,true);
  assert.equal(hero.team[0].skillReady,at+8000);
  assert.ok(!hero.team[1].autoSkill);
  const b=field({hero,db,start:at+1000});
  assert.equal(b.read().companion,null);
  b.approach();b.send({pet:b.wolf});
  assert.equal(b.read().companion.enabled,true);
  const early=b.hit();
  assert.deepEqual([early.monster.hp,early.companion.wait],[54,7]);
  assert.deepEqual(amounts(b.hit(6600),'fang'),[12]);
  b.auto(b.wolf,false);
  assert.equal(load().team[0].autoSkill,false);
  assert.equal(load().team[0].skillReady,at+16000);
});
