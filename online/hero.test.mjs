import {test} from 'node:test';
import assert from 'node:assert/strict';
import {slots,appearance,direction,heroRenderer} from './public/hero.js';
import {actorViews} from './actors.mjs';
import {sender} from './stream.mjs';
import {receiver} from './public/wire.js';
test('all eight directions and every wearable has its own bit',()=>{
 for(let i=0;i<8;i++)assert.equal(direction(Math.cos(i*Math.PI/4),Math.sin(i*Math.PI/4)),i);
 assert.equal(appearance('หญิง'),1);
 slots.forEach((k,i)=>assert.equal(appearance('ชาย',{[k]:{}}),2<<i));
});
test('equipment changes propagate to nearby players without inventory data or repeated metadata',()=>{
 const make=id=>({id,name:id,gender:'หญิง',info:{level:1},map:'town',bag:{equipped:{}},x:50,y:50,dx:0,dy:1});
 const a=make('a'),b=make('b'),view=actorViews([a,b]),send=sender(),c=receiver();
 const tick=()=>JSON.parse(JSON.stringify(send({self:'a',world:{map:'town',width:960,height:640},players:view('town',0,true)},String(c.ack))));
 assert.equal(c.read(tick()).players[1].look,1);
 b.bag.equipped={weapon:{weapon:'staff'},pants:{id:'private-pants'}};
 const changed=tick();assert.equal(changed.meta.length,1);assert.ok(!JSON.stringify(changed).includes('private-pants'));
 const actor=c.read(changed).players[1];assert.equal(actor.look,17);assert.equal(actor.weapon,'staff');
 const idle=tick();assert.equal(idle.meta,undefined);c.read(idle);
 b.bag.equipped={};assert.equal(c.read(tick()).players[1].look,1);
});
test('swing clock survives new snapshots, stops at rest and frames are shared',()=>{
 let n=0;
 const r=heroRenderer(()=>{n++;return {getContext:()=>new Proxy({},{get:()=>()=>{}})}});
 const p={id:'a',look:1,weapon:'sword',dx:0,dy:1,attacking:true};
 const draw=t=>r.draw({drawImage(){}},p,0,0,t);
 r.sync([p],100);draw(100);draw(110);assert.equal(n,1);
 r.sync([{...p}],152);draw(152);draw(201);draw(250);assert.equal(n,4);
 assert.ok(r.active(291));assert.ok(!r.active(292));draw(292);assert.equal(n,5);
 r.sync([],300);r.sync([p],310);draw(310);assert.equal(n,5);
 r.clear();assert.equal(r.active(311),false);
});
test('staff charge raises the crystal and releases toward all eight targets',async()=>{
 const {castPose}=await import('./public/hero.js');
 for(let d=0;d<8;d++){
  const poses=[1,2,3,4].map(f=>castPose(d,f));
  assert.equal(new Set(poses.map(p=>JSON.stringify(p))).size,4);
  const [ready,charge,release,rest]=poses;
  assert.ok(charge.y<ready.y&&rest.y>charge.y);
  const x=release.x+23*Math.sin(release.tilt),y=release.y-23*Math.cos(release.tilt);
  assert.ok(x*Math.cos(d*Math.PI/4)+y*Math.sin(d*Math.PI/4)>12);
 }
});
test('dagger retracts, thrusts straight along each facing, then recovers',async()=>{
 const {thrustPose}=await import('./public/hero.js');
 for(let d=0;d<8;d++){
  const a=d*Math.PI/4;
  const reach=[1,2,3,4].map(i=>{
   const p=thrustPose(d,i);if(i===3)assert.equal(p.tilt,a+Math.PI/2);
   return p.x*Math.cos(a)+(p.y+5)*Math.sin(a);
  });
  assert.ok(reach[1]<reach[0]&&reach[2]>reach[3]&&reach[2]>reach[0]);
 }
 const r=heroRenderer(()=>null);r.sync([{id:'d',weapon:'dagger',attacking:true}],0);
 assert.ok(r.active(159));assert.ok(!r.active(160));
});
test('dual attack restarts on new sequence and does not share the wrong hand frame',()=>{
 let count=0;
 const r=heroRenderer(()=>({id:++count,getContext:()=>new Proxy({},{get:()=>()=>{}})}));
 const p={id:'d',weapon:'dual',look:1,dx:0,dy:1,moving:false,attacking:true};
 const tiles=[];
 for(const [time,strike] of [[0,1],[10,1],[540,2],[1080,3]]){
  p.strike=strike;r.sync([p],time);
  r.draw({drawImage(t){tiles.push(t.id)}},p,0,0,time+1);
 }
 assert.deepEqual(tiles,[1,1,2,1]);assert.ok(!r.active(1256));
});
test('greatsword grip stays aligned with the blade through all directions and strides',async()=>{
 const {greatPose}=await import('./public/hero.js');
 for(let d=0;d<8;d++)for(const step of [-1,0,1]){
  const poses=[0,1,2,3,4].map(f=>greatPose(d,f,step));
  for(const {x,y,tilt,right:[rx,ry],left:[lx,ly]} of poses){
   assert.ok(Math.abs(rx-lx-6*Math.sin(tilt))<1e-8);
   assert.ok(Math.abs(ry-ly+6*Math.cos(tilt))<1e-8);
   assert.ok(Math.abs((rx+lx)/2-x)+Math.abs((ry+ly)/2-y)<1e-8);
  }
  assert.ok(poses[2].y<poses[1].y);
  assert.equal(poses[3].tilt,d*Math.PI/4+Math.PI/2);
 }
});
test('greatsword wind-up plays four 80 ms frames and then stops',()=>{
 let count=0;
 const r=heroRenderer(()=>({id:++count,getContext:()=>new Proxy({},{get:()=>()=>{}})}));
 const p={id:'a',weapon:'greatsword',dx:0,dy:1,attacking:true},frames=[];
 r.sync([p],0);
 for(const t of [0,79,80,160,240,319,320])r.draw({drawImage(tile){frames.push(tile.id)}},p,0,0,t);
 assert.deepEqual(frames,[1,1,2,3,4,4,5]);
 assert.ok(r.active(319));assert.ok(!r.active(320));
});
test('spear hands stay aligned on the shaft and the tip extends, then retracts in all directions',async()=>{
 const {spearPose}=await import('./public/hero.js');
 for(let d=0;d<8;d++)for(const step of [-1,0,1]){
  const reach=[];
  for(let f=0;f<=4;f++){
   const {x,y,tilt,right,left,lean,bob}=spearPose(d,f,step);
   const u=Math.sin(tilt),v=-Math.cos(tilt);
   for(const [hx,hy] of [right,left])assert.ok(Math.abs((hx-x)*v-(hy-y)*u)<1e-8);
   // Project the tip in world space, including the torso motion from paintHero.
   const dx=Math.cos(d*Math.PI/4),dy=Math.sin(d*Math.PI/4);
   reach.push((x+38*u+dx*lean)*dx+(y+38*v+dy*lean*.5+bob)*dy);
  }
  assert.ok(reach[3]>reach[2]+10&&reach[3]>reach[4]+4);
 }
});
