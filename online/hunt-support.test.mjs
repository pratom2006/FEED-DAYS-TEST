import test from 'node:test';
import assert from 'node:assert/strict';
import {CONFIG,createWorld} from './server.mjs';
import {fresh} from './progress.mjs';
import {study} from './skills.mjs';

function hunt(save=()=>{}){
  const world=createWorld(save,()=>.9,save,undefined,{saveGroup:save});
  const spells=['mend','bloom','flow','rally','ward'];
  const [a,b,c]=[95,70,61].map((hp,i)=>{
    const info=spells.reduce((s,k)=>study(s,k).info,fresh());
    info.hp=hp;
    if(!i){info.stats.STR=320;info.mp=37}
    const id='hunter'+i;
    return world.join(id,{id,info},'meadow');
  });
  let now=Date.now(),seq=0;
  const read=p=>world.state(p.token,now);
  const send=(p,cmd)=>world.input(p.token,{seq:++seq,...cmd},now);
  function invite(peer){
    now+=900;
    send(a,{social:{type:'meetInvite',peer:peer.id,group:read(a).social.party?.id??null}});
    send(peer,{social:{type:'join',key:read(peer).social.invite.key}});
  }
  invite(b);invite(c);
  const group=read(a).social.party.id;
  const mark=target=>{
    send(a,{target});
    send(a,{hunt:{type:'mark',group,target}});
    assert.equal(read(a).hunt.id,target);
  };
  mark(1);
  const cast=(p,key,ally)=>send(p,{skill:{type:'cast',group,slot:spells.indexOf(key),key,ally:ally?.id}});
  const tick=()=>world.tick(now+=CONFIG.tickMs);
  return {a,b,c,send,read,cast,tick,mark,invite};
}

test('hunt recap keeps capped aid to others and counts each team buff once, even after the helper leaves',()=>{
  const {a,b,c,send,read,cast}=hunt();
  assert.equal(read(a).hunt.support,undefined);
  cast(b,'bloom');
  assert.deepEqual([a,b,c].map(p=>read(p).progress.hp),[100,88,79]);
  cast(b,'flow',a);
  assert.equal(read(a).progress.mp,40);
  cast(b,'rally');cast(b,'ward');
  const scores=[[0,0,0],[5+18,3,2],[0,0,0]];
  const active=read(c).hunt;
  assert.deepEqual(active.support,scores);
  assert.deepEqual(active.damage,[0,0,0]);
  assert.equal(active.guard,false);
  send(a,{target:1,attack:true});
  assert.equal(read(b).hunt.xp,8);
  cast(c,'mend',b);
  assert.equal(read(b).progress.hp,100);
  send(b,{social:{type:'leave'}});
  const result=read(c).hunt;
  assert.equal(result.status,'won');
  assert.deepEqual(result.roster.map(m=>m.id),[a.id,b.id,c.id]);
  assert.deepEqual(result.support,scores);
  assert.deepEqual(result.damage,[60,0,0]);
});

test('successful aid outside the mark radius is excluded for both sides of the cast',()=>{
  const {a,b,c,send,read,cast,tick}=hunt();
  // B stays within spell range of A but moves beyond the target's reward radius.
  for(let i=0;i<21;i++){send(b,{x:-1});tick()}
  send(b,{});
  assert.equal(read(b).hunt.inRange,false);
  assert.equal(read(a).hunt.near,2);
  cast(b,'mend',a);
  assert.equal(read(a).progress.hp,100);
  cast(a,'flow',b);
  assert.equal(read(b).progress.mp,40);
  assert.equal(read(a).hunt.support,undefined);
  cast(a,'bloom');
  assert.deepEqual([b,c].map(p=>read(p).progress.hp),[88,79]);
  assert.deepEqual(read(c).hunt.support,[[18,0,0],[0,0,0],[0,0,0]]);
});

test('failed group saves and repeated casts do not inflate aid, and changing marks resets it',()=>{
  let fail=true;
  const {a,b,c,cast,read,mark}=hunt(()=>{if(fail)throw Error('disk')});
  cast(c,'mend',b);
  assert.equal(read(b).progress.hp,70);
  assert.equal(read(a).hunt.support,undefined);
  fail=false;
  cast(c,'mend',b);
  cast(c,'mend',b);
  assert.equal(read(b).progress.hp,96);
  assert.deepEqual(read(a).hunt.support,[[0,0,0],[0,0,0],[26,0,0]]);
  mark(2);
  assert.equal(read(a).hunt.support,undefined);
});

test('a returning healer starts fresh while other totals follow the active roster',()=>{
  const {a,b,c,send,read,cast,invite}=hunt();
  cast(b,'mend',a);
  cast(c,'ward');
  assert.deepEqual(read(a).hunt.support,[[0,0,0],[5,0,0],[0,0,1]]);
  send(b,{social:{type:'leave'}});
  invite(b);
  assert.deepEqual(read(b).social.party.members.map(m=>m.id),[a.id,c.id,b.id]);
  assert.deepEqual(read(a).hunt.support,[[0,0,0],[0,0,1],[0,0,0]]);
  cast(b,'flow',a);
  assert.deepEqual(read(c).hunt.support,[[0,0,0],[0,0,1],[0,3,0]]);
});
