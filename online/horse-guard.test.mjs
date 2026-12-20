import test from 'node:test';
import assert from 'node:assert/strict';
import {CONFIG,createWorld} from './server.mjs';
import {demoTeam,RECOVERY} from './stable.mjs';
import {fresh} from './progress.mjs';
import {study} from './skills.mjs';

function rider({map='meadow',hp=30,save=()=>{},skillUses}={}){
  const world=createWorld(save,()=>.9,save,undefined,{saveGroup:save});
  const team=demoTeam(),horse=team[2].id;
  team[2].hp=hp;
  team[2].skillUses=skillUses;
  const owner=world.join('Rider',{id:'rider',team,info:{...fresh(),mp:0}},map);
  let now=Date.now(),seq=0;
  const read=(p=owner)=>world.state(p.token,now);
  const send=(cmd,p=owner)=>world.input(p.token,{seq:++seq,...cmd},now);
  const tick=(ms=CONFIG.tickMs)=>world.tick(now+=ms);
  const fx=kind=>read().fx.filter(f=>f[1]===now&&f[5]===kind).map(f=>f[4]);
  const enable=()=>send({skill:{type:'petAuto',petId:horse,enabled:true}});
  function protect(){
    const ally=world.join('Helper',{id:'helper',info:study(fresh(),'shield').info},map);
    send({social:{type:'meetInvite',peer:ally.id,group:null}});
    send({social:{type:'join',key:read(ally).social.invite.key}},ally);
    const group=read().social.party.id;
    if(map==='meadow'){
      send({target:1});
      send({hunt:{type:'mark',group,target:1}});
    }
    send({skill:{type:'cast',key:'shield',slot:0,group}},ally);
    assert.deepEqual(read().partyVitals.map(v=>v.shield[0]),[18,18]);
    return {ally,group};
  }
  if(map==='field'){
    for(let i=0;i<10;i++){send({x:1});tick()}
  }
  send({pet:horse});
  return {read,send,tick,fx,enable,protect,horse};
}

test('horse guard requires an enabled attack, uses no mana and expires before its cooldown',()=>{
  const {read,send,tick,fx,enable,horse}=rider();
  const c=read().companion;
  assert.deepEqual([c.petId,c.key,c.name,c.enabled,c.cooldown],[horse,'horse','เกราะอาชา',false,14]);
  tick();
  assert.deepEqual([read().team[2].hp,read().companion.guard],[25,0]);
  enable();
  assert.equal(read().companion.guard,0);
  tick(1150);send({});tick();
  const first=read().companion;
  assert.deepEqual([first.guard,first.guardSeconds,first.wait],[12,8,14]);
  assert.deepEqual(fx('horseGuard'),[12]);
  assert.equal(read().progress.mp,0);
  tick(7999);
  assert.deepEqual([read().companion.guard,read().companion.guardSeconds],[12,1]);
  tick(1);
  assert.deepEqual([read().companion.guard,read().companion.guardSeconds,read().companion.wait],[0,0,6]);
  send({attack:true});
  assert.equal(read().progress.hp,96);
  assert.deepEqual(fx('horseBlock'),[]);
  tick(5999);
  assert.equal(read().companion.wait,1);
  send({});tick(1);
  assert.deepEqual(fx('horseGuard'),[12]);
  assert.equal(read().companion.wait,14);
});

test('only damage left after the horse guard spends a party shield and earns hunt credit',()=>{
  const {read,send,tick,fx,enable,protect}=rider();
  const {ally}=protect();
  enable();tick();
  assert.equal(read(ally).companion,null);
  for(const remaining of [8,4,0]){
    send({attack:true});
    assert.equal(read().companion.guard,remaining);
    assert.deepEqual(fx('horseBlock'),[4]);
    assert.deepEqual(fx('absorb'),[]);
    assert.equal(read().hunt.support,undefined);
    assert.equal(read().partyVitals[0].shield[0],18);
    tick(600);
  }
  send({attack:true});
  assert.deepEqual(fx('horseBlock'),[]);
  assert.deepEqual(fx('absorb'),[4]);
  assert.deepEqual(read().partyVitals.map(v=>v.shield[0]),[14,18]);
  assert.deepEqual(read(ally).hunt.support,[[0,0,0],[0,0,0,4]]);
  assert.equal(read().progress.hp,100);
});

test('poison uses the horse guard and a partial counter spends both shields only after saving',()=>{
  let fail=false;
  const {read,send,tick,fx,enable,protect}=rider({map:'field',save:()=>{if(fail)throw Error('disk')}});
  const {group}=protect();
  enable();tick();
  send({skill:{type:'practice',group,enabled:true}});
  send({skill:{type:'drill',group,status:'poison'}});
  tick(6000); // Three poison pulses at once.
  assert.deepEqual(fx('horseBlock'),[9]);
  assert.equal(read().companion.guard,3);
  assert.equal(read().partyVitals[0].shield[0],18);
  tick(50);
  const before=read();
  fail=true;send({attack:true});
  for(const key of ['companion','monster','progress','partyVitals','fx'])assert.deepEqual(read()[key],before[key],key);
  fail=false;send({attack:true});
  assert.deepEqual(fx('horseBlock'),[3]);
  assert.deepEqual(fx('absorb'),[1]);
  assert.deepEqual(fx('hurt'),[]);
  assert.equal(read().companion.guard,0);
  assert.equal(read().partyVitals[0].shield[0],17);
  assert.equal(read().progress.hp,100);
});

test('failed horse attack and failed recall restore the guard, cooldown, horse and target together',()=>{
  let fail=false;
  const {read,send,tick,fx,enable}=rider({map:'field',save:()=>{if(fail)throw Error('disk')}});
  enable();
  const before=read();
  fail=true;tick();
  for(const key of ['team','monster','companion','fx'])assert.deepEqual(read()[key],before[key],key);
  fail=false;tick();
  assert.deepEqual(fx('horseGuard'),[12]);
  const saved=read();
  fail=true;send({pet:null});
  assert.deepEqual(read().companion,saved.companion);
  assert.deepEqual(read().team,saved.team);
  fail=false;send({attack:true});
  assert.deepEqual(fx('horseBlock'),[4]);
  assert.equal(read().companion.guard,8);
});

test('travel, recall and swapping remove protection without resetting the horse deadline',()=>{
  for(const action of ['travel','recall','swap']){
    const {read,send,tick,enable,horse}=rider();
    enable();tick();
    assert.equal(read().companion.guard,12);
    if(action==='travel'){
      send({travel:'town'});send({travel:'meadow'});
    }else{
      send({pet:action==='recall'?null:read().team[0].id});
      if(action==='recall')assert.equal(read().companion,null);
      send({pet:horse});
    }
    const c=read().companion;
    assert.deepEqual([c.enabled,c.guard,c.guardSeconds,c.wait],[true,0,0,14],action);
    send({attack:true});
    assert.equal(read().progress.hp,96,action);
  }
});

test('a guard retains its cast strength through promotion and the next guard grows by one',()=>{
  const {read,send,tick,fx,enable}=rider({map:'field',skillUses:2});
  enable();tick();
  const c=read().companion;
  assert.deepEqual([c.level,c.xp,c.goal,c.guard,c.guardSeconds],[2,0,5,12,8]);
  assert.match(c.description,/13 หน่วย/);
  tick(13950);send({});tick();
  const next=read().companion;
  assert.deepEqual([next.xp,next.guard,next.guardSeconds,next.wait],[1,13,8,14]);
  assert.deepEqual(fx('horseGuard'),[13]);
  send({attack:true});
  assert.equal(read().companion.guard,9);
});

test('a fatal pet counter never grants protection and clears any surviving guard',()=>{
  for(const hp of [5,10]){
    let uses;
    const {read,send,tick,fx,enable,horse}=rider({hp,save:p=>{uses=p.team[2].skillUses}});
    enable();tick();
    if(hp===10){
      assert.equal(read().companion.guard,12);
      tick(1150);send({});tick();
    }
    assert.equal(read().companion,null);
    assert.equal(uses??0,hp===5?0:1);
    assert.equal(read().team[2].wait,RECOVERY/1000);
    assert.deepEqual(fx('horseGuard'),[]);
    send({pet:horse});
    assert.equal(read().companion,null);
    send({attack:true});
    assert.equal(read().progress.hp,96);
    assert.deepEqual(fx('horseBlock'),[]);
  }
});
