// Optional, local-only test. Install Playwright and its Chromium browser.
// CHROMIUM_BIN=/path/to/chromium node tablet-soak.mjs [seconds=300] [fps=30] [--front]
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {setTimeout as sleep} from 'node:timers/promises';
import {createServer,CONFIG} from './server.mjs';
import {study} from './skills.mjs';
import {receiver} from './public/wire.js';
import {api,round} from './load-local.mjs';
import {meadowMap} from './meadow.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const seconds=Number(process.argv[2]??300),rate=Number(process.argv[3]??30);
assert(Number.isInteger(seconds)&&seconds>=20&&seconds<=1800);
assert([30,45,60].includes(rate));
const front=process.argv.includes('--front');
const viewport={width:1024,height:768},bossDelay=1200;

// Give the healer and two supports enough mana for the requested duration.
// Only boss downtime changes in this isolated process. The server still runs
// combat, rewards and skill cooldowns on its normal real-time clock.
// Reserve enough HP for repeated hits without revival or a scene change.
const reserve=Math.ceil(seconds/2),vitality=seconds*2;
const squad=[
 ['ฟ้า',front?953:835,front?391:385,20,vitality],['นัท',960,391,0,vitality],['ดาว',946,395,0,vitality],
 ['ใบชา',784,304,reserve,vitality],['เมฆ',808,450,reserve,vitality]
];
const skills=['mend','bloom','rally','ward','flow','renew','spring','shield'];
function prepare(world,db){
 const members=squad.map(([name,x,y,INT,VIT],slot)=>{
   assert(db.create('localparty',{slot,name,gender:'หญิง'}));
   const hero=db.load('localparty',slot);
   hero.info.level=1+Math.ceil((INT+VIT+4)/10);
   Object.assign(hero.info.stats,{VIT,INT});
   hero.info.hp=100+5*VIT;hero.info.mp=40+3*INT;
   if(slot===1||slot===2)hero.info.stats.STR=4;
   for(const key of skills)hero.info=study(hero.info,key).info;
   db.save(hero);
   return {...world.join(name,hero,'meadow'),name,seq:0,x,y};
 });
 const [lead,...others]=members;
 // Pre-walk the party synchronously. Only setup advances the clock by hand.
 const steps=140;
 let now=Date.now()-steps*CONFIG.tickMs-others.length*900;
 const send=(p,cmd)=>world.input(p.token,{...cmd,seq:++p.seq},now);
 const state=p=>world.state(p.token,now);
 for(const p of others){
   now+=900;
   send(lead,{social:{type:'meetInvite',group:state(lead).social.party?.id??null,peer:p.id}});
   send(p,{social:{type:'join',key:state(p).social.invite.key}});
 }
 for(let n=0;n<steps;n++){
   if(n%5===0)for(const p of members)send(p,{destination:{map:'meadow',x:p.x,y:p.y,id:1}});
   world.tick(now+=CONFIG.tickMs);
 }
 const start=state(lead),group=start.social.party.id;
 assert.equal(start.partyVitals.length,5);
 assert.equal(start.bossState[2],600);
 const boss=start.herd.find(row=>row[1]===3)[0];
 for(const p of members){
   const q=start.players.find(a=>a.id===p.id);
   assert(Math.hypot(q.x-p.x,q.y-p.y)<5,p.name+" "+q.x+","+q.y);
 }
 send(lead,{target:boss});
 send(lead,{hunt:{type:'mark',group,target:boss}});
 return {lead,others,group,boss};
}

// Peers use the same HTTP delta feed as the tablet. Two attack, one feeds
// mana to the healer and one periodically shields the party.
async function peer(port,p,index,{boss,group,lead}){
 const stream=receiver();
 let bag=-1,social=-1,market=-1,count=0,skill;
 await sleep(index*25);
 while(!p.stop){
   const at=performance.now(),cmd={token:p.token,seq:++p.seq};
   if(index<2)Object.assign(cmd,{target:boss,attack:true});
   if(skill)cmd.skill=skill;
   const path='sync?frame='+stream.ack+'&bag='+bag+'&market='+market+'&social='+social+
     '&dropDelta=1&motionDelta=1&herdDelta=1';
   const {data}=await api(port,path,p.token,cmd);
   const s=stream.read(data);
   assert.equal(s.partyVitals.length,5);
   assert(s.partyVitals.every(v=>v.map==='meadow'),'party member returned to town');
   bag=s.bagVersion;social=s.social?.rev??social;market=s.market?.revision??market;
   count++;
   if(index>=2){
     skill=null;
     const slot=index===2?4:7,key=skills[slot],card=s.skills.known.find(k=>k.key===key);
     const healer=s.partyVitals.find(v=>v.id===lead.id);
     if(!card.wait&&s.progress.mp>=card.mp&&(index===2?healer.mp+10<=healer.maxMP:s.bossState[2]>0))
       skill={type:'cast',key,slot,group,...(index===2?{ally:lead.id}:{})};
   }
   await sleep(Math.max(0,100-(performance.now()-at)));
 }
 return count;
}

// This probe observes draw starts, not actual display presentation. Keep
// only one minute on the page, including the gap across minute boundaries.
const probe=`
let current,started,previous,bossHP,lastWarning,waiting=false;
const realDraw=draw,realSync=sync;
function resetWindow(){
 started=performance.now();
 current={gaps:[],draws:[],syncs:[],syncErrors:0,warnings:0,damage:0,kills:0,
   bossDrops:0,bloomFrames:0,blooms:0,failures:0,partyLosses:0};
}
draw=function(...a){
 const t=performance.now();
 realDraw(...a);
 if(!current)return;
 current.draws.push(performance.now()-t);
 if(previous!==undefined)current.gaps.push(t-previous);
 previous=t;
 if(failures)current.failures++;
 if(snapshot.partyVitals?.length!==5||snapshot.partyVitals.some(v=>v.map!=='meadow'))current.partyLosses++;
 const hp=snapshot.bossState[2],warning=snapshot.bossWarning?.id;
 if(hp<bossHP){
   current.damage+=bossHP-hp;
   current.bossDrops++;
   if(!hp)current.kills++;
 }
 bossHP=hp;
 if(warning&&warning!==lastWarning){lastWarning=warning;current.warnings++}
 if(areaGuide?.key==='bloom')current.bloomFrames++;
 const cooldown=snapshot.skills.known.find(k=>k.key==='bloom').wait>0;
 if(cooldown&&!waiting)current.blooms++;
 waiting=cooldown;
};
sync=async function(...args){
 const t=performance.now();
 try{return await realSync(...args)}
 catch(e){if(current)current.syncErrors++;throw e}
 finally{if(current&&t>=started)current.syncs.push(performance.now()-t)}
};
window.enter=({name,token,seq:n})=>{beginPlaying({name,gender:'หญิง'},token);seq=n+2};
window.ready=()=>snapshot?.partyVitals?.length===5;
window.beginSample=()=>{bossHP=snapshot.bossState[2];resetWindow()};
window.takeSample=()=>{
 const r={...current,elapsed:performance.now()-started,bossHP,mp:snapshot.progress.mp,
   liveElements:document.getElementsByTagName('*').length,nameTiles:nameTiles.size,fps,effectsMode};
 resetWindow();
 return r;
};
`;

// In the separate front-line trial the healer stands in the stomp. Record
// observed control effects, outgoing casts and confirmed cooldowns for each
// touch. No input retries or suppression of the boss's combat effects.
const frontProbe=`
const touches=[];
window.startTouch=()=>touches.push({block:castBlockKey(snapshot),preview:false,sent:0,cooldown:false});
const watchDraw=draw,watchSync=sync;
draw=function(...args){
 watchDraw(...args);
 const log=touches.at(-1);
 if(!log||log.cooldown||log.ended&&!log.sent)return;
 if(areaGuide?.key==='bloom')log.preview=true;
 if(!log.ended)log.block||=castBlockKey(snapshot);
 if(log.sent&&snapshot.skills.known.find(k=>k.key==='bloom').wait>0)log.cooldown=true;
};
sync=async function(query,cmd,...args){
 const log=cmd.skill?.key==='bloom'?touches.at(-1):null;
 if(log)log.sent++;
 const result=await watchSync(query,cmd,...args);
 if(log)log.reply=result.set?.notice;
 return result;
};
window.endTouch=()=>{
 const log=touches.at(-1);
 log.block||=castBlockKey(snapshot);
 log.ended=true;
};
window.touchLog=()=>touches;
`;

function metrics(samples){
 const sum=k=>samples.reduce((n,s)=>n+s[k],0);
 const elapsed=sum('elapsed'),draws=samples.flatMap(s=>s.draws),gaps=samples.flatMap(s=>s.gaps);
 function stats(values){
   assert(values.length);
   const sorted=values.slice().sort((a,b)=>a-b);
   const pct=p=>round(sorted[Math.ceil(sorted.length*p)-1]);
   return {p50:pct(.5),p95:pct(.95),p99:pct(.99),max:pct(1)};
 }
 const syncs=samples.flatMap(s=>s.syncs);
 return {elapsedMs:round(elapsed),draws:draws.length,drawsPerSecond:round(draws.length*1000/elapsed),
   drawGapMs:stats(gaps),gapsOver50ms:gaps.filter(n=>n>50).length,gapsOver80ms:gaps.filter(n=>n>80).length,
   gapsOver100ms:gaps.filter(n=>n>100).length,drawJsMs:stats(draws),syncs:syncs.length,syncMs:stats(syncs),
   syncErrors:sum('syncErrors'),failureFrames:sum('failures'),partyLossFrames:sum('partyLosses'),
   warnings:sum('warnings'),bossDamage:sum('damage'),bossHPDecreases:sum('bossDrops'),kills:sum('kills'),
   bloomPreviewFrames:sum('bloomFrames'),blooms:sum('blooms')};
}

const browser=await chromium.launch({executablePath:process.env.CHROMIUM_BIN,headless:true});
const originalDelay=meadowMap.species[3].delay;
meadowMap.species[3].delay=bossDelay;
let world,db,tick;
const server=createServer(':memory:',(w,d)=>{world=w;db=d;tick=w.tick;w.tick=()=>{}});
let peers=[],jobs=[];
try{
 const page=await browser.newPage({viewport,isMobile:true,hasTouch:true});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.setDefaultTimeout(5000);
 await new Promise(done=>server.listen(0,'127.0.0.1',done));
 const port=server.address().port;
 await db.auth({login:'localparty',password:'test-party-485'},true);
 await page.addInitScript(f=>localStorage.setItem('feed-days.fps',String(f)),rate);
 await page.route('**/game.js?*',async route=>{
   const response=await route.fetch();
   await route.fulfill({response,body:(await response.text())+probe+(front?frontProbe:'')});
 },{times:1});
 await page.goto('http://127.0.0.1:'+port);
 await page.evaluate(()=>document.fonts.ready);
 const cdp=await page.context().newCDPSession(page);
 const heap=async()=>round((await cdp.send('Runtime.getHeapUsage')).usedSize/2**20);
 world.tick=tick;
 const team=prepare(world,db);
 peers=team.others;
 jobs=peers.map((p,i)=>peer(port,p,i,team).catch(e=>{errors.push(e.message);return 0}));
 await page.evaluate(p=>window.enter(p),team.lead);
 await page.waitForFunction(()=>window.ready());
 await sleep(350);
 const box=await page.locator('#hotbar [data-skill="bloom"]').boundingBox();
 const point={x:box.x+box.width/2,y:box.y+box.height/2};
 const initialHeapMiB=await heap(),samples=[];
 await page.evaluate(()=>window.beginSample());
 const start=performance.now(),duration=seconds*1000;
 let tap=2500,held=false;
 for(let end=Math.min(60000,duration);;end=Math.min(end+60000,duration)){
   while(tap<end){
     await sleep(Math.max(0,start+tap-performance.now()));
     assert.deepEqual(errors,[]);
     if(front&&!held)await page.evaluate(()=>window.startTouch());
     await cdp.send('Input.dispatchTouchEvent',{type:held?'touchEnd':'touchStart',touchPoints:held?[]:[point]});
     if(front&&held)await page.evaluate(()=>window.endTouch());
     held=!held;
     tap+=held?1300:8700;
   }
   await sleep(Math.max(0,start+end-performance.now()));
   const s=await page.evaluate(()=>window.takeSample());
   s.heapMiB=await heap();
   console.error('sample',end/1000,'s',s.draws.length,'draws',s.kills,'kills',s.blooms,'blooms',s.heapMiB,'MiB');
   samples.push(s);
   assert.equal(s.fps,rate);
   if(end===duration)break;
 }
 for(const p of peers)p.stop=true;
 const peerSyncs=await Promise.all(jobs);
 const intervals=samples.map(s=>({...metrics([s]),heapMiB:s.heapMiB,liveElements:s.liveElements,
   nameTiles:s.nameTiles,bossHP:s.bossHP,healerMP:s.mp}));
 const total=metrics(samples);
 const touches=front?await page.evaluate(()=>window.touchLog()):undefined;
 console.log(JSON.stringify({node:process.version,chromium:browser.version(),viewport,seconds,targetFps:rate,
   effects:samples[0].effectsMode,bossDelayMs:bossDelay,initialHeapMiB,peerSyncs,errors,total,intervals,touches},null,2));
 assert.deepEqual(errors,[]);
 assert.equal(total.syncErrors+total.failureFrames+total.partyLossFrames,0);
 assert(total.blooms&&total.bloomPreviewFrames&&total.warnings&&total.kills);
 if(front){
   assert(touches.every(t=>t.sent<=1));
   assert.equal(touches.filter(t=>t.cooldown).length,total.blooms);
 }
 assert(intervals.every(m=>m.elapsedMs<30000||m.kills&&m.blooms),'battle or healing stopped');
}finally{
 for(const p of peers)p.stop=true;
 await Promise.all(jobs);
 await browser.close();
 server.closeAllConnections();
 await new Promise(done=>server.close(done));
 meadowMap.species[3].delay=originalDelay;
}
