import test from 'node:test';
import assert from 'node:assert/strict';
import {CONFIG,createWorld} from './server.mjs';
import {emptyBag} from './loot.mjs';
import {fresh} from './progress.mjs';

// A stationary target lets us test many kills without modifying server state.
// The fourth ordinary kill summons a boss on the next respawn.
function setup({size=2,full=false,db}={}){
  let now=Date.now(),seq=0,roll=0;
  const world=createWorld(()=>{},()=>roll,undefined,undefined,db);
  const members=Array.from({length:size},(_,i)=>{
    const info=fresh(),bag=emptyBag(),id='Hunter'+i;
    info.stats.STR=200;
    if(full&&i===0){
      info.hp=85;
      bag.slots=bag.slots.map((_,n)=>({id:'p'+n,name:'Potion',tier:1,heal:10}));
    }
    return world.join(id,{id,info,bag});
  });
  const leader=members[0],other=world.join('Observer');
  const read=p=>world.state(p.token,now);
  const send=(p,cmd)=>world.input(p.token,{seq:++seq,...cmd},now);
  const tick=ms=>world.tick(now+=ms);
  send(leader,{social:{type:'create'}});
  for(const m of members.slice(1)){
    send(leader,{social:{type:'invite',peer:m.id}});
    send(m,{social:{type:'join',key:read(m).social.invite.key}});
    tick(900);
  }
  assert.equal(read(leader).social.party.members.length,size);
  // Move everyone, including the observer, into range of the first drop.
  for(const p of [...members,other]){
    const s=read(p),x=s.players.find(q=>q.id===p.id).x;
    const steps=Math.round((s.monster.x-x)/(CONFIG.speed*CONFIG.tickMs/1000));
    for(let i=0;i<steps;i++){send(p,{x:1});tick(CONFIG.tickMs)}
    send(p,{});
  }
  function attack(p,value=0){
    roll=value;
    send(p,{attack:true});
    return seq;
  }
  const respawn=()=>{
    tick(CONFIG.respawnMs);
    for(const p of members){
      const s=read(p);
      if(s.world.map==='field')assert.ok(s.monster.hp>0);
    }
  };
  const items=p=>read(p).bag.slots.filter(Boolean);
  const gold=()=>members.map(p=>read(p).progress.gold);
  const counts=()=>members.map(p=>items(p).length);
  return {members,other,read,send,tick,attack,respawn,items,gold,counts};
}

test('three nearby members share every coin and rotate from a randomly selected first recipient',()=>{
  const {members,other,read,attack,respawn,items,gold,counts}=setup({size:3});
  const killer=members[2];
  attack(killer,.36);
  assert.deepEqual(gold(),[2,2,1]);
  assert.deepEqual(counts(),[0,1,0]);
  respawn();attack(killer);
  assert.deepEqual(counts(),[0,1,1]);
  respawn();attack(killer);
  assert.deepEqual(gold(),[5,5,5]);
  assert.deepEqual(counts(),[1,1,1]);
  assert.equal(new Set(members.flatMap(items).map(i=>i.id)).size,3);
  assert.deepEqual(members.map(p=>read(p).progress.xp),[24,24,27]);
  assert.equal(read(other).progress.gold+read(other).progress.xp,0);
  assert.equal(items(other).length+read(other).drops.length,0);
});

test('a missed drop consumes no item turn, and boss eggs rotate independently of ordinary loot',()=>{
  const {members:[a,b],read,attack,respawn,items,counts,gold}=setup();
  attack(b);
  respawn();attack(b,.9);
  assert.deepEqual(counts(),[1,0]);
  assert.deepEqual(gold(),[5,5]);
  respawn();attack(a);
  assert.deepEqual(counts(),[1,1]);
  respawn();attack(b);
  assert.deepEqual(counts(),[2,1]);
  respawn();assert.equal(read(a).monster.boss,true);
  attack(b);
  assert.ok(items(a).at(-1).egg);
  respawn();attack(a);
  assert.deepEqual(counts(),[3,2]);
  for(let i=0;i<3;i++){respawn();attack(a,.9)}
  respawn();attack(a);
  assert.ok(items(b).at(-1).egg);
  assert.deepEqual(counts(),[3,3]);
  assert.deepEqual(gold(),[25,25]);
});

test('a member on another map leaves ordinary solo pickup and currency intact',()=>{
  const {members:[a,b],other,send,attack,read,gold,counts}=setup();
  send(b,{travel:'town'});attack(a);
  assert.deepEqual(gold(),[5,0]);
  assert.deepEqual(counts(),[0,0]);
  assert.equal(read(a).drops[0].near,true);
  assert.equal(read(other).drops[0].locked,true);
  assert.equal(read(b).drops.length+read(b).progress.xp,0);
});

test('a full party skips the next two recipients when one travels and the other walks out of range',()=>{
  const {members:[,b,c,,e],send,tick,read,attack,respawn,counts,gold}=setup({size:5});
  attack(e);
  assert.deepEqual(gold(),[1,1,1,1,1]);
  assert.deepEqual(counts(),[1,0,0,0,0]);
  send(b,{travel:'town'});
  for(let i=0;i<42;i++){send(c,{x:-1});tick(CONFIG.tickMs)}
  send(c,{});
  respawn();attack(e);
  assert.deepEqual(counts(),[1,0,0,1,0]);
  assert.equal(gold().reduce((sum,n)=>sum+n,0),10);
  for(const p of [b,c]){
    assert.equal(read(p).progress.xp,5);
    assert.equal(read(p).progress.gold,1);
  }
});

test('a full bag reserves the assigned item for its owner, who can free a slot and take it once',()=>{
  const {members:[a,b],other,send,attack,read,items,counts}=setup({full:true});
  attack(b);
  const {id,locked,near}=read(a).drops[0];
  assert.deepEqual([locked,near],[false,true]);
  assert.equal(read(a).rewards[0].award.ground,true);
  assert.equal(read(b).rewards[0].award.mine,false);
  const take={inventory:{type:'take',id}};
  for(const p of [a,b,other])send(p,take);
  assert.deepEqual(counts(),[80,0]);
  assert.equal(read(b).drops[0].locked,true);
  assert.equal(items(other).length,0);
  send(a,{inventory:{type:'use',from:0,id:'p0',version:read(a).bagVersion}});
  send(a,take);send(a,take);
  assert.equal(items(a).filter(item=>item.id===id).length,1);
  assert.equal(read(b).drops.length,0);
});

test('a full-bag drop unlocks at 60 seconds and expires at 180 seconds',()=>{
  const {members:[,b],other,tick,attack,read}=setup({full:true});
  attack(b);
  tick(59999);assert.equal(read(other).drops[0].locked,true);
  tick(1);assert.equal(read(other).drops[0].near,true);
  tick(119999);assert.equal(read(other).drops.length,1);
  tick(1);assert.equal(read(other).drops.length,0);
});

test('failed group save and packet replay cannot advance a turn or duplicate a reward',()=>{
  let saves=0;
  const db={saveGroup(){if(++saves===2)throw Error('save failed')}};
  const {members:[a,b],send,read,respawn,attack,counts,gold}=setup({db});
  attack(b);respawn();
  const failed=attack(b);
  send(b,{seq:failed,attack:true});
  assert.equal(saves,2);
  assert.equal(read(a).monster.hp,CONFIG.monsterHP);
  assert.deepEqual(gold(),[3,2]);
  assert.deepEqual(counts(),[1,0]);
  assert.equal(read(b).bagVersion,0);
  assert.equal(read(a).drops.length,0);
  assert.equal(read(a).rewards.length,1);
  const retried=attack(b);
  respawn();send(b,{seq:retried,attack:true});
  assert.equal(saves,3);
  assert.deepEqual(gold(),[5,5]);
  assert.deepEqual(counts(),[1,1]);
  assert.deepEqual([read(a).bagVersion,read(b).bagVersion],[1,1]);
  assert.equal(read(a).monster.hp,CONFIG.monsterHP);
});

test('reward history is personal, newest first, bounded to five and cleared on leaving the party',()=>{
  const {members:[a,b],other,send,read,respawn,attack,items}=setup();
  attack(b);
  const award={name:items(a)[0].name,owner:'Hunter0',mine:true,ground:false};
  assert.deepEqual(read(a).rewards[0].award,award);
  assert.deepEqual(read(b).rewards[0].award,{...award,mine:false});
  for(let i=0;i<5;i++){respawn();attack(b,.9)}
  const rows=read(a).rewards;
  assert.equal(rows.length,5);
  assert.ok(rows.every(r=>r.count===2&&r.xp===12&&!r.award));
  assert.equal(rows[1].mob,'ราชาสไลม์');
  assert.deepEqual(rows.map(r=>r.gold),[2,3,2,3,2]);
  assert.deepEqual(read(other).rewards,[]);
  send(b,{social:{type:'leave'}});
  assert.deepEqual(read(b).rewards,[]);
  assert.deepEqual(read(a).rewards,rows);
});

test('a returning member joins behind existing hunters even when no item dropped during their absence',()=>{
  const {members:[a,b,c],send,read,respawn,attack,counts}=setup({size:3});
  attack(c);
  assert.deepEqual(counts(),[1,0,0]);
  send(b,{social:{type:'leave'}});
  send(a,{social:{type:'invite',peer:b.id}});
  send(b,{social:{type:'join',key:read(b).social.invite.key}});
  assert.deepEqual(read(b).rewards,[]);
  assert.deepEqual(read(b).social.party.members.map(m=>m.id),[a.id,c.id,b.id]);
  respawn();attack(b);
  assert.deepEqual(counts(),[1,0,1]);
  assert.equal(read(b).rewards[0].award.owner,'Hunter2');
});
