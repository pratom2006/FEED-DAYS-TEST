// Optional, local-only test. Install Playwright and its Chromium browser.
// CHROMIUM_BIN=/path/to/chromium node boss-party-bench.mjs [1024x768 844x390] [--fps=60] [--work] [--save]
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {setTimeout as sleep} from 'node:timers/promises';
import {createServer,CONFIG} from './server.mjs';
import {study} from './skills.mjs';
import {receiver} from './public/wire.js';
import {api,round} from './load-local.mjs';

const {chromium}=createRequire(import.meta.url)('playwright');
const args=process.argv.slice(2),fps=Number(args.find(a=>a.startsWith('--fps='))?.slice(6)??30);
const audit=args.includes('--work'),save=args.includes('--save');
const sizes=args.filter(a=>!a.startsWith('--fps=')&&a!=='--work'&&a!=='--save');
if(!sizes.length)sizes.push('1024x768','844x390');
assert([30,45,60].includes(fps));
const duration=12000;

// The last two allies will still be below 15% after Bloom. Their HP ratios
// are different from the order of their absolute HP totals.
const squad=[
 ['ฟ้า',735,430,100,0],['นัท',872,365,205,30],['ดาว',830,320,211,30],
 ['ใบชา',640,270,10,20],['เมฆ',565,430,21,45]
];
const skills=['mend','bloom','rally','ward','flow','renew','spring','shield'];
function prepare(world,db){
 const members=squad.map(([name,x,y,hp,VIT],slot)=>{
   assert(db.create('localparty',{slot,name,gender:'หญิง'}));
   const hero=db.load('localparty',slot);
   hero.info.level=6;hero.info.hp=hp;hero.info.stats.VIT=VIT;
   if(slot===1||slot===2)hero.info.stats.STR=4;
   for(const key of skills)hero.info=study(hero.info,key).info;
   db.save(hero);
   return {...world.join(name,hero,'meadow'),name,seq:0,x,y};
 });
 const [lead,...others]=members;
 // Pre-walk the party synchronously. Only setup advances the clock by hand.
 const steps=110;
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
   assert(Math.hypot(q.x-p.x,q.y-p.y)<5,p.name);
 }
 send(lead,{target:boss});
 send(lead,{hunt:{type:'mark',group,target:boss}});
 return {lead,others,group,boss};
}

// The four allies only exchange normal delta packets. Two attack the boss,
// one heals the lowest ally and the fourth grants a ward.
async function peer(port,p,index,boss){
 const stream=receiver();
 let bag=-1,social=-1,market=-1,count=0;
 await sleep(index*25);
 while(!p.stop){
   const at=performance.now(),cmd={token:p.token,seq:++p.seq};
   if(index<2)Object.assign(cmd,{target:boss,attack:true});
   if(p.skill){cmd.skill=p.skill;p.skill=null}
   const path='sync?frame='+stream.ack+'&bag='+bag+'&market='+market+'&social='+social+
     '&dropDelta=1&motionDelta=1&herdDelta=1';
   const {data}=await api(port,path,p.token,cmd);
   const s=stream.read(data);
   assert.equal(s.partyVitals.length,5);
   bag=s.bagVersion;social=s.social?.rev??social;market=s.market?.revision??market;
   count++;
   await sleep(Math.max(0,100-(performance.now()-at)));
 }
 return count;
}

// Appended to this test page only. Real rAF and network clocks are left
// untouched. draw() measures JS and canvas submission, not GPU presentation.
const probe=`
const frames=[],requests=[],casts=[];
const originalDraw=draw,originalSync=sync;
let since;
draw=function(...args){
 const time=performance.now();
 originalDraw(...args);
 const ms=performance.now()-time;
 if(since)frames.push([time-since,ms,snapshot.bossWarning?.id,areaGuide?.key,!!nextMend,!!pickAlly]);
};
sync=async function(...args){
 const time=performance.now(),data=await originalSync(...args);
 if(since&&time>=since){
   requests.push(performance.now()-time);
   if(args[1].skill?.type==='cast')casts.push(args[1].skill.key);
 }
 return data;
};
window.enter=({name,token,seq:previous})=>{beginPlaying({name,gender:'หญิง'},token);seq=previous+2};
window.start=()=>{since=performance.now()};
window.statusNow=()=>({
 hp:snapshot?.partyVitals?.map(v=>v.hp),boss:snapshot?.bossState?.[2],mp:snapshot?.progress.mp,
 near:nextMend?.name,ring:!!document.querySelector('#hotbar [data-mend-next]'),
 warning:snapshot?.bossWarning?.id,preview:areaGuide?.key,summary:areaGuide?.bloomSummary,
 count:snapshot?.players?.length,failures
});
window.castStates=()=>skillHistory.entries.map(({key,state,reason})=>({key,state,reason}));
window.finish=()=>({frames,requests,casts,powerSave,elapsed:performance.now()-since,status:statusNow(),fps,effectsMode});
`;

// Optional second pass. Count actual work separately from the timing run,
// including the hidden book and both the visible and expanded party lists.
const workProbe=`
const work={heldDraws:0,measurements:0,labels:0,rows:0,bookEntries:0};
const instrumentedDraw=draw;
draw=function(...args){
 if(since&&areaGuide)work.heldDraws++;
 return instrumentedDraw(...args);
};
for(const [method,metric] of [['measureText','measurements'],['fillText','labels']]){
 const proto=CanvasRenderingContext2D.prototype,original=proto[method];
 proto[method]=function(...args){
   if(since&&areaGuide)work[metric]++;
   return original.apply(this,args);
 };
}
const changes=new MutationObserver(records=>{
 if(!since)return;
 for(const {target,addedNodes} of records)for(const node of addedNodes){
   if(node.className==='partyLine')work.rows++;
   if(target.id==='library')work.bookEntries++;
 }
});
for(const id of ['partyHud','partyMembers','library'])changes.observe($(id),{childList:true});
window.checkBook=()=>{
 changes.disconnect();
 const hiddenEntries=$('library').children.length;
 desktop.show('spellbook');
 const rows=[...$('library').children];
 const current=snapshot.skills.known.every((k,i)=>rows[i]?.dataset.skill===k.key&&
   rows[i].querySelector('em')?.textContent==='EXP '+k.xp+'/'+k.goal);
 desktop.hide('spellbook');
 return {...work,hiddenEntries,openedEntries:rows.length,current};
};
`;

function metrics(result){
 const {frames,requests,elapsed}=result;
 const gaps=frames.slice(1).map((r,i)=>r[0]-frames[i][0]);
 const peak=gaps.indexOf(Math.max(...gaps));
 const stage=([,,,held,next,choosing])=>choosing?'picker':held??(next?'recommended':'combat');
 function stats(values){
   assert(values.length);
   const sorted=values.slice().sort((a,b)=>a-b);
   const pct=p=>round(sorted[Math.ceil(sorted.length*p)-1]);
   return {p50:pct(.5),p95:pct(.95),max:pct(1)};
 }
 return {elapsedMs:round(elapsed),draws:frames.length,drawsPerSecond:round(frames.length*1000/elapsed),
   drawGapMs:stats(gaps),gapsOver50ms:gaps.filter(ms=>ms>50).length,
   longestGap:{fromMs:round(frames[peak][0]),before:stage(frames[peak]),after:stage(frames[peak+1])},
   drawJsMs:stats(frames.map(r=>r[1])),syncs:requests.length,syncMs:stats(requests),
   warnings:new Set(frames.map(r=>r[2]).filter(Boolean)).size,
   bloomDuringWarning:frames.filter(r=>r[2]&&r[3]==='bloom').length,
   mendPreview:frames.filter(r=>r[3]==='mend').length,recommendation:frames.filter(r=>r[4]).length};
}

async function run(browser,size){
 assert(/^\d+x\d+$/.test(size));
 const [width,height]=size.split('x').map(Number);
 const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.setDefaultTimeout(5000);
 let world,db,tick;
 const server=createServer(':memory:',(w,d)=>{world=w;db=d;tick=w.tick;w.tick=()=>{}});
 let peers=[],jobs=[];
 try{
   await new Promise(done=>server.listen(0,'127.0.0.1',done));
   const port=server.address().port;
   await db.auth({login:'localparty',password:'test-party-483'},true);
   await page.addInitScript(({fps,save})=>{
     localStorage.setItem('feed-days.fps',String(fps));
     if(save)localStorage.setItem('feed-days.powerSave','1');
   },{fps,save});
   await page.route('**/game.js?*',async route=>{
     const response=await route.fetch();
     await route.fulfill({response,body:(await response.text())+probe+(audit?workProbe:'')});
   },{times:1});
   await page.goto('http://127.0.0.1:'+port);
   await page.evaluate(()=>document.fonts.ready);
   const touch=await page.context().newCDPSession(page);
   const press=async key=>{
     const b=await page.locator('#hotbar [data-skill="'+key+'"]').boundingBox();
     await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:b.x+b.width/2,y:b.y+b.height/2}]});
   };
   const lift=()=>touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   const status=()=>page.evaluate(()=>window.statusNow());
   world.tick=tick;
   const {lead,others,group,boss}=prepare(world,db);
   peers=others;
   jobs=peers.map((p,i)=>peer(port,p,i,boss).catch(e=>{errors.push(e.message);return 0}));
   await page.evaluate(p=>window.enter(p),lead);
   await page.waitForFunction(()=>window.statusNow().count===5);
   await sleep(350);
   await page.evaluate(()=>window.start());
   const start=performance.now();
   await press('bloom');
   await page.waitForFunction(()=>window.statusNow().warning&&window.statusNow().summary);
   const before=await status();
   assert.equal(before.mp,40);assert.equal(before.summary,'ยังวิกฤต 2 คน');
   // Sample once during the warning. No layout reads in the frame probe.
   const readable=await page.evaluate(()=>{
     const hud=document.getElementById('partyHud');
     const panel=hud.getBoundingClientRect(),alarm=hud.querySelector('.partyAlarm')?.getBoundingClientRect();
     const top=Math.max(panel.top,alarm?.bottom??0);
     const visible=[...hud.querySelectorAll('.partyLine')].filter(row=>{
       const box=row.children[1].getBoundingClientRect();
       return box.width>0&&box.top>=top-1&&box.bottom<=panel.bottom+1&&box.right<=panel.right+1;
     });
     return {hpRows:visible.length,forecasts:visible.filter(row=>row.querySelector('[data-bloom-warning]')).length};
   });
   assert.deepEqual(readable,{hpRows:4,forecasts:2});
   await sleep(500);
   await lift();
   await page.waitForFunction(()=>window.statusNow().ring);
   const bloom=await status();
   assert.equal(bloom.near,'เมฆ');assert.equal(bloom.mp,30);assert.deepEqual(bloom.hp.slice(3),[28,39]);
   await sleep(600);
   peers[2].skill={type:'cast',key:'mend',slot:0,group,ally:peers[3].id};
   await page.waitForFunction(()=>window.statusNow().near==='ใบชา');
   await press('mend');
   await sleep(1100);
   const held=await status();
   assert.equal(held.preview,'mend');assert.equal(held.ring,true);
   await lift();
   const pick=page.locator('#supportList button[data-recommended=true]');
   await pick.waitFor();await sleep(650);
   assert((await pick.innerText()).includes('ใบชา'));
   assert.equal((await status()).mp,30);
   await pick.tap();
   await page.waitForFunction(()=>window.statusNow().mp===24);
   const mend=await status();
   assert.equal(mend.ring,false);assert.deepEqual(mend.hp.slice(3),[54,65]);
   // Repeat the same touch on a disabled slot. The browser must record
   // the cooldown locally without sending a third command to the server.
   await press('mend');await lift();
   const history=await page.evaluate(()=>window.castStates());
   assert.deepEqual(history.map(h=>[h.key,h.state]),[['bloom','ok'],['mend','ok'],['mend','blocked']]);
   assert.match(history[2].reason,/คูลดาวน์/);
   peers[3].skill={type:'cast',key:'ward',slot:3,group};
   await sleep(Math.max(0,duration+start-performance.now()));
   const result=await page.evaluate(()=>window.finish());
   assert.deepEqual(result.casts,['bloom','mend']);
   assert.equal(result.fps,fps);assert.equal(result.powerSave,save);
   assert(result.status.boss<before.boss&&result.status.boss>=0);
   assert.equal(result.status.count,5);assert.equal(result.status.failures,0);
   const m=metrics(result);
   assert(m.bloomDuringWarning&&m.mendPreview&&m.recommendation);
   for(const p of peers)p.stop=true;
   const peerSyncs=await Promise.all(jobs);
   if(audit){
     m.work=await page.evaluate(()=>window.checkBook());
     assert.equal(m.work.openedEntries,skills.length);
     assert.equal(m.work.current,true);
   }
   assert.deepEqual(errors,[]);
   return {size,targetFps:fps,powerSave:save,history,effects:result.effectsMode,...m,readable,peerSyncs,bossHP:result.status.boss,
     healerMP:mend.mp,afterBloom:bloom.hp,afterMend:mend.hp};
 }finally{
   for(const p of peers)p.stop=true;
   await Promise.all(jobs);
   await page.close();server.closeAllConnections();await new Promise(done=>server.close(done));
 }
}

const browser=await chromium.launch({executablePath:process.env.CHROMIUM_BIN,headless:true});
try{
 const runs=[];
 for(const size of sizes)runs.push(await run(browser,size));
 console.log(JSON.stringify({node:process.version,chromium:browser.version(),runs},null,2));
}finally{await browser.close()}
