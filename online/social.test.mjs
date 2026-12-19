import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {storage} from './stable.mjs';
import {createWorld} from './server.mjs';

function setup(db){
 const w=createWorld(db?.save,()=>0,db?.savePair,db?.exchange,db);
 let seq=0,now=Date.now();
 const enter=(n,map='field')=>w.join('Hero'+n,db?.load('user',n),map);
 const state=p=>w.state(p.token,now);
 const read=p=>state(p).social;
 const input=(p,cmd)=>w.input(p.token,{seq:seq++,...cmd},now);
 const send=(p,type,peer,extra={})=>input(p,{social:{type,peer:peer?.id,...extra}});
 function step(ms){now+=ms;w.tick(now)}
 function invite(a,b){
   send(a,'invite',b);send(b,'join',null,{key:read(b).invite.key});step(900);
 }
 function kill(a){
   for(let i=0;i<20;i++){input(a,{x:1});step(50)}
   for(let i=0;i<6;i++){input(a,{attack:true});step(600)}
 }
 return {w,enter,state,read,input,send,step,invite,kill};
}
async function database(t){
 const path=mkdtempSync(join(tmpdir(),'social-'));
 let db=storage(join(path,'db'));
 t.after(()=>{db.close();rmSync(path,{recursive:true})});
 await db.auth({login:'user',password:'demo-only'},true);
 for(let slot=0;slot<3;slot++)db.create('user',{slot,name:'Hero'+slot,gender:'ชาย'});
 return {db,reopen(){db.close();db=storage(join(path,'db'));return db}};
}
test('map messages stay local, whispers reach only their two participants, limits and incremental updates',()=>{
 const {enter,send,step,read,w}=setup();
 const a=enter(0),b=enter(1),c=enter(2,'town');
 send(a,'map',null,{text:'สวัสดี',from:c.id});
 send(a,'map',null,{text:'spam'});
 assert.equal(read(b).chat.length,1);
 assert.equal(read(b).chat[0].from.id,a.id);
 assert.equal(read(c).chat.length,0);
 step(900);send(a,'whisper',c,{text:'ลับ'});
 assert.equal(read(c).chat[0].text,'ลับ');
 assert.equal(read(a).chat.length,2);assert.equal(read(b).chat.length,1);
 step(900);send(a,'map',null,{text:'x'.repeat(161)});
 assert.equal(read(a).chat.length,2);
 const params=new URLSearchParams({social:read(b).rev});
 assert.equal(w.state(b.token,Date.now(),null,null,params).social,undefined);
});
test('friendship requires consent, survives restart, reports presence and supports offline removal',async t=>{
 const data=await database(t);
 const {enter,send,read}=setup(data.db);
 const a=enter(0),b=enter(1);
 send(a,'friend',b);
 send(b,'accept',a,{key:'wrong'});
 assert.equal(read(a).friends.length,0);
 send(b,'accept',a,{key:read(b).requests[0].key});
 assert.equal(read(a).friends[0].online,true);
 const x=setup(data.reopen()),c=x.enter(0);
 assert.equal(x.read(c).friends[0].online,false);
 const d=x.enter(1);
 assert.equal(x.read(c).friends[0].online,true);
 x.w.leave(d.token);
 assert.equal(x.read(c).friends[0].online,false);
 x.send(c,'unfriend',d);
 assert.equal(x.read(x.enter(1)).friends.length,0);
});
test('nearby members split 25 EXP and 5 Gold once, both saves persist including level up and loot',async t=>{
 const data=await database(t);
 const h=data.db.load('user',1);h.info.xp=90;data.db.save(h);
 const {enter,send,invite,kill,state}=setup(data.db);
 const a=enter(0),b=enter(1),c=enter(2,'town');
 send(a,'create');invite(a,b);invite(a,c);kill(a);
 assert.equal(state(a).progress.xp,13);assert.equal(state(a).progress.gold,3);
 assert.equal(state(b).progress.level,2);assert.equal(state(b).progress.xp,2);
 assert.equal(state(b).progress.gold,2);assert.equal(state(c).progress.xp,0);
 assert.equal(state(c).progress.gold,0);
 assert.equal(state(a).drops.length,0);
 const ownerItem=state(a).bag.slots[0];
 assert.equal(ownerItem.name,'วุ้นสไลม์');
 const db=data.reopen();
 assert.equal(db.load('user',0).info.xp,13);
 assert.equal(db.load('user',1).info.points,10);
 const saved=[0,1,2].map(slot=>db.load('user',slot));
 assert.deepEqual(saved.map(p=>p.info.gold),[3,2,0]);
 assert.deepEqual(saved.flatMap(p=>p.bag.slots.filter(Boolean).map(it=>it.id)),[ownerItem.id]);
});
test('distant members receive no experience, Gold or items and the sole eligible player keeps ground loot',()=>{
 const {enter,send,invite,kill,state,input,step}=setup();
 const a=enter(0),b=enter(1);
 send(a,'create');invite(a,b);
 for(let i=0;i<24;i++){input(b,{x:-1});step(50)}
 kill(a);assert.equal(state(b).progress.xp,0);assert.equal(state(a).progress.xp,25);
 assert.deepEqual([state(a).progress.gold,state(b).progress.gold],[5,0]);
 assert.equal(state(a).drops.length,1);
 assert.equal(state(a).drops[0].locked,false);
 assert.equal(state(b).drops[0].locked,true);
 assert.equal(state(b).bag.slots.some(Boolean),false);
});
test('only leader invites, limit is five, leadership moves on leave and inactive members leave',()=>{
 const {enter,send,read,invite,w,step}=setup();
 const [a,b,c,d,e,f]=Array.from({length:6},(_,i)=>enter(i));
 send(a,'create');invite(a,b);
 send(b,'invite',f);assert.equal(read(f).invite,null);
 for(const p of [c,d,e])invite(a,p);
 send(a,'invite',f);assert.equal(read(f).invite,null);
 assert.equal(read(a).party.members.length,5);
 w.leave(a.token);
 assert.equal(read(b).party.leader,b.id);
 send(c,'leave');assert.equal(read(c).party,null);
 step(10000);read(b);step(6000);
 assert.equal(read(b).party.members.length,1);
});
test('stale party invitations are rejected after leader departure or timeout',()=>{
 const {enter,send,read,step}=setup();
 const a=enter(0),b=enter(1);
 send(a,'create');send(a,'invite',b);
 const {key}=read(b).invite;
 send(a,'leave');send(b,'join',null,{key});
 assert.equal(read(b).party,null);
 step(1000);send(a,'create');send(a,'invite',b);
 for(let i=0;i<3;i++){step(10000);read(a);read(b)}
 assert.equal(read(b).invite,null);
});

test('party vitals and party messages follow membership across maps, never nearby strangers',()=>{
 const {enter,send,state,invite,read,step}=setup();
 const a=enter(0),b=enter(1,'town'),other=enter(2);
 send(a,'create');invite(a,b);
 const group=read(a).party.id;
 send(a,'party',null,{group,text:'เฉพาะทีม'});
 assert.equal(read(b).chat[0].text,'เฉพาะทีม');
 assert.equal(read(other).chat.length,0);
 assert.equal(state(other).partyVitals,null);
 assert.deepEqual(state(a).partyVitals[1],{id:b.id,map:'town',level:1,hp:100,maxHP:100});
 send(b,'leave');step(1000);
 send(a,'party',null,{group,text:'หลังออก'});
 assert.equal(read(b).chat.length,1);
 assert.equal(state(b).partyVitals,null);
 assert.equal(state(a).partyVitals.length,1);
 send(b,'create');send(b,'party',null,{group,text:'stale'});
 send(other,'party',null,{group,text:'invalid'});
 assert.equal(read(a).chat.length,2);
 assert.equal(read(b).chat.length,1);
});
test('party damage updates independently of chat revisions',()=>{
 const {enter,send,invite,state,read,kill,w}=setup();
 const a=enter(0),b=enter(1);
 send(a,'create');invite(a,b);
 const rev=read(b).rev;
 kill(a);
 const s=w.state(b.token,Date.now(),null,null,new URLSearchParams({social:rev}));
 assert.equal(s.social,undefined);
 assert.ok(s.partyVitals[0].hp<100);
 assert.equal(s.partyVitals[0].hp,state(a).progress.hp);
});
