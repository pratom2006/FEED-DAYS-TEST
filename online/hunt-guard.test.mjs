import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,CONFIG} from './server.mjs';
import {fresh} from './progress.mjs';
import {study} from './skills.mjs';
import {makeGear} from './gear.mjs';
import {emptyBag} from './loot.mjs';

// All movements, casts, hits and retaliation use the public world commands.
function hunt({bow=false}={}){
  const w=createWorld(()=>{},()=>.99);
  const heroes=['lead','friend','other'].map(id=>{
    const bag=emptyBag(),info=study(fresh(),'spark').info;
    if(bow&&id==='friend')bag.equipped.weapon={...makeGear(15,1),id:'bow'};
    return w.join(id,{id,info,bag},'meadow');
  });
  const [a,b,c]=heroes;
  let now=Date.now(),seq=0;
  const state=p=>w.state(p.token,now);
  const send=(p,body)=>w.input(p.token,{seq:++seq,...body},now);
  const tick=(ms=CONFIG.tickMs)=>w.tick(now+=ms);
  send(a,{social:{type:'meetInvite',peer:b.id,group:null}});
  send(b,{social:{type:'join',key:state(b).social.invite.key}});
  const group=state(a).social.party.id;
  send(a,{hunt:{type:'mark',group,target:'boss'}});
  const target=state(a).hunt.id;
  for(let i=0;i<150;i++){
    const s=state(a);
    let ready=true;
    for(const p of heroes){
      const me=s.players.find(h=>h.id===p.id);
      const x=s.hunt.x-me.x,y=s.hunt.y-me.y,d=Math.hypot(x,y);
      if(d>25){send(p,{x:x/d,y:y/d});ready=false}
      else send(p,{});
    }
    if(ready)break;
    tick();
  }
  for(const p of heroes){
    send(p,{target});
    assert.equal(state(p).targetInRange,true);
  }
  const strike=p=>send(p,{attack:true});
  const cast=p=>send(p,{skill:{type:'cast',slot:0,key:'spark'}});
  const lost=p=>{
    const hp=state(p).progress.hp;
    tick(1400); // reach the next boss strike without hitting twice
    // A wolf can strike on the same tick. Resolve all damage against actual
    // HP, then isolate the boss hit (the last creature in the meadow tick).
    const s=state(p),hits=s.fx.filter(f=>f[1]===now&&f[5]==='hurt');
    assert.equal(hp-s.progress.hp,hits.reduce((sum,f)=>sum+f[4],0));
    assert.match(s.notice,/ราชันกวางจันทรา/);
    return hits.at(-1)[4];
  };
  return {a,b,c,state,send,strike,cast,tick,lost};
}

test('combined direct hits protect both nearby hunters for three seconds and reduce an actual deer strike',()=>{
  const {a,b,state,strike,cast,tick,lost}=hunt();
  assert.equal(state(a).hunt.guard,false);
  strike(a);cast(a);
  assert.equal(state(b).hunt.guard,false,'two hits from the same player do not qualify');
  cast(b);
  assert.equal(state(a).hunt.guard,true);
  assert.equal(state(b).hunt.guard,true);
  assert.equal(lost(b),9);
  tick(1599);
  assert.equal(state(a).hunt.guard,true);
  tick(2);
  assert.equal(state(b).hunt.guard,false);
  assert.equal(lost(b),12);
});

test('the second hunter’s arrow enables guard only at impact',()=>{
  const {a,b,state,strike,tick}=hunt({bow:true});
  strike(a);strike(b);
  const shot=state(b).players.find(q=>q.id===b.id).shot;
  assert.ok(shot);
  tick(160);tick(shot[4]-1);
  assert.equal(state(a).hunt.guard,false);
  tick(1);
  assert.equal(state(a).hunt.guard,true);
});

test('pet contributions and hits by outsiders cannot substitute for a second hunter',()=>{
  const {a,b,c,state,send,strike,tick,lost}=hunt();
  strike(a);strike(c);
  send(b,{pet:state(b).team[0].id});
  tick();
  assert.ok(state(a).hunt.damage[1]>0,'the pet did contribute damage');
  assert.equal(state(a).hunt.guard,false);
  assert.equal(state(c).hunt,null);
  assert.equal(lost(b),12);
});

test('outsiders receive full boss damage even while another party has guard',()=>{
  const {a,b,c,state,strike,lost}=hunt();
  strike(a);strike(b);strike(c);
  assert.equal(state(a).hunt.guard,true);
  assert.equal(state(c).hunt,null);
  assert.equal(lost(c),12);
});

test('leaving or switching maps removes the second hit from active protection immediately',()=>{
  for(const action of [{social:{type:'leave'}},{travel:'town'}]){
    const {a,b,state,strike,send,lost}=hunt();
    strike(b);strike(a);
    assert.equal(state(a).hunt.guard,true);
    send(b,action);
    assert.equal(state(a).hunt.guard,false);
    assert.equal(state(b).hunt,null);
    assert.equal(lost(a),12);
  }
});
