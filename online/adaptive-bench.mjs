// Optional isolated test. Install Playwright and Chromium. Run the same
// harness against an earlier checkout by passing --root=../base486/online.
// CHROMIUM_BIN=/path/to/chromium node online/adaptive-bench.mjs [1080x810] [--fps=30]
import assert from 'node:assert/strict';
import {partyBenchmark} from './party-bench-fixture.mjs';
import {createRequire} from 'node:module';
import {setTimeout as sleep} from 'node:timers/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const {chromium}=createRequire(import.meta.url)('playwright');
const args=process.argv.slice(2);
const fps=Number(args.find(a=>a.startsWith('--fps='))?.slice(6)??30);
const root=args.find(a=>a.startsWith('--root='))?.slice(7);
const dir=root?pathToFileURL(resolve(root)+'/'):new URL('.',import.meta.url);
const {createServer,CONFIG}=await import(new URL('server.mjs',dir));
const {study}=await import(new URL('skills.mjs',dir));
const {receiver}=await import(new URL('public/wire.js',dir));
const {api,round}=await import(new URL('load-local.mjs',dir));
const {default:{version}}=await import(new URL('package.json',dir),{with:{type:'json'}});
const sizes=args.filter(a=>!a.startsWith('--'));
if(!sizes.length)sizes.push('1080x810');
assert([30,45,60].includes(fps));
assert(args.every(a=>/^([1-9]\d*x[1-9]\d*|--fps=\d+|--root=.+)$/.test(a)));

const {prepare,peer}=partyBenchmark({study,CONFIG,receiver,api});

// In the stress section, pass through one native refresh out of five.
// Preserve real browser timestamps, request cancellation and all timers.
// No synthetic time, CPU spin, or writes to game quality settings.
function installGate(fps){
 localStorage.setItem('feed-days.fps',String(fps));
 const raf=window.requestAnimationFrame.bind(window),cancel=window.cancelAnimationFrame.bind(window);
 const pending=new Map();
 let limited=false;
 window.limitRefresh=value=>{limited=value};
 window.requestAnimationFrame=callback=>{
   let skip=4;
   function deliver(now){
     if(limited&&skip-->0){pending.set(id,raf(deliver));return}
     pending.delete(id);
     callback(now);
   }
   const id=raf(deliver);
   pending.set(id,id);
   return id;
 };
 window.cancelAnimationFrame=id=>{cancel(pending.get(id)??id);pending.delete(id)};
}

// Test-only observers on the actual painting path. The warning geometry
// must still match the server location, the 14-unit foot offset and radius.
const observers={
 'boss-art':`
 const originalRing=paintBossWarning;
 paintBossWarning=function(...args){
   originalRing(...args);
   window.checkRing?.(...args);
 };`,
 'area-guide':`
 const originalBar=paintBloomBar;
 paintBloomBar=function(...args){
   originalBar(...args);
   window.checkBar?.(args[1]);
 };`,
 game:`
 const realDraw=draw,realSync=sync;
 const mode=()=>typeof renderEffects==='string'?renderEffects:effectsMode;
 const state=()=>({
   mode:mode(),text:$('effectsStatus')?.textContent??null,choice:$('effectsMode').value,
   stored:localStorage.getItem(fxKey),fps,powerSave,failures,count:snapshot?.partyVitals?.length,
   boss:snapshot?.bossState?.[2],hp:snapshot?.partyVitals?.map(p=>p.hp),mp:snapshot?.progress.mp,
   near:nextMend?.name,ring:!!document.querySelector('#hotbar [data-mend-next]'),
   position:snapshot&&[localPlayer(snapshot).x,localPlayer(snapshot).y]
 });
 let sample;
 window.checkRing=(_,x,y,r,t,inside,m)=>{
   if(!sample)return;
   const w=snapshot.bossWarning;
   if(!w||x!==w.x||y!==w.y+14||r!==w.radius||inside!==w.inside||!(t>=0&&t<=1))sample.badRings++;
   sample.rings.push({id:w?.id,mode:m,radius:r,preview:areaGuide?.key==='bloom'});
 };
 window.checkBar=bar=>{
   if(!sample||!bar.warning)return;
   const v=snapshot.partyVitals.find(p=>p.id===bar.id);
   if(!v||v.hp!==bar.current||v.maxHP!==bar.maxHP)sample.badBars++;
   sample.bars.push({id:bar.id,mode:mode(),warning:bar.warning});
 };
 draw=function(...args){
   const at=performance.now(),quality=mode();
   realDraw(...args);
   if(!sample)return;
   sample.frames.push({at:at-sample.start,ms:performance.now()-at,mode:quality});
   if(effectsMode!=='auto'||failures||snapshot.partyVitals?.length!==5)sample.errors++;
 };
 sync=function(...args){
   if(sample){
     sample.syncs++;
     if(args[1].skill?.type==='cast')sample.casts.push(args[1].skill.key);
   }
   return realSync(...args);
 };
 window.enter=({name,token,seq:n})=>{beginPlaying({name,gender:'หญิง'},token);seq=n+2};
 window.statusNow=state;
 window.previewReady=()=>snapshot.bossWarning?.left>250&&areaGuide?.bloomSummary==='ยังวิกฤต 2 คน'
   &&sample.rings.some(r=>r.preview&&r.id===snapshot.bossWarning.id);
 window.beginSample=limited=>{
   sample={initial:state(),frames:[],rings:[],bars:[],badRings:0,badBars:0,errors:0,syncs:0,casts:[],start:performance.now()};
   window.limitRefresh(limited);
 };
 window.finishSample=()=>{
   const result={...sample,elapsed:performance.now()-sample.start,final:state()};
   sample=null;
   window.limitRefresh(false);
   return result;
 };
 window.historyNow=()=>skillHistory.entries.map(({key,state})=>[key,state]);
 `
};

function summarize(s,before,after){
 const {initial,final,frames,rings,bars,elapsed,syncs,casts}=s;
 const gaps=frames.slice(1).map((f,i)=>f.at-frames[i].at);
 const draw=frames.map(f=>f.ms);
 function stats(values){
   const list=values.slice().sort((a,b)=>a-b);
   const pct=p=>round(list[Math.ceil(p*list.length)-1]);
   return {p50:pct(.5),p95:pct(.95),max:pct(1)};
 }
 assert(syncs>0&&frames.length>1);
 assert.equal(s.errors+s.badRings+s.badBars,0);
 assert.equal(final.choice,'auto');assert.equal(final.stored,null);
 assert.equal(final.fps,fps);assert.equal(final.powerSave,false);
 const transitions=[];
 let last=initial.mode;
 for(const f of frames)if(f.mode!==last){
   transitions.push({atMs:round(f.at),mode:f.mode});last=f.mode;
 }
 const moved=Math.hypot(final.position[0]-initial.position[0],final.position[1]-initial.position[1]);
 return {elapsedMs:round(elapsed),draws:frames.length,drawsPerSecond:round(frames.length*1000/elapsed),
   drawGapMs:stats(gaps),drawJsMs:stats(draw),drawTotalMs:round(draw.reduce((a,b)=>a+b,0)),
   rendererCpuMs:round((after.ProcessTime-before.ProcessTime)*1000),
   mainThreadCpuMs:round((after.ThreadTime-before.ThreadTime)*1000),
   initialMode:initial.mode,finalMode:final.mode,status:final.text,transitions,
   lightDraws:frames.filter(f=>f.mode==='light').length,ringDraws:rings.length,
   ringModes:[...new Set(rings.map(r=>r.mode))],ringRadii:[...new Set(rings.map(r=>r.radius))],
   bloomRingDraws:rings.filter(r=>r.preview).length,
   forecastAllies:new Set(bars.map(b=>b.id)).size,forecastModes:[...new Set(bars.map(b=>b.mode))],
   moved:round(moved),syncs,casts,bossHP:final.boss};
}

// One geometry read, during an actual boss telegraph. Check that the sticky
// alarm does not hide the HP row and that both forecast badges are rendered.
function readHud(){
 const hud=document.getElementById('partyHud'),panel=hud.getBoundingClientRect();
 const alarm=hud.querySelector('.partyAlarm')?.getBoundingClientRect();
 const top=Math.max(panel.top,alarm?.bottom??0);
 const visible=[...hud.querySelectorAll('.partyLine')].filter(row=>{
   const b=row.children[1].getBoundingClientRect();
   return b.width>0&&b.height>0&&b.top>=top-1&&b.bottom<=panel.bottom+1&&b.right<=panel.right+1;
 });
 const forecasts=visible.filter(row=>row.querySelector('[data-bloom-warning]'));
 return {hpRows:visible.length,forecasts:forecasts.length,alarm:!!alarm?.height,
   warning:document.getElementById('bossInfo').textContent,mode:window.statusNow().mode};
}

async function run(browser,size){
 const [width,height]=size.split('x').map(Number);
 const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true});
 page.setDefaultTimeout(6000);
 page.setDefaultNavigationTimeout(25000);
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 let world,db,tick;
 const server=createServer(':memory:',(w,d)=>{world=w;db=d;tick=w.tick;w.tick=()=>{}});
 let peers=[],jobs=[];
 try{
   await new Promise(done=>server.listen(0,'127.0.0.1',done));
   const port=server.address().port;
   await db.auth({login:'localparty',password:'test-party-483'},true);
   await page.addInitScript(installGate,fps);
   for(const [name,probe] of Object.entries(observers)){
     await page.route('**/'+name+'.js?*',async route=>{
       const response=await route.fetch();
       await route.fulfill({response,body:(await response.text())+probe});
     },{times:1});
   }
   await page.goto('http://127.0.0.1:'+port);
   await page.evaluate(()=>document.fonts.ready);
   const cdp=await page.context().newCDPSession(page);
   await cdp.send('Performance.enable',{timeDomain:'threadTicks'});
   // Main-thread CPU is a subset of the isolated renderer process.
   // Neither metric measures GPU presentation or tablet battery life.
   async function cpu(){
     const {metrics}=await cdp.send('Performance.getMetrics');
     const m=Object.fromEntries(metrics.map(({name,value})=>[name,value]));
     assert(Number.isFinite(m.ProcessTime)&&Number.isFinite(m.ThreadTime));
     return m;
   }
   async function sample(ms,action){
     const before=await cpu();
     await page.evaluate(limited=>window.beginSample(limited),!!action);
     const start=performance.now();
     if(action)await action();
     await sleep(Math.max(0,ms+start-performance.now()));
     const result=await page.evaluate(()=>window.finishSample());
     return summarize(result,before,await cpu());
   }
   async function press(selector,dx=0){
     const b=await page.locator(selector).boundingBox();
     const point={x:b.x+b.width*(.5+dx),y:b.y+b.height/2};
     await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
   }
   const lift=()=>cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   const status=()=>page.evaluate(()=>window.statusNow());
   world.tick=tick;
   const {lead,others,group,boss}=prepare(world,db);
   peers=others;
   jobs=peers.map((p,i)=>peer(port,p,i,boss).catch(e=>{errors.push(e.message);return 0}));
   await page.evaluate(p=>window.enter(p),lead);
   await page.waitForFunction(()=>window.statusNow().count===5);
   const normal=await sample(2000);
   let hud,afterBloom,afterMend;
   const limited=await sample(7000,async()=>{
     await press('#stick',-.32);await sleep(330);await lift();
     await sleep(2050);
     await press('#hotbar [data-skill=bloom]');
     await page.waitForFunction(()=>window.previewReady(),null,{polling:50});
     hud=await page.evaluate(readHud);
     await sleep(200);await lift();
     await page.waitForFunction(()=>window.statusNow().ring);
     const bloom=await status();
     afterBloom=bloom.hp;
     assert.equal(bloom.near,'เมฆ');assert.equal(bloom.mp,30);assert.deepEqual(afterBloom.slice(3),[28,39]);
     peers[2].skill={type:'cast',key:'mend',slot:0,group,ally:peers[3].id};
     await page.waitForFunction(()=>window.statusNow().near==='ใบชา');
     await press('#hotbar [data-skill=mend]');await sleep(300);await lift();
     const pick=page.locator('#supportList button[data-recommended=true]');
     await pick.waitFor();
     assert((await pick.innerText()).includes('ใบชา'));assert.equal((await status()).mp,30);
     await pick.tap();
     await page.waitForFunction(()=>window.statusNow().mp===24);
     const mend=await status();
     afterMend=mend.hp;
     assert.equal(mend.ring,false);assert.deepEqual(afterMend.slice(3),[54,65]);
   });
   const recovery=await sample(6000);
   const history=await page.evaluate(()=>window.historyNow());
   for(const p of peers)p.stop=true;
   const peerSyncs=await Promise.all(jobs);
   assert.deepEqual(errors,[]);
   assert.deepEqual(history,[['bloom','ok'],['mend','ok']]);
   assert.deepEqual(limited.casts,['bloom','mend']);
   assert(limited.moved>10&&limited.bossHP<normal.bossHP);
   assert(hud.alarm&&hud.hpRows===4&&hud.forecasts===2&&hud.warning.includes('วิ'),JSON.stringify(hud));
   assert(limited.bloomRingDraws>0&&limited.forecastAllies===2);
   assert.deepEqual(limited.ringModes,['auto']);
   assert.deepEqual(limited.ringRadii,normal.ringRadii);
   assert.equal(normal.initialMode,'auto');assert.equal(normal.finalMode,'auto');
   assert.equal(recovery.finalMode,'auto');
   const stressed=version.startsWith('4.86.')?'auto':'light';
   assert.equal(limited.finalMode,stressed);assert.equal(hud.mode,stressed);
   assert(limited.forecastModes.includes(stressed));
   if(stressed==='light'){
     assert.match(normal.status,/ปกติ/);
     assert.match(limited.status,/ลดเอฟเฟกต์/);
     assert.equal(recovery.status,normal.status);
     assert.equal(recovery.initialMode,'light');
     assert(recovery.transitions.some(t=>t.mode==='auto'));
   }
   return {size,targetFps:fps,normal,limited,recovery,hud,history,afterBloom,afterMend,peerSyncs};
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
 console.log(JSON.stringify({version,node:process.version,chromium:browser.version(),runs},null,2));
}finally{await browser.close()}
