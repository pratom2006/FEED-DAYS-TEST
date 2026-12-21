import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,CONFIG} from './server.mjs';
import {fresh} from './progress.mjs';
import {study} from './skills.mjs';
import {emptyBag} from './loot.mjs';
import {makeGear} from './gear.mjs';
import {receiver} from './public/wire.js';

// Compare the decoded wire state to the uncompressed view for this exact
// player and time. The control read has no frame, so it cannot advance ack.
function game(){
  const world=createWorld(()=>{},()=>0);
  let now=Date.now();
  function join(name,strength=0,skill){
    const info=skill?study(fresh(),skill).info:fresh(),client=receiver();
    info.stats.STR=strength;
    const {token,id}=world.join(name,{id:name,info},'meadow');
    let seq=0;
    const input=cmd=>world.input(token,{seq:++seq,...cmd},now);
    function packet(compact=true){
      const params=new URLSearchParams('frame='+client.ack+'&dropDelta=1&motionDelta=1');
      if(compact)params.set('herdDelta','1');
      return JSON.parse(JSON.stringify(world.state(token,now,null,null,params)));
    }
    function poll(compact=true){
      const frame=packet(compact),view=client.read(frame),full=world.state(token,now);
      for(const key of ['herd','bossState','target','targetInRange']){
        assert.deepEqual(view[key],full[key],key+' on frame '+frame.frame);
      }
      assert.equal(view.castDistance??null,full.castDistance??null,'distance on frame '+frame.frame);
      if(!frame.base&&full.herd)assert.deepEqual(frame.set.herd,full.herd);
      return {view,base:frame.base,changes:frame.set.herd};
    }
    return {id,input,packet,poll};
  }
  return {join,tick(ms=CONFIG.tickMs){now+=ms;world.tick(now)}};
}

test('a compact meadow session recovers a lost reply independently of a legacy viewer',()=>{
  const {join,tick}=game(),a=join('New'),b=join('Old');
  const first=a.poll().view;
  assert.deepEqual(first.herd,b.poll(false).view.herd);
  assert.equal(a.poll().changes,undefined);
  tick();
  const lost=a.packet();
  assert.equal(typeof lost.set.herd,'string');
  assert.ok(Array.isArray(b.poll(false).changes));
  tick();
  const repaired=a.poll(),old=b.poll(false);
  assert.equal(repaired.base,0);
  assert.ok(old.base>0);
  assert.deepEqual(repaired.view.herd,old.changes);
  tick();
  assert.equal(typeof a.poll().changes,'string');
  assert.equal(a.poll(false).base,0);
  tick();
  assert.ok(Array.isArray(a.poll(false).changes));
  assert.equal(a.poll().base,0);
  a.input({travel:'town'});
  assert.equal(a.poll().view.herd,undefined);
  tick();
  a.input({travel:'meadow'});
  assert.equal(a.poll().base,0);
  tick();
  assert.equal(typeof a.poll().changes,'string');
});

test('shared hits update HP, clear locks on death and restore only living rows on respawn',()=>{
  const {join,tick}=game(),a=join('Hunter'),b=join('Scout');
  const initial=a.poll().view;
  b.input({target:1});
  assert.equal(b.poll(false).view.target,1);
  a.input({target:1,attack:true});
  const hit=a.poll();
  assert.equal(typeof hit.changes,'string');
  assert.equal(hit.view.target,1);
  assert.equal(hit.view.targetInRange,true);
  assert.equal(hit.view.herd[0][4],50);
  assert.deepEqual(b.poll(false).changes,hit.view.herd);
  for(let i=0;i<5;i++){
    tick(600);
    a.input({target:1,attack:true});
  }
  const death=a.poll().view;
  assert.equal(death.target,null);
  assert.equal(death.herd.some(([id])=>id===1),false);
  const observer=b.poll(false);
  assert.equal(observer.view.target,null);
  assert.deepEqual(death.herd,observer.changes);
  tick(4999);
  assert.ok(!a.poll().view.herd.some(([id])=>id===1));
  tick(1);
  const restored=a.poll().view;
  assert.deepEqual(restored.herd[0],[1,0,310,235,60,false]);
  assert.equal(restored.target,null);
  assert.equal(initial.herd[0][4],60);
  assert.equal(hit.view.herd[0][4],50);
});

test('one area hit removes an entire pack and a single update brings back all three IDs',()=>{
  const {join,tick}=game(),a=join('Caster',80,'quake');
  const first=a.poll().view.herd;
  a.input({target:1,skill:{type:'cast',key:'quake',slot:0}});
  const killed=a.poll();
  assert.equal(typeof killed.changes,'string');
  assert.deepEqual(killed.view.herd,first.slice(3));
  assert.equal(killed.view.drops.length,3);
  tick(5000);
  const alive=a.poll().view;
  assert.deepEqual(alive.herd.slice(0,3),first.slice(0,3));
  assert.equal(alive.drops.length,3);
});

test('patrolling monsters leave and re-enter the camera without stale rows or a stale lock',()=>{
  const {join,tick}=game(),a=join('Walker');
  a.input({target:1});
  const start=a.poll().view;
  assert.equal(start.target,1);
  function walk(x){
    let view;
    for(let i=0;i<125;i++){
      a.input({x});
      tick();
      ({view}=a.poll());
    }
    return view;
  }
  const far=walk(1);
  assert.ok(!far.herd.some(([id])=>id===1));
  assert.ok(far.herd.some(([id])=>id===7));
  assert.equal(far.target,null);
  const back=walk(-1);
  assert.ok(back.herd.some(([id])=>id===1));
  assert.ok(!back.herd.some(([id])=>id===7));
  assert.equal(back.target,null);
});

test('a boss chase, kill and respawn agree with the independent map-wide boss timer',()=>{
  const {join,tick}=game(),a=join('Hunter',600);
  let view=a.poll().view;
  for(let i=0;i<140;i++){
    const me=view.players.find(p=>p.id===a.id);
    const [x,y]=view.bossState,dx=x-me.x,dy=y-me.y,d=Math.hypot(dx,dy);
    if(d<78)break;
    a.input({x:dx/d,y:dy/d});
    tick();
    ({view}=a.poll());
  }
  assert.equal(view.herd.find(([id])=>id===37)[5],true);
  a.input({target:37,attack:true});
  const dead=a.poll().view;
  assert.deepEqual(dead.bossState.slice(2),[0,60]);
  assert.ok(!dead.herd.some(([id])=>id===37));
  tick(59999);
  assert.deepEqual(a.poll().view.bossState.slice(2),[0,1]);
  tick(1);
  const alive=a.poll().view;
  assert.deepEqual(alive.bossState.slice(2),[600,0]);
  assert.deepEqual(alive.herd.find(([id])=>id===37),[37,3,960,440,600,false]);
});

test('attack reach follows the selected monster and sends just one clear when returning to nearest',()=>{
  const {join}=game(),a=join('Fighter',0,'rush');
  assert.equal(a.poll().view.castDistance,undefined); // nearest is 75 away
  a.input({target:2});
  const locked=a.poll().view;
  assert.equal(locked.target,2);
  assert.equal(locked.castDistance,195); // ceil(hypot(184,64))
  assert.equal(Object.hasOwn(a.packet().set,'castDistance'),false);
  const recovered=a.poll(); // the previous packet was never acknowledged
  assert.equal(recovered.base,0);
  assert.equal(recovered.view.castDistance,195);
  a.input({target:null});
  const nearest=a.poll();
  assert.ok(nearest.base);
  assert.equal(nearest.view.target,null);
  assert.equal(nearest.view.castDistance,null);
  assert.equal(Object.hasOwn(a.packet().set,'castDistance'),false);
});

test('normal reach alone drives the shared distance even with an empty or support-only bar',()=>{
  for(const skill of [undefined,'leaf','mend']){
    const {join}=game(),b=join('Hero',0,skill);
    assert.equal(b.poll().view.castDistance,undefined);
    b.input({target:2});
    const view=b.poll().view;
    assert.equal(view.target,2);
    assert.equal(view.castDistance,195);
    assert.equal(view.castDistance-view.progress.attackRange,100);
    assert.ok(!Object.hasOwn(b.packet().set,'castDistance'));
    b.input({target:null});
    const baseline=b.poll();
    assert.equal(baseline.base,0);
    assert.equal(baseline.view.castDistance,undefined);
  }
});

test('weapon swaps share the skill distance and remove it once when every attack reaches',()=>{
  for(const rush of [false,true]){
    const w=createWorld(),bag=emptyBag(),info=rush?study(fresh(),'rush').info:fresh();
    bag.equipped.weapon={...makeGear(0,1),id:'sword'};
    bag.slots[0]={...makeGear(14,1),id:'spear'};
    bag.slots[1]={...makeGear(15,1),id:'bow'};
    const {token}=w.join('Tester',{id:'T',bag,info}),client=receiver(),now=Date.now();
    let seq=0;
    function poll(from,id){
      if(id)w.input(token,{seq:++seq,inventory:{type:'equip',from,id,version:seq-1}},now);
      const params=new URLSearchParams('frame='+client.ack);
      const packet=JSON.parse(JSON.stringify(w.state(token,now,null,null,params)));
      const view=client.read(packet);
      return {view,set:packet.set};
    }
    assert.equal(poll().view.castDistance,147);
    const spear=poll(0,'spear');
    assert.equal(spear.view.progress.attackRange,135);
    assert.equal(spear.view.castDistance,147);
    assert.ok(!Object.hasOwn(spear.set,'castDistance'));
    const bow=poll(1,'bow');
    assert.equal(bow.view.progress.attackRange,240);
    assert.equal(bow.view.castDistance,rush?147:null);
    assert.equal(Object.hasOwn(bow.set,'castDistance'),!rush);
    assert.ok(!Object.hasOwn(poll().set,'castDistance'));
    const sword=poll(0,'sword');
    assert.equal(sword.view.progress.attackRange,95);
    assert.equal(sword.view.castDistance,147);
  }
});

test('the training target uses fractional cast geometry and ignores unequipped attacks',()=>{
  const w=createWorld(),now=Date.now(),info=study(fresh(),'wave').info;
  // The bow can already reach. Isolate the range of the equipped skill.
  const bag=emptyBag();
  bag.equipped.weapon={...makeGear(15,1),id:'bow'};
  const {token}=w.join('Archer',{id:'Archer',info,bag});
  const read=ms=>w.state(token,now+ms);
  assert.equal(read(0).castDistance,147);
  w.input(token,{seq:1,x:.1,y:0},now);
  w.tick(now+50);
  w.tick(now+100);
  // 145.035... is still out of reach despite rounding to 145 on screen.
  assert.equal(read(100).castDistance,146);
  w.tick(now+150);
  assert.equal(read(150).castDistance,undefined);
  const spare=study(fresh(),'rush').info;
  spare.book.bar[0]=null;
  const other=w.join('Spare',{id:'Spare',info:spare,bag:structuredClone(bag)});
  assert.equal(w.state(other.token,now+150).castDistance,undefined);
});
