import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog,rollGear} from './gear.mjs';
import {createLoot,emptyBag} from './loot.mjs';
import {createWorld} from './server.mjs';
import {fresh} from './progress.mjs';

function gear(i,rarity=0){
 const values=[(i+.1)/catalog.length,rarity];
 return {id:'gear'+i,...rollGear(()=>values.shift())};
}
test('all ten slots and five tiers, including all seven weapon types',()=>{
 assert.equal(new Set(catalog.map(x=>x[0])).size,10);
 assert.equal(gear(5).slot,'pants');
 assert.deepEqual([0,.55,.82,.95,.99].map(n=>gear(0,n).tier),[1,2,3,4,5]);
 const p={bag:emptyBag(),bagVersion:0};
 const l=createLoot(()=>{});
 for(let i=0;i<catalog.length;i++){
   p.bag.slots[i]=gear(i);
   l.action(p,{type:'equip',id:gear(i).id,from:i,version:i},0);
 }
 assert.equal(Object.keys(p.bag.equipped).length,10);
 assert.equal(p.bag.slots[1].weapon,'sword');
 assert.equal(p.bag.slots[11].weapon,'staff');
 assert.equal(p.bag.slots[12].weapon,'dagger');
 assert.equal(p.bag.slots[13].weapon,'dual');
 assert.equal(p.bag.slots[14].weapon,'greatsword');
 assert.equal(p.bag.slots[15].weapon,'spear');
 assert.equal(p.bag.equipped.weapon.weapon,'bow');
});
test('full bag permits swaps, guards removal, stale requests and failed saves',()=>{
 const bag=emptyBag();
 bag.slots=bag.slots.map((_,i)=>({id:String(i)}));
 bag.slots[79]=gear(0);bag.equipped.weapon=gear(1);
 const p={bag,bagVersion:0};
 let fail=false;
 const l=createLoot(()=>{if(fail)throw Error('disk')});
 const swap={type:'equip',id:'gear0',from:79,version:0,slot:'pants',atk:999};
 l.action(p,swap,0);
 assert.deepEqual(p.bag.equipped.weapon,gear(0));
 assert.deepEqual(p.bag.slots[79],gear(1));
 const off={type:'unequip',slot:'weapon',id:'gear0',version:1};
 assert.match(l.action(p,off,1),/เต็ม/);
 p.bag.slots[2]=null;
 for(const cmd of [{...off,slot:'__proto__'},{...off,id:'other'},{...off,version:0},swap]){
   l.action(p,cmd,2);
   assert.equal(p.bagVersion,1);
 }
 fail=true;l.action(p,off,3);assert.equal(p.bag.slots[2],null);
 fail=false;l.action(p,off,4);
 assert.deepEqual(p.bag.slots[2],gear(0));
 assert.deepEqual(p.bag.equipped,{});
});
test('legacy bag: server computes real attack and retaliation and shares only weapon type',()=>{
 const w=createWorld(),bag=emptyBag();delete bag.equipped;
 bag.slots[0]=gear(1);bag.slots[1]=gear(5);
 const info=fresh();info.stats.INT=3;
 const a=w.join('A',{id:'a',bag,info}),b=w.join('B'),now=Date.now();
 for(let i=0;i<2;i++)w.input(a.token,{seq:i,inventory:{type:'equip',from:i,id:bag.slots[i].id,version:i}},now);
 const seen=w.state(b.token).players.find(p=>p.id===a.id);
 assert.equal(seen.weapon,'staff');assert.equal(seen.bag,undefined);
 w.input(a.token,{seq:2,x:1},now);
 for(let j=1;j<=8;j++)w.tick(now+50*j);
 w.input(a.token,{seq:3,attack:true,weapon:'sword'},now+450);
 const s=w.state(a.token);
 assert.equal(s.progress.power,16);assert.equal(s.monster.hp,44);
 assert.equal(s.progress.hp,97);
 w.input(a.token,{seq:4,inventory:{type:'unequip',slot:'weapon',id:'gear1',version:2}},now+460);
 assert.equal(w.state(a.token).progress.power,10);
});
test('gear drops are part of one existing roll and can be collected and worn',()=>{
 const rolls=[.39,.4,0,.99];
 const l=createLoot(()=>{},()=>rolls.shift());
 const p={id:'a',bag:emptyBag(),bagVersion:0,x:100,y:100,map:'field'};
 l.drop(p,p,0);
 assert.equal(l.view(p,1).drops.length,1);
 l.action(p,{type:'take'},1);
 const item=p.bag.slots[0];
 l.action(p,{type:'equip',id:item.id,from:0,version:1},2);
 assert.equal(p.bag.equipped.weapon.tier,5);
 assert.equal(p.bag.slots[0],null);
});
test('shop dagger equips in one slot, shares type and has server-timed reduced hits',()=>{
 const bag=emptyBag(),info=fresh();info.gold=50;
 const p={map:'town',bag,info,bagVersion:0};
 const loot=createLoot(()=>{});
 loot.action(p,{type:'buy',sku:'dagger',price:50,version:0},0);
 assert.equal(p.info.gold,0);
 const it=p.bag.slots[0];assert.equal(it.weapon,'dagger');
 const w=createWorld(),a=w.join('A',{id:'a',bag:p.bag,info:p.info}),b=w.join('B'),now=Date.now();
 w.input(a.token,{seq:0,inventory:{type:'equip',id:it.id,from:0,version:0}},now);
 assert.equal(w.state(b.token).players.find(q=>q.id===a.id).weapon,'dagger');
 assert.equal(w.state(a.token).progress.cooldown,480);
 w.input(a.token,{seq:1,x:1},now);
 for(let j=1;j<=8;j++)w.tick(now+50*j);
 for(const [seq,t,hp] of [[2,450,50],[3,929,50],[4,930,40]]){
  w.input(a.token,{seq,attack:true,weapon:'sword'},now+t);
  assert.equal(w.state(a.token).monster.hp,hp);
 }
});
test('dual blade pair buys, swaps, upgrades stats once and occupies just one slot',()=>{
 const p={map:'town',bag:emptyBag(),info:fresh(),bagVersion:0};
 const loot=createLoot(()=>{});p.info.gold=50;p.bag.equipped.weapon=gear(0);
 loot.action(p,{type:'buy',sku:'dual',price:50,version:0},0);
 const it=p.bag.slots[0];assert.equal(it.weapon,'dual');assert.equal(p.info.gold,0);
 loot.action(p,{type:'equip',id:it.id,from:0,version:1},0);
 assert.equal(p.bag.slots[0].weapon,'sword');
 assert.deepEqual(Object.keys(p.bag.equipped),['weapon']);
 const w=createWorld(),a=w.join('A',{id:'a',bag:p.bag,info:p.info});
 const {progress}=w.state(a.token);assert.equal(progress.power,13);assert.equal(progress.cooldown,540);
 loot.action(p,{type:'unequip',slot:'weapon',id:it.id,version:2},0);
 assert.equal(p.bag.slots.filter(x=>x?.weapon==='dual').length,1);
 assert.deepEqual(p.bag.equipped,{});
});
test('dual hits alternate on the server across missed frames, ignored input and failed saves',async()=>{
 const {receiver}=await import('./public/wire.js');
 let fail=false;
 const w=createWorld(()=>{if(fail)throw Error('disk')});
 const bag=emptyBag();bag.equipped.weapon=gear(12);
 const a=w.join('A',{id:'a',bag,info:fresh()}),b=w.join('B'),now=Date.now(),c=receiver();
 const read=t=>c.read(JSON.parse(JSON.stringify(w.state(b.token,now+t,null,null,new URLSearchParams('frame='+c.ack))))).players.find(q=>q.id===a.id);
 const hit=(seq,t)=>w.input(a.token,{seq,attack:true,strike:9876},now+t);
 hit(0,0);assert.equal(read(0).strike,0);
 w.input(a.token,{seq:1,x:1},now);
 for(let i=1;i<=8;i++)w.tick(now+50*i);
 for(const [seq,t,hp,strike] of [[2,450,48,1],[3,989,48,1],[4,990,36,2],[5,1530,36,2],[6,1531,24,3]]){
  fail=seq===5;hit(seq,t);
  const s=w.state(a.token,now+t);assert.equal(s.monster.hp,hp);
  assert.equal(s.players.find(q=>q.id===a.id).strike,strike);
  if(seq!==3&&seq!==5){const actor=read(t);assert.equal(actor.strike,strike);assert.ok(actor.attacking)}
 }
 w.input(a.token,{seq:7,inventory:{type:'unequip',slot:'weapon',id:'gear12',version:0}},now+1800);
 assert.equal(read(1800).strike,undefined);
});
test('greatsword: one purchase, one slot, one heavy hit and full cooldown on server',()=>{
 const p={bag:emptyBag(),bagVersion:0,map:'town',info:fresh()};p.info.gold=50;
 const loot=createLoot(()=>{});
 loot.action(p,{type:'buy',sku:'greatsword',price:50,version:0},0);
 const it=p.bag.slots[0];assert.equal(it.weapon,'greatsword');assert.equal(p.info.gold,0);
 const w=createWorld(),a=w.join('A',{id:'a',bag:p.bag,info:p.info}),b=w.join('B'),now=Date.now();
 w.input(a.token,{seq:0,inventory:{type:'equip',id:it.id,from:0,version:0}},now);
 const state=w.state(a.token,now);
 assert.deepEqual(Object.keys(state.bag.equipped),['weapon']);
 assert.equal(state.progress.power,13);assert.equal(state.progress.cooldown,840);
 assert.equal(w.state(b.token,now).players.find(q=>q.id===a.id).weapon,'greatsword');
 w.input(a.token,{seq:1,x:1},now);
 for(let j=1;j<=8;j++)w.tick(now+50*j);
 for(const [seq,t,hp] of [[2,450,42],[3,769,42],[4,1289,42],[5,1290,24]]){
  w.input(a.token,{seq,attack:true,weapon:'dagger'},now+t);
  const s=w.state(a.token,now+t);assert.equal(s.monster.hp,hp);
  if(seq===3)assert.ok(s.players.find(q=>q.id===a.id).attacking);
 }
});
