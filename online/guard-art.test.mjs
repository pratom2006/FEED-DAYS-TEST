import assert from 'node:assert/strict';
import test from 'node:test';
import {paintGuard} from './public/guard-art.js';

// Record the subset of Canvas supported by the browser harness.
function draw(dir,age,flags,mounted=false,detail=2){
 const stack=[],ops=[];
 const g={
  globalAlpha:.65,
  save(){stack.push(this.globalAlpha)},
  restore(){assert.ok(stack.length);this.globalAlpha=stack.pop()},
  fill(){ops.push(['fill',this.fillStyle,this.globalAlpha])},
  stroke(){
   assert.ok(this.lineWidth>0&&this.globalAlpha>0&&this.globalAlpha<=.65);
   ops.push(['stroke',this.strokeStyle,this.globalAlpha]);
  }
 };
 for(const op of ['translate','rotate','scale','beginPath','moveTo','lineTo','quadraticCurveTo','closePath','ellipse']){
  g[op]=(...args)=>{
   assert.ok(stack.length&&args.every(Number.isFinite));
   if(op==='ellipse')assert.ok(args[2]>0&&args[3]>0);
   ops.push([op,...args]);
  };
 }
 paintGuard(g,dir,age,!!(flags&1),!!(flags&2),!!(flags&4),mounted,detail);
 assert.equal(stack.length,0);
 assert.equal(g.globalAlpha,.65);
 return ops;
}

test('contact art faces the attacker from all eight directions and fades in place',()=>{
 for(let dir=0;dir<8;dir++)for(let flags=1;flags<=7;flags++)for(const mounted of [true,false]){
  const heavy=draw(dir,0,flags,mounted),light=draw(dir,0,flags,mounted,1);
  const angle=heavy.find(([op])=>op==='rotate')[1];
  assert.ok(Math.abs(Math.cos(angle-dir*Math.PI/4)+1)<1e-8);
  assert.ok(light.length>0&&light.length<heavy.length);
  assert.deepEqual(heavy,draw(dir,0,flags,mounted));
  const tail=draw(dir,319,flags,mounted);
  assert.ok(tail.find(([op])=>op==='stroke')[2]<.01);
  assert.equal(draw(dir,0,flags,mounted,0).length,0);
 }
});

test('only HP loss draws a warm burst, each ward keeps its own rim on a combined hit',()=>{
 const paints=flags=>new Set(draw(4,44,flags,true).filter(([op])=>op==='stroke').map(op=>op[1]));
 const damage=paints(1),party=paints(2),horse=paints(4);
 assert.ok(damage.has('#ff7951')&&party.has('#5cddff')&&horse.has('#ffbd42'));
 assert.deepEqual(paints(6),new Set([...party,...horse]));
 assert.deepEqual(paints(7),new Set([...party,...horse,...damage]));
 const radius=mounted=>draw(0,44,2,mounted).find(([op])=>op==='moveTo')[1];
 assert.ok(radius(true)>radius(false));
});

test('empty, out-of-range or expired guard events draw nothing',()=>{
 assert.deepEqual(draw(4,50,0),[]);
 for(const t of [-1,320,500,NaN,Infinity])assert.deepEqual(draw(4,t,7),[]);
 for(const d of [-1,8,.5,null,'1'])assert.deepEqual(draw(d,30,7),[]);
});
