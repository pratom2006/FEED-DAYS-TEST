import test from 'node:test';
import assert from 'node:assert/strict';
import {paintCreature} from './public/creatures.js';

function draw(stagger,{age=-1,kind=3,detail=2,dead=false,attack,step}={}){
 const ops=[],stack=[];
 const g={
  globalAlpha:.85,
  save(){stack.push(this.globalAlpha)},
  restore(){assert.ok(stack.length);this.globalAlpha=stack.pop()},
  fill(){ops.push(['fill',this.fillStyle,this.globalAlpha])},
  stroke(){assert.ok(this.lineWidth>0);ops.push(['stroke',this.lineWidth,this.strokeStyle])}
 };
 for(const op of ['beginPath','closePath','moveTo','lineTo','quadraticCurveTo','ellipse','translate','rotate','scale']){
  g[op]=(...args)=>{
   assert.ok(stack.length&&args.every(Number.isFinite));
   if(op==='ellipse')assert.ok(args[2]>0&&args[3]>0);
   ops.push([op,...args]);
  };
 }
 paintCreature(g,kind,age,0,1,dead,detail,{stagger,attack,step});
 assert.equal(stack.length,0);
 assert.equal(g.globalAlpha,.85);
 return ops;
}
const stars=ops=>ops.filter(([op,color])=>op==='fill'&&color==='#ffe269').length;
const hoof=ops=>ops.some(([op,x,y])=>op==='lineTo'&&x===29&&y===14);
test('a missed charge buckles the stag, settles on planted hooves and restores the usual pose',()=>{
 const idle=draw(),start=draw(0),knee=draw(135),rest=draw(410);
 assert.notDeepEqual(knee,start);
 assert.ok(hoof(rest));assert.ok(!hoof(idle));
 assert.deepEqual(rest,draw(410,{step:1.3}));
 assert.ok(!hoof(draw(1950)));
 for(const ms of [0,135,410,1730,1999])assert.equal(stars(draw(ms)),3);
 for(const ms of [-1,2000,null,NaN,Infinity])assert.deepEqual(draw(ms),idle);
});
test('recoil and wink preserve the current star orbit, but regular attacks, death and other species never acquire it',()=>{
 const idle=draw(610),hit=draw(610,{age:70});
 assert.notDeepEqual(hit,idle);
 const orbit=ops=>ops.slice(ops.findIndex(([op,x,y])=>op==='translate'&&x===0&&y===-72));
 assert.equal(stars(hit),3);assert.deepEqual(orbit(hit),orbit(idle));
 for(const options of [{age:200,dead:true},{attack:{dir:2,t:-70,windup:110}},
    ...[0,1,2,4,5].map(kind=>({kind,step:1}))]){
  assert.deepEqual(draw(610,options),draw(undefined,options));
 }
});
test('effects off retains a static lowered posture and one star, light uses a two-star orbit',()=>{
 const base=draw(0,{detail:0});
 assert.equal(stars(base),1);assert.ok(hoof(base));
 for(const ms of [90,325,840,1970])assert.deepEqual(draw(ms,{detail:0}),base);
 assert.equal(stars(draw(150,{detail:1})),2);
 assert.notDeepEqual(draw(20,{detail:1}),draw(520,{detail:1}));
});
