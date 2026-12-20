import test from 'node:test';
import assert from 'node:assert/strict';
import {paintCreature} from './public/creatures.js';

function draw(stomp,{kind=3,detail=2,dead=false,attack,step}={}){
 const ops=[],stack=[];
 const g={
  globalAlpha:.8,
  save(){stack.push(this.globalAlpha)},
  restore(){assert.ok(stack.length);this.globalAlpha=stack.pop()},
  fill(){ops.push(['fill',this.fillStyle])},
  stroke(){ops.push(['stroke',this.lineWidth,this.strokeStyle])}
 };
 for(const op of ['beginPath','closePath','moveTo','lineTo','quadraticCurveTo','ellipse','translate','rotate','scale']){
  g[op]=(...args)=>{
   assert.ok(stack.length&&args.every(Number.isFinite));
   ops.push([op,...args]);
  };
 }
 paintCreature(g,kind,dead?100:-1,0,0,dead,detail,{stomp,attack,step});
 assert.equal(stack.length,0);
 assert.equal(g.globalAlpha,.8);
 return ops;
}
test('the Moon Stag braces and raises its forehooves, lands on contact and settles',()=>{
 const idle=draw(),brace=draw(-1040),rise=draw(-200),hit=draw(0);
 const hoof=(ops,x,y)=>ops.some(([op,u,v])=>op==='lineTo'&&u===x&&v===y);
 assert.deepEqual(draw(-1400),idle);
 assert.notDeepEqual(brace,idle);
 assert.ok(hoof(rise,34,-4)&&hoof(rise,-34,-4));
 assert.ok(hoof(rise,11,13)&&hoof(rise,-11,13));
 assert.ok(hoof(hit,19,14)&&hoof(hit,-19,14));
 assert.notDeepEqual(hit,idle);
 assert.notDeepEqual(draw(160),hit);
 assert.deepEqual(draw(320),idle);
 assert.ok(draw(-200,{detail:1}).length<rise.length);
});
test('normal attacks, other species, death and effects off ignore the stomp cue',()=>{
 for(const opts of [
  {attack:{dir:5,t:-42,windup:110}},{dead:true},{detail:0},
  ...[0,1,2,4,5].map(kind=>({kind,step:1.2}))
 ]){
  assert.deepEqual(draw(-210,opts),draw(undefined,opts));
  assert.deepEqual(draw(40,opts),draw(undefined,opts));
 }
 for(const invalid of [-1401,NaN,Infinity,null])assert.deepEqual(draw(invalid),draw());
});
