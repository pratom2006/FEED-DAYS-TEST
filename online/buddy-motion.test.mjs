import {buddyRenderer,buddyKinds} from './public/buddy-motion.js';
import {buddyDelay} from './public/hero.js';
import assert from 'node:assert/strict';
import test from 'node:test';

function fixture(pet='หมาป่า'){
 const tiles=[],drawn=[];
 const fake=()=>new Proxy({globalAlpha:1},{get:(ctx,k)=>ctx[k]??(()=>{})});
 const g=fake();
 g.drawImage=image=>drawn.push(image);
 const b=buddyRenderer(()=>{
   const tile={getContext:fake};
   tiles.push(tile);
   return tile;
 });
 const actor={id:'me',pet,x:380,y:210,dx:1,dy:0,moving:false};
 const s={self:'me',world:{map:'meadow'},players:[actor],companion:{petId:'a'}};
 function at(ms,p=actor,mode='auto'){
   b.frame(ms);return {...b.draw(g,p,ms,mode)};
 }
 return {s,b,tiles,drawn,actor,at};
}

test('strides are distance based, stay steady between samples, settle and move the rider with the horse',()=>{
 for(const pet of Object.keys(buddyKinds)){
   const {b,s,actor,at,drawn}=fixture(pet);
   b.sync(s);const a=at(0),idle=drawn.at(-1);
   actor.moving=true;actor.x+=12;b.sync(s,false,80);
   const step=at(80),walking=drawn.at(-1);
   assert.notEqual(idle,walking);
   assert.equal(step.px,a.px+12);
   assert.deepEqual(at(114),step);assert.equal(drawn.at(-1),walking);
   if(pet==='ม้า'){
     assert.equal(a.x,a.px);assert.equal(step.x,step.px);
     assert.ok(step.y<a.y);assert.equal(step.py,a.py);
   }else assert.equal(step.y,a.y);
   actor.x+=8;actor.moving=false;b.sync(s,false,160);
   const rest=at(160);
   assert.equal(rest.y,a.y);assert.equal(drawn.at(-1),idle);
   assert.ok(!b.active());
   const original={...actor};
   at(170,{...actor,x:actor.x-3,moving:true});
   assert.deepEqual(actor,original);
 }
});

test('no abrupt side swap near the left edge, teleports and changing maps reset gait',()=>{
 const {s,b,actor,at,drawn}=fixture();
 b.sync(s);at(0);
 const idle=drawn[0];
 actor.moving=true;
 let previous;
 for(let x=125;x>=22;x--){
   actor.x=x;
   const p=at((126-x)*10);
   assert.ok(p.px>20);
   if(previous)assert.ok(Math.hypot(p.px-previous.px,p.py-previous.py)<3);
   previous=p;
 }
 actor.x=430;
 at(1060);assert.equal(drawn.at(-1),idle);
 s.world={map:'town'};b.sync(s,false,1100);
 assert.equal(at(1100).y,actor.y+15);
 assert.equal(drawn.at(-1),idle);
});

test('normal attacks and four skills share a contact frame with their effects, with no movement authority',()=>{
 for(const pet of Object.keys(buddyKinds))for(const skill of [0,1]){
   const {s,b,actor,at}=fixture(pet);
   const before={...actor},delay=buddyDelay(pet,skill);
   s.buddyStrikes=[['me',25,4,skill,3,5]];
   s.reactions=[[25,7,0,294,210,4,0,0,delay]];
   b.sync(s,false,10);
   const home=at(30);
   assert.ok(b.active());
   assert.equal(b.contactFor(2,'hit'),undefined);
   for(let id=3;id<=5;id++)assert.equal(b.contactFor(id,'pet'),30+delay);
   assert.equal(b.contactFor(4,'petHeal'),undefined);
   assert.equal(b.contactFor(6,'hurt'),undefined);
   b.sync(s,false,60,true);
   assert.equal(b.contactFor(3,'pet'),30+delay);
   const hit=at(30+delay);
   assert.ok(hit.px<home.px);
   assert.equal(hit.x,hit.mount?hit.px:home.x);
   assert.deepEqual(at(30+delay+220),home);
   assert.ok(!b.active());assert.deepEqual(actor,before);
   b.sync(s,false,500,true);at(500);
   assert.ok(!b.active(),'a full snapshot must not replay a strike');
 }
});

test('a confirmed command is not replayed on wake, recall, replacement or travelling',()=>{
 const {s,b,at,actor}=fixture();
 const attack=seq=>{s.buddyStrikes=[['me',seq,0,1,1,1]]};
 attack(1);b.sync(s,true,0);b.sync(s,false,15);at(15);
 assert.ok(!b.active());
 attack(2);b.sync(s,false,20);at(20);assert.ok(b.active());
 b.pause();b.sync(s,false,50);at(50);assert.ok(!b.active());
 attack(3);b.sync(s,false,80);at(80);assert.ok(b.active());
 s.companion={petId:'b'};b.sync(s,false,115);assert.ok(!b.active());
 attack(4);b.sync(s,false,120);at(120);assert.ok(b.active());
 actor.pet=null;b.sync(s,false,150);assert.ok(!b.active());
 actor.pet='ม้า';attack(5);b.sync(s,false,175);assert.ok(b.active());
 s.world={map:'town'};delete s.buddyStrikes;b.sync(s,false,200);
 assert.ok(!b.active());
});

test('out-of-order actors on the same tick and a guest cancellation are handled independently',()=>{
 const {s,b,at,actor}=fixture('มังกร');
 const peer={...actor,id:'peer',x:220};
 s.players.push(peer);
 s.buddyStrikes=[['peer',9,4,0],['me',8,0,1,11,13]];
 s.fx=[[11,0,440,210,7,'breath',120]];
 b.sync(s);const guest=at(0,peer),me=at(0);
 assert.ok(at(100,peer).px<guest.px);
 assert.equal(b.contactFor(13,'breath'),150);
 delete s.buddyStrikes;s.buddyStops=['peer'];
 b.sync(s,false,120);
 assert.deepEqual(at(150,peer),guest);
 assert.ok(at(150).px>me.px);
 assert.ok(b.active());
 s.players=[];b.sync(s,false,175);assert.ok(!b.active());
});

test('many players share mirrored sprites and an idle or light screen needs no extra idle callbacks',()=>{
 const {s,b,at,actor,tiles,drawn}=fixture();
 s.players=Array.from({length:100},(_,i)=>({...actor,id:String(i),pet:Object.keys(buddyKinds)[i%4]}));
 b.sync(s);
 for(const p of s.players)at(0,p);
 assert.equal(tiles.length,4);
 for(const p of s.players)at(20,{...p,dx:-1});
 assert.equal(tiles.length,4);
 for(const p of s.players)at(25,{...p,x:p.x-8,moving:true},'off');
 assert.equal(tiles.length,4);
 assert.equal(drawn.length,300);assert.ok(!b.active());
 b.clear();assert.ok(tiles.every(t=>!t.width&&!t.height));
});

test('a wolf can strike in every direction without lunging through the owner',()=>{
 for(let dir=0;dir<8;dir++){
   const {s,actor,b,at}=fixture();
   const x=actor.x+80*Math.cos(dir*Math.PI/4),y=actor.y+80*Math.sin(dir*Math.PI/4);
   s.buddyStrikes=[['me',1,dir,1,1,1]];
   s.reactions=[[1,2,2,x,y,dir,0,0,130]];
   b.sync(s);
   const start=at(0),hit=at(130);
   assert.ok(Math.hypot(hit.px-actor.x,hit.py-actor.y-16)>=30.99);
   assert.ok(Math.hypot(hit.px-x,hit.py-y-10)<Math.hypot(start.px-x,start.py-y-10));
 }
});
