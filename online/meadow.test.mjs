import test from 'node:test';
import assert from 'node:assert/strict';
import {createMeadow} from './meadow.mjs';
import {createWorld} from './server.mjs';
import {createLoot,emptyBag} from './loot.mjs';
import {fresh} from './progress.mjs';
import {study} from './skills.mjs';
import {receiver} from './public/wire.js';

const now=Date.now();
function scene(x,y){
 const zone=createMeadow();
 const p={id:'A',map:'meadow',x,y,lastSeen:now};
 const players=new Map([['a',p]]),hits=[];
 let time=now;
 function tick(n=1){
   for(let i=0;i<n;i++){
     time+=50;p.lastSeen=time;
     zone.tick(players,time,.05,(q,m)=>hits.push(m.id));
   }
 }
 return {zone,p,tick,hits};
}
test('normal patrol stays near home, does not chase even when hit',()=>{
 const {p,zone,tick,hits}=scene(310,235);
 const m=zone.pick(p);zone.hit(m,p);p.x-=200;tick(15);
 assert.notEqual(m.x,m.home.x);tick(180);
 assert.ok(Math.abs(m.x-m.home.x)<=27);assert.equal(m.enemy,null);
 assert.equal(hits.length,0);
});
test('peaceful rabbits assist nearby allies, then release a distant attacker',()=>{
 const {p,zone,tick,hits}=scene(750,235);
 tick(30);assert.deepEqual(hits,[]);
 const m=zone.pick(p);assert.equal(m.kind,1);
 zone.hit(m,p);tick(55);
 assert.deepEqual([...new Set(hits)].sort(),[4,5,6]);
 p.x=300;tick(100);
 assert.equal(m.enemy,null);assert.ok(Math.abs(m.x-m.home.x)<=27);
});
test('aggressive wolves acquire by distance and never pursue a player into town',()=>{
 const {p,zone,tick,hits}=scene(1100,235);
 const m=zone.pick(p);assert.equal(m.kind,2);
 tick(20);assert.ok(hits.includes(m.id));
 const n=hits.length;p.map='town';tick(100);assert.equal(hits.length,n);
 assert.equal(m.enemy,null);
});
test('locked skill, normal attack and pet respect range and use the chosen mob',()=>{
 const w=createWorld();
 const {token}=w.join('A',{id:'a',info:study(fresh(),'spark').info},'meadow');
 const read=()=>w.state(token,now);
 const hp=id=>read().herd.find(m=>m[0]===id)[4];
 w.input(token,{seq:1,target:36,attack:true},now);
 assert.equal(read().target,null);assert.equal(hp(1),60);
 w.input(token,{seq:2,target:2,attack:true},now);
 assert.equal(read().target,2);assert.equal(hp(1),60);
 w.input(token,{seq:3,x:1,y:-.35},now);
 for(let i=1;i<=8;i++)w.tick(now+50*i);
 w.input(token,{seq:4,skill:{type:'cast',slot:0,key:'spark'}},now+420);
 assert.equal(hp(2),44);assert.equal(hp(1),60);
 w.input(token,{seq:5,x:1,y:-.35},now+450);
 for(let i=1;i<=8;i++)w.tick(now+450+50*i);
 w.input(token,{seq:6,attack:true,pet:read().team[0].id},now+900);
 assert.equal(hp(2),34);w.tick(now+950);
 assert.ok(hp(2)<34);assert.equal(hp(1),60);
 w.input(token,{seq:7,target:null},now+980);
 assert.equal(read().target,null);
});
test('shared kill clears both locks, respawn leaves other HP and training boss count intact',()=>{
 const w=createWorld(()=>{},()=>0);
 const a=w.join('A',{id:'a',info:{...fresh(),stats:{...fresh().stats,STR:60}}},'meadow').token;
 const b=w.join('B',null,'meadow').token;
 const training=w.join('C').token;
 w.input(b,{seq:1,target:1},now);
 w.input(a,{seq:1,target:1,attack:true},now);
 w.input(b,{seq:2,target:1,attack:true},now);
 const read=token=>w.state(token,now);
 assert.equal(read(b).target,null);assert.equal(read(a).progress.xp,25);
 assert.equal(read(b).progress.xp,0);assert.equal(read(a).drops.length,1);
 assert.equal(read(training).drops.length,0);assert.equal(read(training).monster.count,0);
 w.tick(now+4999);assert.ok(!read(a).herd.some(m=>m[0]===1));
 w.tick(now+5000);assert.equal(read(a).herd.find(m=>m[0]===1)[4],60);
 assert.equal(read(a).herd.find(m=>m[0]===2)[4],60);
});
test('same coordinates on another map cannot claim loot even after unlock',()=>{
 const l=createLoot(()=>{},()=>0),p={map:'meadow',id:'p',bag:emptyBag(),x:310,y:235,bagVersion:0};
 l.drop(p,p,now);p.map='field';l.action(p,{type:'take'},now+61000);
 assert.equal(p.bagVersion,0);p.map='meadow';l.action(p,{type:'take'},now+62000);
 assert.equal(p.bagVersion,1);
});
test('failed meadow reward restores mob and no items spawn',()=>{
 const w=createWorld(()=>{throw Error('write')},()=>0);
 const {token}=w.join('A',{id:'a',info:{...fresh(),stats:{...fresh().stats,STR:60}}},'meadow');
 w.input(token,{seq:0,attack:true},now);
 const s=w.state(token,now);
 assert.equal(s.herd[0][4],60);assert.equal(s.drops.length,0);assert.equal(s.progress.gold,0);
});
test('wire baseline after lost meadow packet or travel contains only the correct map',()=>{
 const w=createWorld(),a=w.join('A'),client=receiver();
 const read=()=>w.state(a.token,now,null,null,new URLSearchParams('frame='+client.ack));
 client.read(read());w.input(a.token,{seq:1,travel:'meadow'},now);
 const s=client.read(read());assert.equal(s.world.width,1920);
 assert.ok(s.herd.length>0&&s.herd.length<36);
 w.tick(now+50);read();
 assert.ok(client.read(read()).herd.length>0);
 w.input(a.token,{seq:2,travel:'town'},now);
 assert.equal(client.read(read()).herd,undefined);
});
test('two slimes defeated at different times have separate timers and rewards',()=>{
 const w=createWorld(()=>{},()=>1);
 const {token}=w.join('A',{id:'a',info:{...fresh(),stats:{...fresh().stats,STR:80}}},'meadow');
 w.input(token,{seq:1,attack:true,target:1,x:1,y:-.35},now);
 for(let i=1;i<=8;i++)w.tick(now+50*i);
 w.input(token,{seq:2,x:1,y:-.35},now+400);
 for(let i=9;i<=16;i++)w.tick(now+50*i);
 w.input(token,{seq:3,target:2,attack:true},now+810);
 const alive=()=>w.state(token).herd.map(row=>row[0]);
 assert.equal(w.state(token).progress.gold,10);
 assert.ok(!alive().includes(1)&&!alive().includes(2));
 w.tick(now+5000);
 assert.ok(alive().includes(1)&&!alive().includes(2));
 w.tick(now+5810);
 assert.ok(alive().includes(1)&&alive().includes(2));
});
test('wolves can defeat a player, restore HP in town, and clear the old target',()=>{
 const w=createWorld();
 const {token}=w.join('A',{id:'a',info:{...fresh(),hp:1,xp:35}},'meadow');
 for(let i=0;i<180;i++){
   if(i%6===0)w.input(token,{seq:i,x:1},now+50*i);
   w.tick(now+50*i);
   if(w.state(token,now+50*i).world.map==='town')break;
 }
 const s=w.state(token);
 assert.equal(s.world.map,'town');
 assert.equal(s.progress.xp,35);assert.equal(s.progress.hp,100);
 assert.equal(s.herd,undefined);
});
