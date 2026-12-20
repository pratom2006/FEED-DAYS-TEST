import test from 'node:test';
import assert from 'node:assert/strict';
import {skillMotion} from './public/skill-motion.js';
import {heroRenderer} from './public/hero.js';

const me=Object.freeze({id:'self',x:245,y:235});
const primary=[1,1000,310,235,32,'skill',155,5];
const fx=[primary,[2,1000,390,317,32,'skill',0],[3,1000,420,178,32,'skill',0]];
function scene(n=0){
 const players=[me],spellCasts=[];
 for(let i=1;i<=n;i++){
  players.push({...me,id:'p'+i});
  spellCasts.push([i,'p'+i,7,245,235,320+i,235,135]);
 }
 return {self:me.id,world:{map:'meadow'},players,fx,spellCasts:spellCasts.reverse()};
}
function render(r,now,mode='auto',layer='ground',actor=me){
 const rings=[],ops=[],stack=[],angles=[];
 let origin=false;
 const g=new Proxy({
  globalAlpha:1,
  save(){origin=!stack.length;stack.push(this.globalAlpha)},
  restore(){this.globalAlpha=stack.pop()},
  ellipse(x,y,w,h){if(w===h&&w>=135)rings.push(w)},
  rotate(a){if(stack.length===1)angles.push(a)},
  translate(x,y){if(origin)ops.push([x,y]);origin=false}
 },{get:(o,k)=>o[k]??(()=>{})});
 r.draw(g,now,actor,mode,layer);
 assert.equal(stack.length,0);
 assert.equal(g.globalAlpha,1);
 return {rings,ops,angles};
}

test('a three-hit spell paints one boundary from the first visible frame, with no replay',()=>{
 const s=scene(),r=skillMotion(),copy=structuredClone(s);
 r.sync(s);r.sync(s);
 r.frame(2500);
 assert.deepEqual(render(r,2500).ops,[[310,235]]);
 assert.deepEqual(render(r,2500).rings,[155,155]);
 assert.deepEqual(render(r,2500,'full','impact').rings,[]);
 r.frame(3019);assert.ok(r.active());
 r.sync(s);r.frame(3020);assert.ok(!r.active());
 r.sync(s);r.frame(3300);assert.deepEqual(render(r,3300).ops,[]);
 assert.deepEqual(s,copy);
});

test('99 nearby casts and the owner keep separate full, auto, light and off budgets',()=>{
 const s=scene(99),r=skillMotion();
 assert.ok(r.sync(s));
 assert.ok(r.casting('p1')&&r.casting('p99'));
 r.frame(100);
 assert.equal(render(r,100,'full').ops.length,100);
 assert.deepEqual(render(r,100).ops,[[323,235],[322,235],[321,235],[310,235]]);
 assert.deepEqual(render(r,100,'light').ops,[[310,235]]);
 assert.deepEqual(render(r,100,'off').ops,[]);
 assert.equal(r.sync(s),false);
 assert.ok(!r.casting('p1'));
 r.frame(200);assert.equal(render(r,200,'full').ops.length,100);
 r.sync({...s,players:[me],spellCasts:[]});r.frame(220);
 assert.equal(render(r,220,'full').ops.length,1);
 r.frame(620);assert.ok(!r.active());
});

test('old casts stay consumed after tab suspension, replay and departure',()=>{
 for(const hidden of [false,true]){
  const s=scene(2),r=skillMotion();
  r.sync(s,hidden);r.frame(100);
  if(!hidden)r.pause();
  r.sync(s);r.frame(110);
  assert.ok(!r.active());
  r.sync({...s,fx:[[4,1020,330,235,10,'skill',0,0]]});r.frame(120);
  assert.deepEqual(render(r,120,'auto','impact').ops,[[330,235]]);
  r.sync({...s,fx:[],spellCasts:[],world:{map:'town'}});
  assert.ok(!r.active());
 }
});

test('a spell-only packet wakes a resting observer without private effects and releases the canvas',()=>{
 const h=heroRenderer(),s={...scene(1),fx:[]};
 assert.ok(h.spells.sync(s));h.frame(100);
 assert.ok(h.active(100));
 assert.deepEqual(render(h.spells,100).ops,[[321,235]]);
 h.frame(620);assert.ok(!h.active(620));
 h.spells.sync(s);h.frame(650);assert.ok(!h.active(650));
 h.clear();assert.ok(h.spells.sync(s));
 h.pause();assert.ok(!h.active(700));
});

test('two distinct local casts in one snapshot survive a weapon hit and remain fixed after movement',()=>{
 const s=scene(),r=skillMotion();
 r.sync({...s,fx:[...fx,[4,1020,330,235,10,'crit',0,8],[5,1040,338,235,10,'skill',0,4]]});
 r.frame(500);
 const first=render(r,500,'full','impact');
 assert.deepEqual(first.ops,[[310,235],[338,235]]);
 r.frame(620);
 assert.deepEqual(render(r,620,'full','impact',{...me,x:420}),first);
});
