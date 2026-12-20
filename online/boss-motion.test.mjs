import test from 'node:test';
import assert from 'node:assert/strict';
import {bossMotion} from './public/boss-motion.js';
const warn={id:7,x:910,y:438,radius:76,duration:1400,left:1400,inside:true};
const impact={id:7,x:910,y:438,radius:76,age:0};
const state={world:{map:'meadow',width:1920,height:1280},bossState:[910,438,450,0]};
const status={...state,bossWarning:warn};
function draw(b,time,mode='full'){
 const ops=[],g=new Proxy({globalAlpha:1},{get:(o,k)=>o[k]??((...args)=>ops.push([k,...args]))});
 b.ground(g,time,mode);
 return ops;
}
test('a late or repeated frame never rewinds the warning and no local timeout can invent an impact',()=>{
 const b=bossMotion();
 b.sync(status,false,500,200);
 assert.equal(b.stance(500),-1300);
 assert.match(b.label(500),/ออกจากวง.*1\.3/);
 const ops=draw(b,500,'off');
 assert.ok(ops.some(([k,x,y])=>k==='translate'&&x===910&&y===452));
 b.sync({...state,bossWarning:{...warn,inside:false}},false,900);
 assert.equal(b.stance(900),-900);
 assert.equal(b.warningActive(1799),true);
 assert.equal(b.warningActive(1800),false);
 assert.match(b.label(900),/นอกวง.*0\.9/);
 const stalled=draw(b,1900);
 assert.equal(b.active(),false);
 assert.ok(b.stance(1900)<0);
 assert.deepEqual(draw(b,4000),stalled);
 b.sync({...state,bossImpact:impact},false,4100);
 assert.equal(b.label(4100),'');
 assert.equal(b.stance(4100),0);
 assert.ok(draw(b,4100).length);
 b.sync({...state,bossImpact:impact},false,4300);
 assert.equal(b.stance(4300),200);
 assert.equal(draw(b,4420).length,0);
 assert.equal(b.active(),false);
});
test('the healer and battlefield share one deadline and reject unrelated warning clocks',()=>{
 const b=bossMotion();
 b.sync(status,false,500,200);
 assert.equal(b.warningTenths(500,{...warn}),13);
 assert.match(b.label(500),/1\.3 วิ/);
 for(const patch of [{id:8},{kind:'moon'},{inside:false}]){
   assert.equal(b.warningTenths(500,{...warn,...patch}),0);
 }
 b.sync(status,false,850);
 assert.equal(b.warningTenths(850,warn),10);
 assert.equal(b.warningTenths(1799,warn),1);
 assert.equal(b.warningTenths(1800,warn),0);
 b.sync({...state,bossImpact:impact},false,1800);
 assert.equal(b.warningTenths(1800,warn),0);
 b.sync({...state,bossStagger:{id:7,duration:2000,left:2000}},false,2250);
 assert.equal(b.warningTenths(2250,warn),0);
});
test('a hidden tab, map change, boss death or explicit clear cancels both effects',()=>{
 for(const next of [state,{...status,world:{...status.world,map:'town'}},
   {...status,bossState:[910,438,0,60]},null]){
   for(const initial of [status,{...state,bossImpact:impact}]){
     const b=bossMotion();
     b.sync(initial,false,0);
     assert.ok(b.active());
     b.sync(next??initial,!next,50);
     assert.equal(b.active(),false);
     assert.equal(b.stance(50),undefined);
     assert.deepEqual(draw(b,50),[]);
   }
 }
});
test('invalid clocks or geometry cannot create a countdown or a ground effect',()=>{
 const b=bossMotion();
 for(const patch of [{duration:0},{radius:'76'},{left:1401},{inside:0},{x:NaN},{y:-1}]){
   b.sync({...state,bossWarning:{...warn,...patch}},false,100);
   assert.equal(b.active(),false);
   assert.deepEqual(draw(b,100),[]);
 }
});

test('only a confirmed miss can start the counter clock and a late baseline cannot extend it',()=>{
 const b=bossMotion(),stagger={id:8,duration:2000,left:2000};
 const opening={...state,bossStagger:stagger};
 b.sync({...state,bossImpact:{id:8,kind:'charge',x:710,y:438,tx:910,ty:438,
   radius:32,age:350,duration:400}},false,0);
 draw(b,50);
 assert.equal(b.stagger(50),undefined);
 b.sync(opening,false,100,200);
 assert.equal(b.stagger(100),100);
 assert.equal(b.dash(),null);
 assert.equal(b.charge(100),undefined);
 assert.equal(b.stance(100),undefined);
 assert.deepEqual(draw(b,100,'off'),[]);
 assert.match(b.label(100),/ชะงัก.*สวนกลับ.*1\.9/);
 b.sync(opening,false,600);
 assert.equal(b.stagger(600),600);
 assert.match(b.label(1999),/0\.1/);
 assert.deepEqual(draw(b,2000),[]);
 assert.equal(b.stagger(2000),undefined);
 assert.equal(b.label(2000),'');
 assert.equal(b.active(),false);
 b.sync(opening,false,2500);
 assert.equal(b.active(),false);
 b.sync({...state,bossStagger:{...stagger,id:9,left:500}},false,2600);
 assert.equal(b.stagger(2600),1500);
});
test('invalid, cancelled and hidden stagger cues cannot keep the boss crouched',()=>{
 const b=bossMotion(),stagger={id:8,duration:2000,left:1500};
 const opening={...state,bossStagger:stagger};
 for(const patch of [{id:0},{left:2001},{left:NaN},{left:0},{duration:1000},{left:'700'}]){
   b.sync({...state,bossStagger:{...stagger,...patch}},false,0);
   assert.equal(b.active(),false);
 }
 for(const next of [state,{...opening,bossState:[910,438,0,60]},
   {...opening,world:{map:'town'}},null]){
   b.sync(opening,false,0);
   assert.equal(b.stagger(0),500);
   b.sync(next??opening,!next,100);
   assert.equal(b.stagger(100),undefined);
   assert.equal(b.label(100),'');
   assert.equal(b.active(),false);
 }
});

test('the phase follows current HP and can never invent the second warning on its own',()=>{
 const b=bossMotion(),world={...state.world,species:[null,null,null,{hp:600}]};
 for(const hp of [600,301,300,299,1,0,600]){
   b.sync({...state,world,bossState:[910,438,hp,0]},false,0);
   assert.equal(b.phase2(),hp>0&&hp<=300);
   assert.equal(b.active(),false);
   assert.equal(b.label(0),'');
   assert.equal(b.moon(),false);
 }
});
test('moon keeps both escape routes, boundary radii and clock visible with effects off',()=>{
 const b=bossMotion(),ring={id:10,kind:'moon',x:910,y:438,radius:168,inner:76};
 const warning={...ring,duration:1400,left:1400,inside:true};
 b.sync({...state,bossWarning:warning},false,0,200);
 assert.equal(b.stance(0),-1300);
 assert.ok(b.moon());
 assert.equal(b.dash(),null);
 assert.match(b.label(0),/เข้ากลางหรือถอยไกล.*1\.3/);
 const ops=draw(b,100,'off');
 assert.deepEqual(ops.find(([op])=>op==='translate'),['translate',910,452]);
 const edges=ops.filter(([k,x,y,r])=>k==='ellipse'&&(r===76||r===168));
 assert.deepEqual([...new Set(edges.map(o=>o[3]))],[76,168]);
 assert.ok(ops.some(([k,x])=>k==='lineTo'&&x===82));
 assert.ok(ops.some(([k,x])=>k==='lineTo'&&x===162));
 assert.notDeepEqual(draw(b,500,'off'),ops);
 b.sync({...state,bossWarning:{...warning,inside:false}},false,600);
 assert.match(b.label(600),/พ้นวงแหวน.*0\.7/);
 draw(b,1400);
 assert.ok(!b.active()&&b.stance(1400)<0);
 b.sync({...state,bossImpact:{...ring,age:80}},false,1500);
 assert.equal(b.stance(1500),80);
 assert.deepEqual(draw(b,1500,'off'),[]);
 assert.ok(draw(b,1500).length>draw(b,1500,'light').length);
 assert.deepEqual(draw(b,1740),[]);
 assert.equal(b.active(),false);
 for(const inner of [0,-1,168,169,undefined,'76',NaN]){
   b.sync({...state,bossWarning:{...warning,inner}},false,2010);
   assert.ok(!b.active());
 }
});
