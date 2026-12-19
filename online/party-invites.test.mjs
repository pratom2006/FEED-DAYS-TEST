import test from 'node:test';
import assert from 'node:assert/strict';
import {community} from './social.mjs';

// Drive the same check -> action -> view sequence as a full world sync.
function setup(){
  let now=1000;
  const social=community(()=>{});
  const players=Array.from('abcdefg',id=>{
    const p={id,name:'Hero '+id,map:'town',lastSeen:now};
    social.join(p);
    return p;
  });
  function active(p){social.check(p,now,true);p.lastSeen=now}
  function read(p,known){
    active(p);
    return social.view(p,known===undefined?undefined:String(known),now);
  }
  function send(p,type,other={}){
    active(p);
    return social.action(p,{type,...other},now);
  }
  const invite=(p,q,group=null)=>send(p,'meetInvite',{peer:q.id,group});
  const accept=p=>send(p,'join',{key:read(p).invite.key});
  return {players,read,send,invite,accept,exit:social.leave,
    can:(p,goal)=>social.canRally(p,goal,now),step:ms=>{now+=ms}};
}

test('meetInvite creates a party once, requires consent and hides pending identities from other members',()=>{
  const {players:[a,b,c],read,invite,send,step,accept}=setup();
  const rev=read(a).rev;
  invite(a,b);
  const first=read(a,rev);
  assert.deepEqual(first.party.members.map(p=>p.id),[a.id]);
  assert.deepEqual(first.party.pending,[b.id]);
  assert.equal(read(b).party,null);
  const invitation=read(b).invite;
  assert.equal(invitation.remainingMs,30000);
  assert.equal(read(a,first.rev),undefined);
  send(b,'join',{key:'old'});
  assert.deepEqual(read(b).invite,invitation);
  accept(b);
  const {party}=read(a,first.rev);
  assert.equal(party.id,first.party.id);
  assert.deepEqual(party.pending,[]);
  assert.equal(party.members.length,2);
  invite(a,c,party.id);
  assert.equal(read(c).invite,null,'rate limit');
  step(800);
  invite(b,c,party.id);
  assert.equal(read(c).invite,null,'leader only');
  invite(a,c,null);
  assert.equal(read(c).invite,null,'stale party');
  invite(a,c,party.id);
  assert.deepEqual(read(a).party.pending,[c.id]);
  assert.equal(Object.hasOwn(read(b).party,'pending'),false);
  assert.equal(read(c).invite.from.id,a.id);
});

test('failed quick invitations leave no party and cannot overwrite an active invitation',()=>{
  const {players:[a,b,c,d],read,invite,send,step}=setup();
  invite(a,a);
  send(a,'meetInvite',{peer:b.id});
  invite(a,b,'old');
  invite(a,{id:'absent'});
  assert.equal(read(a).party,null);
  invite(c,b);
  const original=read(b).invite;
  invite(a,b);
  invite(a,c);
  invite(b,d);
  assert.equal(read(a).party,null);
  assert.equal(read(b).party,null);
  assert.deepEqual(read(b).invite,original);
  assert.equal(read(d).invite,null);
  step(15001);
  invite(a,d);
  assert.equal(read(a).party,null);
  assert.equal(read(d).invite,null);
});

test('cross-map quick invitation works only for confirmed online friends',()=>{
  const {players:[a,b],read,invite,send,step}=setup();
  b.map='field';
  invite(a,b);
  assert.equal(read(a).party,null);
  send(a,'friend',{peer:b.id});
  step(800);
  invite(a,b);
  assert.equal(read(b).invite,null);
  send(b,'accept',{peer:a.id,key:read(b).requests[0].key});
  invite(a,b);
  assert.deepEqual(read(a).party.pending,[b.id]);
  assert.equal(read(b).invite.from.id,a.id);
});

test('decline, making another party, disconnect and leadership transfer all clear pending invitations',()=>{
  for(const action of ['decline','create','disconnect','leaderExit','transfer']){
    const {players:[a,b,c],read,send,invite,accept,exit,step}=setup();
    if(action==='transfer'){invite(a,c);accept(c);step(800)}
    invite(a,b,read(a).party?.id??null);
    const rev=read(a).rev,key=read(b).invite.key;
    if(action==='disconnect')exit(b);
    else if(action==='leaderExit')exit(a);
    else if(action==='transfer')send(a,'leave');
    else send(b,action,{key});
    if(action==='transfer'){
      assert.equal(read(c).party.leader,c.id);
      assert.deepEqual(read(c).party.pending,[]);
    }else if(action!=='leaderExit')assert.deepEqual(read(a,rev).party.pending,[]);
    if(action!=='disconnect'){
      assert.equal(read(b).invite,null);
      send(b,'join',{key});
      assert.notEqual(read(b).party?.leader,a.id);
    }
  }
});

test('countdown uses the server clock, expires at 30s and does not force a new revision every frame',()=>{
  const {players:[a,b],read,invite,step,send}=setup();
  invite(a,b);
  const rev=read(a).rev,peer=read(b);
  for(let i=1;i<=2;i++){
    step(10000);
    assert.equal(read(a,rev),undefined);
    assert.equal(read(b,peer.rev),undefined);
    assert.equal(read(b).invite.remainingMs,30000-i*10000);
  }
  step(9999);assert.equal(read(b).invite.remainingMs,1);
  step(1);assert.deepEqual(read(a,rev).party.pending,[]);
  assert.equal(read(b,peer.rev).invite,null);
  send(b,'join',{key:peer.invite.key});
  assert.equal(read(b).party,null);
});

test('idle leader cannot be joined between simulation ticks',()=>{
  const {players:[a,b],read,send,invite,step}=setup();
  invite(a,b);
  step(10000);const {key}=read(b).invite;
  step(5001);send(b,'join',{key});
  assert.equal(read(b).party,null);
  assert.equal(read(b).invite,null);
  assert.equal(read(a).party,null);
});

test('fifth member cancels competing invitations and older keys stay invalid after a seat opens',()=>{
  const {players:[a,b,c,d,e,f,g],read,send,invite,accept,step}=setup();
  for(const q of [b,c,d,e,f]){
    invite(a,q,read(a).party?.id??null);
    if(q!==e&&q!==f)accept(q);
    step(800);
  }
  const old=read(f).invite;
  accept(e);
  const {party}=read(a);
  assert.equal(party.members.length,5);
  assert.deepEqual(party.pending,[]);
  assert.equal(read(f).invite,null);
  invite(a,g,party.id);
  assert.equal(read(g).invite,null);
  send(e,'leave');send(f,'join',{key:old.key});
  assert.equal(read(f).party,null);
  invite(a,f,party.id);
  assert.notEqual(read(f).invite.key,old.key);
});

test('rally permission binds party, requester, current leader and live map without changing membership',()=>{
  const {players:[a,b,c,d],read,send,invite,accept,can,step}=setup();
  invite(a,b);accept(b);step(800);
  const id=read(a).party.id;
  invite(a,c,id);accept(c);
  a.map='meadow';
  const goal={group:id,leader:a.id,map:a.map};
  const rev=read(b).rev;
  assert.equal(can(b,goal),true);
  for(const bad of [null,{},'meadow',{...goal,leader:c.id},{...goal,group:'stale'},{...goal,map:'field'}]){
    assert.equal(can(b,bad),false);
  }
  assert.equal(can(a,goal),false);
  assert.equal(can(d,goal),false);
  assert.equal(read(b,rev),undefined);
  a.map='field';assert.equal(can(b,goal),false);
  send(a,'leave');
  assert.equal(can(c,goal),false);
  b.map='meadow';
  const next={...goal,leader:b.id};
  assert.equal(can(c,next),true);
  step(10000);read(c);step(5001);
  assert.equal(can(c,next),false);
  assert.equal(read(c).party.leader,b.id,'canRally is a pure check');
});
