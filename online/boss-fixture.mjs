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
 const read=(p=a)=>w.state(p,now);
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
 return {a,b,send,read,tick,shield,warn,stream};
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
