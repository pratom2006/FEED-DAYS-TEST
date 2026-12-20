import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld} from './server.mjs';
import {fresh} from './progress.mjs';
import {emptyBag} from './loot.mjs';
import {makeGear} from './gear.mjs';
import {study} from './skills.mjs';
import {receiver} from './public/wire.js';
import {creatureRenderer} from './public/reactions.js';
import {clientVersion} from './public/updates.js';

function battle({map='meadow',weapon,stats={},hp=100,skill,save}={}){
 const w=createWorld(save,()=>0);
 const info=skill?study(fresh(),skill).info:fresh(),bag=emptyBag();
 Object.assign(info.stats,stats);info.hp=hp;
 if(weapon!==undefined)bag.equipped.weapon={...makeGear(weapon,1),id:'equipped'};
 bag.slots[0]={...makeGear(13,1),id:'replacement'};
 const a=w.join('A',{id:'A',info,bag},map).token,b=w.join('B',null,map).token;
 const start=Date.now();
 const send=(seq,at,cmd,token=a)=>w.input(token,{...cmd,seq},start+at);
 const read=(at,token=a)=>w.state(token,start+at);
 const tick=at=>w.tick(start+at);
 return {w,a,b,send,read,tick,start};
}
const attack={target:1,attack:true};
const cast=key=>({target:1,skill:{type:'cast',slot:0,key}});
const swap={inventory:{type:'equip',from:0,id:'replacement',version:0}};
function only(s){
 assert.equal(s.reactions.length,1);
 const [row]=s.reactions;
 assert.equal(row.length,9);
 assert.ok(row.every(Number.isSafeInteger));
 return row;
}

test('only confirmed damage is shared, with one latest contact per target and no private data',()=>{
 const {w,b,send,read}=battle();
 const field=w.join('Field').token;
 send(1,0,{...attack,x:-1,power:1,dead:1,dir:4,reactions:[[999]]});
 const hit=only(read(0,b));
 // Public fields beyond the sequence are target, species, x, y, direction,
 // strength, death flag and milliseconds to contact.
 assert.deepEqual(hit.slice(1),[1,0,310,235,0,0,0,96]);
 assert.deepEqual(only(read(0)),hit);
 assert.deepEqual(read(0,b).fx,[]);
 assert.deepEqual(read(0).fx.map(f=>f[5]),['hit','hurt']);
 assert.deepEqual(read(0,field).reactions,[]);
 const late=w.join('New',null,'meadow').token;
 assert.deepEqual(read(1,late).reactions,[]);
 send(1,2,{travel:'town'},b);
 send(2,3,{travel:'meadow'},b);
 assert.deepEqual(read(3,b).reactions,[]);
 send(2,4,attack); // Still on cooldown.
 assert.deepEqual(only(read(4)),hit);
 send(3,600,attack);
 const next=only(read(600,b));
 assert.ok(next[0]>hit[0]);assert.deepEqual(only(read(600,late)),next);
 assert.deepEqual(read(1600,b).reactions,[]);
});

test('weapon and critical reactions use server timing and leave map coordinates intact',()=>{
 for(const [weapon,delay,power] of [[0,96,0],[1,96,0],[11,80,0],[12,88,0],[13,160,1],[14,120,0]]){
  const {send,read}=battle({weapon});
  send(1,0,attack);
  const s=read(0);
  assert.deepEqual(only(s).slice(1),[1,0,310,235,0,power,0,delay]);
  assert.deepEqual(s.herd[0].slice(2,4),[310,235]);
 }
 const {send,read}=battle({stats:{LUX:10}});
 send(1,0,attack);
 assert.equal(read(0).fx[0][5],'crit');
 assert.equal(only(read(0))[6],1);
});

test('training slime reacts away from the attacker in each of eight directions',()=>{
 for(let dir=0;dir<8;dir++){
  const {send,tick,read}=battle({map:'field'});
  const angle=dir*Math.PI/4;
  const destination={id:1,map:'field',x:570-70*Math.cos(angle),y:330-70*Math.sin(angle)};
  for(let i=0;i<36;i++){
   if(i%6===0)send(i,50*i,{destination});
   tick(50*(i+1));
  }
  send(36,1801,{attack:true});
  assert.deepEqual(only(read(1801)).slice(1),[0,4,570,330,dir,0,0,96]);
 }
});

test('a death outlives removal from the herd, awards once, and expires before respawn',()=>{
 const {send,read,tick,b}=battle({stats:{STR:80}});
 send(1,0,attack);
 const death=only(read(0,b));
 assert.deepEqual(death.slice(1),[1,0,310,235,0,0,1,96]);
 send(1,1,attack);send(1,2,attack,b);
 const s=read(3);
 assert.deepEqual(only(s),death);
 assert.ok(!s.herd.some(m=>m[0]===1));
 assert.deepEqual([s.progress.xp,s.progress.gold,s.drops.length],[25,5,1]);
 assert.equal(read(3,b).progress.xp,0);
 tick(5000);
 const revived=read(5000);
 assert.equal(revived.herd.find(m=>m[0]===1)[4],60);
 assert.deepEqual(revived.reactions,[]);
 send(2,5001,attack);
 assert.ok(only(read(5001,b))[0]>death[0]);
});

test('training boss and ordinary slimes retain the correct death appearance across respawns',()=>{
 const {send,tick,read}=battle({map:'field',weapon:15,stats:{DEX:200}});
 for(let i=0;i<6;i++){
  const at=i*5400;
  send(i+1,at,{attack:true});
  tick(at+320);
  const hit=only(read(at+320));
  assert.deepEqual(hit.slice(1),[0,i===4?5:4,570,330,0,0,1,0]);
  tick(at+5320);
  assert.deepEqual(read(at+5320).reactions,[]);
 }
});

test('arrow reaction occurs at impact and retains its original style after switching to greatsword',()=>{
 for(const elapsed of [159,161]){
  const {send,tick,read,b}=battle({weapon:15});
  send(1,0,attack);
  send(2,elapsed,swap);
  tick(239);
  assert.deepEqual(read(239,b).reactions,[]);
  tick(240);
  const s=read(240,b);
  assert.equal(s.players.find(p=>p.id==='A').weapon,'greatsword');
  if(elapsed<160)assert.deepEqual(s.reactions,[]);
  else{
   const hit=only(s);
   assert.deepEqual(hit.slice(1,3),[1,0]);
   assert.deepEqual(hit.slice(5),[0,0,0,0]);
   assert.deepEqual(hit.slice(3,5),read(240).fx[0].slice(2,4));
  }
 }
});

test('area reactions cover each victim and classify lethal and surviving hits independently',()=>{
 for(const str of [0,80]){
  const {send,read,b}=battle({skill:'quake',stats:{STR:str}});
  const before=read(0).herd.slice(0,3);
  send(1,0,cast('quake'));
  const {reactions,fx}=read(0,b);
  assert.deepEqual(fx,[]);
  assert.equal(reactions.length,3);
  assert.equal(new Set(reactions.map(r=>r[0])).size,3);
  for(const [id,kind,x,y] of before){
   const row=reactions.find(r=>r[1]===id);
   assert.deepEqual(row.slice(1,5),[id,kind,x,y]);
   assert.deepEqual(row.slice(6),[1,Number(str>0),0]);
  }
 }
});

test('healing does not trigger monster movement, whereas a pet hit shares the companion contact delay',()=>{
 const {send,read,b,tick}=battle({skill:'leaf',hp:60});
 send(1,0,cast('leaf'));
 assert.equal(read(0).fx[0][5],'heal');
 assert.deepEqual(read(0).reactions,[]);
 send(2,1,{pet:read(1).team[0].id,target:1});
 tick(51);
 assert.deepEqual(only(read(51,b)).slice(1),[1,0,310,235,0,0,0,100]);
 assert.equal(read(51).fx.at(-1)[5],'pet');
});

test('a lethal counter sends the attacker to town but observers still see the monster flinch',()=>{
 const {send,read,b}=battle({hp:1});
 send(1,0,attack);
 assert.equal(read(0).world.map,'town');
 assert.deepEqual(read(0).reactions,[]);
 const observer=read(0,b);
 assert.equal(observer.herd[0][4],50);
 assert.deepEqual(only(observer).slice(1),[1,0,310,235,0,0,0,96]);
});

test('a failed write publishes no flinch or death for direct hits and area damage',()=>{
 for(const STR of [0,80])for(const area of [false,true]){
  let fail=true;
  const {send,read,b}=battle({skill:'quake',stats:{STR},save(){if(fail)throw Error('disk')}});
  const cmd=area?cast('quake'):attack;
  send(1,0,cmd);
  assert.deepEqual(read(0).reactions,[]);
  assert.deepEqual(read(0,b).reactions,[]);
  assert.deepEqual(read(0).herd.slice(0,3).map(m=>m[4]),[60,60,60]);
  fail=false;send(2,1,cmd);
  assert.equal(read(1,b).reactions.length,area?3:1);
 }
});

test('meadow deaths outside an observer camera remain private to nearby players',()=>{
 const {send,tick,read,b}=battle({stats:{STR:200}});
 for(let i=0;i<201;i++){
  if(i%6===0)send(i,50*i,{x:1});
  tick(50*(i+1));
 }
 send(202,10050,{target:10,attack:true});
 const death=only(read(10050));
 assert.equal(death[1],10);assert.equal(death[7],1);
 assert.deepEqual(read(10050,b).reactions,[]);
});

test('an area finisher replaces only the prior hit and leaves two living neighbors',()=>{
 const {send,read,b}=battle({skill:'quake',stats:{STR:24}});
 send(1,0,attack);
 const prior=only(read(0,b));
 send(2,100,cast('quake'));
 const s=read(100,b);
 assert.equal(s.reactions.length,3);
 assert.ok(s.reactions.every(r=>r[0]>prior[0]));
 assert.deepEqual(s.reactions.map(r=>[r[1],r[7]]).sort(),[[1,1],[2,0],[3,0]]);
 assert.deepEqual(s.herd.filter(r=>r[0]<=3).map(r=>[r[0],r[4]]),[[2,16],[3,16]]);
 assert.equal(read(100).progress.gold,5);
});

test('uncommitted arrow and pet damage leave no residual contact in the observer view',()=>{
 for(const pet of [false,true]){
  let fail=false;
  const {send,read,b,tick}=battle({weapon:15,save(){if(fail)throw Error('disk')}});
  send(1,0,pet?{target:1,pet:read(0).team[0].id}:attack);
  fail=true;
  tick(50);tick(250);
  const s=read(250,b);
  assert.equal(s.herd[0][4],60);
  assert.deepEqual(s.reactions,[]);
  assert.match(read(250).notice,/บันทึกไม่ได้/);
 }
});

// Use the normal state() streaming path with a real frame acknowledgement.
// Skipping read() simulates a reply being lost between server and browser.
function streamFor({w,b,start}){
 const client=receiver();
 const renderer=creatureRenderer();
 const packet=at=>JSON.parse(JSON.stringify(w.state(b,start+at,null,null,new URLSearchParams('frame='+client.ack))));
 function accept(p,at){
  const s=client.read(p);
  renderer.sync(s,false,at,!p.base);renderer.frame(at);
  return s;
 }
 return {packet,accept,renderer};
}

test('reactions travel once per creature, detached from persistent delta state',()=>{
 const scene=battle({skill:'quake'}),{packet,accept}=streamFor(scene);
 const first=packet(0);
 assert.equal(first.base,0);
 assert.equal(accept(first,0).reactions,undefined);
 scene.send(1,10,cast('quake'));
 const area=packet(10);
 assert.equal(area.base,first.frame);
 assert.ok(!('reactions' in area.set));
 assert.equal(area.once.reactions.length,3);
 assert.equal(accept(area,10).reactions.length,3);
 const quiet=packet(20);
 assert.ok(!('reactions' in quiet.once));
 assert.equal(accept(quiet,20).reactions,undefined);
 scene.send(2,30,attack);
 const next=packet(30);
 assert.equal(next.once.reactions.length,1);
 assert.equal(only(accept(next,30))[1],1);
 scene.send(1,40,{travel:'town'},scene.b);
 const town=packet(40);
 assert.equal(town.base,0);
 assert.equal(accept(town,40).reactions,undefined);
});

test('lost contact recovers on a new baseline without restarting an existing fall',()=>{
 const scene=battle({stats:{STR:80}});
 const {packet,accept,renderer:r}=streamFor(scene);
 accept(packet(0),0);
 scene.send(1,10,attack);
 const lost=packet(10);
 assert.ok(lost.base);
 assert.equal(lost.once.reactions[0][7],1);
 const restored=packet(50);
 assert.equal(restored.base,0);
 assert.deepEqual(restored.once.reactions,lost.once.reactions);
 accept(restored,50);
 const actors=[{y:100},{y:350}];
 const merged=r.compose(actors);
 assert.deepEqual(merged.map(m=>m.y),[100,235,350]);
 assert.equal(actors.length,2);
 assert.deepEqual([merged[1].fall.x,merged[1].fall.id],[310,1]);
 packet(100);
 const duplicate=packet(150);
 assert.equal(duplicate.base,0);
 accept(duplicate,150);
 // 96 ms of windup plus 800 ms to dissolve, timed from the first delivery.
 r.frame(945);assert.equal(r.active(),true);
 r.frame(946);assert.equal(r.active(),false);
 assert.equal(r.compose(actors),actors);
});

test('a repeated baseline cannot replay an expired flinch while the server retains it',()=>{
 const scene=battle({weapon:11});
 const {packet,accept,renderer:r}=streamFor(scene);
 scene.send(1,0,attack);
 const first=packet(0);
 assert.equal(first.base,0);
 accept(first,0);
 r.frame(399);assert.ok(r.active());
 // The recoil finishes at 400 ms. The counter lands at 80+110 ms and
 // settles after 220 ms. Only the victim pose remains for another 100 ms.
 assert.equal(first.once.strikes[0][4],190);
 r.frame(409);assert.ok(r.active());
 r.frame(410);assert.ok(r.active());
 assert.equal(r.guardFor({id:'A'},'full').age,220);
 r.frame(509);assert.equal(r.guardFor({id:'A'},'full').age,319);
 r.frame(510);assert.ok(!r.active());
 packet(520);
 const newBase=packet(600);
 assert.equal(newBase.base,0);
 assert.deepEqual(newBase.once.reactions,first.once.reactions);
 assert.deepEqual(newBase.once.strikes,first.once.strikes);
 accept(newBase,600);
 assert.ok(!r.active());
 assert.equal(r.guardFor({id:'A'},'full'),undefined);
});

test('hidden or paused reactions stay consumed, fresh heavy hits can still animate',()=>{
 const r=creatureRenderer();
 const state=seq=>({world:{map:'meadow'},herd:[[1,0,310,235,15,false]],reactions:[[seq,1,0,310,235,0,1,0,160]]});
 r.sync(state(1),true);
 r.sync(state(1));
 assert.ok(!r.active());
 r.sync(state(2));r.frame(0);assert.ok(r.active());
 r.pause();r.sync(state(2));assert.ok(!r.active());
 r.sync(state(3));r.frame(20);
 r.frame(639);assert.ok(r.active());
 r.frame(640);assert.ok(!r.active());
 r.sync(state(2));assert.ok(!r.active());
 r.clear();r.sync(state(1));assert.ok(r.active());
 r.sync({world:{map:'meadow'},herd:[]});
 assert.ok(!r.active());assert.deepEqual(r.compose([]),[]);
});

test('new lives and map changes immediately discard death drawings for both training and wild creatures',()=>{
 const r=creatureRenderer();
 for(const [map,id,kind] of [['field',0,4],['meadow',1,0]]){
  const world={map},row=[1,id,kind,310,235,0,0,1,96];
  const dead={world,herd:[],monster:{hp:0},reactions:[row]};
  r.sync(dead);r.frame(0);
  assert.equal(r.compose([]).length,1);
  r.sync({world,herd:id?[[id,kind,310,235,60,false]]:[],monster:id?null:{hp:60}});
  assert.deepEqual(r.compose([]),[]);assert.ok(!r.active());
  r.sync({...dead,reactions:[[2,...row.slice(1)]]});r.frame(100);
  assert.ok(r.active());
  r.sync({world:{map:'town'}});
  assert.deepEqual(r.compose([]),[]);assert.ok(!r.active());
 }
});

test('a stream of heavy attacks faster than the windup still shows recoil, then a single fall',()=>{
 let idle=0,reacting=0;
 const ctx=new Proxy({globalAlpha:1,drawImage(){idle++}},{
   get:(obj,key)=>obj[key]??(()=>{})
 });
 const r=creatureRenderer(()=>({getContext:()=>ctx}));
 const hit=(seq,dead=0)=>({
  world:{map:'meadow'},herd:dead?[]:[[37,3,960,440,600-seq*10,false]],
  reactions:[[seq,37,3,960,440,0,1,dead,160]]
 });
 for(let t=0;t<800;t+=20){
   if(t%80===0)r.sync(hit(t/80+1));
   r.frame(t);const before=idle;r.draw(ctx,37,3,960,440,t,'auto');
   if(idle===before)reacting++;
 }
 assert.equal(idle,8);assert.equal(reacting,32);
 r.sync(hit(11,1));r.frame(800);
 assert.equal(r.compose([]).length,1);
 r.frame(1760);assert.equal(r.active(),false);
});

test('the browser can load both creature modules and the current fitting room',async t=>{
 const {once}=await import('node:events');
 const {createServer}=await import('./server.mjs');
 const server=createServer();
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>server.close());
 const base='http://127.0.0.1:'+server.address().port;
 for(const [path,expected] of [['/',new RegExp('FOUNDATION / '+RegExp.escape(clientVersion))],['/fitting',/paintCreature/],
   ['/creatures.js',/export function paintCreature/],['/reactions.js',/export function creatureRenderer/]]){
  const res=await fetch(base+path);
  assert.equal(res.status,200);
  assert.match(res.headers.get('content-type'),path.endsWith('.js')?/javascript/:/text\/html/);
  assert.match(await res.text(),expected);
 }
});

test('six creature poses balance canvas state at all detail settings, including lethal hits',async()=>{
 const {paintCreature}=await import('./public/creatures.js');
 let calls=0;
 const stack=[];
 const g=new Proxy({globalAlpha:.85,
  save(){stack.push(this.globalAlpha)},
  restore(){assert.ok(stack.length);this.globalAlpha=stack.pop()}
 },{get:(obj,key)=>obj[key]??((...args)=>{
   calls++;
   for(const n of args)if(typeof n==='number')assert.ok(Number.isFinite(n));
 })});
 for(let k=0;k<6;k++)for(let d=0;d<8;d++)for(let detail=0;detail<3;detail++){
  for(const [age,power,dead] of [[-1,0,false],[60,0,false],[140,1,false],[408,1,true],[620,0,true],[800,1,true]]){
   const before=calls;
   paintCreature(g,k,age,d,power,dead,detail);
   assert.equal(calls>before,age<800);
   assert.equal(g.globalAlpha,.85);assert.equal(stack.length,0);
  }
 }
});

test('standing creatures share their sprite across different positions, releasing on map change',()=>{
 let made=0,blits=0;
 const fake=new Proxy({globalAlpha:1,drawImage(){blits++}},{get:(o,k)=>o[k]??(()=>{})});
 const r=creatureRenderer(()=>{made++;return {getContext:()=>fake}});
 r.sync({world:{map:'meadow'}});
 for(let n=0;n<100;n++)r.draw(fake,n+1,n%4,n,35,n*50,'full');
 assert.equal(made,4);assert.equal(blits,100);
 r.sync({world:{map:'town'}});
 r.sync({world:{map:'meadow'}});
 r.draw(fake,10,0,0,0,5010,'auto');assert.equal(made,5);
});

test('offensive skills face the primary target for both viewers without steering movement or sharing private damage',()=>{
 for(const skill of ['spark','quake']){
  const {send,read,tick,b}=battle({skill,weapon:0});
  send(1,0,{...cast(skill),x:-1});
  const me=read(0).players[0];
  assert.equal(me.dx,1);assert.ok(me.attacking&&me.moving);
  assert.deepEqual(read(0,b).players.find(p=>p.id==='A'),me);
  assert.deepEqual(read(0,b).fx,[]);
  assert.equal(read(0).fx.length,skill==='quake'?3:1);
  tick(50);
  assert.ok(read(50).players[0].x<me.x);
  assert.equal(read(50).players[0].dx,1);
  const recovered=read(300).players[0];
  assert.equal(recovered.dx,-1);assert.equal(recovered.attacking,false);
  send(2,301,{...cast(skill),x:-1});
  assert.equal(read(301).players[0].dx,-1);
  assert.equal(read(301).players[0].attacking,false);
 }
});

test('healing and a rolled-back cast do not turn the actor toward a monster',()=>{
 for(const skill of ['leaf','spark']){
  const {send,read,b}=battle({skill,hp:60,save(){if(skill==='spark')throw Error('storage')}});
  send(1,0,{...cast(skill),x:-1});
  const p=read(1,b).players.find(p=>p.id==='A');
  assert.equal(p.dx,-1);assert.equal(p.attacking,false);
  assert.equal(read(1).fx.length,skill==='leaf'?1:0);
 }
});
