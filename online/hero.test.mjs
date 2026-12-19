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
