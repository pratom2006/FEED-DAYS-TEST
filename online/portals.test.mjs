import test from 'node:test';
import assert from 'node:assert/strict';
import {CONFIG,createWorld} from './server.mjs';
import {FD_TOWN_DEFAULT,fdTownBlocked,townGates,townGateAt} from './public/town.js';
import {meetingSpot,point} from './public/meet.js';
import {emptyBag} from './loot.mjs';
import {createSolo} from '../play/solo.js';

const destination=({x,y},id=1)=>({destination:{id,map:'town',x,y}});
function setup(){
 const world=createWorld(),bag=emptyBag();
 bag.slots[0]={id:'stone',name:'ผลึกน้ำค้าง'};
 const {token}=world.join('ปุย',{id:'hero',bag},'town');
 let now=Date.now(),seq=0;
 const state=()=>world.state(token,now);
 const input=cmd=>world.input(token,{...cmd,seq:++seq},now);
 const pulse=cmd=>world.walk(token,{seq,...cmd},now);
 function walk(ticks,cmd,stop){
   const origin=state().world.map;
   let s;
   for(let i=0;i<ticks;i++){
     if(cmd&&i%4===0)input(cmd);
     now+=CONFIG.tickMs;
     world.tick(now);
     s=state();
     if(s.world.map!==origin||stop?.(s))break;
   }
   return s;
 }
 return {world,input,walk,pulse,state};
}

test('the two town exits avoid the spawn, party marker and all twelve meetup positions',()=>{
 assert.deepEqual([...townGates].sort((a,b)=>a.x-b.x).map(g=>g.map),['field','meadow']);
 assert.equal(townGateAt(FD_TOWN_DEFAULT.x,FD_TOWN_DEFAULT.y),undefined);
 for(const gate of townGates){
   assert.equal(fdTownBlocked(gate.x,gate.y),false);
   assert.equal(townGateAt(gate.x,gate.y)?.map,gate.map);
 }
 const players=Array.from({length:12},(_,id)=>({id:String(id),...FD_TOWN_DEFAULT}));
 for(const spot of [point,...players.map(({id:self})=>meetingSpot({self,players}))]){
   const {walk}=setup();
   assert.equal(townGateAt(spot.x,spot.y),undefined);
   const s=walk(50,destination(spot));
   assert.equal(s.world.map,'town');
   assert.deepEqual([s.players[0].x,s.players[0].y],[spot.x,spot.y]);
 }
});

for(const gate of townGates){
 const axes={x:Math.sign(gate.x-FD_TOWN_DEFAULT.x),y:1,fromTown:true};
 test(gate.map+': walking into a gate transfers only that player and stops movement',()=>{
   const {world,walk,input,state,pulse}=setup();
   world.join('เพื่อน',{id:'peer'},'town');
   assert.equal(walk(10,axes).world.map,'town');
   const s=walk(40,axes);
   assert.equal(s.world.map,gate.map);
   assert.equal(s.population.town,1);
   assert.deepEqual(s.players.map(p=>p.id),['hero']);
   assert.equal(s.players[0].moving,false);
   pulse({pulse:1,...axes});
   assert.equal(walk(1).players[0].moving,false);
   // A fresh sync can precede the client's first view of the new map.
   const late=walk(2,axes).players[0];
   assert.deepEqual([late.x,late.y,late.moving],[s.players[0].x,s.players[0].y,false]);
   assert.equal(walk(1,{x:1}).players[0].moving,true);
   input({travel:'town'});
   assert.equal(walk(20).world.map,'town');
   input({travel:gate.map});
   assert.equal(state().world.map,gate.map);
 });

 test(gate.map+': a tap must reach the intended gate, ordinary paths can cross it',()=>{
   const {walk,pulse}=setup();
   assert.equal(walk(20,destination(gate)).world.map,'town');
   pulse({pulse:0});
   pulse({pulse:1,route:1});
   assert.equal(walk(20).world.map,'town');
   // Extend the original straight path through the centre and out the other side.
   const x=gate.x+.24*(gate.x-FD_TOWN_DEFAULT.x),y=gate.y+.24*(gate.y-FD_TOWN_DEFAULT.y);
   const beyond=walk(40,destination({x,y},2));
   assert.equal(beyond.world.map,'town');
   assert.ok(Math.hypot(beyond.players[0].x-x,beyond.players[0].y-y)<.01);
   const s=walk(20,destination(gate,3));
   assert.equal(s.world.map,gate.map);
   assert.equal(s.walking,null);
 });

 test(gate.map+': the published solo engine also walks before changing maps',()=>{
   const solo=createSolo(),start=Date.now();
   const send=(seq,cmd)=>solo.sync('',{token:solo.token,seq,...cmd},start+seq*CONFIG.tickMs);
   assert.equal(send(0,{travel:'town'}).world.map,'town');
   for(let i=1;i<=50;i++){
     const s=send(i,destination(gate));
     if(i===10)assert.equal(s.world.map,'town');
     if(s.world.map!=='town'){
       assert.equal(s.world.map,gate.map);
       assert.equal(s.walking,null);
       solo.close();
       return;
     }
     solo.tick(start+i*CONFIG.tickMs);
   }
   assert.fail('never arrived at '+gate.map);
 });
}

test('entering a gate does not close an active stall or trade',()=>{
 for(const shop of [true,false]){
   const {world,walk,input,state}=setup();
   const peer=world.join('เพื่อน',{id:'peer'},'town');
   if(shop)input({stall:{type:'list',version:0,from:0,itemId:'stone',price:5}});
   else{
     input({trade:{type:'invite',peer:peer.id}});
     const {id,revision}=state().trade;
     world.input(peer.token,{seq:1,trade:{type:'accept',id,revision}});
     assert.equal(state().trade.phase,'open');
   }
   const before=state();
   const after=walk(45,destination(townGates[0]),s=>s.notice!==before.notice);
   assert.equal(after.world.map,'town');
   assert.match(after.notice,shop?/ร้าน/:/แลกเปลี่ยน/);
   assert.equal(after.walking,null);
   assert.equal(after.players[0].moving,false);
   if(shop){
     assert.equal(before.market.stores.length,1);
     assert.deepEqual(after.market.stores,before.market.stores);
     input({stall:{type:'close'}});
     assert.equal(state().market.stores.length,0);
     assert.equal(walk(5).world.map,'town');
     const away=walk(8,{y:-1,fromTown:true});
     assert.equal(away.world.map,'town');
     assert.equal(townGateAt(away.players[0].x,away.players[0].y),undefined);
     assert.equal(walk(8,{y:1,fromTown:true}).world.map,townGates[0].map);
   }else{
     assert.equal(after.trade.id,before.trade.id);
     input({trade:{type:'cancel',id:after.trade.id}});
     assert.equal(walk(5).world.map,'town');
     assert.equal(walk(8,destination(townGates[0],2)).world.map,townGates[0].map);
   }
 }
});
