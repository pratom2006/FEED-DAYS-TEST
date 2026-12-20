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
