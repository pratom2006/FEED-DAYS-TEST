import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,CONFIG} from './server.mjs';
import {createMeadow,coveMap,meadowMap} from './meadow.mjs';
import {lineageSession} from './lineage.mjs';
import {fresh} from './progress.mjs';
import {study} from './skills.mjs';
import {receiver} from './public/wire.js';
import {createSolo} from '../play/solo.js';

const names=['ปูเสฉวนมุก','เต่าปะการัง','กระเบนสายฟ้า','ราชันปูไพลิน'];
const crab=38;
const mob=(s,id)=>s.herd.find(row=>row[0]===id);
const me=s=>s.players.find(p=>p.id===s.self);

// Use controller commands so map changes, movement and attacks go through the
// same validation as live sessions. Force a drop on each kill.
function scene(save=()=>{}){
  const w=createWorld(save,()=>0);
  let time=Date.now(),seq=0;
  function join(id,map='meadow',strength=0){
    const info=study(fresh(),'quake').info;
    info.stats.STR=strength;
    return w.join(id,{id,info},map);
  }
  const read=p=>w.state(p.token,time);
  const send=(p,cmd)=>w.input(p.token,{seq:++seq,...cmd},time);
  const tick=(ms=CONFIG.tickMs)=>w.tick(time+=ms);
  function stream(p){
    const wire=receiver();
    return ()=>{
      const query=new URLSearchParams({frame:wire.ack,herdDelta:1,motionDelta:1,dropDelta:1});
      return wire.read(JSON.parse(JSON.stringify(w.state(p.token,time,null,null,query))));
    };
  }
  return {join,read,send,tick,stream};
}

test('travel to the cove resets old locks and delta views, including on the return trip',()=>{
  const {join,read,send,tick,stream}=scene();
  const a=join('ดาว'),b=join('เมฆ'),frame=stream(a);
  send(a,{target:1});
  assert.equal(frame().target,1);
  send(a,{travel:'cove'});
  const s=frame();
  assert.deepEqual([s.world.map,s.world.width,s.world.height],['cove',1920,1280]);
  assert.deepEqual(s.world.species.map(spec=>spec.name),names);
  assert.deepEqual([s.target,s.monster,s.population.cove,s.population.meadow],[null,null,1,1]);
  assert.deepEqual(s.players.map(p=>p.id),[a.id]);
  assert.deepEqual([...new Set(s.herd.map(row=>row[1]))].sort(),[0,1,2]);
  assert.ok(s.herd.every(row=>row[0]>37&&row[4]===s.world.species[row[1]].hp));
  send(a,{attack:true,target:1,targetLife:1});
  assert.deepEqual(read(a).herd,s.herd,'a queued meadow attack must not retarget a crab');
  send(a,{target:crab,destination:{map:'cove',id:1,x:275,y:235}});
  for(let i=0;i<7;i++)tick();
  const moved=frame();
  assert.equal(me(moved).x,275);
  assert.equal(moved.target,crab);
  assert.deepEqual(moved.herd,read(a).herd);
  send(a,{travel:'meadow'});
  const back=frame();
  assert.equal(back.target,null);
  assert.deepEqual(back.herd,read(b).herd);
  send(a,{target:crab,attack:true});
  assert.equal(mob(read(b),1)[4],back.world.species[0].hp);
  for(const travel of ['field','cove','town','cove']){
    send(a,{travel});
    assert.equal(frame().world.map,travel);
  }
});

test('cove death pays once, keeps loot and hit effects local and respawns a new life',()=>{
  const {join,read,send,tick}=scene();
  const a=join('ดาว','cove',300),b=join('เมฆ','cove'),c=join('ฝน'),d=join('ลม','field');
  const spec=read(a).world.species[0];
  send(b,{target:crab});
  send(c,{target:1});
  send(a,{target:crab,targetLife:1,attack:true});
  const won=read(a);
  assert.equal(mob(won,crab),undefined);
  assert.deepEqual([won.progress.xp,won.progress.gold],[spec.xp,spec.gold]);
  assert.equal(read(b).target,null);
  assert.equal(read(b).drops[0].locked,true);
  assert.equal(read(b).reactions[0][1],crab);
  assert.equal(read(c).target,1);
  assert.equal(read(d).monster.count,0);
  for(const p of [c,d]){
    const s=read(p);
    assert.deepEqual([s.reactions,s.drops,s.progress.xp,s.progress.gold],[[],[],0,0]);
  }
  const {id,x,y}=won.drops[0];
  send(a,{destination:{id:1,map:'cove',x,y}});
  for(let i=0;i<8;i++)tick();
  send(a,{inventory:{type:'take',id}});
  assert.equal(read(a).bag.slots[0].id,id);
  assert.deepEqual(read(b).drops,[]);
  tick(spec.delay-8*CONFIG.tickMs-1);
  assert.equal(mob(read(a),crab),undefined);
  tick(1);
  assert.equal(read(a).lives[crab],2);
  send(a,{target:crab,targetLife:1,attack:true});
  assert.equal(mob(read(a),crab)[4],spec.hp);
  assert.equal(read(a).progress.gold,spec.gold);
});

test('failed area spell save restores all cove targets and MP before a clean retry',()=>{
  let fail=true;
  const {join,read,send}=scene(()=>{if(fail)throw Error('storage unavailable')});
  const a=join('ดาว','cove',300),b=join('เมฆ','cove'),c=join('ฝน');
  const before=read(a),other=read(c);
  const cmd={target:crab,skill:{type:'cast',slot:0,key:'quake'}};
  send(a,cmd);
  assert.deepEqual(read(a).herd,before.herd);
  assert.deepEqual(read(a).progress,before.progress);
  assert.deepEqual(read(a).drops,[]);
  assert.deepEqual(read(b).reactions,[]);
  fail=false;
  send(a,cmd);
  const won=read(a);
  assert.equal(won.progress.gold,3*before.world.species[0].gold);
  assert.equal(won.drops.length,3);
  assert.equal(read(b).spellCasts[0][1],a.id);
  assert.equal(read(c).spellCasts,undefined);
  assert.deepEqual(read(c).herd,other.herd);
  assert.deepEqual(read(c).reactions,[]);
});

test('crabs counter without chasing, turtles defend their group and rays attack on sight',()=>{
  const {join,read,send,tick}=scene();
  const a=join('ดาว','cove'),other=join('เมฆ');
  send(a,{target:crab,attack:true});
  tick();
  assert.equal(mob(read(a),crab)[5],false);
  const afterCounter=read(a).progress.hp;
  assert.ok(afterCounter<100);
  const walkTo=(id,x,y)=>{
    for(let i=0;i<110;i++){
      if(i%5===0)send(a,{destination:{id,map:'cove',x,y}});
      tick();
      if(read(a).walking===null)break;
    }
    const p=me(read(a));
    assert.deepEqual([p.x,p.y],[x,y]);
  };
  walkTo(1,580,395);
  const turtles=()=>read(a).herd.filter(row=>row[1]===1&&Math.hypot(row[2]-580,row[3]-395)<200);
  assert.deepEqual(turtles().map(row=>row[5]),[false,false,false]);
  assert.equal(read(a).progress.hp,afterCounter);
  send(a,{target:turtles()[0][0],attack:true});
  tick();
  assert.deepEqual(turtles().map(row=>row[5]),[true,true,true]);
  assert.ok(read(a).progress.hp<afterCounter);
  assert.equal(read(other).strikes,undefined);
  send(a,{travel:'town'});
  tick();
  send(a,{travel:'cove'});
  const hp=read(a).progress.hp;
  walkTo(2,850,205);
  const hit=read(a);
  assert.ok(hit.herd.some(row=>row[1]===2&&row[5]));
  assert.ok(hit.progress.hp<hp);
  for(let i=0;i<60&&!read(a).progress.ailments;i++)tick();
  const slowed=read(a);
  assert.equal(hp-slowed.progress.hp,3*hit.world.species[2].damage);
  assert.deepEqual(slowed.progress.ailments,{slow:4});
  assert.equal(read(other).strikes,undefined);
  assert.equal(read(other).progress.hp,100);
  send(a,{travel:'meadow'});
  assert.equal(read(a).progress.ailments,undefined);
});

test('party rallies to the cove, approaches its boss beyond the training bounds and splits rewards',()=>{
  const {join,read,send,tick}=scene();
  const a=join('ดาว','meadow',400),b=join('เมฆ','meadow',400),c=join('ฝน');
  const deer=read(c).bossState;
  send(a,{social:{type:'meetInvite',peer:b.id,group:null}});
  send(b,{social:{type:'join',key:read(b).social.invite.key}});
  const group=read(a).social.party.id;
  send(a,{hunt:{type:'mark',group,target:'boss'}});
  assert.match(read(a).notice,/ราชันกวางจันทรา/);
  send(a,{travel:'cove'});
  assert.equal(read(a).hunt,null);
  assert.doesNotMatch(read(a).notice,/ราชันกวางจันทรา/);
  send(a,{hunt:{type:'mark',group,target:'boss'}});
  const {id,serial}=read(a).hunt;
  assert.equal(read(b).hunt,null);
  send(b,{travel:{map:'cove',leader:a.id,group}});
  const spec=read(b).world.species[3];
  assert.deepEqual([read(b).hunt.serial,read(b).hunt.kind,read(b).hunt.hp],[serial,3,spec.hp]);
  const destination={id:1,map:'cove',mark:serial,group};
  for(let i=0;i<260;i++){
    for(const p of [a,b])send(p,{destination});
    if(read(a).targetInRange&&read(b).targetInRange)break;
    tick();
  }
  for(const p of [a,b]){
    const s=read(p);
    assert.ok(me(s).x>CONFIG.width);
    assert.deepEqual([s.hunt.near,s.target,s.targetInRange],[2,id,true]);
    assert.equal(mob(s,id)[4],spec.hp);
  }
  for(let i=0;i<60&&!read(a).bossWarning;i++)tick();
  assert.ok(read(a).bossWarning?.left>0);
  assert.equal(read(b).bossWarning.id,read(a).bossWarning.id);
  assert.equal(read(c).bossWarning,undefined);
  send(a,{attack:true,expectTarget:id});
  send(b,{attack:true,expectTarget:id});
  assert.equal(read(a).hunt.guard,true);
  for(let i=0;i<13;i++)tick();
  send(a,{attack:true,expectTarget:id});
  for(const p of [a,b]){
    const s=read(p);
    assert.equal(s.hunt.status,'won');
    assert.equal(s.hunt.damage[0]+s.hunt.damage[1],spec.hp);
    assert.equal(s.progress.gold,s.hunt.gold);
    assert.equal(s.hunt.xp,spec.xp/2);
    assert.equal(s.bossState[2],0);
    assert.equal(s.bossWarning,undefined);
    assert.equal(s.target,null);
  }
  assert.equal(read(a).progress.gold+read(b).progress.gold,spec.gold);
  assert.equal(Math.abs(read(a).progress.gold-read(b).progress.gold),1);
  assert.equal(read(c).bossState[2],deer[2]);
  assert.equal(read(c).hunt,null);
});

test('the unique lunar drop stays exclusive to the meadow boss even on a guaranteed roll',()=>{
  const lineage=lineageSession(null,null,()=>({}));
  const player={id:'ดาว'};
  function roll(map){
    const boss=createMeadow(map).markable({map:map.map},'boss');
    return lineage.roll(boss,[player],()=>0);
  }
  assert.equal(roll(coveMap),undefined);
  assert.equal(roll(meadowMap),player);
});

test('solo uses the same cove roster and keeps the kill reward after reopening the save',()=>{
  const data=new Map(),store={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
  const solo=createSolo(store);
  let seq=0,time=Date.now();
  const sync=cmd=>solo.sync('',{token:solo.token,seq:++seq,...cmd},time);
  const start=sync({travel:'cove'});
  assert.equal(start.world.map,'cove');
  assert.deepEqual(start.world.species.map(s=>s.name),names);
  let state=start;
  for(let i=0;i<12&&mob(state,crab);i++){
    state=sync({attack:true,target:crab,targetLife:1});
    solo.tick(time+=800);
  }
  assert.equal(mob(state,crab),undefined);
  solo.close();
  const next=createSolo(store);
  const saved=next.sync('',{token:next.token,seq:1},time);
  const spec=start.world.species[0];
  assert.equal(saved.self,start.self);
  assert.equal(saved.progress.gold,start.progress.gold+spec.gold);
  assert.equal(saved.progress.xp,start.progress.xp+spec.xp);
  next.close();
});

test('rejoining a five-player crab hunt requires a fresh guard hit and pays only nearby members',()=>{
  const {join,read,send,tick}=scene();
  const team=['ดาว','เมฆ','ฝน','ใบชา','ฟ้า'].map(name=>join(name,'cove',40));
  const lead=team[0],friend=team[1],near=team.slice(0,4),far=team[4];
  const invite=p=>{
    send(lead,{social:{type:'meetInvite',peer:p.id,group:read(lead).social.party?.id??null}});
    send(p,{social:{type:'join',key:read(p).social.invite.key}});
  };
  for(const p of team.slice(1)){tick(900);invite(p)}
  const group=read(lead).social.party.id;
  send(lead,{hunt:{type:'mark',group,target:'boss'}});
  const {id,serial}=read(lead).hunt;
  const destination={id:1,group,mark:serial,map:'cove'};
  for(let n=0;n<250;n++){
    for(const p of near)send(p,{destination});
    send(far,{});
    if(near.every(p=>read(p).targetInRange))break;
    tick();
  }
  const hit=p=>send(p,{attack:true,expectTarget:id,targetLife:1});
  hit(lead);hit(friend);
  assert.equal(read(lead).hunt.guard,true);
  assert.equal(read(far).hunt.guard,false);
  send(friend,{social:{type:'leave'}});
  assert.equal(read(lead).hunt.guard,false);
  invite(friend);
  assert.equal(read(friend).partyVitals.length,5);
  assert.equal(read(friend).hunt.guard,false,'the previous membership cannot activate guard');
  for(let i=0;i<12;i++)tick();
  hit(friend);
  assert.equal(read(lead).hunt.guard,true);
  for(let i=0;i<150&&read(lead).hunt.hp;i++){
    near.forEach(hit);
    send(far,{});
    tick();
  }
  const results=near.map(p=>read(p).hunt);
  assert.ok(results.every(h=>h.status==='won'&&h.near===4&&h.xp===90));
  assert.deepEqual(results.map(h=>h.gold).sort((a,b)=>a-b),[18,19,19,19]);
  assert.equal(results.filter(h=>h.award?.mine).length,1);
  assert.deepEqual([read(far).hunt.inRange,read(far).progress.xp,read(far).progress.gold],[false,0,0]);
});
