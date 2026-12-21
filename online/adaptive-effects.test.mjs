import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptiveEffects} from './public/adaptive-effects.js';

// Explicit windows make the threshold tests independent of screen refresh.
function clock(){
 const controller=adaptiveEffects();
 let now=0;
 const advance=(count,elapsed=750,target=60)=>{
   let light;
   const start=now;
   for(let i=1;i<=count;i++){
     now=start+elapsed*i/count;
     light=controller.sample(now,target);
   }
   return light;
 };
 assert.equal(controller.sample(now,60),false);
 return {advance,controller};
}

test('an isolated hitch does not lower quality and the slow threshold is strict',()=>{
 const {advance}=clock();
 assert.equal(advance(1,1250),false);
 assert.equal(advance(36),false); // 48 of 60 FPS = 80%
 assert.equal(advance(35),false);
 assert.equal(advance(35),true);
 for(let i=0;i<12;i++)assert.equal(advance(41),true);
 for(let i=0;i<3;i++)assert.equal(advance(42),true);
 assert.equal(advance(41),true);
 for(let i=0;i<3;i++)assert.equal(advance(45),true);
 assert.equal(advance(45),false);
});

test('rapid relapses lengthen recovery to eight then sixteen healthy windows, with a cap',()=>{
 const {advance}=clock();
 for(const recovery of [4,8,16,16]){
   assert.equal(advance(15),false);
   assert.equal(advance(15),true);
   for(let i=1;i<recovery;i++)assert.equal(advance(45),true);
   assert.equal(advance(45),false);
 }
 for(let i=0;i<6;i++)assert.equal(advance(45),false);
 advance(12);assert.equal(advance(12),true);
 for(let i=1;i<=4;i++)assert.equal(advance(45),i<4);
});

test('demand-driven draws discard incomplete samples and a fresh session forgets pressure',()=>{
 const {advance,controller}=clock();
 for(let i=0;i<30;i++){controller.rest();assert.equal(advance(1,150),false)}
 assert.equal(advance(8),false);
 controller.rest();
 assert.equal(advance(1,500),false);
 assert.equal(advance(8),false);
 assert.equal(advance(8),true);
 controller.rest();
 assert.equal(advance(1,200),true);
 controller.rest();
 assert.equal(advance(1,2000),false);
 advance(8);assert.equal(advance(8),true);
 controller.reset();
 assert.equal(advance(1,10),false);
});
