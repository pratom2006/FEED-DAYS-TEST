import test from 'node:test';
import assert from 'node:assert/strict';
import {paintBuddy} from './public/buddy-art.js';

const buddies=['wolf','fox','horse','dragon'];
function draw(kind,dir,step,attack){
 const stack=[],trace=[];
 const g={globalAlpha:.7,
   save(){stack.push(this.globalAlpha)},
   restore(){assert.ok(stack.length);this.globalAlpha=stack.pop()}
 };
 // Same subset of Canvas used by the game and its DOM harness.
 for(const op of ['scale','translate','rotate','beginPath','moveTo','lineTo',
    'quadraticCurveTo','closePath','ellipse','fill','stroke']){
   g[op]=(...args)=>{
     assert.ok(stack.length&&args.every(Number.isFinite),op);
     if(op==='ellipse')assert.ok(args[2]>0&&args[3]>0);
     trace.push([op,...args]);
   };
 }
 paintBuddy(g,kind,dir,step,attack);
 assert.equal(stack.length,0);
 assert.equal(g.globalAlpha,.7);
 return JSON.stringify(trace);
}

test('four companions have eight views and alternating step poses',()=>{
 for(const kind of buddies){
   const idle=new Set();
   for(let dir=0;dir<8;dir++){
     const rest=draw(kind,dir),left=draw(kind,dir,Math.PI/2),right=draw(kind,dir,3*Math.PI/2);
     assert.ok(rest!==left&&left!==right);
     idle.add(rest);
   }
   assert.equal(idle.size,8,kind);
 }
});

test('buddy windup, contact, skill and recovery keep transforms balanced and return to the original pose',()=>{
 for(const kind of buddies)for(let dir=0;dir<8;dir++){
   const step=.9,rest=draw(kind,dir,step);
   const frame=(t,skill=false)=>draw(kind,dir,step,{t,windup:120,skill});
   assert.ok(frame(-120)===rest);
   assert.ok(frame(-60)!==rest&&frame(-60)!==frame(0));
   assert.ok(frame(0)!==frame(0,true));
   assert.ok(frame(110,true)!==rest);
   assert.ok(frame(220,true)===rest);
 }
});
