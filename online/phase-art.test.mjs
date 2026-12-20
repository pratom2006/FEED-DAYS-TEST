import test from 'node:test';
import assert from 'node:assert/strict';
import {paintCreature} from './public/creatures.js';

function draw(pose,{age=-1,kind=3,detail=2,dead=false}={}){
 const ops=[],stack=[];
 const g={
  globalAlpha:.85,
  save(){stack.push(this.globalAlpha)},
  restore(){assert.ok(stack.length);this.globalAlpha=stack.pop()},
  fill(){ops.push(['fill',this.fillStyle])},
  stroke(){assert.ok(this.lineWidth>0);ops.push(['stroke',this.lineWidth,this.strokeStyle])}
 };
 for(const op of ['beginPath','closePath','moveTo','lineTo','quadraticCurveTo','ellipse','translate','rotate','scale']){
  g[op]=(...args)=>{
   assert.ok(stack.length&&args.every(Number.isFinite));
   if(op==='ellipse')assert.ok(args[2]>0&&args[3]>0);
   ops.push([op,...args]);
  };
 }
 paintCreature(g,kind,age,0,1,dead,detail,pose);
 assert.equal(stack.length,0);assert.equal(g.globalAlpha,.85);
 return ops;
}
const count=(ops,c)=>ops.filter(([op,color])=>op==='fill'&&color===c).length;

test('only a living Moon Stag with confirmed phase two receives the crystal antlers',()=>{
 for(const opt of [{kind:0},{kind:1},{kind:2},{kind:4},{kind:5},{dead:true,age:200}]){
  assert.deepEqual(draw({phase2:true},opt),draw(null,opt));
 }
 for(const phase2 of [false,undefined,null,1,'true'])assert.deepEqual(draw({phase2}),draw(null));
 const pose=Object.freeze({phase2:true});
 assert.deepEqual(draw(pose),draw(pose));
 assert.notDeepEqual(draw(pose),draw(null));
});

test('both crystal branches and forehead crest stay visible in all poses and detail modes',()=>{
 const poses=[{},...Array.from({length:12},(_,i)=>({step:i*Math.PI/6})),
   {attack:{dir:3,t:0,windup:110}},{charge:{t:-310,angle:.27}},{charge:{t:141,angle:2}},
   {stomp:-220},{stomp:-220,moon:true},{stomp:110,moon:true},{stagger:290}];
 for(const p of poses)for(const detail of [0,1,2]){
  const pose=Object.freeze({...p,phase2:true});
  const ops=draw(pose,{detail,age:p.stagger?40:-1});
  assert.equal(count(ops,'#68efff'),2);
  assert.equal(count(ops,'#a2fcff'),1);
  if(p.stagger)assert.equal(count(ops,'#ffe269'),detail+1);
 }
});

test('only the moon windup brightens the crystal stars and the idle tile remains static',()=>{
 for(const p of [{},{phase2:false,stomp:-260},{phase2:true},{phase2:true,stomp:180}]){
  assert.deepEqual(draw(p),draw({...p,moon:true}));
 }
 const pose={phase2:true,stomp:-260};
 assert.notDeepEqual(draw(pose),draw({...pose,moon:true}));
 assert.deepEqual(draw(pose,{detail:0}),draw({...pose,moon:true},{detail:0}));
});
