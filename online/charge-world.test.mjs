import test from 'node:test';
import assert from 'node:assert/strict';
import {encounter,crowd} from './boss-fixture.mjs';

// Both heroes escape the stomp to the west. The front player runs farther,
// leaving the friend between the stag and its target on the same narrow path.
function retreat(options){
 const group=encounter(options),{a,b,read,send,tick,warn}=group;
 const circle=warn();
 for(let i=0;i<28;i++){
   send(a,i<21?{x:-1}:{});
   if(b)send(b,i<13?{x:-1}:{});
   tick();
 }
 assert.equal(read().bossImpact.id,circle.id);
 assert.equal(read().progress.hp,76);
 if(b)assert.equal(read(b).progress.hp,100);
 tick(319);
 assert.deepEqual(read().bossState.slice(0,2),[circle.x,circle.y]);
 assert.ok(!read().bossWarning);
 tick(1);
 const lane=read().bossWarning;
 assert.equal(lane?.kind,'charge');
 assert.notEqual(lane.id,circle.id);
 const {id,tx,ty}=lane;
 assert.deepEqual(lane,{id,kind:'charge',x:circle.x,y:circle.y,tx,ty,radius:32,duration:1400,left:1400,inside:true});
 const length=Math.hypot(tx-lane.x,ty-lane.y);
 assert.ok(length>=180&&length<=240);
 if(b)assert.deepEqual(read(b).bossWarning,lane);
 return {...group,lane};
}

test('the charge sweeps the two stationary party members in order and only once each',()=>{
 const {a,b,read,tick,lane}=retreat();
 const {id,x,y,tx,ty}=lane;
 tick(1399);
 assert.deepEqual(read().bossWarning,{...lane,left:1});
 assert.deepEqual(read().bossState.slice(0,2),[x,y]);
 assert.equal(read().progress.hp,76);
 assert.equal(read(b).progress.hp,100);
 tick(1);
 assert.ok(!read().bossWarning);
 assert.deepEqual(read().bossImpact,{id,kind:'charge',x,y,tx,ty,radius:32,duration:400,age:0});
 const touched=new Set();
 for(let ms=0;ms<=400;ms+=50){
   if(ms===400){
     tick(49);assert.equal(read().bossImpact.age,399);
     tick(1);assert.ok(!read().bossImpact);
   }else if(ms){
     tick(50);assert.equal(read().bossImpact.age,ms);
   }
   const [bx,by]=read().bossState;
   assert.ok(Math.abs(bx-(x+(tx-x)*ms/400))<=1);
   assert.ok(Math.abs(by-(y+(ty-y)*ms/400))<=1);
   for(const p of [a,b]){
     const s=read(p),me=s.players.find(q=>q.id===s.self);
     if(Math.hypot(bx-me.x,by-me.y)<31)touched.add(p);
     const hp=p===a?76:100;
     if(touched.has(p))assert.equal(s.progress.hp,hp-12);
     else if(Math.hypot(bx-me.x,by-me.y)>33)assert.equal(s.progress.hp,hp);
   }
 }
 assert.deepEqual([...touched],[b,a]);
 for(const p of [a,b]){
   assert.deepEqual(read(p).fx.map(row=>row.slice(4,6)),[[12,'hurt']]);
   assert.ok(!read(p).bossWarning);
 }
 assert.equal(read().progress.ailments?.slow,4);
 assert.equal(read(b).progress.ailments,undefined);
});

test('a sideways dodge changes only the runner’s exposure, even after losing a delta',()=>{
 const {a,b,send,read,stream,tick,lane}=retreat();
 const runner=stream(a),friend=stream(b);
 assert.deepEqual(runner.next().bossWarning,lane);
 assert.deepEqual(friend.next().bossWarning,lane);
 for(let i=0;i<10;i++){send(a,{y:-1});tick()}
 send(a,{});
 const lost=runner.packet(),retry=runner.packet();
 assert.ok(lost.base>0);
 assert.equal(retry.base,0);
 assert.deepEqual(runner.client.read(retry).bossWarning,{...lane,left:900,inside:false});
 assert.deepEqual(friend.next().bossWarning,{...lane,left:900});
 tick(900);
 const start=runner.next();
 assert.ok(!start.bossWarning);
 assert.equal(start.bossImpact.id,lane.id);
 assert.deepEqual(friend.next().bossImpact,start.bossImpact);
 for(let i=0;i<9;i++)tick(50);
 const safe=runner.next(),hit=friend.next();
 assert.ok(!safe.bossImpact&&!hit.bossImpact);
 assert.equal(safe.progress.hp,76);
 assert.deepEqual(safe.fx,[]);
 assert.equal(hit.progress.hp,88);
 assert.equal(read(b).progress.hp,88);
});

test('both party shields absorb the sweep once, independent of the number of overlapping frames',()=>{
 const {a,b,read,shield,tick}=retreat();
 shield();tick(1400);
 for(let i=0;i<20;i++)tick(20);
 assert.equal(read().progress.hp,76);
 assert.equal(read(b).progress.hp,100);
 for(const p of [a,b]){
   const s=read(p);
   assert.equal(s.progress.ailments,undefined);
   assert.deepEqual(s.fx.map(row=>row.slice(4,6)),[[12,'absorb']]);
   assert.deepEqual(s.partyVitals.map(v=>v.shield[0]),[6,6]);
 }
});

test('a delayed solo tick sweeps the full segment without tunnelling or adding online ailments',()=>{
 const {read,tick}=retreat({solo:true});
 tick(1400);
 assert.equal(read().progress.hp,76);
 tick(400);tick(0);
 assert.equal(read().progress.hp,64);
 assert.equal(read().progress.ailments,undefined);
 assert.deepEqual(read().fx.map(row=>row.slice(4,6)),[[12,'hurt']]);
});

test('a failed save cannot replay a charge or prevent a later contact on the same path',()=>{
 let fail=false,rejected=0;
 const {read,b,tick}=retreat({save:p=>{
   if(fail&&p.id==='friend'){rejected++;throw Error('disk')}
 }});
 tick(1400);fail=true;
 for(let i=0;i<20;i++)tick(20);
 assert.equal(rejected,1);
 assert.deepEqual(read(b).fx,[]);
 assert.equal(read(b).progress.hp,100);
 assert.equal(read().progress.hp,64);
});

test('one hundred heroes in one lane see the same aim but independent side dodges and damage',()=>{
 const {players,send,tick,views}=crowd();
 for(let i=0;i<35;i++){
   for(const p of players)send(p,i<21?{x:-1}:{});
   tick();
 }
 const before=views.map(v=>v());
 const lane=before[0].bossWarning;
 assert.equal(lane.kind,'charge');
 assert.equal(lane.inside,true);
 for(const s of before)assert.deepEqual(s.bossWarning,lane);
 for(let i=0;i<27;i++){
   players.forEach((p,j)=>send(p,i<11&&j%2===0?{y:j%4===0?1:-1}:{}));
   tick();
 }
 const ready=views.map(v=>v());
 ready.forEach((s,j)=>{
   assert.equal(s.bossWarning.inside,!!(j%2));
   assert.equal(s.bossWarning.tx,lane.tx);
   assert.equal(s.bossWarning.ty,lane.ty);
 });
 for(let i=0;i<9;i++)tick();
 views.forEach((v,j)=>{
   const s=v();
   assert.equal(before[j].progress.hp-s.progress.hp,12*(j%2));
   assert.equal(s.fx.filter(r=>r[5]==='hurt').length,j%2);
   assert.equal(s.strikes?.filter(r=>r[1]===37&&r.length===7).length??0,j%2);
   assert.ok(!s.bossImpact&&!s.bossWarning);
 });
});
