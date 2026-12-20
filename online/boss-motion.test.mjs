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
