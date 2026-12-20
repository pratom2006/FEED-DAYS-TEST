import test from 'node:test';
import assert from 'node:assert/strict';
import {sender} from './stream.mjs';
import {receiver,encodeMoves} from './public/wire.js';

const wire=value=>JSON.parse(JSON.stringify(value));
const size=value=>Buffer.byteLength(JSON.stringify(value));
function scene(count=1){
  const players=Array.from({length:count},(_,i)=>({
    id:'p'+i,name:'Hero'+i,x:200+i%50,y:150+i%20,dx:1,dy:0,
    moving:false,attacking:false,level:1,pet:null,weapon:'none'
  }));
  return {self:'p0',players,drops:[],world:{map:'meadow',width:8400,height:8400}};
}
function face(p,flags){
  const angle=(flags&7)*Math.PI/4;
  p.dx=Math.round(Math.cos(angle)*1000)/1000||0;
  p.dy=Math.round(Math.sin(angle)*1000)/1000||0;
  p.moving=!!(flags&8);p.attacking=!!(flags&16);
}
// Exercise two independent streams against the same authoritative world.
// The reference is a 4.18 client with item deltas and numeric motion pairs.
function pair(count){
  const state=scene(count),oldSend=sender(),send=sender(),old=receiver();
  const observed=[],client=receiver(moves=>observed.push(moves));
  function next(){
    const reference=wire(oldSend(state,String(old.ack),true));
    const packet=wire(send(state,String(client.ack),true,true));
    const before=JSON.stringify(packet);
    const view=client.read(packet);
    assert.deepEqual(view,old.read(reference),'frame '+packet.frame);
    assert.deepEqual(observed.splice(0),reference.move?[reference.move]:[]);
    assert.equal(JSON.stringify(packet),before);
    return {reference,packet,view};
  }
  return {state,next};
}

test('100 moving heroes keep every position and use less than half the movement bytes',()=>{
  const {state,next}=pair(100);
  const first=next(),snapshot=wire(first.view);
  assert.ok(Array.isArray(first.reference.move));
  assert.equal(typeof first.packet.move,'string');
  assert.equal(first.view.players.length,100);
  assert.equal(next().packet.move,undefined);
  let bytes=0,oldBytes=0;
  for(let step=0;step<8;step++){
    for(const [i,p] of state.players.entries()){
      p.x+=i%2?6.75:-6.75;
      p.y+=i%3?1.375:-1.375;
      face(p,(i+step)&31);
    }
    const {packet,reference}=next();
    assert.equal(reference.move.length,200);
    assert.match(packet.move,/^[A-Za-z0-9_-]+$/);
    bytes+=size(packet.move);oldBytes+=size(reference.move);
  }
  assert.ok(bytes<oldBytes/2,bytes+' vs '+oldBytes);
  assert.deepEqual(first.view,snapshot);
});

test('quantized coordinates round trip through all flags, signed step boundaries and large jumps',()=>{
  const {state,next}=pair(10);
  let seed=419;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
  const steps=[-257,-256,-255,-33,-32,-31,-1,0,1,30,31,32,33,254,255,256,257];
  for(const origin of [0,3900,8191.875]){
    for(const [i,p] of state.players.entries()){
      p.x=origin;p.y=origin;face(p,i?0:31);
    }
    const {packet,view}=next();
    assert.equal(typeof packet.move,'string');
    assert.equal(view.players[0].x,origin);
    assert.equal(view.players[0].y,origin);
    for(let step=0;step<32;step++){
      for(const [i,p] of state.players.entries()){
        face(p,i?i:step);
        if(!i)continue; // Turn and toggle attack at a fixed position.
        const clamp=x=>Math.min(8191.875,Math.max(0,x));
        p.x=clamp(p.x+steps[(step+i)%steps.length]/8);
        p.y=clamp(p.y+steps[(step+3*i)%steps.length]/8);
        if(i%3===0)p.x=clamp(origin+random()*64-32);
      }
      assert.equal(typeof next().packet.move,'string');
    }
  }
});

test('sparse indices, camera re-entry, roster changes and map switches keep the right actor',()=>{
  const {state,next}=pair(100);
  next();
  for(const i of [15,31,63,99])state.players[i].x++;
  assert.equal(typeof next().packet.move,'string');
  const peer=state.players[99];
  peer.x=1800;
  assert.deepEqual(next().packet.hide,[99]);
  peer.x=2300;peer.weapon='sword';
  assert.equal(next().packet.move,undefined);
  peer.x=250;
  assert.equal(next().view.players.find(p=>p.id===peer.id).weapon,'sword');
  state.players.pop();
  assert.deepEqual(next().packet.remove,[99]);
  state.players.push(peer);
  assert.equal(next().packet.add[0][0],100);
  state.world.map='town';
  assert.equal(next().packet.base,0);
});

test('mixed raw and packed motion falls back for one whole frame and resumes without drift',()=>{
  const {state,next}=pair(3);
  const [a,b,c]=state.players;
  next();
  a.x++;b.x++;c.x++;b.dx=.5;b.dy=.75;
  const raw=next();
  assert.deepEqual(raw.packet.move,raw.reference.move);
  assert.ok(Array.isArray(raw.packet.move[3]));
  b.dx=0;b.dy=1;a.x++;b.x++;c.x++;
  assert.equal(typeof next().packet.move,'string');
  a.y=8192;b.y=8191;c.y=8190;
  assert.ok(Array.isArray(next().packet.move));
  a.y=8191.875;
  assert.equal(typeof next().packet.move,'string');
  state.players=[c,b,a];
  a.x++;b.x++;c.x++;
  const reordered=next();
  assert.equal(typeof reordered.packet.move,'string');
  state.players=[a,b,c];
  a.x++;b.x++;c.x++;
  assert.equal(typeof next().packet.move,'string');
});

test('switching motion mode restarts the item and actor baselines together',()=>{
  const state=scene(2),send=sender(),client=receiver();
  state.drops=[{id:'gem',name:'ผลึก',x:205,y:150,icon:'💎',locked:false,near:true}];
  for(const compact of [false,true,false,true]){
    const next=()=>wire(send(state,String(client.ack),true,compact));
    const first=next();
    assert.equal(first.base,0);
    assert.equal(typeof first.move==='string',compact);
    assert.deepEqual(first.set.drops,state.drops);
    assert.equal(client.read(first).players.length,2);
    state.players[0].x++;
    state.drops=[{...state.drops[0],near:!state.drops[0].near}];
    const second=next();
    assert.equal(second.base,first.frame);
    assert.equal(typeof second.move==='string',compact);
    assert.deepEqual(second.set.drops,{flags:[0,state.drops[0].near?2:0]});
    const view=client.read(second);
    assert.equal(view.players[0].x,state.players[0].x);
    assert.deepEqual(view.drops,state.drops);
  }
});

test('missing, stale and malformed motion updates discard the baseline and recover cleanly',()=>{
  const state=scene(),p=state.players[0],send=sender(),client=receiver();
  const next=()=>wire(send(state,String(client.ack),true,true));
  function baseline(){
    const packet=next();
    assert.equal(packet.base,0);
    assert.equal(typeof packet.move,'string');
    assert.equal(client.read(packet).players[0].x,p.x);
  }
  baseline();
  p.x++;
  const lost=next();
  p.x++;
  baseline();
  assert.throws(()=>client.read(lost));
  assert.equal(client.ack,0);
  baseline();
  for(const corrupt of [s=>s.slice(0,-1),s=>s.slice(0,-1)+'!',s=>s+'A']){
    p.x++;
    const packet=next();
    assert.ok(packet.base);
    assert.throws(()=>client.read({...packet,move:corrupt(packet.move)}));
    assert.equal(client.ack,0);
    baseline();
  }
});

test('duplicate slots and relative moves without an origin cannot silently alter the scene',()=>{
  const state=scene(2),send=sender(),client=receiver();
  const full=()=>wire(send(state,'0',true,true));
  const first=full(),snapshot=client.read(first),before=wire(snapshot);
  const duplicate=encodeMoves([1,200,0,300,1,400],[]);
  assert.throws(()=>client.read({frame:2,base:1,move:duplicate,set:{}}),/Duplicate movement/);
  assert.equal(client.ack,0);
  assert.deepEqual(snapshot,before);
  const noBase=full();
  noBase.move=encodeMoves([0,32],[0]);
  assert.throws(()=>client.read(noBase),/Missing movement baseline/);
  assert.equal(client.ack,0);
  assert.deepEqual(client.read(full()).players,before.players);
});
