import test from 'node:test';
import assert from 'node:assert/strict';
import {creatureRenderer} from './public/reactions.js';
import {createWorld} from './server.mjs';

const me=Object.freeze({id:'A',x:235,y:235,dx:1,dy:0});
const rider=Object.freeze({...me,pet:'ม้า'});
const fx=(id,kind)=>[id,1000,235,235,4,kind,0];
function scene(overrides={}){
 return {world:{map:'meadow'},self:me.id,players:[me],
   herd:[[1,0,310,235,50,false]],strikes:[[2,1,1,4,206,2,2]],
   fx:[fx(2,'hurt')],...overrides};
}

test('a real counter shares its first painted frame and contact with the victim and observers',()=>{
 const world=createWorld(),a=world.join('A',{id:'A'},'meadow'),b=world.join('B',{id:'B'},'meadow');
 const now=Date.now();
 world.input(a.token,{seq:1,target:1,attack:true},now);
 for(const {token} of [a,b]){
   const s=world.state(token,now),r=creatureRenderer();
   const [row]=s.strikes;
   assert.equal(row[4],206);
   r.sync(s,false,10);
   r.frame(50);
   if(token===a.token)assert.equal(r.contactFor(row[5]),256);
   else assert.deepEqual(s.fx,[]);
   r.sync(s,false,115,true);
   r.frame(255);assert.equal(r.guardFor(me,'full'),undefined);
   r.frame(256);
   const e=r.guardFor(me,'full');
   assert.ok(e.hurt&&e.wince&&!e.shield&&!e.horse);
   assert.equal(e.age,0);
   assert.equal(r.guardFor({id:'B'},'full'),undefined);
   r.frame(575);assert.equal(r.guardFor(me,'auto').age,319);
   r.frame(576);assert.equal(r.guardFor(me,'auto'),undefined);
   assert.equal(r.active(),false);
   r.sync(s,false,600,true);r.frame(600);
   assert.equal(r.active(),false);
 }
});

test('in all eight directions the torso recoils along the incoming blow and stays still when disabled',()=>{
 for(let dir=0;dir<8;dir++){
   const r=creatureRenderer();
   r.sync(scene({strikes:[[2,1,1,dir,206,2,2]]}));
   r.frame(0);r.frame(260);
   const angle=dir*Math.PI/4;
   const e=r.guardFor(me,'full');
   assert.equal(e.dir,dir);
   assert.ok(e.x*Math.cos(angle)+e.y*Math.sin(angle)>0);
   assert.equal(e.detail,2);
   const push=Math.hypot(e.x,e.y);
   const light=r.guardFor(me,'light');
   assert.equal(light.detail,1);
   assert.ok(Math.hypot(light.x,light.y)<push);
   assert.equal(r.guardFor(me,'off'),undefined);
   r.frame(331);assert.equal(r.guardFor(me,'full').wince,false);
 }
});

test('only the matched range triggers a pose, excluding poison and other unlinked HP loss',()=>{
 const r=creatureRenderer();
 r.sync(scene({fx:[fx(1,'hurt'),fx(2,'absorb'),fx(3,'hurt')]}));
 r.frame(0);r.frame(240);
 const e=r.guardFor(me,'full');
 assert.ok(e.shield&&!e.hurt&&!e.wince&&!e.horse);
 assert.ok(e.x>0);
 r.clear();
 r.sync(scene({strikes:[],fx:[fx(3,'hurt')]}));
 r.frame(0);r.frame(240);
 assert.equal(r.guardFor(me,'full'),undefined);
 assert.equal(r.active(),false);
 r.sync(scene({players:[rider],strikes:[[3,1,1,4,206,4,6]],
   fx:[fx(4,'horseBlock'),fx(5,'absorb'),fx(6,'hurt')]}));
 r.frame(300);r.frame(506);
 const combined=r.guardFor(rider,'full');
 assert.ok(combined.horse&&combined.shield&&combined.hurt&&combined.wince);
});

test('a simultaneous wound wins over a block in either order, a later block can replace both',()=>{
 for(const reverse of [false,true]){
   const r=creatureRenderer();
   const strikes=[[4,7,1,0,110,2,2],[5,8,1,4,110,3,3],[6,9,1,6,160,4,4]];
   r.sync(scene({herd:[[7,2,195,235,60,true],[8,2,265,235,60,true],[9,3,235,270,600,true]],
     strikes:reverse?strikes.reverse():strikes,fx:[fx(2,'hurt'),fx(3,'absorb'),fx(4,'absorb')]}));
   r.frame(0);r.frame(111);
   assert.equal(r.guardFor(me,'auto').dir,0);
   assert.ok(r.guardFor(me,'auto').hurt);
   r.frame(160);
   const later=r.guardFor(me,'auto');
   assert.ok(later.shield&&!later.hurt);
   assert.equal(later.dir,6);
   r.frame(480);assert.equal(r.active(),false);
 }
});

test('crowds simplify peer poses while preserving the local hit and clearing hidden actors',()=>{
 const r=creatureRenderer(),s=scene({guardTargets:[]});
 for(let i=1;i<=6;i++){
   const p={...me,id:'peer'+i};
   s.players.push(p);
   s.herd.push([i+1,2,260,235,40,true]);
   s.strikes.push([i+2,i+1,1,4,110]);
   s.guardTargets.push([i+2,p.id,1]);
 }
 const peer=s.players[1];
 r.sync(s);r.frame(0);r.frame(220);
 assert.equal(r.guardFor(me,'auto').detail,2);
 assert.equal(r.guardFor(peer,'auto').detail,1);
 assert.equal(r.guardFor(peer,'full').detail,2);
 assert.equal(r.guardFor(peer,'light'),undefined);
 r.sync({...s,players:[me]},false,230);
 r.sync(s,false,240,true);r.frame(250);
 assert.equal(r.guardFor(peer,'full'),undefined);
 assert.ok(r.guardFor(me,'full').hurt);
});

test('backgrounding, map or owner changes and dismounting clear pending reactions',()=>{
 for(const change of ['pause','hidden','map','owner','dismount']){
   const r=creatureRenderer(),s=scene({players:[rider],fx:[fx(2,'horseBlock')]});
   r.sync(s,change==='hidden');r.frame(0);
   if(change==='pause')r.pause();
   if(change==='map')r.sync({...s,world:{map:'town'},strikes:[],herd:[]},false,40);
   else if(change==='owner')r.sync({...s,self:'B',players:[{id:'B'}],strikes:[]},false,40);
   else if(change==='dismount')r.sync({...s,players:[me]},false,40);
   else r.sync(s,false,40,true);
   r.frame(40);r.frame(250);
   assert.equal(r.guardFor(rider,'full'),undefined,change);
 }
});

test('a committed contact survives loss of its attacker only after the windup was drawn',()=>{
 for(const started of [false,true]){
   const r=creatureRenderer(),s=scene();
   r.sync(s);
   if(started)r.frame(0);
   r.sync({...s,herd:[],strikes:[]},false,42);
   r.frame(42);r.frame(220);
   assert.equal(r.contactFor(2),undefined);
   assert.equal(r.guardFor(me,'full')?.age,started?14:undefined);
   r.frame(526);assert.equal(r.active(),false);
 }
});
