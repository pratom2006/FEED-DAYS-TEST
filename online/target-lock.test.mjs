import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld} from './server.mjs';
import {fresh} from './progress.mjs';
import {study} from './skills.mjs';
import {receiver} from './public/wire.js';

const spark={type:'cast',key:'spark',slot:0};
const hp=(s,id)=>s.herd.find(row=>row[0]===id)?.[4];
function scene(){
  const world=createWorld(()=>{},()=>0),client=receiver();
  const mage=()=>study(fresh(),'spark').info;
  const {token}=world.join('A',{id:'a',info:mage()},'meadow');
  const info=mage();info.stats.INT=100;
  const peer=world.join('B',{id:'b',info},'meadow');
  let now=Date.now(),seq=0;
  const send=cmd=>world.input(token,{seq:++seq,...cmd},now);
  function read(){
    const params=new URLSearchParams({frame:String(client.ack),herdDelta:'1'});
    const packet=world.state(token,now,null,null,params);
    return client.read(JSON.parse(JSON.stringify(packet)));
  }
  // Walk between two slimes so an accidental nearest hit really would land.
  for(let i=0;i<2;i++){
    send({x:1,y:-.25});
    for(let n=0;n<9;n++)world.tick(now+=50);
  }
  send({target:1,targetLife:1});
  assert.equal(read().target,1);
  return {send,read,kill:()=>world.input(peer.token,{seq:1,target:1,skill:spark},now),
    respawn:()=>world.tick(now+=5000)};
}

test('a late swing on a defeated lock cannot hit a neighbour or consume the next swing',()=>{
  const {send,read,kill}=scene();
  kill();
  send({expectTarget:1,targetLife:1,attack:true});
  const missed=read();
  assert.equal(missed.target,null);
  assert.equal(hp(missed,1),undefined);
  assert.equal(hp(missed,2),60);
  assert.equal(missed.progress.xp,0);
  send({target:null,attack:true});
  assert.equal(hp(read(),2),50);
});

test('rejected offensive casts preserve MP, skill experience and cooldown',()=>{
  const {send,read,kill}=scene();
  kill();
  send({expectTarget:1,targetLife:1,skill:spark});
  const s=read();
  assert.equal(hp(s,2),60);
  assert.equal(s.progress.mp,40);
  assert.equal(s.skills.known[0].xp,0);
  assert.equal(s.skills.known[0].wait,0);
  send({target:2,targetLife:1,skill:spark});
  assert.equal(hp(read(),2),44);
});

test('a late swing cannot override or attack a newer live lock',()=>{
  const {send,read}=scene();
  send({target:2,targetLife:1});
  send({expectTarget:1,targetLife:1,attack:true});
  const s=read();
  assert.equal(s.target,2);
  assert.equal(hp(s,1),60);
  assert.equal(hp(s,2),60);
  send({expectTarget:2,targetLife:1,attack:true});
  assert.equal(hp(read(),2),50);
});

test('a respawn between frames invalidates both old taps and continued strikes on the same ID',()=>{
  const {send,read,kill,respawn}=scene();
  kill();
  respawn();
  const life=read().lives?.[1];
  assert.equal(life,2);
  send({target:1,targetLife:1,attack:true});
  assert.equal(hp(read(),1),60);
  send({target:1,targetLife:life});
  assert.equal(read().target,1);
  send({expectTarget:1,targetLife:1,attack:true});
  assert.equal(hp(read(),1),60);
  send({expectTarget:1,targetLife:life,attack:true});
  assert.equal(hp(read(),1),50);
});

test('training also rejects delayed commands aimed at a previous life',()=>{
  const world=createWorld(()=>{},()=>0),info=fresh();
  info.stats.STR=80;
  const a=world.join('A',{id:'a',info:study(fresh(),'spark').info});
  const b=world.join('B',{id:'b',info});
  let now=Date.now();
  const read=()=>world.state(a.token,now);
  for(let seq=0;seq<2;seq++){
    for(const p of [a,b])world.input(p.token,{seq,x:1},now);
    for(let n=0;n<8;n++)world.tick(now+=50);
  }
  const targetLife=read().monster.life;
  world.input(b.token,{seq:2,attack:true},now);
  assert.equal(read().monster.hp,0);
  world.tick(now+=5000);
  const next=read().monster.life;
  assert.equal(next,targetLife+1);
  world.input(a.token,{seq:2,targetLife,attack:true},now);
  world.input(a.token,{seq:3,targetLife,skill:spark},now);
  assert.equal(read().monster.hp,60);
  assert.equal(read().progress.mp,40);
  world.input(a.token,{seq:4,targetLife:next,attack:true},now);
  assert.equal(read().monster.hp,50);
});
