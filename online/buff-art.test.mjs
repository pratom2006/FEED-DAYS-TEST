import test from 'node:test';
import assert from 'node:assert/strict';
import {paintBuff} from './public/buff-art.js';

const keys=['shield','rally','ward','renew','spring'];
function draw(key,seconds,amount=18){
 const ops=[],text=[],strokes=[];
 let depth=0;
 const g={
  save(){depth++},restore(){assert.ok(depth>0);depth--},
  fill(){ops.push(['fill',this.fillStyle])},
  stroke(){strokes.push(this.strokeStyle)},
  fillText(t,x,y,width){text.push([t,this.fillStyle,x,y,width])}
 };
 for(const op of ['translate','rotate','beginPath','moveTo','lineTo','quadraticCurveTo','ellipse','closePath']){
  g[op]=(...args)=>{
   assert.ok(depth>0&&args.every(Number.isFinite));
   ops.push([op,...args]);
  };
 }
 paintBuff(g,key,215,151,amount,seconds);
 assert.equal(depth,0);
 return {ops,text,strokes};
}
test('each buff shows seconds and only the shield also shows its exact remaining points',()=>{
 const art=new Set();
 for(const key of keys){
  const {ops,text}=draw(key,12,128);
  assert.deepEqual(ops[0],['translate',215,151]);
  assert.deepEqual(text.map(t=>t[0]),key==='shield'?['128','12']:['12']);
  art.add(JSON.stringify(ops));
 }
 assert.equal(art.size,5);
});
test('expiry warning affects border and timer only, expired or empty buffs do not draw',()=>{
 for(const key of keys){
  const calm=draw(key,4),urgent=draw(key,3);
  assert.notEqual(urgent.strokes[0],calm.strokes[0]);
  assert.equal(urgent.strokes[0],urgent.text.at(-1)[1]);
  assert.equal(calm.text.at(-1)[1],'#fff');
  if(key==='shield')assert.deepEqual(urgent.text[0],calm.text[0]);
  assert.equal(draw(key,0).ops.length,0);
 }
 assert.equal(draw('shield',7,0).ops.length,0);
 assert.equal(draw('other',3).ops.length,0);
});
