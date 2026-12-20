import test from 'node:test';
import assert from 'node:assert/strict';
import {paintChargeWarning,paintChargeTrail} from './public/charge-art.js';
import {paintCreature} from './public/creatures.js';

function trace(paint){
 const ops=[],stack=[];
 const g={
  globalAlpha:.8,
  save(){stack.push(this.globalAlpha)},
  restore(){assert.ok(stack.length);this.globalAlpha=stack.pop()},
  fill(){ops.push(['fill',this.fillStyle,this.globalAlpha])},
  stroke(){
   assert.ok(this.lineWidth>0);
   ops.push(['stroke',this.lineWidth,this.strokeStyle]);
  }
 };
 for(const op of ['beginPath','closePath','moveTo','lineTo','quadraticCurveTo','ellipse','translate','rotate','scale']){
  g[op]=(...args)=>{
   assert.ok(stack.length&&args.every(Number.isFinite));
   if(op==='ellipse')assert.ok(args[2]>0&&args[3]>0);
   ops.push([op,...args]);
  };
 }
 paint(g);
 assert.equal(stack.length,0);
 assert.equal(g.globalAlpha,.8);
 return ops;
}
const lines=ops=>ops.filter(op=>op[0]==='lineTo').length;
test('charge shows both rounded endpoints and a moving clock from every heading, even with effects off',()=>{
 for(const mode of ['full','auto','light','off'])for(let i=0;i<8;i++){
  const angle=i*Math.PI/4,r=32,d=i%2?180:240;
  const x=100+d*Math.cos(angle),y=240+d*Math.sin(angle);
  const paint=(progress,inside)=>trace(g=>paintChargeWarning(g,100,240,x,y,r,progress,inside,mode));
  for(const t of [0,.25,.5,1]){
   const ops=paint(t,true);
   assert.deepEqual(ops[0],['translate',100,240]);
   assert.ok(Math.cos(ops[1][1]-angle)>.9999);
   const [end,start,clock]=ops.filter(op=>op[0]==='ellipse');
   assert.ok(Math.abs(end[1]-d)<1e-6);
   assert.deepEqual(end.slice(2),[0,r,r,0,-Math.PI/2,Math.PI/2]);
   assert.deepEqual(start.slice(1),[0,0,r,r,0,Math.PI/2,Math.PI*1.5]);
   assert.ok(Math.abs(clock[1]-d*t)<1e-6);
   assert.ok(lines(ops)>lines(paint(t,false)));
  }
 }
});
test('charge wake tracks the boss, simplifies in light mode and clears on arrival',()=>{
 const trail=(progress,mode)=>trace(g=>paintChargeTrail(g,100,200,300,200,32,progress,mode));
 assert.deepEqual(trail(.25,'full')[2],['translate',50,0]);
 assert.ok(trail(.5,'light').length<trail(.5,'full').length);
 assert.deepEqual(trail(.5,'off'),[]);
 for(const t of [-1,0,1,NaN])assert.deepEqual(trail(t,'full'),[]);
 assert.deepEqual(trace(g=>paintChargeWarning(g,10,10,10,10,32,.6,true)),[]);
});
test('stag lowers its antlers and gallops along the charge, preserving regular attacks, stomp and other species',()=>{
 const draw=(t,angle=0,{detail=2,kind=3,dead=false,attack,stomp}={})=>trace(g=>
  paintCreature(g,kind,dead?100:-1,0,0,dead,detail,{charge:{angle,t},attack,stomp}));
 const idle=draw();
 assert.deepEqual(draw(-1400),idle);assert.deepEqual(draw(400),idle);
 assert.deepEqual(draw(20,NaN),idle);
 assert.notDeepEqual(draw(-200),idle);
 assert.notDeepEqual(draw(-200),draw(-200,Math.PI));
 assert.notDeepEqual(draw(50),draw(150));
 for(const opts of [{detail:0},{dead:true},{stomp:-200},{attack:{dir:4,t:-50,windup:110}},
     ...[0,1,2,4,5].map(kind=>({kind}))]){
  assert.deepEqual(draw(50,0,opts),draw(undefined,0,opts));
 }
});
