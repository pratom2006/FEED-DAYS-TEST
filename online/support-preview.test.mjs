import test from 'node:test';
import assert from 'node:assert/strict';
import {CONFIG,createWorld} from './server.mjs';
import {fresh} from './progress.mjs';
import {study} from './skills.mjs';
import {feed} from './boss-fixture.mjs';
import {supportTargets} from './public/support-ready.js';

const keys=['bloom','rally','ward','renew','spring','shield','cleanse','mend'];
const card=(s,key)=>s.skills.known.find(k=>k.key===key);

function scene(stats,map='field'){
 const w=createWorld();
 let now=Date.now(),seq=0;
 const send=(p,cmd)=>w.input(p,{seq:++seq,...cmd},now);
 const tick=(ms=CONFIG.tickMs)=>w.tick(now+=ms);
 const team=stats.map((values,i)=>{
   const id='p'+i;
   let info={...fresh(),...values};
   for(const key of keys)info=study(info,key).info;
   return w.join(id,{id,info},map).token;
 });
 const [a]=team;
 let group=null;
 for(const [i,p] of team.entries()){
   if(!i)continue;
   tick(800);
   send(a,{social:{type:'meetInvite',group,peer:'p'+i}});
   send(p,{social:{type:'join',key:w.state(p,now).social.invite.key}});
   group=w.state(a,now).social.party.id;
 }
 const {client,next:read}=feed(w,a,()=>now),party=read().social.party;
 function frame(...slots){
   const params=new URLSearchParams({frame:client.ack,motionDelta:1,herdDelta:1,dropDelta:1});
   for(const slot of slots)params.append('previewSlot',slot);
   const packet=JSON.parse(JSON.stringify(w.state(a,now,null,null,params)));
   return {packet,s:client.read(packet)};
 }
 const preview=(key,s=read())=>supportTargets(s,party,card(s,key));
 const cast=(key,p=a,ally)=>{
   const {bar,practice}=w.state(p,now).skills;
   send(p,{skill:{type:'cast',group,practice,key,slot:bar.indexOf(key),ally}});
 };
 // For sustained spells, a new tag is a committed recipient, even if that
 // player won't need healing at the first pulse. Compare the actual changes.
 function check(key,expected){
   const before=read(),{ids,reason}=preview(key,before);
   assert.deepEqual(ids,expected,key);
   assert.equal(!!reason,!expected.length,key);
   cast(key);
   const after=read();
   const changed=after.partyVitals.filter((v,i)=>{
     const old=before.partyVitals[i];
     if(key==='bloom')return old.hp<v.hp;
     if(key==='cleanse')return old.ailments&&!v.ailments;
     return !old[key]&&v[key];
   });
   assert.deepEqual(changed.map(v=>v.id),ids,key);
   assert.equal(before.progress.mp-after.progress.mp,ids.length?card(before,key).mp:0,key);
 }
 return {team,send,tick,read,frame,preview,cast,check,party,elapse:ms=>now+=ms,
   practice:(p,cleanse=true)=>send(p,{skill:{type:'practice',enabled:true,cleanse,group}}),
   drill:(p,status)=>send(p,{skill:{type:'drill',status,group}})};
}

test('all seven party previews match actual recipients including full bars and off-map members',()=>{
 for(const key of keys.slice(0,-1)){
   const {team:[a,b,c,d],send,practice,drill,check}=scene([{hp:60,mp:30},{hp:70,mp:20},{},{hp:1,mp:1}]);
   send(d,{travel:'town'});
   if(key==='cleanse'){
     for(const p of [a,b,c])practice(p);
     drill(a,'root');drill(b,'stun');drill(b,'poison');
   }
   check(key,key==='spring'?['p1','p2']:['cleanse','bloom'].includes(key)?['p0','p1']:['p0','p1','p2']);
 }
});

test('a wounded caster needs a nearby living ally even for self-only bloom',()=>{
 const {team:[,b],send,tick,check,preview,read}=scene([{hp:90},{}]);
 for(let i=0;i<30;i++){send(b,{x:-1});tick()}
 assert.equal(preview('bloom').reason,'ไกลเกิน');
 assert.deepEqual(preview('bloom').heals??[],[]);
 check('bloom',[]);
 send(b,{x:1});tick();send(b,{});
 check('bloom',['p0']);
 assert.ok(card(read(),'bloom').wait>0);
 assert.deepEqual(preview('bloom').ids,[]);
});

function gains(before,after,stat='hp'){
 return after.partyVitals.map((v,i)=>({id:v.id,[stat]:v[stat]-before.partyVitals[i][stat]})).filter(v=>v[stat]>0);
}

test('Bloom warns only for allies still below 15 percent after the actual cast',()=>{
 const stats={...fresh().stats,VIT:20};
 const {preview,read,cast}=scene([{hp:1,stats},{hp:10,stats},{hp:12,stats},{hp:13,stats},{hp:199,stats}]);
 const before=read(),{heals}=preview('bloom',before);
 assert.deepEqual(heals.map(h=>[h.id,h.warning]),[
   ['p0',undefined],['p1','14%'],['p2',undefined],['p3',undefined],['p4',undefined]
 ]);
 for(const key of ['mend','renew'])assert.ok(preview(key,before).heals.every(v=>!v.warning));
 cast('bloom');
 const after=read();
 assert.deepEqual(after.partyVitals.map(v=>v.hp),[19,28,30,31,200]);
 assert.equal(after.progress.mp,before.progress.mp-10);
 assert.equal(preview('bloom').heals,undefined);
});

test('the Bloom summary counts only warned friends and follows a second healer without changing the hit list',()=>{
 const stats={...fresh().stats,VIT:20};
 const {team:[,b],cast,read,preview}=scene([{hp:1,stats},{hp:10,stats},{hp:12,stats},{hp:8,stats}]);
 const s=read(),held=preview('bloom',s);
 assert.deepEqual(held.ids,['p0','p1','p2','p3']);
 assert.equal(held.bloomSummary,'ยังวิกฤต 2 คน');
 for(const key of ['mend','renew','shield'])assert.equal(preview(key,s).bloomSummary,undefined);
 const far=preview('bloom',{...s,compass:[-1,9,0,10]});
 assert.deepEqual(far.ids,['p0','p2']);assert.equal(far.bloomSummary,undefined);
 cast('mend',b,'p3');
 const latest=preview('bloom');
 assert.deepEqual(latest.ids,held.ids);
 assert.equal(latest.bloomSummary,'ยังวิกฤต 1 คน');
 cast('bloom');
 const after=read();
 assert.deepEqual(after.partyVitals.map(v=>v.hp),[19,28,30,52]);
 assert.equal(preview('bloom').bloomSummary,undefined);
});

test('Bloom compares exact HP before formatting and ignores shields, distant allies and missing data',()=>{
 const {preview,read}=scene([{},{hp:10},{hp:10},{hp:10},{hp:10}]);
 const s=read();
 const change=(hp,maxHP,extra={})=>({...s.partyVitals[1],hp,maxHP,...extra});
 const warning=(v,code=0)=>preview('bloom',{...s,compass:[0,code,0,0,0],
   partyVitals:[s.partyVitals[0],v,...s.partyVitals.slice(2)]}).heals.find(h=>h.id===v.id)?.warning;
 assert.equal(warning(change(131,1000,{shield:[400,9]})),'14%'); // 14.9%
 assert.equal(warning(change(132,1000)),undefined); // 15%
 assert.equal(warning(change(1,2000)),'<1%');
 assert.equal(warning(change(10,200),9),undefined);
 assert.equal(warning(change(10,200),null),undefined);
 assert.equal(warning(change(10,200,{map:'town'})),undefined);
 for(const v of [change(0,200),change(200,200),change(10,undefined)])assert.equal(warning(v),undefined);
});

test('bloom estimates track INT, individual HP caps and another healer changing HP without changing recipients',()=>{
 const {team:[,b],read,cast,preview}=scene([
   {hp:40,stats:{...fresh().stats,INT:7}},{hp:106,stats:{...fresh().stats,VIT:2}},{hp:70},{}
 ]);
 assert.deepEqual(preview('bloom').heals,[
   {id:'p0',hp:25,current:40,maxHP:100},{id:'p1',hp:4,current:106,maxHP:110},{id:'p2',hp:25,current:70,maxHP:100}
 ]);
 cast('mend',b,'p2');
 const before=read(),{heals}=preview('bloom',before);
 assert.deepEqual(heals,[
   {id:'p0',hp:25,current:40,maxHP:100},{id:'p1',hp:4,current:106,maxHP:110},{id:'p2',hp:4,current:96,maxHP:100}
 ]);
 cast('bloom');
 const after=read();
 assert.deepEqual(gains(before,after),heals.map(({id,hp})=>({id,hp})));
 for(const h of heals)assert.equal(h.current+h.hp,after.partyVitals.find(v=>v.id===h.id).hp);
 assert.deepEqual(preview('bloom').heals??[],[]); // Still hurt, but on cooldown.
});

test('mend previews choices without selecting the caster or healing every candidate',()=>{
 const {team:[a],read,practice,cast,preview}=scene([{hp:20},{hp:65},{hp:96},{}]);
 practice(a);
 const before=read(),{ids,heals}=preview('mend',before);
 assert.deepEqual(ids,[]);
 assert.deepEqual(heals,[{id:'p1',hp:26},{id:'p2',hp:4}]);
 cast('mend',a,'p2');
 assert.deepEqual(gains(before,read()),[heals[1]]);
});

test('renew estimates total all pulses, including a partial final heal, and omit zero gains on full recipients',()=>{
 const {read,cast,preview,tick}=scene([{hp:40,stats:{...fresh().stats,INT:7}},{hp:77},{}]);
 const before=read(),{ids,heals}=preview('renew',before);
 assert.deepEqual(ids,['p0','p1','p2']);
 assert.deepEqual(heals,[{id:'p0',hp:30},{id:'p1',hp:23}]);
 cast('renew');
 assert.deepEqual(gains(before,read()),[]);
 for(let i=0;i<5;i++)tick(2000);
 assert.deepEqual(gains(before,read()),heals);
});

test('estimates exclude active renew tags, blocked casts and non-healing skills',()=>{
 const low=scene([{mp:5},{hp:40}]);
 for(const key of ['mend','bloom','renew'])assert.deepEqual(low.preview(key).heals??[],[]);
 const {team:[a,b,c],send,cast,preview,read,practice,drill}=scene([{hp:50},{hp:40},{hp:87}]);
 send(c,{travel:'town'});
 cast('renew',b);
 send(c,{travel:'field'});
 assert.deepEqual(preview('renew').heals,[{id:'p2',hp:13}]);
 for(const key of ['shield','ward','rally','spring','cleanse'])assert.deepEqual(preview(key).heals??[],[]);
 practice(a);drill(a,'silence');
 const blocked=read();
 assert.ok(blocked.progress.ailments.silence);
 for(const key of ['mend','bloom','renew'])assert.deepEqual(preview(key,blocked).heals??[],[]);
});

test('flow previews only selectable allies, caps at each MP limit and restores only the chosen ally',()=>{
 const {team:[a],read,practice,cast,preview}=scene([
   {mp:30},{mp:14},{mp:43,stats:{...fresh().stats,INT:2}},{hp:10}
 ]);
 practice(a,false);
 const before=read(),{ids,mana}=preview('flow',before);
 assert.equal(before.skills.bar[4],'flow');
 assert.deepEqual(ids,[]);
 assert.deepEqual(mana,[{id:'p1',mp:10},{id:'p2',mp:3}]);
 cast('flow',a,'p2');
 const after=read();
 assert.deepEqual(gains(before,after,'mp'),[mana[1]]);
 assert.equal(after.progress.mp,20);
 assert.deepEqual(preview('flow',after).mana??[],[]); // On cooldown, p1 still needs MP.
});

test('spring re-estimates after a transfer and matches five pulses, with no zero label for a full ally',()=>{
 const {team:[,b],read,practice,cast,preview,tick}=scene([{mp:20},{mp:18},{mp:21},{}]);
 practice(b,false);
 assert.deepEqual(preview('spring').mana,[{id:'p1',mp:10},{id:'p2',mp:10}]);
 cast('flow',b,'p2');
 const before=read(),{ids,mana}=preview('spring',before);
 assert.deepEqual(ids,['p1','p2','p3']);
 assert.deepEqual(mana,[{id:'p1',mp:10},{id:'p2',mp:9}]);
 cast('spring');
 const started=read();
 assert.deepEqual(started.partyVitals.filter(v=>v.spring).map(v=>v.id),ids);
 assert.deepEqual(gains(before,started,'mp'),[]);
 for(let i=0;i<5;i++)tick(2000);
 const after=read();
 assert.deepEqual(gains(before,after,'mp'),mana);
 assert.equal(after.progress.mp,8);
});

test('MP estimates disappear when allies leave range or casting is blocked',()=>{
 const {team:[a,b],practice,drill,preview,send,tick,read}=scene([{},{mp:0}]);
 practice(a,false);
 for(const key of ['flow','spring'])assert.deepEqual(preview(key).mana,[{id:'p1',mp:10}]);
 for(let i=0;i<30;i++){send(b,{x:-1});tick()}
 for(const key of ['flow','spring'])assert.deepEqual(preview(key).mana??[],[]);
 send(b,{x:1});tick();send(b,{});
 drill(a,'silence');
 assert.ok(read().progress.ailments.silence);
 const low=scene([{mp:9},{mp:0}]);
 low.practice(low.team[0],false);
 for(const key of ['flow','spring']){
   assert.deepEqual(preview(key).mana??[],[]);
   assert.deepEqual(low.preview(key).mana??[],[]);
 }
});

test('shield preview distinguishes remaining protection from a leveled cast and never refreshes old pools',()=>{
 const veteran=study(fresh(),'shield').info;
 veteran.book.known.shield.level=7;
 const {team:[,b,c],practice,drill,send,tick,preview,cast,read}=scene([veteran,{},{}]);
 send(c,{travel:'town'});
 practice(b);cast('shield',b);drill(b,'poison');tick(2000);
 const current=[{id:'p0',remaining:18},{id:'p1',remaining:15}];
 assert.deepEqual(preview('shield'),{ids:[],reason:'มีโล่แล้ว',shields:current});
 cast('shield');
 assert.equal(read().progress.mp,40);
 send(c,{travel:'field'});
 const before=read(),{ids,shields}=preview('shield',before);
 assert.deepEqual(ids,['p2']);
 assert.deepEqual(shields,[{id:'p2',shield:20},...current]);
 cast('shield');
 const after=read();
 assert.deepEqual(after.partyVitals.map(v=>v.shield),[[18,10],[15,10],[shields[0].shield,12]]);
 assert.equal(before.progress.mp-after.progress.mp,10);
 assert.equal(preview('shield',after).shields,undefined); // Caster cooldown.
});

test('slot eight changes from protected to eligible at expiry, including the caster',()=>{
 const {team:[a,b],read,practice,cast,preview,tick}=scene([{mp:10},{}]);
 practice(a);cast('shield',b);tick(11999);
 assert.equal(read().skills.bar[7],'shield');
 assert.deepEqual(preview('shield').shields,[{id:'p0',remaining:18},{id:'p1',remaining:18}]);
 tick(1);
 const {ids,shields}=preview('shield');
 assert.deepEqual(ids,['p0','p1']);
 assert.deepEqual(shields,[{id:'p0',shield:18},{id:'p1',shield:18}]);
 cast('shield');
 const after=read();
 assert.equal(after.progress.mp,0);
 assert.deepEqual(after.partyVitals.map(v=>({id:v.id,shield:v.shield[0]})),shields);
});

test('shield estimates omit distant allies and disappear when the caster cannot cast',()=>{
 const {team:[a,b,c],practice,cast,send,tick,drill,preview}=scene([{}, {}, {}]);
 practice(a);send(c,{travel:'town'});cast('shield',b);send(c,{travel:'field'});
 for(let i=0;i<45;i++){send(c,{x:-1});tick()}
 assert.deepEqual(preview('shield'),{ids:[],reason:'ไกลเกิน',
   shields:[{id:'p0',remaining:18},{id:'p1',remaining:18}]});
 for(let i=0;i<45;i++){send(c,{x:1});send(b,{x:-1});tick()}
 assert.deepEqual(preview('shield').shields,[{id:'p2',shield:18},{id:'p0',remaining:18}]);
 drill(a,'silence');
 assert.equal(preview('shield').shields,undefined);
 assert.equal(scene([{mp:9},{}]).preview('shield').shields,undefined);
});

test('practice slots three and four count down independently and become eligible exactly at expiry',()=>{
 const {team:[a,b],read,practice,cast,preview,tick}=scene([{},{}]);
 practice(a);
 assert.deepEqual(read().skills.bar.slice(2,4),['rally','ward']);
 const pair=(amount,seconds,active)=>['p0','p1'].map(id=>({id,amount,seconds,active}));
 cast('rally',b);tick(4000);
 assert.deepEqual(preview('rally').buffs,pair(5,11,true));
 assert.deepEqual(preview('ward').buffs,pair(4,15,false));
 cast('ward',b);tick(10999);
 assert.deepEqual(preview('rally').buffs,pair(5,1,true));
 assert.deepEqual(preview('ward').buffs,pair(4,5,true));
 tick(1);
 assert.deepEqual(preview('rally').buffs,pair(5,15,false));
 assert.deepEqual(preview('ward').buffs,pair(4,4,true));
 tick(4000);
 assert.deepEqual(preview('ward').buffs,pair(4,15,false));
});

test('leveled party buffs match new recipients without stacking or refreshing an active ally',()=>{
 for(const [key,base] of [['rally',5],['ward',4]]){
   const veteran=study(fresh(),key).info;
   veteran.book.known[key].level=7;
   const {team:[,b,c],send,cast,read,preview,tick}=scene([veteran,{},{}]);
   send(c,{travel:'town'});cast(key,b);tick(3000);
   const current=['p0','p1'].map(id=>({id,amount:base,seconds:12,active:true}));
   assert.deepEqual(preview(key),{ids:[],reason:'มีบัฟแล้ว',buffs:current});
   cast(key);
   assert.equal(read().progress.mp,40);
   send(c,{travel:'field'});
   const {ids,buffs}=preview(key);
   assert.deepEqual(ids,['p2']);
   assert.deepEqual(buffs,[{id:'p2',amount:base+2,seconds:15,active:false},...current]);
   cast(key);
   const after=read();
   assert.deepEqual(after.partyVitals.map(v=>v[key]),[[base,12],[base,12],[buffs[0].amount,buffs[0].seconds]]);
   assert.equal(after.progress.mp,32);
   assert.equal(preview(key,after).buffs,undefined);
 }
});

test('attack and defense previews require a nearby ally and a ready caster',()=>{
 const {team:[a,b],practice,cast,drill,preview,send,tick}=scene([{},{}]);
 practice(a);cast('rally',b);
 for(let i=0;i<30;i++){send(b,{x:-1});tick()}
 for(const key of ['rally','ward'])assert.deepEqual(preview(key),{ids:[],reason:'ไกลเกิน'});
 send(b,{x:1});tick();send(b,{});
 drill(a,'silence');
 const low=scene([{mp:7},{}]);
 for(const key of ['rally','ward']){
   assert.deepEqual(preview(key),{ids:[],reason:'ใบ้'});
   assert.deepEqual(low.preview(key),{ids:[],reason:'ขาด 1 MP'});
 }
});

test('slot five sorts each cleanse by priority, drops expired effects and matches the committed counts',()=>{
 const {team:[a,b],read,practice,drill,tick,cast,preview}=scene([{},{},{}]);
 practice(a);practice(b);
 drill(a,'slow');drill(a,'root');
 for(const key of ['poison','slow','silence','root','stun'])drill(b,key);
 const before=read(),own={id:'p0',statuses:['root','slow']};
 assert.equal(before.skills.bar[4],'cleanse');
 assert.deepEqual(preview('cleanse',before).cleanses,[own,
   {id:'p1',statuses:['stun','root','silence','slow','poison']}]);
 tick(2000);
 const {ids,cleanses}=preview('cleanse');
 assert.deepEqual(ids,['p0','p1']);
 assert.deepEqual(cleanses,[own,{id:'p1',statuses:['root','silence','slow','poison']}]);
 cast('cleanse');
 const after=read();
 assert.equal(after.progress.mp,32);
 assert.ok(after.partyVitals.every(v=>!v.ailments));
 assert.deepEqual(after.fx.filter(f=>f[5]==='cleanse').map(f=>[f[8]??after.self,f[4]]),
   cleanses.map(v=>[v.id,v.statuses.length]));
 drill(b,'poison');
 assert.equal(preview('cleanse').cleanses,undefined); // On cooldown.
});

test('a different condition on the same ally replaces the old one, while distant effects survive the cast',()=>{
 const {team:[,b,c],read,practice,drill,tick,send,preview,check}=scene([{}, {}, {}]);
 practice(b);practice(c);
 drill(b,'poison');drill(c,'stun');
 for(let i=0;i<30;i++){send(b,{x:-1});tick()}
 assert.deepEqual(preview('cleanse').cleanses,[{id:'p2',statuses:['stun']}]);
 tick(2000);drill(c,'root');
 assert.deepEqual(preview('cleanse').cleanses,[{id:'p2',statuses:['root']}]);
 check('cleanse',['p2']);
 assert.ok(read().partyVitals[1].ailments.poison>0);
});

test('cleanse ignores unknown and expired conditions and never advertises an unavailable cast',()=>{
 const {team:[a,b],read,practice,drill,preview,check,tick}=scene([{},{}]);
 practice(a);practice(b);
 const s=read(),[me,ally]=s.partyVitals;
 const withAlly=v=>preview('cleanse',{...s,partyVitals:[me,{...ally,...v}]});
 const invalid={unknown:4,root:0,stun:-1,slow:1.5,poison:'2'};
 assert.deepEqual(withAlly({ailments:invalid}),{ids:[],reason:'ไม่มีสถานะ'});
 assert.deepEqual(withAlly({ailments:{...invalid,silence:2}}).cleanses,[{id:'p1',statuses:['silence']}]);
 for(const v of [{hp:0},{map:'town'}])assert.equal(withAlly({...v,ailments:{root:4}}).cleanses,undefined);
 check('cleanse',[]);
 drill(b,'poison');
 for(const status of ['stun','silence']){
   drill(a,status);
   assert.equal(preview('cleanse').cleanses,undefined);
   check('cleanse',[]);
   tick(2000);
 }
 const low=scene([{mp:7},{}]);
 low.practice(low.team[1]);low.drill(low.team[1],'root');
 assert.deepEqual(low.preview('cleanse'),{ids:[],reason:'ขาด 1 MP'});
 low.check('cleanse',[]);
});

test('cleanse directions use exact range before movement rounding and never add distant allies to a cast',()=>{
 const {team:[a,b,c],practice,drill,send,tick,frame,preview,cast,read}=scene([{},{},{}]);
 for(const p of [a,b,c])practice(p);
 drill(b,'poison');drill(c,'poison');
 const step=x=>{send(b,{x});send(c,{x:1});tick()};
 for(let i=0;i<29;i++)step(-1);
 step(-1/3); // West teammate exactly 250 away, east teammate 254.5 away.
 const edge=frame(4).s;
 assert.deepEqual(edge.cleanseGaps,[4,0,0,5]);
 assert.deepEqual(preview('cleanse',edge),{ids:['p1'],reason:'',
   cleanses:[{id:'p1',statuses:['poison']}],outside:[{id:'p2',code:9,gap:5}]});
 step(-.002); // Still looks exactly 250 away on the movement wire.
 const far=frame(4).s;
 assert.equal(far.players.find(p=>p.id==='p1').x,edge.players.find(p=>p.id==='p1').x);
 assert.deepEqual(preview('cleanse',far),{ids:[],reason:'ไกลเกิน',
   outside:[{id:'p1',code:13,gap:1},{id:'p2',code:9,gap:12}]});
 cast('cleanse');assert.equal(read().progress.mp,40);
 step(1);
 const near=frame(4).s;
 assert.deepEqual(preview('cleanse',near).ids,['p1']);
 cast('cleanse');
 const after=frame(4).s;
 assert.equal(after.progress.mp,32);
 assert.equal(after.partyVitals[1].ailments,undefined);
 assert.ok(after.partyVitals[2].ailments.poison>0);
 assert.equal(after.cleanseGaps,null); // Cooldown, even though p2 still needs help.
});

test('cleanse gaps send only on request and change, then clear on release or expiry',()=>{
 const {team:[a,b,c],practice,drill,send,tick,frame,preview}=scene([{},{},{}]);
 practice(a);practice(b);drill(b,'poison');
 for(let i=0;i<30;i++){send(b,{x:-1});send(c,{x:1});tick()}
 send(b,{});send(c,{});
 for(const slots of [[],[0],[5],[8],['04'],['4.0'],[4,4]]){
   assert.doesNotMatch(JSON.stringify(frame(...slots).packet),/cleanseGaps/);
 }
 const first=frame(4);
 assert.deepEqual(first.packet.set.cleanseGaps,[4,0,5,0]); // p2 is far but healthy.
 const still=frame(4);
 assert.ok(still.packet.base>0);
 assert.doesNotMatch(JSON.stringify(still.packet),/cleanseGaps/);
 assert.deepEqual(still.s.cleanseGaps,first.s.cleanseGaps);
 assert.equal(frame().packet.set.cleanseGaps,null);
 assert.equal(frame().packet.set.cleanseGaps,undefined);
 assert.deepEqual(frame(4).packet.set.cleanseGaps,[4,0,5,0]);
 tick(4500);
 const expired=frame(4);
 assert.equal(expired.packet.set.cleanseGaps,null);
 assert.equal(preview('cleanse',expired.s).outside,undefined);
});

test('unavailable or stale cleanse data cannot produce a direction hint',()=>{
 for(const mp of [7,40]){
   const {team:[a,b],practice,drill,send,tick,frame,preview,party}=scene([{mp},{},{}]);
   practice(a);practice(b);drill(b,'poison');
   for(let i=0;i<30;i++){send(b,{x:-1});tick()}
   const {s}=frame(4);
   if(mp<8){assert.equal(s.cleanseGaps,undefined);continue}
   assert.deepEqual(s.cleanseGaps,[4,0,5,0]);
   assert.equal(supportTargets(s,party,card(s,'cleanse'),false).outside,undefined);
   for(const cleanseGaps of [null,[3,0,5,0],[4,0,5],[4,0,-1,0],[4,0,1.5,0],[4,0,'5',0]]){
     assert.equal(preview('cleanse',{...s,cleanseGaps}).outside,undefined);
   }
   for(const patch of [{map:'town'},{hp:0},{ailments:undefined}]){
     const partyVitals=s.partyVitals.map(v=>v.id==='p1'?{...v,...patch}:v);
     assert.equal(preview('cleanse',{...s,partyVitals}).outside,undefined);
   }
   assert.equal(preview('cleanse',{...s,compass:[-1,-1,0]}).outside,undefined);
   practice(a,false); // Slot five now sends mana.
   assert.equal(frame(4).packet.set.cleanseGaps,null);
   practice(a);
   assert.deepEqual(frame(4).s.cleanseGaps,s.cleanseGaps);
   drill(a,'silence');
   assert.equal(frame(4).packet.set.cleanseGaps,null);
 }
});

test('heal hints rank exact HP ratios before rounding and never add distant friends to a cast',()=>{
 for(const [key,slot] of [['mend',0],['bloom',1],['renew',5]]){
   const {team:[a,b,c],practice,send,tick,frame,preview,cast}=scene([
     {},{hp:31},{hp:34,stats:{...fresh().stats,VIT:2}},{hp:84}
   ]);
   practice(a);
   for(let i=0;i<30;i++){send(b,{x:-1});send(c,{x:1});tick()}
   const {s}=frame(slot),guide=preview(key,s);
   assert.deepEqual(s.healGaps,[slot,0,5,5,0]);
   // 34/110 is lower than 31/100 even though both display as 31%.
   assert.deepEqual(guide.outside,[{id:'p2',code:9,gap:5,percent:31},{id:'p1',code:13,gap:5,percent:31}]);
   assert.deepEqual(guide.heals,key==='bloom'?[{id:'p3',hp:16,current:84,maxHP:100}]:[{id:'p3',hp:16}]);
   assert.deepEqual(guide.ids,key==='mend'?[]:key==='renew'?['p0','p3']:['p3']);
   cast(key,a,key==='mend'?'p3':undefined);
   if(key==='renew')tick(2000);
   const after=frame(slot).s;
   assert.deepEqual(gains(s,after),[{id:'p3',hp:key==='renew'?5:16}]);
   assert.equal(after.healGaps,null); // Cooldown.
 }
});

test('only HP strictly below one third generates a requested heal delta, which clears on entry or release',()=>{
 const {team:[a,b,c],practice,send,tick,frame,preview}=scene([
   {mp:10},{hp:35,stats:{...fresh().stats,VIT:1}},{hp:1,stats:{...fresh().stats,VIT:40}}
 ]);
 practice(a);
 for(let i=0;i<30;i++){send(b,{x:-1});send(c,{x:1});tick()}
 // Idle, cleanse, insufficient MP for renew, MP regen, and invalid slot queries.
 for(const slots of [[],[4],[5],[6],[1,1],['01']])assert.doesNotMatch(JSON.stringify(frame(...slots).packet),/healGaps/);
 const {packet,s}=frame(1);
 assert.deepEqual(packet.set.healGaps,[1,0,0,5]);
 assert.deepEqual(preview('bloom',s),{ids:[],reason:'ไกลเกิน',outside:[{id:'p2',code:9,gap:5,percent:1}]});
 assert.doesNotMatch(JSON.stringify(frame(1).packet),/healGaps/);
 assert.equal(frame().packet.set.healGaps,null);
 assert.deepEqual(frame(0).packet.set.healGaps,[0,0,0,5]);
 send(c,{x:-1});tick();
 const near=frame(0);
 assert.equal(near.packet.set.healGaps,null);
 assert.equal(preview('mend',near.s).outside,undefined);
 assert.deepEqual(preview('mend',near.s).heals,[{id:'p2',hp:26}]);
});

test('active renew suppresses only repeat renew hints and stale heal hints never survive a blocked cast',()=>{
 const {team:[a,b,c],practice,send,tick,cast,frame,preview,party,drill}=scene([{},{hp:15},{},{}]);
 practice(a,false);
 for(let i=0;i<45;i++){send(b,{x:-1});send(c,{x:-1});tick()}
 cast('renew',b);
 const active=frame(5).s;
 assert.ok(active.partyVitals[1].renew);
 assert.equal(active.healGaps,undefined);
 assert.equal(frame(4).s.healGaps,undefined); // MP transfer.
 const {s}=frame(0);
 assert.deepEqual(preview('mend',s).outside,[{id:'p1',code:13,gap:106,percent:15}]);
 assert.equal(supportTargets(s,party,card(s,'mend'),false).outside,undefined);
 for(const healGaps of [null,[1,0,106,0,0],[0,0,106],[0,0,-1,0,0],[0,0,1.5,0,0],[0,0,'106',0,0]]){
   assert.equal(preview('mend',{...s,healGaps}).outside,undefined);
 }
 assert.equal(preview('mend',{...s,progress:{...s.progress,mp:5}}).outside,undefined);
 drill(a,'silence');
 assert.equal(frame(0).packet.set.healGaps,null);
});

test('an existing shield or stat boost never hides newly eligible recipients',()=>{
 for(const key of ['shield','rally','ward']){
   const {team:[,b,c],send,tick,check,cast}=scene([{}, {}, {}],'meadow');
   send(c,{travel:'town'});
   cast(key,b);
   check(key,[]);
   send(c,{travel:'meadow'});tick();
   check(key,['p2']);
 }
});

test('only a deficit among new periodic recipients enables the party cast',()=>{
 for(const key of ['renew','spring']){
   const {team:[a,b],preview,cast,check,tick,elapse,read,send}=scene([{},{},{hp:20,mp:5}]);
   // Keep p2 in range of both casters but p1's newly spent MP out of p0's reach.
   for(let i=0;i<30;i++){send(a,{x:1});tick()}
   send(a,{});
   cast(key,b);
   check(key,[]);
   tick(9950);
   elapse(50);
   const due=read();
   assert.equal(due.partyVitals[2][key][1],0);
   assert.deepEqual(preview(key,due).ids,[]);
   if(key==='spring')assert.deepEqual(preview(key,due).mana??[],[]);
   check(key,[]);
   tick(0);
   check(key,key==='renew'?['p0','p2']:['p2']);
 }
 const {check}=scene([{mp:20},{}]);
 for(const key of ['renew','spring','bloom','cleanse'])check(key,[]);
});

test('caster lock, mana, active tags, missing directions and stale rosters never invent recipients',()=>{
 const {team:[a],read,preview,party,drill,practice,check}=scene([{},{}]);
 practice(a);
 const s=read(),shield=card(s,'shield');
 for(const key of ['flow','mend'])assert.deepEqual(preview(key,s).ids,[]);
 assert.deepEqual(supportTargets(s,{...party,members:party.members.toReversed()},shield).ids,['p0','p1']);
 assert.deepEqual(supportTargets(s,{...party,members:[{id:'p0'},{id:'guest'}]},shield).ids,[]);
 assert.deepEqual(supportTargets(s,null,shield).ids,[]);
 for(const compass of [null,[-1,-1],[-1,9]])assert.deepEqual(preview('shield',{...s,compass}).ids,[]);
 const [me,ally]=s.partyVitals;
 for(const partyVitals of [[me,me],[me,{...ally,hp:0}],[me,{...ally,id:'guest'}]]){
   assert.deepEqual(preview('shield',{...s,partyVitals}).ids,[]);
 }
 assert.deepEqual(preview('shield',{...s,partyVitals:[me,{...ally,shield:[1,2]}]}).ids,['p0']);
 drill(a,'silence');
 check('shield',[]);
 drill(a,'stun');
 check('cleanse',[]);
 scene([{mp:1},{}]).check('ward',[]);
});
