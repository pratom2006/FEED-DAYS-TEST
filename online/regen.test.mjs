import test from 'node:test';
import assert from 'node:assert/strict';
import {CONFIG,createWorld} from './server.mjs';
import {fresh} from './progress.mjs';
import {study} from './skills.mjs';

const keys=['renew','spring'];
function party(initial,map='field'){
  const world=createWorld();
  let now=Date.now(),seq=0;
  const members=initial.map(([hp=100,mp=40],i)=>{
    const info=keys.reduce((s,k)=>study(s,k).info,{...fresh(),hp,mp});
    const id='Member'+i;
    return world.join(id,{id,info},map);
  });
  const [lead]=members;
  const read=p=>world.state(p.token,now);
  const send=(p,cmd)=>world.input(p.token,{seq:++seq,...cmd},now);
  const tick=(ms=CONFIG.tickMs)=>world.tick(now+=ms);
  const invite=peer=>{
    tick(900);
    send(lead,{social:{type:'meetInvite',peer:peer.id,group:read(lead).social.party?.id??null}});
    send(peer,{social:{type:'join',key:read(peer).social.invite.key}});
  };
  members.slice(1).forEach(invite);
  const group=read(lead).social.party.id;
  const cast=(p,key)=>send(p,{skill:{type:'cast',group,key,slot:keys.indexOf(key)}});
  const resources=()=>members.map(p=>{
    const {hp,mp}=read(p).progress;
    return [hp,mp];
  });
  return {members,world,read,send,tick,invite,group,cast,resources,elapse:ms=>{now+=ms}};
}

test('renew and spring pulse five times, cap each ally and grant mastery once per cast',()=>{
  const {members:[a,b],read,tick,cast,resources}=party([[40],[20,7],[96,39]]);
  cast(a,'renew');cast(a,'spring');
  const first=read(a);
  assert.deepEqual(first.partyVitals[1].renew,[5,10]);
  assert.deepEqual(first.partyVitals[1].spring,[2,10]);
  assert.equal(first.partyVitals[0].spring,undefined);
  assert.deepEqual(first.skills.known.map(s=>[s.mp,s.wait,s.xp]),[[12,20,1],[12,20,1]]);
  tick(1999);
  assert.deepEqual(resources(),[[40,16],[20,7],[96,39]]);
  for(let n=1;n<=5;n++){
    tick(n===1?1:2000);
    tick(0);
    assert.deepEqual(resources(),[[40+5*n,16],[20+5*n,7+2*n],[100,40]]);
    if(n===1)assert.deepEqual(read(b).partyVitals[1].spring,[2,8]);
  }
  tick(2000);
  assert.deepEqual(resources(),[[65,16],[45,17],[100,40]]);
  assert.ok(read(a).partyVitals.every(v=>!v.renew&&!v.spring));
  assert.deepEqual(read(a).skills.known.map(s=>s.xp),[1,1]);
});

test('full party and insufficient MP do not spend resources or start timers',()=>{
  for(const initial of [[[100,20],[]],[[20,11],[20,10]]]){
    const {members:[a],read,tick,cast,resources}=party(initial);
    const before=resources(),skills=read(a).skills;
    for(const key of keys)cast(a,key);
    tick(2000);
    assert.deepEqual(resources(),before);
    assert.deepEqual(read(a).skills,skills);
    assert.ok(read(a).partyVitals.every(v=>!v.renew&&!v.spring));
  }
});

test('another caster cannot stack or extend renew, and late members never inherit pulses',()=>{
  const {members:[a,b],world,read,tick,invite,cast,resources}=party([[20],[20]]);
  cast(a,'renew');
  tick(1000);
  cast(b,'renew');
  assert.equal(read(b).skills.known[0].xp,0);
  const late=world.join('Late',{id:'late',info:{...fresh(),hp:1}});
  invite(late);
  tick(100);
  for(let n=0;n<4;n++)tick(2000);
  assert.deepEqual(resources(),[[45,28],[45,40]]);
  assert.equal(read(late).progress.hp,1);
  assert.ok(read(b).partyVitals.every(v=>!v.renew));
});

test('leaving the party, changing maps or walking out of range permanently ends that recipient’s pulses',()=>{
  for(const reason of ['leave','travel','range']){
    const {members:[a,b],send,tick,invite,cast,resources}=party([[20],[20],[20]]);
    cast(a,'renew');tick(2000);
    if(reason==='leave'){
      send(b,{social:{type:'leave'}});invite(b);tick(1100);
    }else if(reason==='travel'){
      send(b,{travel:'town'});send(b,{travel:'field'});tick(2000);
    }else{
      // 52 initial separation plus 30 steps of 6.75 puts B at 254.5.
      for(let step=0;step<30;step++){send(b,{x:-1});tick()}
      send(b,{});tick(500);
      send(b,{x:1});tick();send(b,{});tick(1950);
    }
    if(reason!=='range')tick(2000);
    assert.deepEqual(resources(),[[35,28],[25,40],[35,40]],reason);
  }
});

test('a caster leaving or switching maps stops pending mana regeneration',()=>{
  for(const reason of ['leave','travel','disconnect']){
    const {members:[a,b],world,read,send,tick,cast}=party([[],[100,5],[100,6]]);
    cast(a,'spring');tick(2000);
    assert.equal(read(b).progress.mp,7);
    if(reason==='leave')send(a,{social:{type:'leave'}});
    if(reason==='disconnect')world.leave(a.token);
    if(reason==='travel'){send(a,{travel:'town'});send(a,{travel:'field'})}
    tick(2000);
    assert.equal(read(b).progress.mp,7,reason);
    assert.ok(read(b).partyVitals.every(v=>!v.spring),reason);
  }
});

test('hunt support reports only actual HP and MP given to others, never a buff or self credit',()=>{
  const {members:[a],group,read,send,tick,cast}=party([[50],[99,39],[91,36]],'meadow');
  send(a,{target:1});
  send(a,{hunt:{type:'mark',group,target:1}});
  cast(a,'renew');cast(a,'spring');
  assert.equal(read(a).hunt.support,undefined);
  tick(2000);
  assert.deepEqual(read(a).hunt.support,[[6,3,0],[0,0,0],[0,0,0]]);
  tick(2000);tick(2000);
  const {hunt,progress}=read(a);
  assert.equal(progress.hp,65);
  assert.deepEqual(hunt.support,[[10,5,0],[0,0,0],[0,0,0]]);
  assert.deepEqual(hunt.damage,[0,0,0]);
});

test('a second caster cannot replace an unsettled fifth installment at the 10s boundary',()=>{
  const {members:[a,b],cast,resources,read,tick,elapse}=party([[20],[20]]);
  cast(a,'renew');
  tick(8000);
  assert.deepEqual(resources(),[[40,28],[40,40]]);
  elapse(2000);
  cast(b,'renew');
  assert.equal(read(b).skills.known[0].xp,0);
  tick(0);tick(0);
  assert.deepEqual(resources(),[[45,28],[45,40]]);
  cast(b,'renew');
  assert.equal(read(b).skills.known[0].xp,1);
  tick(2000);
  assert.deepEqual(resources(),[[50,28],[50,28]]);
});

test('a late world tick pays only due installments and cannot extend a finished spring',()=>{
  const {members:[a],cast,tick,read,resources}=party([[],[100,2]]);
  cast(a,'spring');
  tick(4501);
  assert.deepEqual(resources(),[[100,28],[100,6]]);
  tick(7699);tick(0);
  assert.deepEqual(resources(),[[100,28],[100,12]]);
  assert.equal(read(a).partyVitals[1].spring,undefined);
});
