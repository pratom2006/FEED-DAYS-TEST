import {test} from 'node:test';
import assert from 'node:assert/strict';
import {slots,appearance,sapphireLook,direction,heroRenderer,paintHero} from './public/hero.js';
import {actorViews} from './actors.mjs';
import {sender} from './stream.mjs';
import {receiver} from './public/wire.js';
import {crabGear} from './public/stats.js';
// The character blit and the independent trail share the destination canvas.
const surface=(drawImage=()=>{})=>new Proxy({drawImage,globalAlpha:1},{get:(o,k)=>o[k]??(()=>{})});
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
 b.bag.equipped={armor:{},ring:{}};
 const ordinary=c.read(tick()).players[1].look;
 assert.equal(ordinary,1|4|128);
 b.bag.equipped.armor={...crabGear[1],id:'private-shell'};
 b.bag.equipped.ring={...crabGear[0],id:'private-ring'};
 const sapphire=tick();
 assert.equal(sapphire.meta.length,1);
 assert.doesNotMatch(JSON.stringify(sapphire),/private-|crabGear/);
 assert.equal(c.read(sapphire).players[1].look,ordinary|1024|2048);
 b.bag.equipped={};assert.equal(c.read(tick()).players[1].look,1);
});
test('sapphire gear replaces only the affected layers in the crowd cache',()=>{
 function keys(weapon,armor,ring){
  const look=appearance('ชาย',{armor:armor?crabGear[1]:{},ring:ring?crabGear[0]:{}});
  const keys=[];
  paintHero(surface(),look,weapon,2,0,0,false,false,true,(_,key,large,paint)=>{
   keys.push(key);paint(surface());
  });
  return keys;
 }
 for(const weapon of ['none','sword','bow']){
  const base=keys(weapon,false,false);
  const changed=next=>next.filter((k,i)=>k!==base[i]).map(k=>k.split('/')[0]);
  assert.deepEqual(changed(keys(weapon,true,false)),weapon==='bow'?['body','hands']:['body','hands','hands']);
  const ring=keys(weapon,false,true);
  assert.deepEqual(changed(ring),['hands']);
  assert.notEqual(ring.at(-1),base.at(-1));
 }
});
test('sapphire glints require canonical pieces, respect the viewer and share one sprite',()=>{
 const [ring,armor]=crabGear;
 const look=appearance('หญิง',{ring,armor,wings:{}});
 assert.equal(sapphireLook(look),true);
 let made=0;
 const r=heroRenderer(()=>{made++;return {getContext:()=>surface()}});
 const self={id:'me',look},peer={id:'friend',look};
 r.sync([self,peer],0,self.id);
 const marks=[],g=surface((_,x,y,size)=>marks.push([x,y,size,g.globalAlpha]));
 g.globalAlpha=.7;
 function draw(p,mode,n,still=false,now=150){
  marks.length=0;
  assert.equal(r.sparkles(g,p,60,80,now,mode,still),n>0&&!still);
  assert.equal(marks.length,n);
  assert.equal(g.globalAlpha,.7);
  assert.ok(marks.every(([,y,size,alpha])=>y>45&&y<97&&size<=17&&alpha>=0&&alpha<=.7));
  return marks.slice();
 }
 for(const gear of [{},{ring},{armor},{armor,ring:{...ring,slot:'armor'}},{ring,armor:{...armor,name:'เกราะหนัง'}}]){
  draw({...peer,look:appearance('ชาย',gear)},'full',0);
 }
 draw(peer,'light',0);draw(self,'off',0);draw(peer,'off',0);
 assert.equal(made,0);
 draw(self,'light',2);
 for(const p of [self,peer]){
  assert.notDeepEqual(draw(p,'auto',4),draw(p,'full',4,false,650));
  assert.deepEqual(draw(p,'auto',2,true),draw(p,'full',2,true,650));
 }
 assert.equal(r.active(650),false);
 assert.equal(made,1);
});
function pulseScene(onLocalPulse){
 const [ring,armor]=crabGear;
 const partial=appearance('ชาย',{armor}),full=appearance('ชาย',{ring,armor});
 const self={id:'self',look:partial},peer={id:'peer',look:partial};
 const ctx=surface();
 ctx.createRadialGradient=()=>({addColorStop(){}});
 const r=heroRenderer(()=>({getContext:()=>ctx}),onLocalPulse);
 const sync=(time,mode='auto',fresh=false,players=[self,peer])=>{
  r.pulse.sync(players,time,self.id,fresh,true,mode);
  r.sync(players,time,self.id,fresh);
 };
 const paint=(p,now,covered=false)=>{
  const frames=[];
  const g=surface((tile,x,y,w,h)=>{
   if(tile.width===128)frames.push({tile,x:x+w/2,y:y+h/2,w,alpha:g.globalAlpha});
  });
  g.globalAlpha=.8;
  r.sparkles(g,p,72,95,now,'auto',false,()=>covered);
  assert.equal(g.globalAlpha,.8);assert.ok(frames.length<=1);
  return frames[0];
 };
 return {r,sync,paint,self,peer,partial,full};
}
test('sapphire wave expands and fades once per wearer across repeated look updates',()=>{
 let chimes=0;
 const {r,sync,paint,self,peer,partial,full}=pulseScene(()=>chimes++);
 sync(0);
 self.look=peer.look=full;sync(100);
 const first=paint(peer,150),bright=paint(peer,280);
 peer.look|=1;sync(525);
 const fading=paint(peer,700);
 assert.ok(first.w<bright.w&&bright.w<fading.w);
 assert.ok(first.alpha<bright.alpha&&bright.alpha>fading.alpha);
 assert.deepEqual([bright.x,bright.y],[72,96]);
 assert.equal(paint(self,700,true),undefined);
 assert.equal(paint(peer,950),undefined);
 assert.equal(r.active(950),false);
 // A covered local avatar waits without keeping the full frame rate awake.
 assert.equal(chimes,0);
 assert.equal(paint(self,2100).w,32);
 assert.equal(chimes,1);
 assert.equal(paint(self,2250).tile,first.tile);
 assert.equal(r.active(2250),true);
 self.look=partial;sync(2260);
 assert.equal(r.active(2260),false);
 self.look=full;sync(2320);
 assert.equal(paint(self,2320,true),undefined);
 self.look=partial;sync(2370);
 assert.equal(paint(self,2400),undefined);
 assert.equal(chimes,1);
 self.look=full;sync(2500);assert.equal(paint(self,2500).w,32);
 assert.equal(paint(self,3350),undefined);
 sync(3500);assert.equal(paint(self,3500),undefined);
 assert.equal(chimes,2);
});
test('sapphire wave never replays on spawn, baseline, pause, return to view or FX recovery',()=>{
 const {r,sync,paint,self,peer,partial,full}=pulseScene();
 self.look=peer.look=full;sync(0);
 assert.equal(paint(self,10),undefined);assert.equal(paint(peer,10),undefined);
 peer.look=partial;sync(20);sync(30,'auto',false,[self]);
 peer.look=full;sync(40);assert.equal(paint(peer,50),undefined);
 for(const how of ['pause','clear','baseline','off','light']){
  self.look=peer.look=partial;sync(100);
  if(how==='pause')r.pause();
  if(how==='clear')r.clear();
  self.look=peer.look=full;
  sync(110,how==='light'||how==='off'?how:'auto',how==='baseline');
  sync(120);
  assert.equal(paint(peer,130),undefined);
  assert.equal(!!paint(self,130),how==='light');
 }
 self.look=peer.look=partial;sync(200);
 self.look=peer.look=full;sync(220);
 assert.ok(paint(peer,240));
 r.pulse.restrict('light');assert.equal(paint(peer,260),undefined);
 r.pulse.restrict('off');sync(290);assert.equal(paint(self,320),undefined);
});
test('swing clock survives new snapshots, stops at rest and frames are shared',()=>{
 let n=0;
 const r=heroRenderer(()=>{n++;return {getContext:()=>new Proxy({},{get:()=>()=>{}})}});
 const p={id:'a',look:1,weapon:'sword',dx:0,dy:1,attacking:true};
 const draw=t=>r.draw(surface(),p,0,0,t);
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
  r.draw(surface(t=>tiles.push(t.id)),p,0,0,time+1);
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
 for(const t of [0,79,80,160,240,319,320])r.draw(surface(tile=>frames.push(tile.id)),p,0,0,t);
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

test('bow string stays taut and the nock follows the pulling hand through all eight directions',async()=>{
 const {bowPose}=await import('./public/hero.js');
 for(let d=0;d<8;d++)for(const step of [-1,0,1]){
  const poses=[1,2,3,4].map(i=>bowPose(d,i,step));
  assert.ok(poses[1].draw>poses[0].draw&&poses[1].draw>poses[2].draw);
  assert.equal(poses[2].angle,d*Math.PI/4);
  for(const {half,draw,bend} of poses)assert.ok(Math.abs(Math.hypot(half,draw-bend)-23)<1e-8);
  for(const {angle,right,left,tip,draw} of poses.slice(0,2)){
   const close=(a,b)=>Math.abs(a-b)<1e-8;
   for(const [i,unit] of [Math.cos(angle),Math.sin(angle)].entries()){
    assert.ok(close(right[i],left[i]-draw*unit));
    assert.ok(close(tip[i]-right[i],23*unit));
   }
  }
 }
});

test('bow release tracks the mob across snapshots, survives weapon swap and stops on impact',()=>{
 const r=heroRenderer(()=>null);
 const p={id:'a',weapon:'bow',dx:1,dy:0,x:50,y:87,attacking:true,shot:[1,2,50,87,240]};
 const lines=[];
 const ctx=new Proxy({translate:(x,y)=>lines.push([x,y])},{get:(o,k)=>o[k]??(()=>{})});
 const shoot=(time,x)=>r.arrows(ctx,time,[[1,0,30,60],[2,0,x,87]],null);
 r.sync([p],0);shoot(159,290);
 assert.equal(lines.length,0);
 p.shot=[1,2,60,87,240,1,0];
 r.sync([p],180);shoot(180,290);
 assert.ok(lines[0][0]>90&&lines[0][0]<120);
 r.sync([{...p,weapon:'sword',attacking:false,x:10}],240);
 assert.ok(r.active(399));shoot(400,300);
 assert.deepEqual(lines[1],[300,82]);
 assert.equal(r.active(401),false);
 r.sync([{...p,shot:undefined,attacking:false}],401);
 shoot(401,300);
 assert.equal(lines.length,2);
 // Joining the area after release must skip the draw. Hiding the actor ends flight.
 r.sync([p],500);shoot(505,290);assert.equal(lines.length,3);
 r.sync([],510);shoot(520,290);assert.equal(lines.length,3);
 assert.ok(!r.active(520));
});

test('bow motion uses four 80ms frames and shots can finish before recovery',()=>{
 let n=0;
 const r=heroRenderer(()=>({id:++n,getContext:()=>new Proxy({},{get:()=>()=>{}})}));
 const p={id:'a',weapon:'bow',dx:0,dy:1,attacking:true,shot:[1,0,0,0,80]};
 r.sync([p],0);
 const ids=[];
 for(const t of [0,79,80,160,240,319,320]){
  if(t===240)r.sync([{...p,shot:undefined}],t);
  r.draw(surface(tile=>ids.push(tile.id)),p,0,0,t);
 }
 assert.deepEqual(ids,[1,1,2,3,4,4,5]);
 assert.ok(!r.active(320));
});

test('first paint anchors melee contact, a resume or repeated baseline cannot replay it',()=>{
 const r=heroRenderer(()=>({getContext:()=>surface()}));
 const p={id:'a',x:25,y:35,weapon:'greatsword',dx:1,dy:0,attacking:true};
 const s=surface(),tiles=[];
 s.drawImage=tile=>tiles.push(tile);
 function paint(t){
  r.frame(t);r.draw(s,p,p.x,p.y,t,'off');return tiles.at(-1);
 }
 r.sync([p],10,p.id,false,'crit');
 const first=paint(100);
 assert.equal(paint(179),first);
 const second=paint(180);
 assert.notEqual(first,second);
 r.sync([p],205,p.id,true);
 assert.equal(paint(259),second);
 const third=paint(260);
 assert.notEqual(second,third);
 assert.equal(r.active(419),true);assert.equal(r.active(420),false);
 r.pause();r.sync([p],421,p.id,true);paint(422);
 assert.equal(r.active(422),false);
 r.sync([p],430,p.id,false,'skill');
 assert.equal(paint(440),third);
 r.sync([p],450,p.id,false,'hit');
 assert.equal(paint(460),first);
 r.clear();assert.equal(r.active(461),false);
});
