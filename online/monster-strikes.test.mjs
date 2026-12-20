import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld} from './server.mjs';
import {fresh} from './progress.mjs';
import {receiver} from './public/wire.js';
import {demoTeam} from './stable.mjs';
import {study} from './skills.mjs';
import {emptyBag} from './loot.mjs';
import {makeGear} from './gear.mjs';

const attack={target:1,attack:true};
function scene(save){
 const world=createWorld(save,()=>.9);
 let time=Date.now(),seq=0;
 const join=(id,map='meadow',hero={})=>world.join(id,{id,...hero},map).token;
 const read=(p,ack)=>world.state(p,time,null,null,ack===undefined?undefined:
   new URLSearchParams({frame:ack,herdDelta:1,motionDelta:1,dropDelta:1}));
 const send=(p,data)=>world.input(p,{...data,seq:++seq},time);
 const tick=(ms=50)=>world.tick(time+=ms);
 return {world,join,send,read,tick};
}

test('confirmed counters publish direction and timing but only the victim knows the linked effect IDs',()=>{
 const {join,send,read,tick}=scene();
 const a=join('A'),b=join('B'),field=join('F','field');
 send(a,{...attack,strikes:[[999,0,2,6,0]]});
 const frame=read(a),[row]=frame.strikes;
 assert.deepEqual(row.slice(1),[1,1,4,206,2,2]);
 assert.deepEqual(frame.fx.map(f=>[f[0],f[5]]),[[1,'hit'],[2,'hurt']]);
 assert.deepEqual(read(b).strikes,[row.slice(0,5)]);
 assert.deepEqual(read(b).fx,[]);
 assert.equal(read(field).strikes,undefined);
 assert.equal(read(join('late')).strikes,undefined);
 send(b,{travel:'town'});send(b,{travel:'meadow'});
 assert.equal(read(b).strikes,undefined);
 tick(850);
 assert.equal(read(a).strikes,undefined);
});

test('a newer public counter cannot erase a personal one or replay either on acknowledged frames',()=>{
 const {read,send,join}=scene();
 const a=join('A'),b=join('B'),c=join('C');
 const client=receiver(),packet=()=>JSON.parse(JSON.stringify(read(a,client.ack)));
 client.read(packet());
 send(a,attack);send(c,attack);
 const lost=packet(),restored=packet();
 assert.equal(restored.base,0);
 assert.deepEqual(restored.once.strikes,lost.once.strikes);
 assert.ok(!('strikes' in restored.set));
 const [own,publicRow]=client.read(restored).strikes;
 assert.ok(own[0]<publicRow[0]);
 assert.equal(own.length,7);
 assert.equal(publicRow.length,5);
 assert.deepEqual(read(b).strikes,[publicRow]);
 assert.deepEqual(read(c).strikes[0].slice(0,5),publicRow);
 for(let i=0;i<3;i++)assert.equal(client.read(packet()).strikes,undefined);
});

test('rollback, death, respawn and a lethal counter respect the committed life and map',()=>{
 let fail=true;
 const {join,send,read,tick}=scene(()=>{if(fail)throw Error('disk')});
 const a=join('A'),observer=join('B'),info=fresh();info.stats.STR=80;
 const killer=join('C','meadow',{info});
 send(a,attack);
 assert.equal(read(a).strikes,undefined);assert.equal(read(observer).strikes,undefined);
 fail=false;send(a,attack);
 assert.equal(read(observer).strikes.length,1);
 send(killer,attack);
 assert.equal(read(observer).strikes,undefined);
 tick(5000);
 assert.equal(read(a).strikes,undefined);
 send(a,attack);
 assert.equal(read(a).strikes[0][2],2);
 const other=scene(),viewer=other.join('Viewer');
 other.join('Far');
 const weak=other.join('Weak','meadow',{info:{...fresh(),hp:1}});
 other.send(weak,attack);
 assert.equal(other.read(weak).world.map,'town');
 assert.equal(other.read(weak).strikes,undefined);
 assert.deepEqual(other.read(viewer).strikes[0].slice(1),[1,1,4,206]);
});

test('a training arrow provokes a counter on impact only, with no second weapon windup',()=>{
 const {join,send,read,tick}=scene(),bag=emptyBag();
 bag.equipped.weapon={...makeGear(15,1),id:'bow'};
 const a=join('A','field',{bag});
 send(a,{attack:true});
 tick(305);assert.equal(read(a).strikes,undefined);
 tick(2);
 assert.deepEqual(read(a).strikes[0].slice(1),[0,1,4,110,2,2]);
});

test('poison creates no attack pose, a blocked counter links just the two protection labels',()=>{
 const {join,send,read,tick}=scene(),team=demoTeam(),horse=team[2].id;
 const a=join('Owner','field',{team}),b=join('Helper','field',{info:study(fresh(),'shield').info});
 for(let i=0;i<10;i++){send(a,{x:1});tick()}
 send(a,{social:{type:'meetInvite',peer:'Helper',group:null}});
 send(b,{social:{type:'join',key:read(b).social.invite.key}});
 const group=read(a).social.party.id;
 send(b,{skill:{type:'cast',key:'shield',slot:0,group}});
 send(a,{pet:horse});send(a,{skill:{type:'petAuto',petId:horse,enabled:true}});tick();
 send(a,{skill:{type:'practice',group,enabled:true}});
 send(a,{skill:{type:'drill',group,status:'poison'}});
 tick(6000);
 assert.equal(read(a).strikes,undefined);
 send(a,{attack:true});
 const {strikes:[[,,,,,first,last]],fx,progress}=read(a);
 assert.deepEqual(fx.filter(f=>f[0]>=first&&f[0]<=last).map(f=>f[5]),['horseBlock','absorb']);
 assert.equal(progress.hp,100);
});

test('patrol and boss attacks are confirmed only after saving and respect visibility',()=>{
 let fail=true;
 const {join,send,read,tick}=scene(()=>{if(fail)throw Error('disk')});
 const info=fresh();info.stats.VIT=240;info.hp=1300;
 const a=join('A','meadow',{info}),b=join('B');
 for(let i=0;i<125;i++){
   const me=read(a).players.find(p=>p.id==='A');
   const x=960-me.x,y=440-me.y,d=Math.hypot(x,y);
   send(a,d>18?{x:x/d,y:y/d}:{});
   tick();
 }
 assert.equal(read(a).strikes,undefined);
 fail=false;tick(1400);
 const s=read(a);
 const find=kind=>s.strikes.find(row=>s.herd.some(m=>m[0]===row[1]&&m[1]===kind));
 assert.equal(find(2)[4],110);
 assert.equal(find(3)[4],160);
 for(const cue of s.strikes){
   assert.equal(cue[5],cue[6]);
   assert.equal(s.fx.find(f=>f[0]===cue[5])[5],'hurt');
 }
 // At the far side of the map only the nearby observer can see slime 10.
 for(let i=0;i<104;i++){send(a,{x:1,y:-.32});tick()}
 send(a,{target:10,attack:true});
 assert.ok(read(a).strikes?.some(r=>r[1]===10));
 assert.ok(!read(b).strikes?.some(r=>r[1]===10));
});
