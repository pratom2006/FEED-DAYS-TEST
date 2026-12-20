import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,CONFIG} from './server.mjs';
import {fresh} from './progress.mjs';
import {study} from './skills.mjs';

// Walk into the actual patrols. Extra HP keeps the test focused on status
// rotation, independent of the number of nearby wolves attacking the tank.
function encounter({solo=false,shieldLevel=1,save=()=>{}}={}){
  const w=createWorld(save,()=>.9,undefined,undefined,undefined,{solo});
  let now=Date.now(),seq=0;
  const [a,b]=['Front','Rear'].map(id=>{
    const info=study(study(fresh(),'cleanse').info,'shield').info;
    info.book.known.shield.level=shieldLevel;
    info.stats.VIT=240;info.hp=1300;
    return w.join(id,{id,info},'meadow');
  });
  const read=p=>w.state(p.token,now);
  const send=(p,cmd)=>w.input(p.token,{seq:++seq,...cmd},now);
  const tick=(ms=CONFIG.tickMs)=>w.tick(now+=ms);
  send(a,{social:{type:'meetInvite',peer:b.id,group:null}});
  send(b,{social:{type:'join',key:read(b).social.invite.key}});
  const group=read(a).social.party.id;
  send(a,{hunt:{type:'mark',group,target:'boss'}});
  function walk(){
    for(let i=0;i<125;i++){
      for(const p of [a,b]){
        const me=read(p).players.find(q=>q.id===p.id);
        const x=960-me.x,y=440-me.y,d=Math.hypot(x,y);
        send(p,d>18?{x:x/d,y:y/d}:{});
      }
      tick();
    }
  }
  const cast=(p,key='cleanse')=>send(p,{skill:{type:'cast',key,slot:key==='shield'?1:0,group}});
  return {a,b,read,send,cast,tick,walk};
}

test('the deer rotates control effects while wolves inflict separate poison, even without party membership',()=>{
  const {a,b,read,send,tick,walk}=encounter();
  walk();
  const controls=[];
  let poisoned=false;
  for(let i=0;i<12;i++){
    tick(1400);
    const statuses=read(a).progress.ailments??{};
    if(statuses.poison)poisoned=true;
    for(const k of ['slow','silence','root','stun']){
      if(statuses[k]&&controls.at(-1)!==k)controls.push(k);
    }
    if(i===1){
      assert.ok(statuses.poison);
      send(a,{social:{type:'leave'}});
      assert.deepEqual(read(a).progress.ailments,statuses);
      assert.equal(read(b).partyVitals.length,1);
    }
  }
  assert.ok(poisoned);
  assert.deepEqual(controls,['slow','silence','root','stun']);
  send(a,{travel:'town'});
  assert.equal(read(a).progress.ailments,undefined);
});

test('a learned cleanse counts only committed aid and preserves the locked target and shield',()=>{
  let reject=false;
  const {a,b,read,send,cast,tick,walk}=encounter({save:p=>{
    if(reject&&p.operation==='support')throw Error('disk');
  }});
  walk();tick(1400);tick(1400);
  assert.equal(read(b).hunt.near,2);
  const id=read(b).hunt.id;
  send(b,{target:id});
  cast(b,'shield');
  const before=read(b);
  assert.deepEqual(before.partyVitals[0].ailments,{slow:3,poison:6});
  reject=true;
  cast(b);
  assert.deepEqual(read(b).partyVitals,before.partyVitals);
  assert.equal(read(b).hunt.support,undefined);
  assert.equal(read(b).progress.mp,30);
  reject=false;
  cast(b);
  const after=read(b);
  assert.equal(after.target,id);
  assert.equal(after.progress.mp,22);
  assert.equal(after.skills.known[0].xp,1);
  assert.equal(after.skills.known[0].wait,12);
  assert.equal(read(a).progress.ailments,undefined);
  assert.deepEqual(after.partyVitals[0].shield,[18,12]);
  assert.deepEqual(after.hunt.support,[[0,0,0],[0,0,0,0,2]]);
  assert.deepEqual(after.hunt.damage,[0,0]);
  cast(b);tick(1400);
  assert.deepEqual(read(b).hunt.support[1],[0,0,0,18,2]);
  assert.equal(read(b).progress.mp,22);
});

test('the third deer strike counts when one HP penetrates the shield, but not when fully blocked',()=>{
  for(const shieldLevel of [1,4]){
    const {a,b,read,cast,tick,walk}=encounter({shieldLevel});
    walk();
    // The wolf hits for 7 first, leaving 11 or 12 against a 12 point deer hit.
    const hp=read(a).progress.hp,full=shieldLevel===4;
    cast(b,'shield');tick(1400);
    const state=read(a);
    assert.deepEqual(state.fx.filter(row=>row[5]==='absorb').map(row=>row[4]),[7,full?12:11]);
    assert.equal(hp-state.progress.hp,full?0:1);
    assert.equal(state.progress.ailments?.slow,full?undefined:4);
    if(full){
      tick(1400);
      assert.equal(read(a).progress.ailments.slow,4);
    }
  }
});

test('a failed impact save cannot inflict poison or advance the deer rotation',()=>{
  let reject=false;
  const {a,read,tick,walk}=encounter({save:()=>{if(reject)throw Error('disk')}});
  walk();
  const before=read(a);
  reject=true;
  tick(1400);
  assert.deepEqual(read(a).progress,before.progress);
  reject=false;
  tick(1400);
  assert.deepEqual(read(a).progress.ailments,{slow:4});
});

test('solo mode retains its original meadow damage without hostile statuses',()=>{
  const {a,read,tick,walk}=encounter({solo:true});
  walk();
  for(let i=0;i<10;i++){
    tick(1400);
    assert.equal(read(a).progress.ailments,undefined);
  }
  assert.ok(read(a).progress.hp<1200);
});
