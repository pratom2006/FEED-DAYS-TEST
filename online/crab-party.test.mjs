import test from 'node:test';
import assert from 'node:assert/strict';
import {CONFIG,createWorld} from './server.mjs';
import {emptyBag} from './loot.mjs';
import {fresh} from './progress.mjs';

const ring='แหวนก้ามไพลิน',armor='เกราะกระดองไพลิน';

// Go through the same movement, hunt and reward commands as a live party.
// A high STR fixture makes the killing blow and any retry a single input.
function party({lastSlot=false,saveGroup}={}){
  let now=Date.now(),seq=0,rolls=[],target;
  const world=createWorld(undefined,()=>rolls.shift()??0,undefined,undefined,{saveGroup});
  const team=['ดาว','เมฆ','ใบชา','ฟ้า','ฝน'].map((name,i)=>{
    const info=fresh(),bag=emptyBag();
    info.level=101;info.stats.STR=1000;
    if(lastSlot&&!i){
      info.hp=85;
      for(let j=0;j<bag.slots.length-1;j++)bag.slots[j]={id:'p'+j,name:'ยาแดง',tier:1,heal:10};
    }
    return world.join(name,{id:name,info,bag},'cove');
  });
  const read=i=>world.state(team[i].token,now);
  const states=()=>team.map((_,i)=>read(i));
  const send=(i,cmd)=>world.input(team[i].token,{seq:++seq,...cmd},now);
  const tick=(ms=CONFIG.tickMs)=>world.tick(now+=ms);
  send(0,{social:{type:'create'}});
  for(let i=1;i<team.length;i++){
    send(0,{social:{type:'invite',peer:team[i].id}});
    send(i,{social:{type:'join',key:read(i).social.invite.key}});
    tick(900);
  }
  const group=read(0).social.party.id;
  function approach(){
    send(0,{hunt:{type:'mark',group,target:'boss'}});
    const {id,serial}=read(0).hunt;
    target=id;
    const destination={id:serial,map:'cove',mark:serial,group};
    for(let n=0;n<260;n++){
      team.forEach((_,i)=>send(i,{destination}));
      if(team.every((_,i)=>read(i).targetInRange))break;
      tick();
    }
    assert.equal(read(0).hunt.near,5);
  }
  function hit(...values){
    rolls=values;
    send(4,{attack:true,expectTarget:target});
    return seq;
  }
  function respawn(){
    // Refresh all five sessions before the idle timeout.
    for(let left=read(0).world.species[3].delay;left>0;left-=10000){
      tick(Math.min(left,10000));
      team.forEach((_,i)=>send(i,{}));
    }
    approach();
  }
  approach();
  return {read,states,send,tick,hit,respawn};
}

test('a five-player crab hunt pays once and rotates equipment separately from eggs',()=>{
  const {hit,respawn,states,send,read}=party();
  hit(0,0,0,0,.45); // Egg to the leader, ring to the third player.
  for(const [i,s] of states().entries()){
    const {hunt,rewards:[row]}=s;
    assert.deepEqual([hunt.status,hunt.xp,hunt.gold,s.progress.xp,s.progress.gold],['won',72,15,72,15]);
    assert.deepEqual([hunt.award,hunt.bonusAward],[row.award,row.bonusAward]);
    assert.deepEqual([row.award.mine,row.bonusAward.mine,row.bonusAward.name],[i===0,i===2,ring]);
    assert.equal(hunt.drop,i===0?row.award.name:undefined);
    assert.equal(hunt.bonusDrop,i===2?ring:undefined);
    assert.equal(s.drops.length,0);
  }
  const {notice,hunt}=read(2);
  assert.ok(notice.includes(ring));
  send(2,{attack:true,expectTarget:hunt.id,targetLife:1});
  assert.equal(read(2).notice,notice);
  assert.equal(read(2).progress.xp,72);
  respawn();hit(0,0,.7); // Egg only.
  respawn();hit(.8,.15); // Armor only.
  const result=states(),bags=result.map(s=>s.bag.slots.filter(Boolean));
  assert.deepEqual(bags.map(b=>b.map(it=>it.egg?'egg':it.name)),[['egg'],['egg'],[ring],[armor],[]]);
  assert.equal(new Set(bags.flat().map(it=>it.id)).size,4);
  for(const [i,s] of result.entries()){
    assert.deepEqual(s.rewards.map(r=>r.award.owner),['ฟ้า','เมฆ','ดาว']);
    assert.equal(s.hunt.award.name,armor);
    assert.equal(s.hunt.award.mine,i===3);
    assert.equal(s.hunt.bonusAward,undefined);
  }
});

test('only one eligible party member leaves both drops on the ground for normal pickup',()=>{
  const {hit,read,send}=party();
  for(let i=0;i<4;i++)send(i,{travel:'town'});
  hit();
  const {hunt,drops,bag}=read(4);
  assert.deepEqual([hunt.near,hunt.xp,hunt.gold,hunt.award,hunt.bonusAward],[1,360,75,undefined,undefined]);
  assert.deepEqual(drops.map(d=>d.name),[hunt.drop,ring]);
  assert.equal(hunt.bonusDrop,ring);
  assert.ok(Math.hypot(drops[0].x-drops[1].x,drops[0].y-drops[1].y)>30);
  assert.equal(bag.slots.filter(Boolean).length,0);
  for(let i=0;i<4;i++){
    const s=read(i);
    assert.deepEqual([s.drops.length,s.rewards.length,s.progress.xp,s.progress.gold],[0,0,0,0]);
  }
});

test('a failed dual drop rolls back both turns, the last bag slot and the protected overflow',()=>{
  let saves=0;
  const {hit,read,states,send,tick}=party({lastSlot:true,saveGroup(){
    if(++saves===1)throw Error('write failed');
  }});
  const failed=hit();
  send(4,{seq:failed,attack:true,expectTarget:read(0).hunt.id});
  assert.equal(saves,1);
  for(const s of states()){
    assert.equal(s.hunt.hp,s.hunt.maxHP);
    assert.deepEqual([s.progress.xp,s.progress.gold,s.bagVersion,s.rewards.length,s.drops.length],[0,0,0,0,0]);
    assert.equal(s.bag.slots.at(-1),null);
  }
  hit();
  assert.equal(saves,2);
  const s=read(0);
  assert.ok(s.bag.slots.at(-1).egg);
  assert.deepEqual([s.hunt.award.ground,s.hunt.bonusAward.ground],[false,true]);
  assert.equal(s.drops.length,1);
  const [{id,name,x,y}]=s.drops;
  assert.deepEqual([name,s.drops[0].crabSlot],[ring,'ring']);
  for(let n=0;n<20;n++){
    for(const i of [0,1])send(i,{destination:{id:100,map:'cove',x,y}});
    tick();
  }
  assert.ok(read(0).drops[0].near);
  assert.ok(read(1).drops[0].locked);
  const take={inventory:{type:'take',id}};
  send(1,take);send(0,take);
  assert.equal(read(0).drops.length,1);
  send(0,{inventory:{type:'use',from:0,id:'p0',version:read(0).bagVersion}});
  send(0,take);send(0,take);
  assert.equal(read(0).drops.length,0);
  assert.equal(read(0).bag.slots[0].id,id);
  assert.equal(states().flatMap(p=>p.bag.slots).filter(it=>it?.id===id).length,1);
});
