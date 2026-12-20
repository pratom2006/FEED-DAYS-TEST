import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,CONFIG} from './server.mjs';
import {createMeadow} from './meadow.mjs';
import {fresh} from './progress.mjs';
import {study} from './skills.mjs';
import {receiver} from './public/wire.js';

function feed(w,p,clock){
   const client=receiver();
   const packet=()=>JSON.parse(JSON.stringify(w.state(p,clock(),null,null,
     new URLSearchParams({frame:client.ack,motionDelta:1,herdDelta:1,dropDelta:1}))));
   return {client,packet,next:()=>client.read(packet())};
}

// Approach the northwest edge of the deer's patrol without crossing a wolf
// pack. Both party members stop next to each other before the second blow.
function encounter({solo=false,save=()=>{},frontHP=100,friendHP=100}={}){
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

test('third deer blow replaces the regular strike and hits each stationary player once',()=>{
 const {read,tick,b,warn}=encounter(),{id,x,y}=warn();
 tick(1399);
 assert.equal(read().bossWarning.left,1);
 assert.equal(read().progress.hp,76);
 assert.equal(read(b).progress.hp,100);
 tick(1);
 const front=read(),friend=read(b);
 for(const s of [front,friend]){
   assert.ok(s.bossWarning==null);
   assert.deepEqual(s.bossImpact,{id,x,y,radius:76,age:0});
   assert.deepEqual(s.fx.map(row=>row.slice(4,6)),[[12,'hurt']]);
 }
 assert.equal(front.progress.hp,64);
 assert.equal(front.progress.ailments?.slow,4);
 assert.equal(friend.progress.hp,88);
 assert.equal(friend.progress.ailments,undefined);
 tick(0);tick(350);
 assert.ok(read().bossImpact==null);
 assert.equal(read().progress.hp,64);
 assert.equal(read(b).progress.hp,88);
});

test('leaving the fixed circle protects only the runner and changes the personal warning on the wire',()=>{
 const {a,b,send,read,tick,warn,stream}=encounter();
 const viewer=stream(a),partner=stream(b);
 viewer.next();partner.next();
 const warning=warn();
 const lost=viewer.packet(),retry=viewer.packet();
 assert.ok(lost.base>0);
 assert.equal(retry.base,0);
 assert.deepEqual(viewer.client.read(retry).bossWarning,warning);
 assert.deepEqual(partner.next().bossWarning,warning);
 for(let i=0;i<12;i++){send(a,{x:-1});tick()}
 send(a,{});
 const me=viewer.next(),stationary=partner.next();
 assert.deepEqual(me.bossWarning,{...warning,left:800,inside:false});
 assert.deepEqual(stationary.bossWarning,{...warning,left:800});
 const p=me.players.find(q=>q.id===me.self);
 assert.ok(Math.hypot(p.x-warning.x,p.y-warning.y)>warning.radius);
 tick(800);
 const after=viewer.next(),other=partner.next();
 assert.ok(after.bossWarning==null);
 assert.equal(after.bossImpact.id,warning.id);
 assert.equal(after.progress.hp,76);
 assert.deepEqual(after.fx,[]);
 assert.equal(after.progress.ailments,undefined);
 assert.equal(other.progress.hp,88);
 assert.deepEqual(other.bossImpact,after.bossImpact);
 assert.equal(read(b).progress.hp,88);
 tick(350);
 assert.ok(viewer.next().bossImpact==null);
 assert.ok(partner.next().bossImpact==null);
});

test('a party can raise shields during the warning and absorb the wave independently',()=>{
 const {a,b,warn,read,shield,tick}=encounter();
 warn();shield();tick(1400);
 for(const p of [a,b]){
   const s=read(p);
   assert.equal(s.progress.hp,p===a?76:100);
   assert.equal(s.progress.ailments,undefined);
   assert.deepEqual(s.fx.map(row=>row.slice(4,6)),[[12,'absorb']]);
   assert.deepEqual(s.partyVitals.map(v=>v.shield[0]),[6,6]);
 }
});

test('solo sees the same warning and impact, preserving the solo rule for hostile statuses',()=>{
 const {warn,read,tick}=encounter({solo:true});
 const warning=warn();
 tick(1400);
 assert.equal(read().bossImpact.id,warning.id);
 assert.ok(read().bossWarning==null);
 assert.equal(read().progress.hp,64);
 assert.equal(read().progress.ailments,undefined);
});

test('one failed save leaves that player untouched and never applies the area attack twice',()=>{
 let fail=false,rejected=0;
 const {warn,b,read,tick}=encounter({save:p=>{
   if(fail&&p.id==='front'){rejected++;throw Error('disk')}
 }});
 warn();fail=true;tick(1400);
 assert.equal(rejected,1);
 assert.equal(read().progress.hp,76);
 assert.equal(read().progress.ailments,undefined);
 assert.deepEqual(read().fx,[]);
 assert.equal(read(b).progress.hp,88);
 fail=false;tick(50);
 assert.equal(read().progress.hp,76);
 assert.equal(read(b).progress.hp,88);
});

test('party guard holds for the entire wave even if its first participant falls',()=>{
 const {a,b,warn,read,tick,send}=encounter({frontHP:30});
 warn();
 send(a,{hunt:{type:'mark',group:read().social.party.id,target:'boss'}});
 for(const p of [a,b])send(p,{target:read().hunt.id,attack:true});
 assert.ok(read(b).hunt.guard);
 tick(1400);
 assert.equal(read().world.map,'town');
 assert.equal(read(b).progress.hp,91);
 assert.ok(!read(b).hunt.guard);
});
test('two lethal hits move both players to town without a stale stomp or subsequent damage',()=>{
 const {a,b,warn,read,tick}=encounter({frontHP:35,friendHP:12});
 warn();tick(1400);
 for(const p of [a,b]){
   assert.equal(read(p).world.map,'town');
   assert.equal(read(p).progress.hp,100);
   assert.ok(!read(p).bossWarning&&!read(p).bossImpact);
 }
 tick();assert.equal(read().progress.hp,100);
});
function patrol(){
 const m=createMeadow(),p={x:960,y:440,id:'one',map:'meadow',lastSeen:0};
 const players=new Map([[p.id,p]]),boss=m.pick(p),hits=[];
 function tick(at){
   for(const player of players.values())player.lastSeen=at;
   m.tick(players,at,.05,(target,monster)=>{
     if(monster.boss)hits.push(target.id);
   });
 }
 tick(0);tick(1400);
 assert.deepEqual(hits,['one','one']);
 return {m,p,boss,players,tick,hits};
}
test('circle stays fixed on retarget and tests exact distance, current map and current position at impact',()=>{
 const {m,p,boss,players,tick,hits}=patrol();
 const warn=m.view(p,1400).bossWarning;
 const add=(id,dx)=>{const q={...p,id,x:warn.x+dx};players.set(id,q);return q};
 const edge=add('edge',76),outside=add('outside',76.001),late=add('late',130);
 assert.equal(m.view(edge,1500).bossWarning.inside,true);
 assert.equal(m.view(outside,1500).bossWarning.inside,false);
 const far=add('far',800);far.y=1190;
 assert.equal(m.view(far,1500).bossWarning,undefined);
 m.hit(boss,outside);
 tick(2799);
 assert.deepEqual(m.view(p,2799).bossWarning,{...warn,left:1});
 late.x=warn.x+15;p.map='town';
 tick(2800);tick(2801);
 assert.deepEqual(hits,['one','one','edge','late']);
});
test('a killed stag or empty meadow discards a pending stomp, even on the next life',()=>{
 for(const death of [true,false]){
   const {m,p,boss,tick,hits}=patrol();
   if(death){boss.hp=0;boss.reviveAt=61500;m.hit(boss,p)}
   else p.map='town';
   tick(1500);p.map='meadow';
   assert.ok(!m.view(p,1501).bossWarning);
   tick(2800);
   assert.equal(hits.length,2);
   assert.equal(m.view(p,2800).bossImpact,undefined);
   if(death){
     tick(61500);tick(61550);
     assert.equal(hits.length,3);
     assert.ok(!m.view(p,61550).bossWarning);
   }
 }
});

test('failed ordinary attack saves do not advance the two blows before the warning',()=>{
 const m=createMeadow(),p={x:960,y:440,id:'tank',map:'meadow',lastSeen:0};
 const players=new Map([[1,p]]);
 for(const [at,ok] of [[0,false],[1400,false],[2800,true],[4200,false],[5600,true]]){
   p.lastSeen=at;
   m.tick(players,at,.05,()=>ok);
   assert.equal(!!m.view(p,at).bossWarning,at===5600);
 }
});

test('one hundred co-located heroes get the correct personal strike and HP even when half dodge',()=>{
 const w=createWorld(()=>{},()=>.9);
 const players=Array.from({length:100},(_,i)=>w.join('P'+i,{id:'p'+i,info:fresh()},'meadow'));
 let now=Date.now(),seq=0;
 const read=p=>w.state(p.token,now);
 const send=(p,cmd)=>w.input(p.token,{seq:++seq,...cmd},now);
 const tick=()=>w.tick(now+=50);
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
 const before=views.map(v=>v());
 assert.ok(before.every(s=>s.bossWarning?.inside===true));
 for(let i=1;i<=27;i++){
  players.forEach((p,j)=>send(p,(i<=13&&j%2===0)?{x:-1}:{}));
  tick();
 }
 const pre=views.map(v=>v());
 assert.ok(pre.every((s,j)=>s.bossWarning?.inside===!!(j%2)));
 tick();
 const post=views.map(v=>v());
 post.forEach((s,j)=>{
  assert.ok(s.bossImpact?.age===0&&!s.bossWarning);
  const delta=before[j].progress.hp-s.progress.hp;
  assert.equal(delta,(j%2)*12);
  const own=s.strikes?.filter(r=>r.length===7&&r[1]===37)??[];
  assert.equal(own.length,j%2);
  assert.equal(s.fx.filter(r=>r[5]==='hurt').length,j%2);
 });
});
