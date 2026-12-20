import test from 'node:test';
import assert from 'node:assert/strict';
import {CONFIG,createWorld} from './server.mjs';
import {demoTeam} from './stable.mjs';
import {fresh} from './progress.mjs';
import {emptyBag} from './loot.mjs';
import {petPotion} from './commerce.mjs';

function hunt({map='field',strength=200,save,saveGroup,animal,bag,solo=false}={}){
  const world=createWorld(save,()=>.9,undefined,undefined,{saveGroup},{solo});
  const info=fresh(),team=demoTeam();
  info.stats.STR=strength;
  Object.assign(team[0],animal);
  const owner=world.join('Owner',{id:'owner',info,team,bag},map);
  let now=Date.now(),seq=0;
  const tick=(ms=CONFIG.tickMs)=>world.tick(now+=ms);
  const read=(p=owner)=>world.state(p.token,now);
  function send(cmd,p=owner){
    world.input(p.token,{seq:++seq,...cmd},now);
    return seq;
  }
  function move(steps,p=owner){
    for(let i=0;i<Math.abs(steps);i++){send({x:Math.sign(steps)},p);tick()}
    send({},p);
  }
  function invite(horse={}){
    const team=demoTeam();
    Object.assign(team[2],{mode:'gather',...horse});
    const ally=world.join('Friend',{id:'friend',team},map);
    send({social:{type:'meetInvite',peer:ally.id,group:null}});
    send({social:{type:'join',key:read(ally).social.invite.key}},ally);
    send({pet:team[2].id},ally);
    return ally;
  }
  return {tick,read,send,move,invite,wolf:team[0].id,fox:team[1].id};
}

const points=s=>s.companion.bond.points;

test('solo gathering earns bond with the current animal only, never from commands or packet replay',()=>{
  const {move,send,tick,read,wolf,fox}=hunt({solo:true,animal:{mode:'gather',hp:16,bond:4}});
  move(10);send({pet:wolf});
  send({bond:100,companion:{bond:{points:100}},skill:{type:'petBond',petId:wolf,points:100}});
  send({inventory:{type:'petBond',version:0,petId:wolf,bond:100}});
  assert.equal(points(read()),4);
  const seq=send({attack:true}),first=read();
  assert.deepEqual([points(first),first.team[0].hp,first.team[0].maxHP,first.team[0].xp],[5,18,32,10]);
  tick(CONFIG.respawnMs);send({seq,attack:true});
  assert.equal(read().monster.hp,CONFIG.monsterHP);
  assert.equal(points(read()),5);
  send({pet:null});send({attack:true});
  assert.equal(read().monster.hp,0);
  tick(CONFIG.respawnMs);send({pet:fox});send({attack:true});
  assert.equal(points(read()),1);
  send({pet:wolf});
  assert.deepEqual([points(read()),read().team[0].hp],[5,18]);
});

test('four slimes and a boss give nine bond, including the party mount, without sharing pet XP',()=>{
  const {move,send,read,tick,invite,wolf}=hunt({animal:{mode:'gather'}});
  const ally=invite({hp:22});
  move(10);send({pet:wolf});
  for(let i=1;i<=4;i++){
    send({attack:true});
    assert.deepEqual([points(read()),points(read(ally))],[i,i]);
    tick(CONFIG.respawnMs);
  }
  assert.equal(read().monster.boss,true);
  send({attack:true});
  const a=read(),b=read(ally),pet=a.team[0],mount=b.team[2];
  assert.deepEqual([points(a),points(b),a.monster.hp],[9,9,0]);
  assert.deepEqual([pet.level,pet.xp,pet.hp,pet.maxHP],[3,10,36,36]);
  assert.deepEqual([mount.level,mount.xp,mount.hp,mount.maxHP],[1,0,24,32]);
});

test('party members out of range, away or in town do not earn bond',()=>{
  for(const reason of ['distance','idle','travel']){
    const {invite,send,tick,move,read,wolf}=hunt({animal:{mode:'gather'}});
    const ally=invite({bond:4});
    move(10);send({pet:wolf});
    if(reason==='distance')move(-15,ally);
    if(reason==='idle')tick(15001);
    if(reason==='travel')send({travel:'town'},ally);
    send({attack:true});
    const b=read(ally);
    assert.deepEqual([points(read()),points(b),b.progress.gold,b.team[2].maxHP],[1,4,0,30],reason);
  }
});

test('a failed solo reward restores an attack milestone and one retry powers up the next bite',()=>{
  const writes=[];
  const {move,send,tick,read,wolf}=hunt({solo:true,animal:{bond:19},save:p=>{
    if(p.operation==='reward'){
      writes.push(p.team[0].bond);
      if(writes.length===1)throw Error('storage');
    }
  }});
  move(10);send({pet:wolf});
  const before=read();
  send({attack:true});
  const failed=read();
  assert.deepEqual(failed.companion,before.companion);
  assert.deepEqual(failed.team,before.team);
  assert.equal(failed.monster.hp,CONFIG.monsterHP);
  send({attack:true});
  assert.deepEqual(writes,[20,20]);
  assert.deepEqual([points(read()),read().team[0].attack],[20,7]);
  tick(CONFIG.respawnMs);send({});tick();
  assert.equal(read().monster.hp,CONFIG.monsterHP-7);
  assert.equal(points(read()),20);
});

test('a single breath grants a different count to an ally near only the primary target',()=>{
  const animal={name:'มังกร',baseAttack:70,autoSkill:true};
  const {invite,move,send,tick,read,wolf}=hunt({map:'meadow',animal});
  const ally=invite();
  move(10);move(-8,ally);
  send({pet:wolf,target:1});tick();
  const a=read(),b=read(ally);
  assert.deepEqual([a.progress.xp,b.progress.xp],[63,12]);
  assert.deepEqual([points(a),points(b)],[3,1]);
});

test('one dragon breath commits three kills for both pets, reverting both bonuses on group failure',()=>{
  const drafts=[];
  const animal={name:'มังกร',baseAttack:70,autoSkill:true,bond:3};
  const {invite,move,send,tick,read,wolf}=hunt({map:'meadow',animal,saveGroup(...heroes){
    drafts.push(heroes.map(p=>[p.operation,p.team.find(c=>c.id===p.active.id).bond]));
    if(drafts.length===1)throw Error('disk');
  }});
  const ally=invite({bond:99});
  move(10);send({pet:wolf,target:1});
  const pair=()=>[read(),read(ally)].map(s=>[s.team,s.companion,s.progress.gold]);
  const before=pair();
  tick();
  assert.deepEqual(pair(),before);
  for(const s of [read(),read(ally)])assert.doesNotMatch(s.notice,/ความผูกพัน/);
  tick();
  const commit=[['reward',6],['reward',100]];
  assert.deepEqual(drafts,[commit,commit]);
  const a=read(),b=read(ally);
  assert.deepEqual([points(a),points(b),a.rewards.length,b.rewards.length],[6,100,3,3]);
  assert.deepEqual([a.team[0].level,a.team[0].xp,a.team[0].hp,a.team[0].maxHP],[2,10,34,34]);
  assert.deepEqual([b.team[2].attack,b.companion.bond.next],[8,null]);
  assert.match(a.notice,/คุ้นเคย.*EXP/);
  assert.match(b.notice,/คู่ใจ.*EXP/);
  assert.doesNotMatch(a.notice,/คู่ใจ/);
  assert.doesNotMatch(b.notice,/คุ้นเคย/);
});

test('a secondary kill saves the potion and bond HP bonus together, skipping a fallen dragon',()=>{
  for(const hp of [12,3]){
    const bag=emptyBag(),writes=[];
    bag.slots[0]={...petPotion,id:'dose'};
    const animal={name:'มังกร',autoSkill:true,autoPotion:50,hp,baseAttack:11,bond:49,
      gear:{armor:{id:'armor',petSlot:'armor'}}};
    const {move,send,tick,read,wolf}=hunt({map:'meadow',strength:40,animal,bag,save:p=>{
      if(p.operation==='reward')writes.push([p.team[0].bond,p.team[0].hp,p.bag.slots[0]?.id]);
    }});
    move(25);send({target:3,attack:true});
    assert.equal(read().herd.find(m=>m[0]===3)[4],10);
    send({pet:wolf,target:1});tick();
    const s=read();
    assert.equal(s.progress.xp,25);
    if(hp===3){
      assert.deepEqual(writes,[[49,0,'dose']]);
      assert.deepEqual([s.companion,s.team[0].wait,s.bagVersion],[null,600,0]);
    }else{
      // Three damage followed by +20 from a potion and +3 from the new rank.
      assert.deepEqual(writes,[[50,32,undefined]]);
      assert.deepEqual([points(s),s.team[0].hp,s.team[0].maxHP,s.bagVersion],[50,32,35,1]);
    }
  }
});
