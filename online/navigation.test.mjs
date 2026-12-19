import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,CONFIG} from './server.mjs';
import {fdTownBlocked} from './town.mjs';
import {townRoute} from './navigation.mjs';
const now=Date.now();
function actor(map){
 const w=createWorld(),{token}=w.join('A',null,map);
 let seq=0,t=now;
 const input=cmd=>w.input(token,{seq:seq++,...cmd},t);
 function tick(n=1){for(let i=0;i<n;i++)w.tick(t+=50)}
 const read=()=>w.state(token,t);
 const me=()=>read().players[0];
 return {w,input,tick,read,me};
}
test('town routing walks around the central building, never crossing blocked terrain or speeding',()=>{
 const {input,tick,read,me}=actor('town');
 const destination={map:'town',x:752,y:285,id:1};
 assert.ok(townRoute(me(),destination).length>1);
 input({destination});let last=me(),steps=0;
 while(read().walking&&steps<200){
   if(steps%2===0)input({destination});
   tick();steps++;
   const p=me();
   assert.equal(fdTownBlocked(p.x,p.y),false);
   assert.ok(Math.hypot(p.x-last.x,p.y-last.y)<=CONFIG.speed*.05+1e-6);
   last=p;
 }
 assert.deepEqual([last.x,last.y,last.moving],[752,285,false]);
 assert.ok(steps<200);
});
test('unreachable town tap stops; malformed and wrong-map commands never relocate',()=>{
 const {input,tick,me,read}=actor('town'),start=me();
 input({destination:{id:1,x:743,y:416,map:'town'}});
 assert.match(read().notice,/เดินไปไม่ได้/);
 for(const goal of [{id:2,x:100,y:300,map:'field'},{id:3,x:NaN,y:10,map:'town'},{}]){
   input({destination:goal});tick();
   assert.equal(read().walking,null);
 }
 assert.deepEqual(me(),start);
});
test('walk and attack on the same tick, repeated arrival, manual override and timeout',()=>{
 const {input,tick,me,read}=actor('meadow');
 const destination={id:1,map:'meadow',x:249,y:235};
 input({destination,attack:true,target:1});tick(3);
 assert.equal(read().herd[0][4],50);
 assert.equal(me().x,249);assert.equal(read().walking,null);
 input({destination});tick();assert.equal(me().x,249);
 const next={...destination,id:2,x:1200};
 input({destination:next});tick(2);
 const x=me().x;
 input({x:-1,destination:next});tick();
 assert.ok(me().x<x);assert.equal(read().walking,null);
 input({destination:{...next,id:3}});tick(12);
 const stopped=me().x;assert.equal(read().walking,null);
 tick(5);assert.equal(me().x,stopped);
});
test('new destination replaces old one and travel clears the route',()=>{
 const {input,tick,me,read}=actor('field');
 input({destination:{id:1,x:850,y:400,map:'field'}});tick();
 const x=me().x;
 input({destination:{id:2,x:80,y:400,map:'field'}});tick();
 assert.ok(me().x<x);
 input({travel:'town'});tick();
 assert.equal(read().walking,null);assert.equal(me().moving,false);
});
