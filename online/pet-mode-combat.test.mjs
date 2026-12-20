import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld} from './server.mjs';
import {demoTeam} from './stable.mjs';
import {fresh} from './progress.mjs';
import {study} from './skills.mjs';
import {emptyBag} from './loot.mjs';
import {makeGear} from './gear.mjs';

const modes=['assist','guard'];
const hp=(s,id=1)=>s.monster?.hp??s.herd.find(m=>m[0]===id)?.[4];
const slimes=s=>[1,2,3].map(id=>hp(s,id));

function scene(mode,{map='meadow',pet={},save,bow=false,info=fresh()}={}){
  const world=createWorld(save,()=>.9);
  const team=demoTeam(),bag=emptyBag(),petId=team[0].id;
  Object.assign(team[0],pet);
  if(bow)bag.equipped.weapon={...makeGear(15,1),id:'bow'};
  const owner=world.join('Owner',{id:'a',team,bag,info},map);
  let now=Date.now(),seq=0;
  const read=(player=owner)=>world.state(player.token,now);
  function send(cmd={},player=owner){
    world.input(player.token,{seq:++seq,...cmd},now);
  }
  function tick(ms=50){world.tick(now+=ms)}
  function walk(steps){
    for(let i=0;i<steps;i++){send({x:1});tick()}
    send();
  }
  function freshTick(ms){
    now+=ms;send();tick(0);
    return read();
  }
  if(map==='field')walk(10);
  send({pet:petId});
  if(mode)send({skill:{type:'petMode',petId,mode}});
  assert.equal(read().companion.mode,mode??'auto');
  return {world,owner,read,send,tick,walk,freshTick};
}

test('only the default mode initiates a fight from a lock or proximity alone',()=>{
  for(const mode of [undefined,...modes]){
    const {send,tick,read}=scene(mode);
    send({target:1});tick();
    const s=read();
    assert.equal(hp(s),mode?60:54);
    assert.equal(s.team[0].hp,mode?30:25);
    assert.equal(s.target,1);
  }
});

test('a lock and a pet setting in one frame are independent of combat memory',()=>{
  const {send,tick,read}=scene();
  const petId=read().companion.petId;
  send({target:1,skill:{type:'petMode',petId,mode:'assist'}});
  tick();
  assert.equal(read().target,1);
  assert.equal(hp(read()),60);
  send({target:2,skill:{type:'petAuto',petId,enabled:true}});
  assert.equal(read().target,2);
  send({target:999,skill:{type:'petMode',petId,mode:'guard'}});
  assert.equal(read().companion.mode,'guard');
  assert.equal(read().target,2);
  send({target:null,skill:{type:'petMode',petId,mode:'gather'}});
  assert.equal(read().target,null);
});

test('area magic gives assist only the primary enemy and gives guard no attacker',()=>{
  for(const mode of modes){
    const {walk,send,read,tick}=scene(mode,{info:study(fresh(),'quake').info});
    walk(21); // All three slimes are within pet range.
    send({target:1,skill:{type:'cast',key:'quake',slot:0}});
    assert.deepEqual(slimes(read()),[28,28,28]);
    send({target:2});tick();
    assert.deepEqual(slimes(read()),[mode==='assist'?22:28,28,28]);
    assert.equal(read().target,2);
    assert.equal(read().progress.hp,100);
  }
});

test('a delayed arrow counts at impact, and neither mode substitutes a closer monster',()=>{
  for(const mode of modes){
    const {send,tick,walk,read}=scene(mode,{bow:true});
    send({target:2,attack:true});
    tick(160);send({target:1});tick(240);
    assert.deepEqual(slimes(read()),[60,44,60]);
    assert.equal(read().progress.hp,96);
    assert.equal(read().team[0].hp,30);
    walk(21);
    assert.deepEqual(slimes(read()),[60,38,60]);
    assert.equal(read().target,1);
  }
});

test('a pet in range waits through the draw and release of an arrow',()=>{
  const {send,tick,read}=scene('assist',{bow:true});
  send({target:1,attack:true});
  tick(160);tick(79);
  assert.equal(hp(read()),60);
  tick(1);
  assert.equal(hp(read()),38);
  assert.equal(read().team[0].hp,25);
});

test('focused dragon breath never splashes and the last real hit replaces the previous target',()=>{
  for(const mode of modes){
    const {walk,send,read,tick,freshTick}=scene(mode,{pet:{name:'มังกร',autoSkill:true}});
    walk(21);
    send({target:1,attack:true});send({target:2});tick();
    const first=read();
    assert.deepEqual(slimes(first),[41,60,60]);
    assert.equal(first.target,2);
    assert.equal(first.companion.xp,1);
    assert.deepEqual(first.fx.filter(f=>f[5]==='breath').map(f=>[f[4],f[6]]),[[9,0]]);
    tick(550);send({attack:true});send({target:3});
    const next=freshTick(650);
    assert.equal(next.target,3);
    assert.deepEqual(slimes(next),[41,44,60]);
    assert.equal(next.companion.xp,1);
  }
});

test('guard waits for the hostile meadow strike and leaves the owner lock untouched',()=>{
  const {send,read,tick}=scene('guard');
  for(let i=0;i<160&&read().progress.hp===100;i++){send({x:1});tick()}
  const struck=read();
  assert.equal(struck.progress.hp,93);
  assert.equal(hp(struck,7),110);
  assert.equal(struck.team[0].hp,30);
  send({target:8});tick();
  assert.equal(read().target,8);
  assert.equal(hp(read(),7),104);
  assert.equal(hp(read(),8),110);
});

test('an entirely shielded counter still directs guard, without sharing the target with an ally',()=>{
  const {world,owner,send,read,tick}=scene('guard');
  const ally=world.join('Ally',{id:'b',info:study(fresh(),'shield').info},'meadow');
  send({social:{type:'meetInvite',peer:ally.id,group:null}});
  send({social:{type:'join',key:read(ally).social.invite.key}},ally);
  const group=read().social.party.id;
  const petId=read(ally).team[0].id;
  send({pet:petId},ally);
  send({skill:{type:'petMode',petId,mode:'guard'}},ally);
  send({skill:{type:'cast',key:'shield',slot:0,group}},ally);
  for(let i=0;i<9;i++){send({x:1},ally);tick()}
  send({},ally);
  send({target:1,attack:true},owner);tick();
  const s=read();
  assert.equal(s.progress.hp,100);
  assert.ok(s.fx.some(f=>f[5]==='absorb'&&f[4]===4));
  assert.equal(hp(s),44);
  assert.equal(s.team[0].hp,25);
  assert.equal(read(ally).team[0].hp,30);
});

test('an idle client cannot fight and pet attacks cannot extend a six-second order',()=>{
  for(const mode of modes){
    for(const elapsed of [5999,6000]){
      const {send,read,tick,freshTick}=scene(mode,{map:'field'});
      send({attack:true});tick(451);
      assert.equal(hp(read()),50);
      assert.equal(hp(freshTick(0)),44);
      assert.equal(hp(freshTick(elapsed-451)),elapsed<6000?38:44);
    }
  }
});

test('a failed owner hit and counter cannot give either pet mode a target',()=>{
  for(const mode of modes){
    let fail=false;
    const {send,tick,read}=scene(mode,{save:()=>{if(fail)throw Error('disk')}});
    fail=true;send({target:1,attack:true});fail=false;
    tick();
    assert.equal(hp(read()),60);
    assert.equal(read().progress.hp,100);
    assert.equal(read().team[0].hp,30);
    send({attack:true});tick();
    assert.equal(hp(read()),44);
  }
});

test('changing modes uses separate owner and enemy histories without resetting attack delay',()=>{
  const {read,walk,send,tick,freshTick}=scene('gather',{info:study(fresh(),'spark').info});
  walk(21);
  const petId=read().companion.petId;
  send({target:1,attack:true}); // Slime 1 counters.
  send({target:2,skill:{type:'cast',key:'spark',slot:0}}); // Slime 2 does not.
  const [a,b,c]=slimes(read());
  assert.ok(a<60&&b<60);
  send({skill:{type:'petMode',mode:'guard',petId}});tick();
  assert.deepEqual(slimes(read()),[a-6,b,c]);
  send({skill:{type:'petMode',mode:'assist',petId}});
  assert.deepEqual(slimes(freshTick(1199)),[a-6,b,c]);
  assert.deepEqual(slimes(freshTick(1)),[a-6,b-6,c]);
});

test('a fresh life at the same monster slot is never a continuation of the old fight',()=>{
  for(const mode of modes)for(const map of ['field','meadow']){
    const {send,tick,read,freshTick}=scene(mode,{map,pet:{baseAttack:50}});
    send({attack:true});tick();
    assert.equal(read().progress.xp,25);
    freshTick(5000);
    assert.equal(hp(freshTick(50)),60);
    assert.equal(read().team[0].hp,30);
  }
});

test('travel or defeat clears the old engagement until a new hit lands',()=>{
  for(const mode of modes)for(const hpAtStart of [100,4]){
    const {send,tick,read}=scene(mode,{info:{...fresh(),hp:hpAtStart}});
    send({attack:true});
    if(hpAtStart===100)send({travel:'town'});
    assert.equal(read().world.map,'town');
    send({travel:'meadow'});send();tick();
    assert.equal(read().companion.mode,mode);
    assert.equal(hp(read()),50);
    send({attack:true});tick(50);
    assert.equal(hp(read()),50); // The owner's first attack is still on cooldown.
    tick(500);send({attack:true});tick();
    assert.equal(hp(read()),34);
  }
});
