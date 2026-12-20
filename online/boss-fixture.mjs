import assert from 'node:assert/strict';
import {createWorld,CONFIG} from './server.mjs';
import {fresh} from './progress.mjs';
import {study} from './skills.mjs';
import {receiver} from './public/wire.js';

export function feed(w,p,clock){
   const client=receiver();
   const packet=()=>JSON.parse(JSON.stringify(w.state(p,clock(),null,null,
     new URLSearchParams({frame:client.ack,motionDelta:1,herdDelta:1,dropDelta:1}))));
   return {client,packet,next:()=>client.read(packet())};
}

// Approach the northwest edge of the deer's patrol without crossing a wolf
// pack. Both party members stop next to each other before the second blow.
export function encounter({solo=false,save=()=>{},frontHP=100,friendHP=100}={}){
 const goal=[872,365];
 const w=createWorld(save,()=>.9,undefined,undefined,undefined,{solo});
 let now=Date.now(),seq=0;
 const join=id=>w.join(id,{id,info:study({...fresh(),hp:id==='front'?frontHP:friendHP},'shield').info},'meadow').token;
 const a=join('front'),b=solo?null:join('friend'),team=b?[a,b]:[a];
 const send=(p,cmd)=>w.input(p,{...cmd,seq:++seq},now);
 const peek=(p,ms)=>w.state(p,now+ms);
 const read=(p=a)=>peek(p,0);
 const tick=(ms=CONFIG.tickMs)=>w.tick(now+=ms);
 if(b){
   send(a,{social:{type:'meetInvite',peer:'friend',group:null}});
   send(b,{social:{type:'join',key:read(b).social.invite.key}});
 }
 const shield=()=>send(b,{skill:{type:'cast',key:'shield',group:read(b).social.party.id,slot:0}});
 const walk=()=>{
   for(const p of team){
     const s=read(p),me=s.players.find(q=>q.id===s.self);
     const x=goal[0]-me.x,y=goal[1]-me.y,d=Math.hypot(x,y);
     send(p,d>5?{x:x/d,y:y/d}:{});
   }
   tick();
 };
 const stream=p=>feed(w,p,()=>now);
 function warn(){
   for(let i=0;i<145&&read().progress.hp===frontHP;i++)walk();
   assert.equal(read().progress.hp,frontHP-12);
   assert.ok(!read().bossWarning);
   for(let i=0;i<27;i++)walk();
   assert.equal(read().progress.hp,frontHP-12);
   assert.ok(!read().bossWarning);
   walk();
   const s=read(),warning=s.bossWarning;
   assert.equal(s.progress.hp,frontHP-24);
   assert.ok(warning);
   const [x,y]=s.bossState;
   assert.deepEqual(warning,{id:warning.id,x,y,radius:76,left:1400,duration:1400,inside:true});
   if(b){
     assert.equal(read(b).progress.hp,friendHP);
     assert.deepEqual(read(b).bossWarning,warning);
   }
   return warning;
 }
 return {a,b,send,read,peek,tick,shield,warn,stream,leave:p=>w.leave(p)};
}

export function crowd(){
 const w=createWorld(()=>{},()=>.9);
 const players=Array.from({length:100},(_,i)=>w.join('P'+i,{id:'p'+i,info:fresh()},'meadow'));
 let now=Date.now(),seq=0;
 const read=p=>w.state(p.token,now);
 const send=(p,cmd)=>w.input(p.token,{seq:++seq,...cmd},now);
 const tick=()=>w.tick(now+=CONFIG.tickMs);
 for(let i=0;i<160&&!read(players[0]).bossWarning;i++){
   const state=read(players[0]),byId=new Map(state.players.map(a=>[a.id,a]));
   for(const p of players){
    const me=byId.get(p.id);
    const x=872-me.x,y=365-me.y,d=Math.hypot(x,y);
    send(p,d>5?{x:x/d,y:y/d}:{});
   }
   tick();
 }
 const views=players.map(p=>feed(w,p.token,()=>now).next);
 return {players,send,tick,views};
}

// Both heroes escape the stomp to the west. The front player runs farther,
// leaving the friend between the stag and its target on the same narrow path.
export function retreat(options){
 const group=encounter(options),{a,b,read,send,tick,warn}=group;
 const circle=warn();
 for(let i=0;i<28;i++){
   send(a,i<21?{x:-1}:{});
   if(b)send(b,i<13?{x:-1}:{});
   tick();
 }
 assert.equal(read().bossImpact.id,circle.id);
 assert.equal(read().progress.hp,76);
 if(b)assert.equal(read(b).progress.hp,100);
 tick(319);
 assert.deepEqual(read().bossState.slice(0,2),[circle.x,circle.y]);
 assert.ok(!read().bossWarning);
 tick(1);
 const lane=read().bossWarning;
 assert.equal(lane?.kind,'charge');
 assert.notEqual(lane.id,circle.id);
 const {id,tx,ty}=lane;
 assert.deepEqual(lane,{id,kind:'charge',x:circle.x,y:circle.y,tx,ty,radius:32,duration:1400,left:1400,inside:true});
 const length=Math.hypot(tx-lane.x,ty-lane.y);
 assert.ok(length>=180&&length<=240);
 if(b)assert.deepEqual(read(b).bossWarning,lane);
 return {...group,lane};
}
