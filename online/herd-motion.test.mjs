import test from 'node:test';
import assert from 'node:assert/strict';
import {herdMotion} from './public/herd-motion.js';
import {creatureRenderer} from './public/reactions.js';

const world={map:'meadow'};
const sample=(x,y=310,life=1)=>({self:'a',world,lives:{7:life},
  herd:Object.freeze([Object.freeze([7,2,x,y,110,true])])});

test('confirmed segments join at the current position, never overshoot, and stop on repeated packets',()=>{
 const m=herdMotion(),a=sample(100),b=sample(120),c=sample(103);
 m.sync(a,0);m.sync(b,200);
 m.frame(250);assert.equal(m.point(7).x,105);
 m.sync(c,300);assert.equal(m.point(7).x,110);
 m.frame(350);assert.ok(m.point(7).x<110&&m.point(7).x>103);
 m.sync(c,380);
 m.frame(460);assert.equal(m.point(7).x,103);
 assert.ok(!m.active());
 assert.equal(a.herd[0][2],100);assert.equal(b.herd[0][2],120);
 m.frame(1000);assert.equal(m.point(7).x,103);
});

test('a new life, owner, long pause, lost visibility or full sync cannot inherit a stride',()=>{
 for(const [s,at,fresh] of [[sample(140,310,2),240,false],[sample(140),240,true],
   [{...sample(140),self:'b'},240,false],[sample(140),1200,false],[sample(140),30,false],
   [sample(400),240,false]]){
   const m=herdMotion();
   m.sync(sample(100),0);m.sync(sample(120),200);
   m.sync(s,at,fresh);
   assert.equal(m.point(7).x,s.herd[0][2]);assert.ok(!m.active());
   m.sync({...s,herd:[]},at+100);assert.equal(m.point(7),undefined);
   m.sync(sample(132),at+200);assert.equal(m.point(7).x,132);
   m.sync({...s,world:{map:'town'}},at+300);assert.equal(m.point(7),undefined);
 }
});

test('strike lands on the shown anchor, sorts by its drawn feet and does not replay',()=>{
 const r=creatureRenderer(),mob={id:7,spec:{},x:100,y:260},hero={id:'a',y:280};
 const s={...sample(100,260),strikes:[[5,7,1,2,110,8,10],[6,7,1,4,110]]};
 r.sync(sample(100,310),false,0,true);
 r.sync(s,false,500);r.frame(500);
 const list=Object.freeze([Object.freeze(mob),Object.freeze(hero)]);
 assert.equal(r.compose(list)[0],hero);
 assert.equal(r.contactFor(7),undefined);
 for(const id of [8,9,10])assert.equal(r.contactFor(id),610);
 assert.equal(r.contactFor(11),undefined);
 r.frame(610);
 assert.equal(r.point(7).y,260);assert.equal(r.compose(list)[0],mob);
 assert.equal(mob.y,260);
 r.frame(830);assert.ok(!r.active());
 r.sync(s,false,900,true);assert.ok(!r.active());
 r.sync({...s,strikes:[[7,7,1,0,110]]},true,920);
 r.sync({...s,strikes:[[7,7,1,0,110]]},false,950,true);assert.ok(!r.active());
});

test('death removes the target at once, eases only the fall drawing and stops a pending lunge',()=>{
 const r=creatureRenderer();
 r.sync(sample(100),false,0);
 r.sync({...sample(130),strikes:[[1,7,1,2,110,1,1]]},false,200);
 r.frame(200);r.frame(225);
 const x=r.point(7).x;
 r.sync({world,self:'a',herd:[],reactions:[[2,7,2,132,310,0,1,1,100]]},false,240);
 r.frame(240);
 assert.equal(r.point(7),undefined);assert.equal(r.contactFor(1),undefined);
 assert.equal(r.compose([])[0].fall.x,x);
 r.frame(290);assert.ok(r.compose([])[0].fall.x>x&&r.compose([])[0].fall.x<132);
 r.frame(340);assert.equal(r.compose([])[0].fall.x,132);
 r.sync({...sample(150,310,2),strikes:[[3,7,1,0,110]]},false,350);
 assert.ok(!r.active());assert.deepEqual(r.compose([]),[]);
});

test('walking tiles are shared by species, never by individual monster or exact frame time',()=>{
 let made=0;
 const ctx=new Proxy({globalAlpha:1},{get:(obj,k)=>obj[k]??(()=>{})});
 const r=creatureRenderer(()=>{made++;return {getContext:()=>ctx}});
 const scene=x=>({world,herd:Array.from({length:37},(_,i)=>[i+1,i%4,x,10,50,false])});
 r.sync(scene(40),false,0);r.sync(scene(70),false,300);
 for(let t=300;t<=600;t+=10){
   r.frame(t);
   for(let i=0;i<37;i++)r.draw(ctx,i+1,i%4,0,10,t,'auto');
 }
 assert.ok(made>4&&made<=4*13);assert.equal(r.active(),false);
});
