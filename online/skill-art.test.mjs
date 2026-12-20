import test from 'node:test';
import assert from 'node:assert/strict';
import {paintSkill} from './public/skill-art.js';

const spells={spark:0,rush:0,wave:0,frost:0,ray:0,quake:155,star:135,lunar:135};
function draw(key,age,detail=2,radius=spells[key],sx=80,sy=210){
 const ops=[],stack=[];
 const g={
  globalAlpha:.75,
  save(){stack.push(this.globalAlpha)},
  restore(){assert.ok(stack.length);this.globalAlpha=stack.pop()},
  stroke(){
   assert.ok(this.lineWidth>0&&this.globalAlpha>0&&this.globalAlpha<=.75);
   ops.push(['stroke',this.strokeStyle,this.globalAlpha]);
  },
  fill(){ops.push(['fill',this.fillStyle,this.globalAlpha])}
 };
 for(const op of ['beginPath','closePath','moveTo','lineTo','quadraticCurveTo','ellipse','translate','rotate','scale']){
  g[op]=(...args)=>{
   assert.ok(stack.length&&args.every(Number.isFinite));
   if(op==='ellipse')assert.ok(args[2]>0&&args[3]>0);
   ops.push([op,...args]);
  };
 }
 paintSkill(g,key,sx,sy,150,150,radius,age,detail);
 assert.equal(stack.length,0);
 assert.equal(g.globalAlpha,.75);
 return ops;
}

test('eight offensive skills strike immediately and simplify or stop according to detail',()=>{
 const fingerprints=new Set();
 for(const key of Object.keys(spells)){
  const full=draw(key,0),light=draw(key,0,1);
  assert.ok(light.length>0&&full.length>light.length);
  assert.deepEqual(full,draw(key,0));
  assert.notDeepEqual(full,draw(key,180));
  fingerprints.add(JSON.stringify(full));
  assert.deepEqual(draw(key,0,0),[]);
  const tail=draw(key,519);
  assert.ok(tail.find(([op])=>op==='stroke')[2]<.01);
  for(const age of [-1,520,NaN])assert.deepEqual(draw(key,age),[]);
 }
 assert.equal(fingerprints.size,8);
 assert.deepEqual(draw('heal',0),[]);
});

test('every area keeps its exact world radius from contact through fade, never on secondary hits',()=>{
 for(const key of ['quake','star','lunar']){
  for(const detail of [1,2])for(const age of [0,210,519]){
   const ops=draw(key,age,detail);
   assert.deepEqual(ops[0],['translate',150,150]);
   const edge=ops.find(([op])=>op==='ellipse');
   assert.deepEqual(edge.slice(1,5),[0,0,spells[key],spells[key]]);
  }
  assert.deepEqual(draw(key,0,2,0),[]);
 }
});

test('directed trails face the impact from eight headings and support overlapping actors',()=>{
 for(const key of ['spark','ray','wave','rush']){
  for(let i=0;i<8;i++){
   const a=i*Math.PI/4;
   const ops=draw(key,50,2,0,150-70*Math.cos(a),150-70*Math.sin(a));
   const angle=ops.find(([op])=>op==='rotate')[1];
   assert.ok(Math.cos(angle-a)>.99999);
  }
  assert.ok(draw(key,50,2,0,150,150).length>0);
 }
});
