import test from 'node:test';
import assert from 'node:assert/strict';
import {paintCreature} from './public/creatures.js';

// The first ellipse is the ground shadow. Its horizontal/vertical displacement
// should follow the attack direction and never inherit the jump of a foot.
function paint(kind,pose,detail=2,age=-1,dead=false){
 const stack=[],commands=[];
 let x=0,y=0,shadow;
 const g=new Proxy({
   globalAlpha:.85,
   save(){stack.push(this.globalAlpha)},
   restore(){assert.ok(stack.length);this.globalAlpha=stack.pop()}
 },{get:(obj,key)=>obj[key]??((...args)=>{
   assert.ok(args.every(Number.isFinite),String(key));
   if(!shadow&&key==='translate'){x+=args[0];y+=args[1]}
   if(!shadow&&key==='ellipse')shadow={x,y};
   commands.push([key,...args.map(v=>v||0)]); // Canvas treats −0 and 0 identically.
 })});
 paintCreature(g,kind,age,0,0,dead,detail,pose);
 assert.equal(stack.length,0);
 assert.equal(g.globalAlpha,.85);
 return {commands,shadow};
}

test('gait moves the body without displacing the ground anchor or overriding a fall',()=>{
 for(let kind=0;kind<6;kind++){
   const a=paint(kind,{step:Math.PI/2}),b=paint(kind,{step:Math.PI*1.5});
   assert.deepEqual(a.shadow,{x:0,y:0});
   assert.deepEqual(a.shadow,b.shadow);
   assert.notDeepEqual(a.commands,b.commands);
   const pose={step:1,attack:{dir:3,t:0,windup:110}};
   assert.deepEqual(paint(kind,pose,2,210,true),paint(kind,null,2,210,true));
 }
});

test('strike draws back then lunges in eight directions, returning to rest in every detail mode',()=>{
 for(let kind=0;kind<6;kind++){
   const idle=paint(kind);
   const windup=kind===3?160:110;
   for(let dir=0;dir<8;dir++){
     const project=({shadow:{x,y}})=>x*Math.cos(dir*Math.PI/4)+y*Math.sin(dir*Math.PI/4);
     const strike=(t,detail=2)=>paint(kind,{attack:{dir,t,windup}},detail);
     assert.deepEqual(strike(-windup),idle);
     assert.ok(project(strike(-windup*.45))<0);
     assert.ok(project(strike(0))>0);
     assert.ok(project(strike(0,0))<project(strike(0)));
     for(const detail of [0,1,2]){
       assert.ok(project(strike(100,detail))>0);
       assert.deepEqual(strike(220,detail),idle);
     }
   }
 }
});
