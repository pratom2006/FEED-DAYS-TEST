import test from 'node:test';
import assert from 'node:assert/strict';
import {createMeadow} from './meadow.mjs';
import {encounter,crowd} from './boss-fixture.mjs';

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
function patrol(hp=600){
 const m=createMeadow(),p={x:960,y:440,id:'one',map:'meadow',lastSeen:0};
 const players=new Map([[p.id,p]]),boss=m.pick(p),hits=[];
 boss.hp=hp;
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
 const {players,send,tick,views}=crowd();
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

test('the moon ring only hits the marked band, including both rims, using positions at landing',()=>{
 const {m,p,boss,players,tick,hits}=patrol(300);
 const first=m.view(p,1400).bossWarning;
 p.x+=110;tick(2800);tick(3120);
 const {x,y}=first;
 const add=(id,d)=>{const q={...p,id,x:x+d};players.set(id,q);return q};
 const edge=add('inner',76),near=add('near',75.999),rim=add('outer',168);
 const far=add('far',168.001),late=add('late',65),gone=add('gone',120);
 const hidden=add('hidden',820);hidden.y=1160;
 const ring=m.view(p,3120).bossWarning;
 assert.equal(ring.kind,'moon');
 assert.deepEqual([ring.x,ring.y],[x,y]);
 assert.ok(!m.view(hidden,3120).bossWarning);
 for(const q of [edge,rim,gone,p])assert.ok(m.view(q,3120).bossWarning.inside);
 for(const q of [near,far,late])assert.equal(m.view(q,3120).bossWarning.inside,false);
 m.hit(boss,far);tick(4519);
 assert.deepEqual(m.view(p,4519).bossWarning,{...ring,left:1});
 p.x=x;late.x+=20;gone.map='town';
 tick(4520);tick(4520);tick(4600);
 assert.deepEqual(hits,['one','one','inner','outer','late']);
 assert.ok(!m.view(hidden,4600).bossImpact);
 assert.equal(m.view(near,4600).bossImpact.age,80);
});

test('death cancels either landing and a new life starts with the single stomp sequence',()=>{
 for(const at of [2799,3119,4519]){
   const {m,p,boss,tick,hits}=patrol(300);
   p.x+=120;
   if(at>2800)tick(2800);
   if(at>3120)tick(3120);
   boss.hp=0;boss.reviveAt=65000;m.hit(boss,p);tick(at);tick(4520);
   const s=m.view(p,4520);
   assert.ok(!s.bossWarning&&!s.bossImpact);
   assert.deepEqual(hits,['one','one']);
   p.x=960;tick(65000);tick(65050);tick(66450);
   assert.equal(m.view(p,66450).bossState[2],600);
   p.x+=120;tick(67850);tick(68170);
   assert.equal(m.view(p,68170).bossWarning.kind,'charge');
 }
});

test('a lost target cannot start the follow-up ring, and a late tick leaves the full second warning',()=>{
 for(const abandon of [true,false]){
   const {m,p,players,tick}=patrol(299);
   p.x+=125;tick(2800);
   const watcher={...p,id:'watcher',x:1200};
   players.set(watcher.id,watcher);
   if(abandon)p.map='town';
   tick(4000);
   const s=m.view(watcher,4000);
   if(abandon)assert.ok(!s.bossWarning);
   else{
     assert.equal(s.bossWarning.kind,'moon');
     assert.equal(s.bossWarning.left,1400);
   }
 }
});

test('one hundred heroes see a shared moon ring and independent exposure at both edges',()=>{
 const {m,p,players,tick,hits}=patrol(300);
 p.x+=110;tick(2800);tick(3120);
 const ring=m.view(p,3120).bossWarning;
 const heroes=Array.from({length:100},(_,i)=>{
   const q={...p,id:'hero'+i,x:ring.x+[65,76,168,184][i%4]};
   players.set(q.id,q);
   return q;
 });
 p.x=ring.x;
 for(const [i,q] of heroes.entries()){
   const inside=[1,2].includes(i%4);
   assert.deepEqual(m.view(q,4400).bossWarning,{...ring,left:120,inside});
 }
 tick(4520);tick(4521);
 assert.deepEqual(hits.slice(2),heroes.filter((_,i)=>[1,2].includes(i%4)).map(q=>q.id));
});
