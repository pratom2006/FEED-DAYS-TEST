import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld} from './server.mjs';
import {receiver} from './public/wire.js';

function client(w,name,map){
 const {id,token}=w.join(name,undefined,map),stream=receiver();
 let seq=0;
 function sync(now,action={}){
  assert.ok(w.input(token,{...action,seq:++seq},now));
  const query=new URLSearchParams({frame:String(stream.ack)});
  const packet=JSON.parse(JSON.stringify(w.state(token,now,null,null,query)));
  const state=stream.read(packet);
  assert.equal(state.self,id);
  assert.equal(state.population[state.world.map],state.roster.length);
  return {packet,state};
 }
 return {id,token,sync,reset:stream.reset};
}

test('active counts follow map changes without exposing cross-map identities or repeating data',()=>{
 const w=createWorld(),a=client(w,'สายลม','town'),b=client(w,'หยาดฝน','field');
 const now=Date.now();
 assert.equal(w.state('not-a-session',now),null);
 const first=a.sync(now);
 assert.deepEqual(first.state.population,{town:1,field:1,meadow:0});
 assert.deepEqual(first.state.roster.map(p=>p.id),[a.id]);
 assert.ok(!JSON.stringify(first.packet).includes(b.id));
 assert.ok(!JSON.stringify(first.packet).includes('หยาดฝน'));
 const next=a.sync(now+100);
 assert.ok(!Object.hasOwn(next.packet.set,'population'));
 assert.deepEqual(next.state.population,first.state.population);
 b.sync(now+200,{travel:'meadow'});
 const changed=a.sync(now+300);
 assert.deepEqual(changed.packet.set.population,{town:1,field:0,meadow:1});
 assert.ok(!JSON.stringify(changed.packet).includes('หยาดฝน'));
 a.reset();
 const fresh=a.sync(now+400);
 assert.equal(fresh.packet.base,0);
 assert.deepEqual(fresh.packet.set.population,changed.state.population);
 assert.deepEqual(first.state.population,{town:1,field:1,meadow:0});
 b.sync(now+500,{travel:'town'});
 const together=a.sync(now+600);
 assert.deepEqual(together.packet.set.population,{town:2,field:0,meadow:0});
 assert.deepEqual(together.state.roster.map(p=>p.id),[a.id,b.id]);
 w.leave(b.token);
 assert.deepEqual(a.sync(now+700).packet.set.population,{town:1,field:0,meadow:0});
});

test('a sleeping hero disappears from both legacy and delta views after 15 seconds and can resume',()=>{
 const w=createWorld(),a=client(w,'A','town'),b=client(w,'B','town');
 const now=Date.now();
 b.sync(now);
 const live=a.sync(now+15000);
 assert.equal(live.state.population.town,2);
 assert.equal(live.state.players.length,2);
 const previous=w.state(a.token,now+15000);
 w.tick(now+15001);
 const away=a.sync(now+15001);
 assert.equal(away.packet.remove.length,1);
 assert.deepEqual(away.state.roster.map(p=>p.id),[a.id]);
 assert.deepEqual(away.state.players.map(p=>p.id),[a.id]);
 const full=w.state(a.token,now+15002);
 assert.deepEqual(full.population,{town:1,field:0,meadow:0});
 assert.deepEqual(full.players.map(p=>p.id),[a.id]);
 assert.equal(previous.population.town,2);
 assert.equal(previous.players.length,2);
 const resumed=b.sync(now+15100);
 assert.equal(resumed.state.players.length,2);
 const visible=a.sync(now+15200);
 assert.equal(visible.state.population.town,2);
 assert.deepEqual(visible.state.players.map(p=>p.id),[a.id,b.id]);
 assert.equal(visible.packet.add.length,1);
 assert.ok(!Object.hasOwn(a.sync(now+15300).packet.set,'population'));
});

test('an inactive player in another map only affects anonymous totals',()=>{
 const w=createWorld(),a=client(w,'A','town'),b=client(w,'B','meadow');
 const now=Date.now();
 b.sync(now);
 const first=a.sync(now+15000);
 assert.equal(first.state.population.meadow,1);
 const away=a.sync(now+15001);
 assert.deepEqual(away.packet.set.population,{town:1,field:0,meadow:0});
 assert.equal(away.packet.remove,undefined);
 b.sync(now+15100);
 const back=a.sync(now+15200);
 assert.equal(back.state.population.meadow,1);
 assert.equal(back.packet.add,undefined);
 assert.ok(!JSON.stringify(back.packet).includes(b.id));
});
