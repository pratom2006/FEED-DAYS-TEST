import assert from 'node:assert/strict';
import test from 'node:test';
import {paintSupport} from './public/support-art.js';

const spells=['leaf','dew','mend','bloom','flow','renew','spring','ward','rally','shield','cleanse'];
function draw(key,age,detail,layer){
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
 for(const op of ['beginPath','closePath','moveTo','lineTo','quadraticCurveTo','ellipse','translate','rotate','scale']){
  g[op]=(...args)=>{
   assert.ok(stack.length&&args.every(Number.isFinite));
   if(op==='ellipse')assert.ok(args[2]>0&&args[3]>0);
   ops.push([op,...args]);
  };
 }
 paintSupport(g,key,175,221,age,detail,layer);
 assert.equal(stack.length,0);
 assert.equal(g.globalAlpha,.75);
 return ops;
}

test('every support spell has an individual emblem in both detail modes and stable ground placement',()=>{
 for(const detail of [1,2]){
  const designs=new Set();
  for(const key of spells){
   const base=draw(key,220,detail,'ground'),aura=draw(key,220,detail,'aura');
   assert.deepEqual(base.slice(0,2),[['translate',175,221],['translate',0,14]]);
   assert.deepEqual(aura[0],['translate',175,221]);
   assert.deepEqual(aura,draw(key,220,detail,'aura'));
   assert.notDeepEqual(aura,draw(key,390,detail,'aura'));
   designs.add(JSON.stringify(aura));
  }
  assert.equal(designs.size,spells.length);
 }
});

test('support art simplifies in light mode and fades at the same instant in both passes',()=>{
 for(const layer of ['ground','aura'])for(const key of spells){
  const light=draw(key,0,1,layer),full=draw(key,0,2,layer);
  assert.ok(light.length>0&&light.length<full.length);
  const tail=draw(key,679,2,layer);
  assert.ok(tail.find(([op])=>op==='stroke')[2]<.01);
  assert.deepEqual(draw(key,10,0,layer),[]);
  for(const age of [-1,680,NaN])assert.deepEqual(draw(key,age,2,layer),[]);
 }
 assert.deepEqual(draw('unknown',0,2,'ground'),[]);
 assert.deepEqual(draw('ward',0,2,'other'),[]);
});
