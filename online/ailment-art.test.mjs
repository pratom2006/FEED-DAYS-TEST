import test from 'node:test';
import assert from 'node:assert/strict';
import {paintAilment,paintAilmentIcon} from './public/ailment-art.js';

const keys=['stun','silence','root','slow','poison'];
function draw(key,phase,detail,icon=false){
 const stack=[],ops=[];
 const g={
  save(){stack.push(1)},
  restore(){assert.ok(stack.pop())},
  fill(){ops.push(['fill',this.fillStyle])},
  stroke(){assert.ok(this.lineWidth>0);ops.push(['stroke',this.strokeStyle])}
 };
 for(const op of ['translate','rotate','scale','beginPath','moveTo','lineTo','quadraticCurveTo','ellipse','closePath']){
  g[op]=(...args)=>{
   assert.ok(stack.length&&args.every(Number.isFinite));
   if(op==='ellipse')assert.ok(args[2]>0&&args[3]>0);
   ops.push([op,...args]);
  };
 }
 if(icon)paintAilmentIcon(g,key,320,110);
 else paintAilment(g,key,320,180,phase,detail);
 assert.equal(stack.length,0);
 return ops;
}

test('every status has a distinct compact countdown glyph and a stable resting body cue',()=>{
 const icons=new Set(),poses=new Set();
 for(const key of keys){
  const icon=draw(key,1,0,true),pose=draw(key,1,2);
  assert.deepEqual(icon[0],['translate',320,110]);
  assert.deepEqual(pose[0],['translate',320,180]);
  assert.deepEqual(icon,draw(key,0,2,true));
  assert.deepEqual(pose,draw(key,1,2));
  icons.add(JSON.stringify(icon));poses.add(JSON.stringify(pose));
 }
 assert.equal(icons.size,5);assert.equal(poses.size,5);
});
test('status cues animate on application, simplify in light mode and skip invalid inputs',()=>{
 for(const key of keys){
  for(const t of [0,.23,.5,.75,1]){
   const light=draw(key,t,1);
   assert.ok(light.length>0&&light.length<draw(key,t,2).length);
   assert.deepEqual(draw(key,t,0),[]);
  }
  assert.notDeepEqual(draw(key,.23,2),draw(key,1,2));
  for(const phase of [-.01,1.01,NaN])assert.deepEqual(draw(key,phase,2),[]);
 }
 assert.deepEqual(draw('other',1,2),[]);
 assert.deepEqual(draw('other',1,2,true),[]);
});
