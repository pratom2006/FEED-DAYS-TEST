import test from 'node:test';
import assert from 'node:assert/strict';
import {heroGait} from './public/hero-gait.js';
import {heroRenderer} from './public/hero.js';
import {motionView} from './public/motion.js';

const actor=(x=100,props={})=>Object.freeze({id:1,x,y:100,dx:1,dy:0,moving:true,...props});

test('four walking poses depend on distance across eight directions and different frame rates',()=>{
 for(let dir=0;dir<8;dir++)for(const frames of [1,3,6,10]){
  const gait=heroGait(),a=dir*Math.PI/4;
  const poses=[];
  for(let i=0;i<=frames*5;i++){
   const d=12*i/frames;
   // Attack direction stays east, independently of walking direction.
   const p=actor(100+d*Math.cos(a),{y:100+d*Math.sin(a),attacking:true});
   gait.sync([p]);
   const step=gait.pose(p,i*100/frames);
   if(i%frames===0)poses.push(step);
  }
  assert.deepEqual(poses,[0,1,2,3,4,1]);
 }
});

test('solo samples hold a foot, settle at rest or a wall, and ignore grid jitter',()=>{
 const gait=heroGait();
 function at(ms,p){gait.sync([p]);return gait.pose(p,ms)}
 assert.equal(at(0,actor()),0);
 const step=at(50,actor(106.75));
 assert.equal(step,1);
 assert.equal(at(83,actor(106.75)),step);
 assert.equal(at(100,actor(113.5)),1);
 assert.equal(at(150,actor(120.25)),2);
 assert.equal(at(160,actor(120.25,{moving:false})),0);
 for(let i=0;i<40;i++)assert.equal(at(180+i*20,actor(120.25+(i%2 ? .125 : -.125))),0);
 // Small genuine movements eventually clear the dead band.
 for(let i=1;i<=8;i++)at(980+i*20,actor(120.25+i/8));
 assert.equal(at(1170,actor(121.25)),1);
 assert.equal(at(1350,actor(121.25)),0);
});

test('local prediction walks immediately and a remote stop settles only at its displayed destination',()=>{
 const gait=heroGait(),motion=motionView();
 const me=actor(100,{moving:false}),peer=actor(140,{id:2});
 const world={map:'meadow',width:1920,height:1280};
 function sync(now,players){
  motion.sync({self:1,world,players},now);
  gait.sync(players);
  motion.frame(now);
 }
 sync(0,[me,peer]);
 assert.equal(gait.pose(me,0),0);
 assert.equal(gait.pose(peer,0),0);
 motion.input(1,0,0);motion.frame(33);
 assert.equal(gait.pose(motion.actor(me),33),1);
 const stopped=actor(160,{id:2,moving:false});
 sync(100,[me,stopped]);
 motion.frame(150);
 assert.equal(gait.pose(motion.actor(stopped),150),1);
 motion.frame(200);
 assert.equal(gait.pose(motion.actor(stopped),200),0);
 assert.deepEqual([me.x,peer.x,stopped.x],[100,140,160]);
});

test('tracks do not bridge mounts, missing peers, teleports, clock jumps or full scene resets',()=>{
 const gait=heroGait();
 function at(ms,x,props,fresh){
  const p=actor(x,props);
  gait.sync([p],fresh);
  return gait.pose(p,ms);
 }
 assert.equal(at(0,100),0);
 assert.equal(at(100,117),2);
 assert.equal(at(120,119,{pet:'ม้า'}),0);
 assert.equal(at(160,125),0);
 assert.equal(at(210,133),1);
 assert.equal(at(240,230),0);
 assert.equal(at(340,247),2);
 assert.equal(at(900,260),0);
 assert.equal(at(890,256),0);
 assert.equal(at(950,263),1);
 assert.equal(at(955,267,{},true),0);
 gait.sync([]);
 assert.equal(at(980,280),0);
 gait.clear();
 assert.equal(at(1000,285),0);
});

test('the renderer shares four walking frames and reuses idle at a wall even with the stick held',()=>{
 let count=0,tile;
 const ctx=new Proxy({},{get:()=>()=>{}});
 const r=heroRenderer(()=>({index:++count,getContext:()=>ctx}));
 const screen={drawImage(image){tile=image.index}};
 function at(now,x,pet){
  const p=actor(x,{look:0,weapon:'sword',pet});
  r.sync([p],now,p.id);
  r.draw(screen,p,x,p.y,now,'off');
  return tile;
 }
 const idle=at(0,100);
 const steps=[at(50,106),at(120,116),at(240,132),at(360,148)];
 assert.equal(new Set([idle,...steps]).size,5);
 assert.equal(at(450,161),steps[0]);
 assert.equal(at(650,161),idle);
 const mounted=at(710,172,'ม้า');
 assert.equal(at(840,189,'ม้า'),mounted);
 assert.equal(at(900,195),idle);
 assert.equal(count,6);
});
