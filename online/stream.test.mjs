import test from 'node:test';
import assert from 'node:assert/strict';
import {sender} from './stream.mjs';
import {receiver} from './public/wire.js';
import {createWorld} from './server.mjs';

function pair(){
  const send=sender(),client=receiver();
  const actor=(id,x)=>({id,name:'hero'+id,x,y:200,level:1,pet:null,weapon:'none',moving:false,attacking:false,dx:0,dy:1});
  const state={world:{map:'town',width:1648,height:928},self:'a',players:[actor('a',50),actor('b',100)]};
  const next=()=>JSON.parse(JSON.stringify(send(state,String(client.ack))));
  return {client,state,next};
}
test('stationary frames omit repeated fields, incremental motion covers all directions and flags',()=>{
  const {client,state,next}=pair();
  const first=client.read(next());
  const idle=next();
  assert.deepEqual(idle,{base:1,frame:2,set:{},once:{}});
  client.read(idle);
  const b=state.players[1];
  for(let i=0;i<32;i++){
    const angle=i*Math.PI/4;
    Object.assign(b,{dx:Math.round(Math.cos(angle)*1000)/1000,dy:Math.round(Math.sin(angle)*1000)/1000,
      moving:!!(i&8),attacking:!!(i&16),x:100.03+i,y:209.96});
    const frame=next();
    assert.equal(frame.add,undefined);assert.equal(frame.meta,undefined);
    const player=client.read(frame).players[1];
    assert.ok(Math.abs(player.x-b.x)<=.0625&&Math.abs(player.y-b.y)<=.0625);
    assert.deepEqual({...player,x:b.x,y:b.y},JSON.parse(JSON.stringify(b)));
  }
  assert.equal(first.players[1].x,100);
  b.pet='มังกร';b.level=3;b.weapon='staff';
  const update=next();
  assert.equal(update.move,undefined);
  assert.equal(client.read(update).players[1].pet,'มังกร');
});
test('camera clamps at both edges; far peers keep only roster and resync metadata on return',()=>{
  const {client,state,next}=pair();
  const [a,b]=state.players;
  b.x=1088;assert.equal(client.read(next()).players.length,2);
  b.x=1089;
  const far=client.read(next());
  assert.deepEqual(far.roster[1],{id:b.id,name:b.name});
  assert.equal(far.players.length,1);
  b.x=1550;b.weapon='sword';
  const hidden=next();
  assert.equal(hidden.move,undefined);assert.equal(hidden.meta,undefined);client.read(hidden);
  a.x=1640;
  assert.equal(client.read(next()).players[1].weapon,'sword');
  b.x=559;
  assert.equal(client.read(next()).players.length,1);
  state.players.pop();
  assert.equal(client.read(next()).roster.length,1);
});
test('lost responses force a full baseline and map changes clear old players',()=>{
  const {client,state,next}=pair();
  client.read(next());state.players[1].level=9;
  next();
  const repair=next();assert.equal(repair.base,0);
  assert.equal(client.read(repair).players[1].level,9);
  state.world.map='field';state.players.pop();
  const change=next();assert.equal(change.base,0);
  assert.equal(client.read(change).players.length,1);
  assert.throws(()=>client.read({base:99,frame:100}));
  assert.equal(client.ack,0);assert.equal(client.read(next()).self,'a');
});
test('chat rollover sends only new messages and private history never crosses sessions',()=>{
  const {client,state,next}=pair();
  const messages=Array.from({length:31},(_,at)=>({from:{id:'b'},at,text:String(at)}));
  state.social={chat:messages.slice(0,30),rev:1};client.read(next());
  state.social={chat:messages.slice(1),rev:2};
  const packet=next();
  assert.equal(packet.once.social.chat.length,1);
  assert.deepEqual(client.read(packet).social,state.social);
  const w=createWorld(),a=w.join('A'),b=w.join('B'),c=w.join('C');
  w.input(a.token,{seq:1,social:{type:'whisper',peer:b.id,text:'secret'}});
  for(const p of [a,b,c]){
    const data=w.state(p.token,Date.now(),null,null,new URLSearchParams('frame=0'));
    assert.equal(JSON.stringify(data).includes('secret'),p!==c);
    assert.equal(receiver().read(data).self,p.id);
  }
});
test('full field crowd stays visible while changed positions occupy under 20% of legacy JSON',()=>{
  const w=createWorld(),bots=Array.from({length:100},(_,i)=>w.join('Hero'+i)),client=receiver();
  const now=Date.now();
  const read=()=>w.state(bots[0].token,now+50,'0',null,new URLSearchParams('social=0&frame='+client.ack));
  client.read(read());
  for(const p of bots)w.input(p.token,{seq:1,x:1},now);
  w.tick(now+50);
  const frame=read(),full=w.state(bots[0].token,now+50,'0',null,new URLSearchParams('social=0'));
  assert.equal(client.read(frame).players.length,100);
  assert.ok(JSON.stringify(frame).length<JSON.stringify(full).length*.2);
});

test('party HP is independently delta encoded and cleared when party dissolves',()=>{
 const w=createWorld(),a=w.join('A'),send=sender(),client=receiver();
 const state=w.state(a.token);
 state.partyVitals=[{id:a.id,hp:93,maxHP:100,level:1,map:'field'}];
 const frame=()=>send(state,String(client.ack));
 assert.equal(client.read(frame()).partyVitals[0].hp,93);
 const same=frame();
 assert.equal(Object.hasOwn(same.set,'partyVitals'),false);
 client.read(same);
 state.partyVitals=[{...state.partyVitals[0],hp:44}];
 assert.equal(client.read(frame()).partyVitals[0].hp,44);
 state.partyVitals=null;
 assert.equal(client.read(frame()).partyVitals,null);
});

test('the companion stream updates only XP until a level changes its description and goal',()=>{
  const {client,state,next}=pair();
  state.companion={petId:'a',key:'fox',level:1,xp:1,goal:3,description:'ฟื้น HP ให้ 10 บวกพลังโจมตีสัตว์'};
  const first=client.read(next());
  state.companion={...state.companion,xp:2};
  const cast=next();
  assert.deepEqual(cast.set.companion,{xp:2});
  assert.equal(client.read(cast).companion.xp,2);
  const promotion={xp:0,level:2,goal:5,description:'ฟื้น HP ให้ 11 บวกพลังโจมตีสัตว์'};
  state.companion={...state.companion,...promotion};
  const up=next();
  assert.deepEqual(up.set.companion,promotion);
  assert.deepEqual(client.read(up).companion,state.companion);
  assert.equal(first.companion.level,1);
  assert.ok(!Object.hasOwn(next().set,'companion'));
});

test('pet countdown deltas omit the card, recover after loss and never cross summons',()=>{
  const {client,state,next}=pair();
  const full={petId:'a',key:'horse',name:'เกราะอาชา',description:'สร้างเกราะ',enabled:true,cooldown:14,wait:14,guard:12,guardSeconds:8};
  state.companion=full;
  const first=client.read(next());
  state.companion={...full,wait:13,guard:8,guardSeconds:7};
  const small=next();
  assert.deepEqual(small.set.companion,{wait:13,guard:8,guardSeconds:7});
  assert.deepEqual(client.read(small).companion,state.companion);
  assert.deepEqual(first.companion,full);
  state.companion={...state.companion,enabled:false};
  assert.deepEqual(next().set.companion,{enabled:false}); // Lose this response.
  const repair=next();
  assert.equal(repair.base,0);
  assert.deepEqual(client.read(repair).companion,state.companion);
  state.companion={...full,petId:'b',key:'wolf',guard:0,guardSeconds:0};
  const switched=next();
  assert.deepEqual(switched.set.companion,state.companion);
  assert.deepEqual(client.read(switched).companion,state.companion);
  state.companion=null;
  assert.equal(client.read(next()).companion,null);
  assert.throws(()=>client.read({frame:client.ack+1,base:client.ack,set:{companion:{wait:1}}}),/baseline/);
  assert.equal(client.ack,0);
});
