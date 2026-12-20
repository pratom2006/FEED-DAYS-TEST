import test from 'node:test';
import assert from 'node:assert/strict';
import {skillLabel} from './public/skill-motion.js';

test('a crowded three-target cast leaves room for each rising number and nearby actors',()=>{
 const me=Object.freeze({x:241,y:247});
 const hits=[[318,235],[394,317],[423,178]].map(([x,y])=>Object.freeze({x,y,amount:33}));
 const actors=[me,...hits.map(({x,y})=>({kind:0,spec:{},x,y}))].sort((a,b)=>a.y-b.y);
 const placed=[];
 for(const f of hits){
  const label=skillLabel(f,me,actors,Object.freeze(placed.slice()),0,0,960,640);
  for(const a of actors){
   const dy=label.y-a.y,dx=Math.abs(label.x-a.x);
   assert.ok(dx>=56||dy<=-68||dy>=75);
   const bar=a===me?45:68;
   assert.ok(dx>=79||dy<=-bar-30||dy>=58-bar);
  }
  for(const p of placed)assert.ok(Math.abs(label.x-p.x)>=56||Math.abs(label.y-p.y)>=60);
  placed.push(label);
 }
});

test('edge hits choose a visible side and avoid a previous number at the same point',()=>{
 for(const x of [101,1059])for(const y of [51,689]){
  const f={x,y,amount:111},me={x:580,y:370};
  const place=prior=>skillLabel(f,me,[],prior,100,50,960,640);
  const a=place([]),b=place([a]);
  assert.deepEqual(a,place([]));
  for(const p of [a,b]){
   assert.ok(p.x>=165&&p.x<=995&&p.y>=107&&p.y<=682);
   assert.ok((p.x-x)*(me.x-x)>0);
  }
  assert.ok(Math.abs(a.x-b.x)>=60||Math.abs(a.y-b.y)>=25);
 }
});
