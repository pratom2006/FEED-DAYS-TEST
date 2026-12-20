import test from 'node:test';
import assert from 'node:assert/strict';
import {retreat,crowd} from './boss-fixture.mjs';

// Step north of the fixed lane. The front hero remains close enough to
// reach the stag with a normal attack once the charge ends.
function sidestep({a,b,send,read,tick},both=true){
 const movers=b&&both?[a,b]:[a];
 for(let i=0;i<10;i++){
   for(const p of movers)send(p,{y:-1});
   tick();
 }
 for(const p of movers){
   send(p,{});
   assert.equal(read(p).bossWarning.inside,false);
 }
 if(b&&!both)assert.equal(read(b).bossWarning.inside,true);
 tick(900);
 assert.equal(read().bossImpact.age,0);
}
function checkPause(s,lane,left=2000){
 assert.ok(!s.bossWarning&&!s.bossImpact);
 assert.deepEqual(s.bossStagger,{id:lane.id,duration:2000,left});
 assert.deepEqual(s.bossState.slice(0,2),[Math.round(lane.tx),Math.round(lane.ty)]);
}

test('a complete dodge holds the stag for two seconds and a counter deals ordinary damage without ending the pause',()=>{
 const group=retreat(),{a,b,send,read,tick,stream,lane}=group;
 const first=stream(a),second=stream(b);
 for(const viewer of [first,second])assert.deepEqual(viewer.next().bossWarning,lane);
 sidestep(group);
 tick(399);
 for(const viewer of [first,second]){
   const s=viewer.next();
   assert.equal(s.bossImpact.age,399);
   assert.ok(!s.bossStagger);
 }
 tick(1);
 checkPause(read(),lane);
 checkPause(read(b),lane);
 checkPause(first.next(),lane);
 const lost=second.packet();
 assert.ok(lost.base>0);
 assert.deepEqual(lost.set.bossStagger,read().bossStagger);
 tick(100);
 const retry=second.packet();
 assert.equal(retry.base,0);
 checkPause(second.client.read(retry),lane,1900);
 const before=read(),target=before.herd.find(row=>row[1]===3)[0];
 send(a,{target,attack:true});
 const hit=first.next();
 assert.equal(before.bossState[2]-hit.bossState[2],before.progress.power);
 assert.deepEqual(hit.fx.map(f=>f.slice(4,6)),[[before.progress.power,'hit']]);
 checkPause(hit,lane,1900);
 for(let i=0;i<37;i++)tick();
 tick(49);
 for(const viewer of [first,second])checkPause(viewer.next(),lane,1);
 assert.equal(read().progress.hp,76);
 assert.equal(read(b).progress.hp,100);
 tick(1);
 for(const viewer of [first,second]){
   const end=viewer.packet();
   assert.ok(end.base>0);
   assert.equal(end.set.bossStagger,null);
   assert.ok(!viewer.client.read(end).bossStagger);
 }
});

test('a single contact prevents stagger even if a shield absorbs the entire hit',()=>{
 for(const protectedAlly of [false,true]){
   const group=retreat(),{a,b,read,shield,tick}=group;
   if(protectedAlly)shield();
   sidestep(group,false);
   for(let i=0;i<8;i++)tick();
   const ally=read(b);
   assert.equal(ally.progress.hp,protectedAlly?100:88);
   assert.deepEqual(ally.fx.map(f=>f.slice(4,6)),[[12,protectedAlly?'absorb':'hurt']]);
   assert.equal(read().progress.hp,76);
   for(const p of [a,b])assert.ok(!read(p).bossStagger);
 }
});

test('solo can dodge the charge and sees the same stagger window',()=>{
 const group=retreat({solo:true}),{tick,read,lane}=group;
 sidestep(group);tick(400);
 checkPause(read(),lane);
 tick(1500);checkPause(read(),lane,500);
 tick(500);assert.ok(!read().bossStagger);
 assert.equal(read().progress.hp,76);
});

test('one hundred heroes dodge together and each receives the same pause and expiry over JSON deltas',()=>{
 const {players,send,tick,views}=crowd();
 for(let i=0;i<35;i++){
   for(const p of players)send(p,i<21?{x:-1}:{});
   tick();
 }
 const initial=views.map(next=>next()),lane=initial[0].bossWarning;
 assert.equal(initial.length,100);
 assert.equal(lane.kind,'charge');
 assert.ok(initial.every(s=>s.bossWarning.inside));
 for(let i=0;i<28;i++){
   players.forEach((p,j)=>send(p,i<11?{y:j%2?1:-1}:{}));
   tick();
 }
 for(const next of views)assert.equal(next().bossImpact.age,0);
 for(let i=0;i<8;i++)tick();
 views.forEach((next,j)=>{
   const s=next();
   checkPause(s,lane);
   assert.equal(s.progress.hp,initial[j].progress.hp);
 });
 for(let i=0;i<40;i++)tick();
 for(const next of views)assert.ok(!next().bossStagger);
});
