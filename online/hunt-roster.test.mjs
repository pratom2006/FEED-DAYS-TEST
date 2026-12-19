import test from 'node:test';
import assert from 'node:assert/strict';
import {CONFIG,createWorld} from './server.mjs';
import {fresh} from './progress.mjs';

// Use the normal movement and combat inputs. The departing teammate lands a
// real hit so replacing their damage with zero cannot pass a roster check.
function fight(){
  const world=createWorld(()=>{},()=>0);
  const [a,b,c]=['ดาว','เมฆ','ฝน'].map((name,i)=>{
    const info=fresh();
    if(i!==1)info.stats.STR=320;
    return world.join(name,{id:'hero'+i,info},'meadow');
  });
  let now=Date.now(),seq=0;
  const read=p=>world.state(p.token,now);
  const send=(p,cmd)=>world.input(p.token,{...cmd,seq:++seq},now);
  function invite(leader,guest,group=read(leader).social.party?.id??null){
    now+=900;
    send(leader,{social:{type:'meetInvite',peer:guest.id,group}});
    send(guest,{social:{type:'join',key:read(guest).social.invite.key}});
    assert.equal(read(guest).social.party.leader,leader.id);
  }
  invite(a,b);
  const {id:group,members:roster}=read(a).social.party;
  send(a,{target:1});
  send(a,{hunt:{type:'mark',group,target:1}});
  for(let i=0;i<8;i++){
    send(b,{x:1});
    world.tick(now+=CONFIG.tickMs);
  }
  send(b,{target:1,attack:true});
  assert.deepEqual(read(a).hunt.damage,[0,10]);
  const finish=p=>send(p,{target:1,attack:true});
  const leave=p=>send(p,{social:{type:'leave'}});
  const balances=()=>[a,b,c].map(p=>{
    const s=read(p);
    return [s.progress.xp,s.progress.gold,s.bag.slots.filter(Boolean).map(item=>item.id)];
  });
  return {a,b,c,group,roster,read,finish,leave,invite,balances};
}

test('a rejoin or late invitation never replays the previous party reward',()=>{
  const {a,b,c,roster,read,finish,leave,invite,balances}=fight();
  finish(a);
  const paid=balances();
  assert.deepEqual(paid.map(([xp,gold,items])=>[xp,gold,items.length]),[[13,3,1],[12,2,0],[0,0,0]]);
  assert.equal(read(b).hunt.status,'won');
  leave(b);
  assert.equal(read(b).hunt,null);
  assert.deepEqual(read(a).hunt.damage,[50,10]);
  invite(a,b);
  assert.equal(read(b).hunt,null);
  invite(a,c);
  for(const p of [b,c]){
    assert.equal(read(p).hunt,null);
    assert.deepEqual(read(p).rewards,[]);
  }
  const s=read(a);
  assert.equal(s.social.party.members.length,3);
  assert.deepEqual(s.hunt.roster,roster);
  assert.deepEqual(s.hunt.damage,[50,10]);
  assert.equal(s.rewards.length,1);
  assert.deepEqual(balances(),paid);
});

test('an outsider finishing the target does not inherit the ended hunt when later invited',()=>{
  const {a,b,c,group,roster,read,finish,invite,balances}=fight();
  finish(c);
  // Neither original hunter polls between target death and the new join.
  // Capturing the roster lazily in the first view would credit the newcomer.
  invite(a,c,group);
  const paid=balances();
  assert.deepEqual(paid.map(([xp,gold])=>[xp,gold]),[[0,0],[0,0],[25,5]]);
  assert.equal(read(c).hunt,null);
  for(const p of [a,b]){
    const s=read(p);
    assert.equal(s.hunt.status,'ended');
    assert.deepEqual(s.hunt.roster,roster);
    assert.deepEqual(s.hunt.damage,[0,10]);
    assert.deepEqual(s.rewards,[]);
    assert.equal(s.hunt.award,undefined);
  }
  assert.deepEqual(balances(),paid);
});

test('the remaining hunter retains the final result after the leader leaves',()=>{
  const {a,b,c,roster,read,finish,leave,invite,balances}=fight();
  finish(a);
  const paid=balances();
  leave(a);
  assert.equal(read(a).hunt,null);
  assert.equal(read(b).social.party.leader,b.id);
  invite(b,c);
  assert.equal(read(c).hunt,null);
  const {hunt,rewards}=read(b);
  assert.equal(hunt.status,'won');
  assert.deepEqual(hunt.roster,roster);
  assert.deepEqual(hunt.damage,[50,10]);
  assert.deepEqual([hunt.xp,hunt.gold],[12,2]);
  assert.deepEqual(hunt.award,rewards[0].award);
  assert.deepEqual(balances(),paid);
});
