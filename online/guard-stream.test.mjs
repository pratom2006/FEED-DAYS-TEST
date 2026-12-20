import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld} from './server.mjs';
import {sender} from './stream.mjs';
import {receiver} from './public/wire.js';
import {fresh} from './progress.mjs';
import {demoTeam} from './stable.mjs';
import {study} from './skills.mjs';

const attack={target:1,attack:true};
function scene(save){
  const world=createWorld(save,()=>.9);
  let now=Date.now(),seq=0;
  const join=(id,map='meadow',hero={})=>world.join(id,{id,...hero},map).token;
  const send=(p,data)=>world.input(p,{...data,seq:++seq},now);
  const tick=(ms=50)=>world.tick(now+=ms);
  const read=(p,ack)=>world.state(p,now,null,null,ack===undefined?undefined:
    new URLSearchParams({frame:ack,herdDelta:1,motionDelta:1,dropDelta:1}));
  return {world,join,send,tick,read};
}

test('peers see only the latest public victim and flags, even alongside a personal counter',()=>{
  const {join,send,read,tick}=scene();
  const a=join('A'),b=join('B'),c=join('C'),field=join('F','field');
  const client=receiver(),packet=()=>JSON.parse(JSON.stringify(read(a,client.ack)));
  client.read(packet());
  send(a,{...attack,guardTargets:[[1,'B',7]]});
  assert.equal(read(a).guardTargets,undefined);
  assert.deepEqual(read(b).guardTargets,[[read(a).strikes[0][0],'A',1]]);
  send(c,attack);
  const [own,other]=read(a).strikes,targets=[[other[0],'C',1]];
  assert.equal(own.length,7);
  assert.equal(other.length,5);
  assert.deepEqual(read(a).guardTargets,targets);
  assert.deepEqual(read(b).guardTargets,targets);
  assert.deepEqual(read(b).fx,[]);
  for(const p of [c,field,join('Late')])assert.equal(read(p).guardTargets,undefined);
  const lost=packet(),retry=packet();
  assert.equal(retry.base,0);
  assert.deepEqual(lost.once.guardTargets,[[1,2,1]]);
  assert.deepEqual(retry.once.guardTargets,lost.once.guardTargets);
  assert.equal('guardTargets' in retry.set,false);
  assert.deepEqual(client.read(retry).guardTargets,targets);
  assert.equal(client.read(packet()).guardTargets,undefined);
  tick(850);
  assert.equal(read(b).guardTargets,undefined);
});

test('shield and mount protections carry no absorbed amounts or private FX links',()=>{
  const {join,send,read,tick}=scene(),team=demoTeam(),horse=team[2].id;
  const a=join('A','field',{team}),b=join('B','field',{info:study(fresh(),'shield').info});
  for(let i=0;i<10;i++){send(a,{x:1});tick()}
  send(a,{social:{type:'meetInvite',peer:'B',group:null}});
  send(b,{social:{type:'join',key:read(b).social.invite.key}});
  const group=read(a).social.party.id;
  send(b,{skill:{type:'cast',key:'shield',slot:0,group}});
  send(a,{pet:horse});send(a,{skill:{type:'petAuto',petId:horse,enabled:true}});tick();
  send(a,{skill:{type:'practice',group,enabled:true}});
  send(a,{skill:{type:'drill',group,status:'poison'}});
  tick(6000);
  assert.equal(read(b).guardTargets,undefined);
  send(a,{attack:true});
  const own=read(a),peer=read(b),[row]=own.strikes;
  assert.deepEqual(own.fx.filter(f=>f[0]>=row[5]&&f[0]<=row[6]).map(f=>f[5]),['horseBlock','absorb']);
  assert.equal(own.guardTargets,undefined);
  assert.deepEqual(peer.strikes,[row.slice(0,5)]);
  assert.deepEqual(peer.guardTargets,[[row[0],'A',6]]);
});

test('rollback and lethal counters do not publish a victim, even after a return from town',()=>{
  let fail=true;
  const {join,send,read}=scene(()=>{if(fail)throw Error('disk')});
  const a=join('A','meadow',{info:{...fresh(),hp:1}}),b=join('B');
  send(a,attack);
  assert.equal(read(b).strikes,undefined);
  assert.equal(read(b).guardTargets,undefined);
  fail=false;send(a,attack);
  assert.equal(read(a).world.map,'town');
  assert.equal(read(b).strikes[0].length,5);
  assert.equal(read(b).guardTargets,undefined);
  send(a,{travel:'meadow'});
  assert.equal(read(b).guardTargets,undefined);
});

test('travel, departure, same-ID replacement and new monster lives invalidate old targets',()=>{
  for(const action of ['travel','leave','replace','kill']){
    const {world,join,send,read,tick}=scene();
    const a=join('A'),b=join('B'),info=fresh();info.stats.STR=80;
    const c=join('C','meadow',{info});
    send(a,attack);
    assert.equal(read(b).guardTargets[0][1],'A');
    if(action==='travel'){send(a,{travel:'town'});send(a,{travel:'meadow'})}
    if(action==='leave')world.leave(a);
    if(action==='replace')join('A');
    if(action==='kill')send(c,attack);
    assert.equal(read(b).guardTargets,undefined,action);
    assert.equal(read(b,0).once.guardTargets,undefined,action);
    if(action==='kill'){
      tick(5000);
      assert.equal(read(b).guardTargets,undefined);
      send(a,attack);
      assert.equal(read(b).strikes[0][2],2);
      assert.equal(read(b).guardTargets[0][1],'A');
    }
  }
});

test('a visible monster does not expose its victim just outside the meadow view',()=>{
  const {join,send,tick,read}=scene(),a=join('A'),b=join('B');
  // The actor cache has a wider margin than the combat view.
  for(let i=0;i<92;i++){send(b,{x:1});tick()}
  send(a,attack);
  const raw=read(b),decoded=receiver().read(read(b,0));
  for(const snapshot of [raw,decoded]){
    assert.ok(snapshot.players.some(p=>p.id==='A'));
    assert.equal(snapshot.strikes[0].length,5);
    assert.equal(snapshot.guardTargets,undefined);
  }
});

test('hidden, removed and self targets cannot hitch a ride on a public delta or appear late',()=>{
  const encode=sender(),client=receiver();
  const actor=(id,x)=>({id,name:id,x,y:100,dx:0,dy:1,level:1});
  const self=actor('A',50),peer=actor('B',100),hidden=actor('B',1400);
  const state={world:{map:'meadow',width:1920,height:1280},self:'A'};
  const frame=(seq,...guests)=>client.read(encode({...state,players:[self,...guests],
    strikes:[[seq,1,1,4,110],[seq+1,2,1,4,110,1,1]],
    guardTargets:[[seq,'B',1],[seq,'A',1],[seq+1,'B',2]]},String(client.ack)));
  assert.deepEqual(frame(1,peer).guardTargets,[[1,'B',1]]);
  assert.equal(frame(3,hidden).guardTargets,undefined);
  assert.equal(frame(3,peer).guardTargets,undefined);
  assert.equal(frame(5).guardTargets,undefined);
  assert.equal(frame(5,peer).guardTargets,undefined);
});

test('decoder rejects malformed, private, persistent and unbound targets and resets the baseline',()=>{
  const {join,read,send}=scene(),a=join('A'),b=join('B');
  send(a,attack);
  const packet=read(b,0);
  assert.deepEqual(packet.once.guardTargets,[[0,0,1]]);
  for(const corrupt of [
    p=>p.once.guardTargets.push([0,0,1]),p=>p.once.guardTargets[0].push(77),
    p=>p.once.guardTargets[0][0]='0',p=>p.once.guardTargets[0][0]=1,
    p=>p.once.guardTargets[0][1]=1,p=>p.once.guardTargets[0][1]=99,
    p=>p.once.guardTargets[0][2]=0,p=>p.once.guardTargets[0][2]=8,
    p=>p.once.guardTargets[0][2]=1.5,p=>p.once.strikes[0].push(44,45),
    p=>delete p.once.strikes,p=>p.set.guardTargets=p.once.guardTargets
  ]){
    const client=receiver(),bad=structuredClone(packet);
    corrupt(bad);
    assert.throws(()=>client.read(bad),/Invalid guard/);
    assert.equal(client.ack,0);
    assert.deepEqual(client.read(packet).guardTargets,read(b).guardTargets);
  }
});
