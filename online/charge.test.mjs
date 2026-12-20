import test from 'node:test';
import assert from 'node:assert/strict';
import {aimCharge,inLane,startCharge,advanceCharge} from './charge.mjs';
import {createMeadow} from './meadow.mjs';
import {bossMotion} from './public/boss-motion.js';
import {creatureRenderer} from './public/reactions.js';

const home={x:960,y:440};
const stag=()=>({...home,home});
const toward=(d,a=0)=>({x:960+d*Math.cos(a),y:440+d*Math.sin(a)});
const lane=aimCharge(stag(),toward(150),3,1400);
test('the locked capsule includes both rounded ends and its full 64-unit width',()=>{
 assert.equal(aimCharge(stag(),toward(89),1,0),undefined);
 assert.equal(aimCharge(stag(),toward(241),1,0),undefined);
 for(const d of [90,240])assert.ok(aimCharge(stag(),toward(d),1,0));
 for(const [x,y] of [[-32,0],[232,0],[100,32],[100,-32],[200,32],[0,-32]]){
   assert.ok(inLane({x:960+x,y:440+y},lane));
 }
 for(const [x,y] of [[-32.01,0],[232.01,0],[100,32.01],[100,-32.01],[201,32],[-1,-32]]){
   assert.ok(!inLane({x:960+x,y:440+y},lane));
 }
 for(let i=0;i<8;i++){
   const a=i*Math.PI/4,p=toward(145,a);
   const line=aimCharge(stag(),p,i+1,20);
   assert.ok(inLane(p,line));
   assert.ok(!inLane({x:p.x-33*Math.sin(a),y:p.y+33*Math.cos(a)},line));
   const edge=aimCharge({...toward(200,a),home},toward(319,a),i+1,20);
   assert.ok(Math.hypot(edge.tx-home.x,edge.ty-home.y)<=320.0001);
   assert.ok(inLane(toward(319,a),edge));
 }
});
test('a moving hero can cross the leading edge between ticks but is struck only once',()=>{
 const boss=stag(),run=startCharge(lane);
 const p={id:'hero',map:'meadow',x:972.5,y:472.5},players=new Map([[p.id,p]]);
 const hits=[],strike=p=>hits.push(p.id);
 advanceCharge(run,boss,players,1400,strike);
 assert.deepEqual(hits,[]);
 p.y=471;
 assert.ok(Math.hypot(985-p.x,p.y-440)>32);
 advanceCharge(run,boss,players,1450,strike);
 assert.deepEqual(hits,[p.id]);
 for(let i=2;i<=8;i++){
   p.x=960+i*25;
   advanceCharge(run,boss,players,1400+i*50,strike);
 }
 assert.deepEqual(hits,[p.id]);
});
function start(){
 const meadow=createMeadow(),p={...home,id:'a',lastSeen:0,map:'meadow'};
 const boss=meadow.pick(p),players=new Map([[p.id,p]]),hits=[];
 function tick(now){
   for(const hero of players.values())hero.lastSeen=now;
   meadow.tick(players,now,.05,(q,m)=>{if(m.boss)hits.push(q.id)});
 }
 tick(0);tick(1400);p.x+=150;tick(2800);tick(3150);
 return {meadow,p,boss,tick,players,hits};
}
test('a new target never turns the locked lane and its victim list stays private',()=>{
 const {meadow,p,boss,tick,players,hits}=start();
 const plan=meadow.view(p,3150).bossWarning;
 const q={...p,id:'b',y:p.y+120};
 players.set(q.id,q);meadow.hit(boss,q);tick(4500);
 assert.deepEqual(meadow.view(q,4500).bossWarning,{...plan,left:50,inside:false});
 tick(4550);tick(4850);
 const data=meadow.view(q,4850).bossImpact;
 assert.equal(data.tx,plan.tx);
 assert.deepEqual(Object.keys(data).sort(),['age','duration','id','kind','radius','tx','ty','x','y']);
 tick(4950);assert.deepEqual(hits,['a','a','a']);
 assert.equal(boss.x,plan.tx);assert.equal(boss.y,plan.ty);
 tick(5000);
 assert.ok(!meadow.view(q,5000).bossWarning);
});
test('death during aim or mid-charge cancels the remaining path and the new life starts clean',()=>{
 for(const during of [false,true]){
   const {meadow,p,boss,tick,hits}=start();
   if(during)tick(4700);
   boss.hp=0;boss.reviveAt=65000;meadow.hit(boss,p);
   tick(4950);
   assert.deepEqual(hits,['a','a']);
   tick(65000);
   const s=meadow.view(p,65000);
   assert.equal(s.lives[boss.id],2);
   assert.deepEqual(s.bossState.slice(0,2),[960,440]);
   assert.ok(!s.bossWarning&&!s.bossImpact);
 }
});
const state={self:'a',players:[],world:{map:'meadow',width:1920,height:1280},bossState:[960,440,600,0],herd:[[37,3,960,440,600,true]]};
const w={...lane,duration:1400,left:1400,inside:true};
const dash={...lane,duration:400,age:100};
const g=new Proxy({globalAlpha:1},{get:(o,k)=>o[k]??(()=>{})});
test('a warning never starts a dash locally and invalid endpoints cannot create a trail',()=>{
 const b=bossMotion();
 b.sync({...state,bossWarning:w},false,0);
 assert.match(b.label(35),/หลบด้านข้าง/);
 assert.equal(b.stance(10),undefined);
 assert.equal(b.charge(10).angle,0);
 assert.ok(b.charge(1600).t<0);
 assert.equal(b.dash(),null);
 b.sync({...state,bossWarning:{...w,inside:false}},false,100);
 assert.match(b.label(100),/พ้นแนว/);
 for(const bad of [{tx:NaN},{ty:900},{tx:960},{kind:'unknown'}]){
   b.sync({...state,bossWarning:{...w,...bad}},false,200);
   assert.equal(b.active(),false);
 }
 b.sync({...state,bossImpact:dash},true,500);
 assert.equal(b.dash(),null);
});
test('the streak, tap target and depth sort follow one timeline even after a delayed baseline',()=>{
 const r=creatureRenderer(),s={...state,herd:[[37,3,1010,440,600,true]],bossImpact:dash};
 const actors=[{id:37,kind:3,x:1010,y:440,spec:{}}],original=structuredClone(s);
 r.sync(s,false,2000,true);
 for(const at of [2000,2075,2200,2300,2440]){
   r.frame(at);r.boss.ground(g,at,'full');
   const expected=Math.min(1160,1010+(at-2000)/2);
   assert.equal(r.point(37).x,expected);
   assert.equal(r.compose(actors)[0].x,expected);
   if(at===2075)r.sync(s,false,at,true);
 }
 assert.equal(r.active(),false);
 assert.equal(actors[0].x,1010);
 assert.deepEqual(s,original);
 r.sync({...state,herd:[[37,3,1160,440,600,true]]},false,2450);
 assert.equal(r.point(37).x,1160);
 assert.equal(r.boss.charge(2450),undefined);
});

test('a missed charge stops pursuit through 1999 ms, then the stag can attack the new target',()=>{
 const {meadow,p,boss,players,tick,hits}=start();
 const {id,tx,ty}=meadow.view(p,3150).bossWarning;
 p.y+=66;
 tick(4550);tick(4950);
 assert.deepEqual(meadow.view(p,4950).bossStagger,{id,duration:2000,left:2000});
 const q={...p,id:'b',x:tx+2,y:ty};
 players.set(q.id,q);meadow.hit(boss,q);
 tick(6350);tick(6949);
 assert.equal(meadow.view(q,6949).bossStagger.left,1);
 assert.equal(meadow.view({...p,x:0,y:1260},6949).bossStagger,undefined);
 assert.deepEqual(hits,['a','a']);
 assert.deepEqual([boss.x,boss.y],[tx,ty]);
 tick(6950);
 assert.deepEqual(hits,['a','a','b']);
 assert.ok(!meadow.view(q,6950).bossStagger);
 tick(8350);
 const next=meadow.view(q,8350).bossWarning;
 assert.ok(next.id>id);
 assert.equal(next.radius,76);
});
test('a contact exactly at the tip of the last step prevents stagger even on a single delayed tick',()=>{
 for(const extra of [0,.001]){
   const {meadow,p,tick,hits}=start();
   const {tx,ty}=meadow.view(p,3150).bossWarning;
   p.x=tx+32+extra;p.y=ty;
   tick(4950);
   const s=meadow.view(p,4950);
   assert.equal(!!s.bossStagger,extra>0);
   assert.equal(hits.length,extra?2:3);
   assert.ok(!s.bossWarning&&!s.bossImpact);
 }
});
test('death, respawn or an empty meadow clears the opening before its deadline',()=>{
 for(const death of [true,false]){
   const {meadow,p,boss,tick,players}=start();
   p.y+=70;tick(4950);
   assert.ok(meadow.view(p,4950).bossStagger);
   if(death){
     boss.hp=0;boss.reviveAt=65000;meadow.hit(boss,p);
     assert.ok(!meadow.view(p,4950).bossStagger);
   }else players.clear();
   tick(5000);
   assert.ok(!meadow.view(p,5000).bossStagger);
   players.set(p.id,p);tick(death?65000:5050);
   assert.ok(!meadow.view(p,death?65000:5050).bossStagger);
 }
});
