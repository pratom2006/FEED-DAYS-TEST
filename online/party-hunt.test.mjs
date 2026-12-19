import test from 'node:test';
import assert from 'node:assert/strict';
import {CONFIG,createWorld} from './server.mjs';
import {fresh} from './progress.mjs';
import {study} from './skills.mjs';
import {receiver} from './public/wire.js';

// No private monster mutations. Drive the same commands and ticks as the game.
function setup(db){
  const w=createWorld(()=>{},()=>0,undefined,undefined,db);
  let time=Date.now(),seq=0;
  const [a,b,c]=['ดาว','เมฆ','ฝน'].map(id=>{
    const info=study(fresh(),'quake').info;
    info.stats.STR=320;
    return w.join(id,{id,info},'meadow');
  });
  const read=p=>w.state(p.token,time);
  const send=(p,cmd)=>w.input(p.token,{seq:++seq,...cmd},time);
  const tick=(ms=CONFIG.tickMs)=>w.tick(time+=ms);
  send(a,{social:{type:'meetInvite',peer:b.id,group:null}});
  send(b,{social:{type:'join',key:read(b).social.invite.key}});
  const group=read(a).social.party.id;
  const mark=(target,p=a)=>send(p,{hunt:{type:'mark',group,target}});
  const lock=(p,serial)=>send(p,{hunt:{type:'lock',group,serial}});
  const clear=(p,serial)=>send(p,{hunt:{type:'clear',group,serial}});
  const frame=(p,client,bagVersion=null)=>JSON.parse(JSON.stringify(w.state(p.token,time,bagVersion,null,
    new URLSearchParams({frame:String(client.ack)}))));
  return {a,b,c,group,read,send,tick,mark,lock,clear,frame};
}

test('two players approach the deer boss, lock voluntarily, split EXP and Gold and see the egg recipient',()=>{
  const {a,b,c,read,send,mark,lock,tick}=setup();
  assert.equal(read(a).hunt,null);
  mark('boss');
  const first=read(b);
  const {id,serial}=first.hunt;
  assert.equal(first.hunt.status,'active');
  assert.equal(first.hunt.kind,3);
  assert.equal(first.hunt.near,0);
  assert.equal(first.hunt.hp,600);
  assert.equal(first.hunt.maxHP,600);
  assert.deepEqual(first.hunt.damage,[0,0]);
  assert.equal(read(c).hunt,null);
  assert.equal(first.target,null);
  assert.equal(first.walking,null);
  lock(b,serial);
  assert.equal(read(b).target,null,'cannot remotely lock the marked boss from spawn');
  for(let i=0;i<145;i++){
    const s=read(a);
    let arrived=true;
    for(const p of [a,b]){
      const me=s.players.find(q=>q.id===p.id);
      const dx=s.hunt.x-me.x,dy=s.hunt.y-me.y,d=Math.hypot(dx,dy);
      if(d<=65)send(p,{});
      else{arrived=false;send(p,{x:dx/d,y:dy/d})}
    }
    if(arrived)break;
    tick();
  }
  assert.equal(read(a).hunt.near,2);
  for(const p of [a,b]){
    lock(p,serial);
    assert.equal(read(p).target,id);
    assert.equal(read(p).targetInRange,true);
  }
  assert.equal(read(b).bossState[2],600,'marking, moving and locking must never attack');
  send(a,{attack:true});
  assert.deepEqual(read(b).hunt.damage,[330,0]);
  assert.equal(read(b).hunt.hp,270);
  send(b,{attack:true});
  for(const p of [a,b]){
    const s=read(p),gold=25;
    assert.equal(s.hunt.status,'won');
    assert.deepEqual(s.hunt.damage,[330,270],'overkill cannot inflate contribution');
    assert.equal(s.hunt.xp,120);
    assert.equal(s.hunt.gold,gold);
    assert.deepEqual([s.progress.level,s.progress.xp,s.progress.gold],[2,20,gold]);
    assert.equal(s.target,null);
    assert.equal(s.bossState[3],60);
    assert.equal(s.drops.length,0);
    assert.deepEqual(s.hunt.award,{name:'ไข่หมาป่า',owner:'ดาว',mine:p===a,ground:false});
    assert.equal(s.hunt.drop,p===a?'ไข่หมาป่า':undefined);
    assert.equal(s.bagVersion,p===a?1:0);
    assert.deepEqual(s.bag.slots.filter(Boolean).map(item=>item.icon),p===a?['🥚']:[]);
  }
  assert.equal(read(c).hunt,null);
  assert.equal(read(c).progress.xp,0);
  assert.equal(read(c).progress.gold,0);
  assert.equal(read(c).bag.slots.some(Boolean),false);
  assert.deepEqual(read(c).rewards,[]);
  tick(12001);
  assert.equal(read(b).hunt,null);
  for(let i=0;i<4;i++){read(a);read(b);tick(12000)}
  assert.equal(read(b).bossState[2],600);
  assert.equal(read(b).hunt,null);
  lock(b,serial);
  assert.equal(read(b).target,null);
  mark('boss');
  assert.notEqual(read(b).hunt.serial,serial);
  assert.deepEqual(read(b).hunt.damage,[0,0]);
});

test('only the active leader may mark their selected mob, and stale commands cannot redirect a new mark',()=>{
  const {a,b,c,group,send,mark,lock,clear,read,tick}=setup();
  mark(1);
  mark('boss',b);
  send(a,{hunt:{type:'mark',group:'stale',target:'boss'}});
  assert.equal(read(a).hunt,null);
  send(a,{target:1});
  mark(1);
  const first=read(b).hunt;
  assert.equal(first.id,1);
  assert.equal(read(b).target,null);
  clear(b,first.serial);
  assert.equal(read(a).hunt.serial,first.serial);
  lock(c,first.serial);
  assert.equal(read(c).target,null);
  assert.equal(read(c).hunt,null);
  tick(1100);
  send(a,{target:2});
  mark(2);
  const second=read(b).hunt;
  assert.equal(second.id,2);
  assert.notEqual(second.serial,first.serial);
  lock(b,first.serial);
  clear(a,first.serial);
  assert.equal(read(b).target,null);
  assert.equal(read(b).hunt.serial,second.serial);
  lock(b,second.serial);
  assert.equal(read(b).target,2);
  send(b,{travel:'town'});
  assert.equal(read(b).hunt,null);
  clear(a,second.serial);
  assert.equal(read(a).hunt,null);
});

test('a different player finishing the marked mob cannot pay a party or carry its mark into respawn',()=>{
  const {a,b,c,send,mark,lock,read,tick}=setup();
  send(a,{target:1});mark(1);
  const {serial}=read(b).hunt;
  send(c,{target:1,attack:true});
  assert.equal(read(c).progress.gold,5);
  assert.equal(read(c).drops.length,1);
  assert.equal(read(c).drops[0].locked,false);
  for(const p of [a,b]){
    const s=read(p);
    assert.equal(s.hunt.status,'ended');
    assert.deepEqual(s.hunt.damage,[0,0]);
    assert.equal(s.progress.gold+s.progress.xp,0);
    assert.equal(s.drops[0].locked,true);
    assert.equal(s.hunt.award,undefined);
    assert.equal(s.bag.slots.some(Boolean),false);
  }
  tick(5000);
  assert.ok(read(a).herd.some(row=>row[0]===1&&row[4]===60));
  assert.equal(read(a).hunt,null);
  lock(b,serial);
  assert.equal(read(b).target,null);
});

test('failed group save rolls back a marked secondary hit; retry credits just that mob once',()=>{
  let attempts=0;
  const {a,b,send,read,mark}=setup({saveGroup(){
    if(++attempts===1)throw Error('simulated failed group save');
  }});
  send(a,{target:3});mark(3);
  const attack={target:1,skill:{type:'cast',slot:0,key:'quake'}};
  send(a,attack);
  assert.equal(attempts,1);
  const rollback=read(b);
  assert.equal(rollback.hunt.status,'active');
  assert.equal(rollback.hunt.hp,60);
  assert.deepEqual(rollback.hunt.damage,[0,0]);
  assert.equal(rollback.drops.length,0);
  assert.equal(rollback.progress.xp,0);
  for(const s of [read(a),rollback]){
    assert.equal(s.progress.gold,0);
    assert.deepEqual(s.rewards,[]);
    assert.equal(s.hunt.award,undefined);
    assert.equal(s.bagVersion,0);
    assert.equal(s.bag.slots.some(Boolean),false);
  }
  assert.equal(read(a).progress.mp,40);
  send(a,attack);
  assert.equal(attempts,2);
  const lead=read(a),guest=read(b);
  assert.equal(lead.hunt.status,'won');
  assert.equal(lead.hunt.id,3);
  assert.deepEqual(guest.hunt.damage,[60,0]);
  // The closer secondary target (id 3) receives the second split and loot turn.
  assert.deepEqual([lead.hunt.xp,guest.hunt.xp,lead.hunt.gold,guest.hunt.gold],[13,12,2,3]);
  assert.deepEqual([lead.progress.xp,guest.progress.xp,lead.progress.gold,guest.progress.gold],[39,36,8,7]);
  assert.deepEqual(lead.hunt.award,{name:'วุ้นสไลม์',owner:'เมฆ',mine:false,ground:false});
  assert.deepEqual(guest.hunt.award,{...lead.hunt.award,mine:true});
  assert.deepEqual([lead.bagVersion,guest.bagVersion],[1,1]);
  assert.deepEqual([lead,guest].map(s=>s.bag.slots.filter(Boolean).length),[2,1]);
  assert.equal(lead.drops.length,0);
});

test('lost marker packet recovers on a full frame, unchanged markers are omitted and leaving clears the client',()=>{
  const {a,b,c,send,mark,frame,read}=setup();
  const wire=receiver();
  assert.equal(wire.read(frame(b,wire)).hunt,null);
  send(a,{target:1});mark(1);
  frame(b,wire); // simulate a lost response
  const full=frame(b,wire);
  assert.equal(full.base,0);
  assert.equal(wire.read(full).hunt.id,1);
  const same=frame(b,wire);
  assert.ok(!Object.hasOwn(same.set,'hunt'));
  assert.equal(wire.read(same).hunt.id,1);
  assert.equal(frame(c,receiver()).set.hunt,null);
  send(b,{social:{type:'leave'}});
  assert.equal(wire.read(frame(b,wire)).hunt,null);
  assert.equal(read(b).social.party,null);
});

test('lost reward reply resends the same assigned item only to its recipient until the bag is acknowledged',()=>{
  const {a,b,send,mark,frame}=setup();
  const owner=receiver(),peer=receiver();
  send(a,{target:1});mark(1);
  for(const [p,client] of [[a,owner],[b,peer]]){
    assert.equal(client.read(frame(p,client)).bagVersion,0);
  }
  send(a,{attack:true});
  const lost=frame(a,owner,'0');
  const retry=frame(a,owner,'0');
  assert.equal(retry.base,0);
  const state=owner.read(retry);
  assert.equal(state.hunt.status,'won');
  assert.equal(state.hunt.award.mine,true);
  assert.equal(state.rewards.length,1);
  assert.deepEqual(state.rewards[0].award,state.hunt.award);
  assert.equal(state.bag.slots.filter(Boolean).length,1);
  assert.equal(state.bag.slots[0].id,lost.once.bag.slots[0].id);
  assert.equal(state.progress.gold,3);
  const friend=peer.read(frame(b,peer,'0'));
  assert.deepEqual(friend.hunt.award,{...state.hunt.award,mine:false});
  assert.deepEqual(friend.rewards[0].award,friend.hunt.award);
  assert.equal(friend.progress.gold,2);
  assert.equal(friend.bag,undefined);
  const next=frame(a,owner,String(state.bagVersion));
  assert.ok(!Object.hasOwn(next.set,'hunt'));
  assert.ok(!Object.hasOwn(next.set,'rewards'));
  assert.ok(!Object.hasOwn(next.once,'bag'));
  assert.equal(owner.read(next).bagVersion,1);
  send(b,{social:{type:'leave'}});
  assert.deepEqual(peer.read(frame(b,peer,'0')).rewards,[]);
});

// The supplied coordinates deliberately point the opposite way. Only the
// server's live marker and party membership can select an approach route.
const approach=(group,mark,id=1)=>({map:'meadow',id,mark,group,x:22,y:22});
const self=s=>s.players.find(p=>p.id===s.self);

test('repeated approach inputs walk at ordinary speed to the moving boss and lock without attacking',()=>{
  const {a,b,group,read,send,tick,mark}=setup();
  mark('boss');
  const start=read(b),destination=approach(group,start.hunt.serial);
  let last=self(start),steps=0;
  for(;steps<160;steps++){
    if(steps%2===0)send(b,{destination});
    const current=read(b);
    if(!current.walking)break;
    assert.equal(current.walking,destination.id);
    tick();
    const next=self(read(b));
    assert.ok(Math.hypot(next.x-last.x,next.y-last.y)<=CONFIG.speed*CONFIG.tickMs/1000+1e-6);
    last=next;
  }
  assert.ok(steps>60&&steps<160,'the hunter must physically travel from spawn');
  const arrived=read(b);
  assert.equal(arrived.target,arrived.hunt.id);
  assert.equal(arrived.targetInRange,true);
  assert.equal(arrived.walking,null);
  assert.equal(read(a).target,null);
  assert.equal(read(a).walking,null);
  assert.equal(arrived.bossState[2],600);
  assert.deepEqual(arrived.hunt.damage,[0,0]);
});

test('manual joystick input immediately cancels a party approach',()=>{
  const {b,group,read,send,tick,mark}=setup();
  mark('boss');
  const destination=approach(group,read(b).hunt.serial);
  send(b,{destination});tick();tick();
  const before=read(b);
  assert.equal(before.walking,destination.id);
  send(b,{destination,x:-1});tick();
  const after=read(b);
  assert.equal(after.walking,null);
  assert.ok(self(after).x<self(before).x);
  assert.equal(after.target,null);
  send(b,{});tick();
  assert.equal(self(read(b)).x,self(after).x);
});

test('clear and replacement cancel active approaches; stale or foreign destinations never start a chase',()=>{
  for(const replace of [false,true]){
    const {a,b,c,group,read,send,tick,mark,clear}=setup();
    mark('boss');
    const destination=approach(group,read(b).hunt.serial);
    send(c,{destination});
    assert.equal(read(c).walking,null);
    send(b,{destination});tick();tick();
    assert.equal(read(b).walking,1);
    if(replace){
      send(a,{target:1});mark(1);
      assert.notEqual(read(b).hunt.serial,destination.mark);
    }else clear(a,destination.mark);
    tick();
    assert.equal(read(b).walking,null);
    const stop=self(read(b));
    for(const id of [1,2]){
      send(b,{destination:{...destination,id}});tick();tick();
      assert.equal(read(b).walking,null);
      const me=self(read(b));
      assert.deepEqual([me.x,me.y],[stop.x,stop.y]);
      assert.equal(read(b).target,null);
    }
  }
});
