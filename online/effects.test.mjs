import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer,createWorld} from './server.mjs';
import {emptyBag} from './loot.mjs';
import {makeGear} from './gear.mjs';
import {heroRenderer,weaponHitCode,weaponDetail} from './public/hero.js';
import {paintWeaponFX,paintImpact} from './public/combat-fx.js';
import {receiver} from './public/wire.js';
import {fresh} from './progress.mjs';

const types=['none','sword','staff','dagger','dual','greatsword','spear','bow'];
const items=[null,0,1,11,12,13,14,15];
function canvas(){
 const ops=[],stack=[];
 const g=new Proxy({
  globalAlpha:1,
  save(){stack.push(this.globalAlpha)},
  restore(){assert.ok(stack.length);this.globalAlpha=stack.pop()},
 },{get(obj,k){
   return obj[k]??((...args)=>{
    assert.ok(args.every(n=>typeof n!=='number'||Number.isFinite(n)));
    ops.push([k,...args]);
   });
 }});
 return {g,ops,stack};
}
const tiles=()=>({getContext:()=>canvas().g});
test('all weapons have separate visual paths, bounded lifetimes and directional hit codes',()=>{
 const paths=new Set();
 for(const [i,w] of types.entries())for(let d=0;d<8;d++){
  const a=d*Math.PI/4;
  assert.equal(weaponHitCode(w,Math.cos(a),Math.sin(a)),8*i+d);
  const {g,ops,stack}=canvas();
  for(const t of [-1,0,1,2,NaN]){
   paintWeaponFX(g,w,d,t);paintImpact(g,w,d,t);
  }
  paintWeaponFX(g,w,d,.64,false,0);paintImpact(g,w,d,.2,0);
  assert.equal(ops.length,0);
  paintWeaponFX(g,w,d,.64);
  assert.ok(ops.some(op=>op[0]==='rotate'&&op[1]===a));
  if(!d)paths.add(JSON.stringify(ops));
  const n=ops.length;
  paintImpact(g,w,d,.25);
  assert.ok(ops.length>n);
  assert.equal(stack.length,0);assert.equal(g.globalAlpha,1);
 }
 assert.equal(paths.size,8);
 assert.equal(weaponHitCode('unknown',1,0),undefined);
});

test('dual trails change hand while every mode shares character and gameplay timing',()=>{
 const r=heroRenderer(tiles);
 const p={id:'A',look:1,weapon:'dual',attacking:true,dx:1,dy:0,x:0,y:0};
 const frames=[];
 for(const strike of [1,2]){
  const t=strike*1000; p.strike=strike;r.sync([p],t,'A');
  const {g,ops}=canvas();r.draw(g,p,0,0,t+110,'full');
  frames.push(ops.filter(op=>op[0]==='rotate'));
  assert.equal(r.active(t+175),true);assert.equal(r.active(t+176),false);
 }
 assert.notDeepEqual(frames[0],frames[1]);
});

test('automatic trails favor the local player and nearest eleven attackers, preserving every sprite',()=>{
 const r=heroRenderer(tiles);
 const people=Array.from({length:100},(_,id)=>({id,look:1,weapon:'sword',x:id*4,y:0,dx:1,dy:0,attacking:true})).reverse();
 r.sync(people,0,0);
 for(const [mode,expected] of [['auto',12],['full',100],['light',1],['off',0]]){
  let shown=0;
  for(const p of people){
   const {g,ops}=canvas();
   r.draw(g,p,p.x,p.y,120,mode);
   assert.equal(ops.filter(o=>o[0]==='drawImage').length,1);
   const visible=ops.some(o=>o[0]==='fill');
   assert.equal(visible,p.id<expected);shown+=Number(visible);
  }
  assert.equal(shown,expected);
 }
 assert.deepEqual([0,3,4,11,12].map(n=>weaponDetail('auto',n)),[2,2,1,1,0]);
 const lone=people[0];r.sync([lone],300,lone.id);
 const after=canvas();r.draw(after.g,lone,0,0,310);
 assert.ok(!after.ops.some(o=>o[0]==='fill'));
 r.clear();assert.equal(r.active(315),false);
});

test('impact respects contact time, disabled settings and old packets without a hit code',()=>{
 const r=heroRenderer(tiles),{g,ops}=canvas();
 for(const code of [null,undefined,-1,1.5,64,'0'])r.impact(g,code,9,12,150);
 r.impact(g,0,9,12,90);r.impact(g,0,9,12,297);r.impact(g,0,9,12,150,'off');
 assert.equal(ops.length,0);
 r.impact(g,0,9,12,150);assert.deepEqual(ops[0],['translate',9,12]);
 ops.length=0;r.impact(g,56,4,8,30,'light');assert.ok(ops.some(o=>o[0]==='fill'));
});

function start(index,save,crit=false){
 const bag=emptyBag(),info=fresh();
 if(crit)info.stats.LUX=30;
 if(index!==null)bag.equipped.weapon={...makeGear(index,1),id:'private-weapon'};
 bag.slots[0]={...makeGear(0,1),id:'replacement'};
 const w=createWorld(save,()=>crit?0:.75),{token}=w.join('local',{id:'me',bag,info},'meadow');
 const other=w.join('peer',undefined,'meadow').token;
 const t=Date.now();let seq=0;
 const send=(at,cmd)=>w.input(token,{seq:++seq,...cmd},t+at);
 const state=(at,key=token)=>w.state(key,t+at);
 const tick=at=>w.tick(t+at);
 return {w,t,token,send,state,other,tick};
}
test('normal swings face the target while stepping back, private hit style follows the actual weapon',()=>{
 for(const [i,index] of items.entries()){
  const {send,state,other,tick}=start(index);
  send(0,{x:-1,target:1,attack:true,hitCode:99});
  const observer=state(1,other),p=observer.players.find(q=>q.id==='me');
  assert.ok(p.attacking&&p.moving);assert.equal(p.dx,1);
  assert.deepEqual(observer.fx,[]);assert.ok(!JSON.stringify(observer).includes('private-weapon'));
  tick(50);assert.ok(state(50).players[0].x<p.x);
  if(index===15){assert.deepEqual(state(50).fx,[]);tick(300)}
  const hits=state(300).fx;
  assert.equal(hits[0][7],i*8);
  assert.equal(hits[1][5],'hurt');assert.equal(hits[1].length,7);
  assert.equal(state(401).players[0].dx,-1);
 }
});
test('an arrow swapped out after release keeps its impact style and a critical still counts just once',()=>{
 const {send,state,tick}=start(15,undefined,true);
 send(0,{target:1,attack:true});tick(165);
 send(170,{inventory:{type:'equip',from:0,id:'replacement',version:0}});
 tick(300);tick(350);
 const s=state(350);
 assert.equal(s.players[0].weapon,'sword');
 assert.equal(s.fx.filter(e=>e[5]==='crit').length,1);assert.equal(s.fx[0][7],56);
});
test('a rolled-back hit sends no spark, and delta packets omit unchanged impact data',()=>{
 let fail=true;
 const {send,state,w,token,t}=start(0,()=>{if(fail)throw Error('disk')});
 send(0,{attack:true});assert.deepEqual(state(0).fx,[]);
 fail=false;send(1,{attack:true});
 const c=receiver(),read=at=>JSON.parse(JSON.stringify(w.state(token,t+at,null,null,new URLSearchParams('frame='+c.ack))));
 assert.equal(c.read(read(2)).fx[0][7],8);
 const next=read(3);assert.ok(!('fx' in next.set));assert.equal(c.read(next).fx.length,2);
 send(4,{travel:'town'});assert.deepEqual(c.read(read(5)).fx,[]);
});
test('both game and fitting room can load the shared effect module without authentication',async t=>{
 const server=createServer();server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>server.close());
 const base='http://127.0.0.1:'+server.address().port;
 for(const route of ['/fitting','/hero.js','/combat-fx.js']){
  const res=await fetch(base+route);
  assert.equal(res.status,200);
  assert.match(res.headers.get('content-type'),route==='/fitting'?/text\/html/:/javascript/);
  assert.match(await res.text(),/paintWeaponFX/);
 }
});

test('varied crowds recycle both tile sizes and keep the local avatar intact',()=>{
 const made=[],cleared=[];
 const r=heroRenderer(()=>{
  const {g}=canvas();
  const tile={getContext:()=>g};
  g.clearRect=(x,y,w,h)=>{assert.deepEqual([x,y,w,h],[-tile.width/2,-tile.height/2,tile.width,tile.height]);cleared.push(w)};
  made.push(tile);return tile;
 });
 const crowd=Array.from({length:100},(_,id)=>({
  id,x:id,y:1,look:id,weapon:types[id%8],moving:true,attacking:true,dx:1,dy:0
 }));
 for(let n=0;n<7;n++){
  for(const p of crowd){
   const a=(n+p.id%5)*Math.PI/4;p.dx=Math.cos(a);p.dy=Math.sin(a);
   p.look=(n*139+p.id*277)%1024;p.strike=n+1;p.x+=15;
  }
  r.sync(crowd,300*n,0);
  for(const p of crowd){
   const {g,ops,stack}=canvas();
   r.draw(g,p,p.x,p.y,300*n+120,'off');
   const draws=ops.filter(op=>op[0]==='drawImage');
   if(p.id===0)assert.equal(draws.length,1);
   else assert.ok(draws.length>=4);
   assert.equal(stack.length,0);
  }
 }
 for(const [size,max] of [[112,128],[48,192]]){
  assert.equal(made.filter(c=>c.width===size&&c.height===size).length,max);
  assert.ok(cleared.includes(size));
 }
 r.sync(crowd.slice(0,2),5000,0);
 const {g,ops}=canvas();r.draw(g,crowd[1],0,0,5000,'off');
 assert.equal(ops.filter(op=>op[0]==='drawImage').length,1);
});

test('off hand in a dual attack follows stride, and swapping the active hand swaps the reusable layer',()=>{
 const r=heroRenderer(()=>{const {g}=canvas();return {getContext:()=>g}});
 const crowd=Array.from({length:25},(_,id)=>({id,x:id,y:0,look:id,weapon:'dual',moving:true,attacking:true,dx:0,dy:1}));
 function hands(start){
  const p=crowd[1];r.sync(crowd,start,0);
  r.draw(canvas().g,p,0,0,start,'off');
  p.y+=6;
  const {g,ops}=canvas();r.draw(g,p,0,0,start+100,'off');
  return ops.filter(([op,tile])=>op==='drawImage'&&tile.width===112).map(op=>op[1]);
 }
 crowd[1].strike=1;
 const right=hands(0);
 crowd[1].y+=24;
 crowd[1].strike=3;
 const next=hands(220);
 assert.equal(right.length,2);assert.notEqual(right[0],next[0]);assert.equal(right[1],next[1]);
 crowd[1].strike=2;
 const left=hands(440);
 crowd[1].y+=24;
 crowd[1].strike=4;
 const after=hands(660);
 assert.equal(left[0],after[0]);assert.notEqual(left[1],after[1]);
});
