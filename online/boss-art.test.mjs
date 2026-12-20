import test from 'node:test';
import assert from 'node:assert/strict';
import {paintBossWarning,paintBossImpact} from './public/boss-art.js';

function draw(t,mode,inside,impact=false,r=76){
 const stack=[],ops=[];
 const g={
  globalAlpha:.75,
  save(){stack.push(this.globalAlpha)},
  restore(){assert.ok(stack.length);this.globalAlpha=stack.pop()},
  fill(){ops.push(['fill',this.fillStyle,this.globalAlpha])},
  stroke(){
   assert.ok(this.lineWidth>0&&this.globalAlpha>0&&this.globalAlpha<=.75);
   ops.push(['stroke',this.strokeStyle,this.globalAlpha]);
  }
 };
 for(const op of ['translate','rotate','beginPath','moveTo','lineTo','quadraticCurveTo','ellipse','closePath']){
  g[op]=(...args)=>{
   assert.ok(stack.length&&args.every(Number.isFinite));
   if(op==='ellipse')assert.ok(args[2]>0&&args[3]>0);
   ops.push([op,...args]);
  };
 }
 if(impact)paintBossImpact(g,240,180,r,t,mode);
 else paintBossWarning(g,240,180,r,t,inside,mode);
 assert.equal(stack.length,0);
 assert.equal(g.globalAlpha,.75);
 return ops;
}
const paths=ops=>ops.filter(([k])=>k==='lineTo').length;
const rings=ops=>ops.filter(([k])=>k==='ellipse');
test('fixed stomp boundary, expanding timer and four escape chevrons survive all effects settings',()=>{
 for(const mode of ['full','light','auto','off'])for(const r of [76,110]){
  let clock=0;
  for(const t of [0,.25,.5,.75,1]){
   const ops=draw(t,mode,true,false,r);
   assert.deepEqual(ops[0],['translate',240,180]);
   const [edge,progress]=rings(ops);
   assert.deepEqual(edge.slice(1,5),[0,0,r,r]);
   assert.ok(progress[3]>clock&&progress[3]<=r);
   clock=progress[3];
   assert.equal(paths(ops)-paths(draw(t,mode,false,false,r)),16);
  }
  assert.equal(clock,r);
 }
 assert.ok(paths(draw(.5,'full',true))>paths(draw(.5,'light',true)));
});
test('impact is a one-shot fade with optional fragments and no visuals when disabled',()=>{
 const heavy=draw(.1,'auto',true,true),light=draw(.1,'light',true,true);
 assert.ok(paths(heavy)>paths(light));
 assert.deepEqual(draw(.1,'off',true,true),[]);
 assert.deepEqual(draw(1,'full',true,true),[]);
 assert.ok(draw(.99,'full',true,true).find(([k])=>k==='fill')[2]<.02);
 for(const impact of [false,true]){
  for(const t of [-1,1.01,NaN])assert.deepEqual(draw(t,'full',true,impact),[]);
  for(const r of [NaN,Infinity,0,-1])assert.deepEqual(draw(.5,'full',true,impact,r),[]);
 }
});
