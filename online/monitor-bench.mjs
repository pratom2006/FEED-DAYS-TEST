// Optional local check. Install Playwright + Chromium. Run from the project root.
// CHROMIUM_BIN=/path/to/chromium node online/monitor-bench.mjs [1024x768 810x1080 844x390]
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {setTimeout as sleep} from 'node:timers/promises';
import {partyBenchmark} from './party-bench-fixture.mjs';
import {createServer,CONFIG} from './server.mjs';
import {study} from './skills.mjs';
import {receiver} from './public/wire.js';
import {api,round} from './load-local.mjs';

const {chromium}=createRequire(import.meta.url)('playwright');
const {prepare,peer}=partyBenchmark({study,CONFIG,receiver,api});
const sizes=process.argv.slice(2);
if(!sizes.length)sizes.push('1024x768','810x1080');

// Drop eight of nine real animation callbacks during the stress section.
// Leave the simulation, network and browser clocks untouched.
function installGate(){
 const raf=window.requestAnimationFrame.bind(window),cancel=window.cancelAnimationFrame.bind(window);
 const pending=new Map();
 let limited=false;
 window.limitRefresh=value=>{limited=value};
 window.requestAnimationFrame=callback=>{
   let skip=8;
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

// This observer timestamps draw calls independently of the monitor. A
// trusted click resets only the test sample here. The game's own handler
// must perform the real reset. No direct calls to any monitor functions.
const probe=`
 const measuredDraw=draw,drawTimes=[];
 let firstReading,resetClicks=0;
 document.addEventListener('click',event=>{
   if(event.target.closest?.('#perfReset')&&event.isTrusted){
     drawTimes.length=0;firstReading=null;resetClicks++;
   }
 },true);
 draw=function(...args){
   drawTimes.push(performance.now());
   return measuredDraw(...args);
 };
 new MutationObserver(()=>{
   const text=$('perfFps').textContent;
   if(!firstReading&&drawTimes.length>1&&text!=='—'){
     firstReading={text,frames:drawTimes.length,elapsed:drawTimes.at(-1)-drawTimes[0]};
   }
 }).observe($('perfFps'),{subtree:true,childList:true,characterData:true});
 window.enter=({name,token,seq:n})=>{beginPlaying({name,gender:'หญิง'},token);seq=n+2};
 window.metricsNow=()=>({
   panel:$('perfPanel').open,pinned:$('perfPin').checked,resetClicks,firstReading,
   fps:$('perfFps').textContent,count:Number($('perfStutters').textContent),fx:$('perfFx').textContent,
   hudFps:$('perfHudFps').textContent,hudCount:Number($('perfHudStutters').textContent),hudFx:$('perfHudFx').textContent,
   state:$('perfState').textContent,mode:renderEffects,map:snapshot?.world.map,target:$('perfTarget').textContent,
   steady:$('perfSteady').getAttribute('d'),low:$('perfLow').getAttribute('d'),
   party:snapshot?.partyVitals?.length,failures,frames:drawTimes.length
 });
 window.measureWindow=()=>({readout:window.metricsNow(),times:drawTimes.slice()});
 window.warningReady=()=>snapshot.bossWarning?.left>200&&areaGuide?.bloomSummary==='ยังวิกฤต 2 คน'
   &&renderEffects==='light'&&$('partyHud').querySelector('.partyAlarm')!==null;
`;

function checkFirst({firstReading:r,resetClicks,target,low,steady},expected){
 assert.equal(resetClicks,expected);
 assert.equal(target,'30');
 assert(expected===1?steady:low);
 assert.match(r.text,/^\d+\.\d$/);
 const rate=1000*(r.frames-1)/r.elapsed;
 assert(Math.abs(rate-Number(r.text))<.2,JSON.stringify({rate,r}));
 return {displayed:r.text,independent:round(rate),frames:r.frames,elapsedMs:round(r.elapsed)};
}
function checkGaps({readout:r,times},hud=false){
 const gaps=times.slice(1).map((t,i)=>t-times[i]);
 const actual=gaps.filter(ms=>ms>100).length,displayed=hud?r.hudCount:r.count;
 // The two clocks are sampled separately, just before drawing.
 // Flag any disagreement outside the immediate rounding boundary.
 const uncertain=gaps.filter(ms=>Math.abs(ms-100)<.5).length;
 assert(Math.abs(actual-displayed)<=uncertain,JSON.stringify({actual,displayed,uncertain}));
 assert.equal(r.failures,0);
 return {displayed,independent:actual,withinHalfMs:uncertain,frames:times.length};
}
function overlayLayout(){
 const rect=el=>el.getBoundingClientRect(),hud=document.getElementById('perfHud'),box=rect(hud);
 const controls='#vitals,#pingKey,.hud,#bossPanel,#partyHud,#supportReady,#stick,#hotbar,#attack,#dock button,#socialKey,#meetKey,#controlAlert,#inviteAlert,#travel,#tracking,#huntDock';
 const overlaps=[...document.querySelectorAll(controls)].filter(el=>{
   const b=rect(el);
   return b.width&&b.height&&Math.min(b.right,box.right)-Math.max(b.left,box.left)>.5&&
     Math.min(b.bottom,box.bottom)-Math.max(b.top,box.top)>.5;
 }).map(el=>({id:el.id||el.getAttribute('aria-controls')||el.className,box:rect(el).toJSON()}));
 const panel=rect(document.getElementById('partyHud')),alarm=rect(document.querySelector('#partyHud .partyAlarm'));
 const visible=[...document.querySelectorAll('#partyHud .partyLine')].filter(row=>{
   const hp=rect(row.children[1]);
   return hp.width>0&&hp.height>0&&hp.top>=Math.max(panel.top,alarm.bottom)-1&&hp.bottom<=panel.bottom+1&&hp.right<=panel.right+1;
 });
 const fx=[...hud.querySelectorAll('#perfHudFx,#perfShort')].filter(el=>rect(el).width>0);
 return {x:box.x,y:box.y,width:box.width,height:box.height,overlaps,hpRows:visible.length,
   visibleFx:fx.length===1?fx[0].textContent:'',clipped:hud.scrollWidth>hud.clientWidth+1,
   inside:box.width>0&&box.height>0&&box.left>=0&&box.top>=0&&box.right<=innerWidth+1&&box.bottom<=innerHeight+1,
   forecasts:visible.filter(r=>r.querySelector('[data-bloom-warning]')).length};
}

async function run(browser,size){
 assert(/^\d+x\d+$/.test(size));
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
   await page.addInitScript(installGate);
   await page.route('**/game.js?*',async route=>{
     const response=await route.fetch();
     await route.fulfill({response,body:(await response.text())+probe});
   },{times:1});
   await page.goto('http://127.0.0.1:'+port);
   await page.evaluate(()=>document.fonts.ready);
   const cdp=await page.context().newCDPSession(page);
   const touch=(b,dx=.5)=>cdp.send('Input.dispatchTouchEvent',{type:b?'touchStart':'touchEnd',
     touchPoints:b?[{x:b.x+b.width*dx,y:b.y+b.height/2}]:[]});
   const read=()=>page.evaluate(()=>window.metricsNow());
   const measure=()=>page.evaluate(()=>window.measureWindow());
   const waitFor=condition=>page.waitForFunction(condition,null,{polling:40});
   async function open(){
     await page.tap('#menuJump');
     if(!(await read()).panel)await page.tap('#perfPanel > summary');
     await page.locator('#perfFps').waitFor();
     assert((await read()).panel);
   }
   const close=()=>page.tap('[data-window=menus] .handle button');
   async function reset(n){
     await page.tap('#perfReset');
     const r=await read();
     assert.equal(r.count,0);assert.equal(r.fps,'—');
     assert(!r.steady&&!r.low);
     await waitFor(()=>!!window.metricsNow().firstReading);
     return checkFirst(await read(),n);
   }
   world.tick=tick;
   const {lead,others,boss}=prepare(world,db);
   peers=others;
   jobs=peers.map((p,i)=>peer(port,p,i,boss).catch(e=>{errors.push(e.message);return 0}));
   await page.evaluate(p=>window.enter(p),lead);
   await waitFor(()=>window.metricsNow().party===5);
   assert(!await page.locator('#perfHud').isVisible());
   await open();
   await page.tap('#perfPin');
   assert((await read()).pinned);
   const normal=await reset(1);
   assert.match((await read()).fx,/ปกติ/);
   await close();
   await page.locator('#perfHud').waitFor();
   await page.evaluate(()=>window.limitRefresh(true));
   await touch(await page.locator('#hotbar [data-skill=bloom]').boundingBox());
   await waitFor(()=>window.warningReady());
   const layout=await page.evaluate(overlayLayout);
   const limited=await measure(),pinned=checkGaps(limited,true);
   await touch();
   assert(layout.inside&&!layout.overlaps.length&&layout.hpRows===4&&layout.forecasts===2,JSON.stringify(layout));
   assert(!layout.clipped);assert.match(layout.visibleFx,/ลด/);
   assert(pinned.displayed>=8);
   await open();
   await waitFor(()=>window.metricsNow().fx.includes('ลด'));
   const slow=await reset(2);
   assert(Number(slow.displayed)<10&&Number(normal.displayed)>20);
   await page.evaluate(()=>window.limitRefresh(false));
   // A relapse can require up to 16 healthy windows. Allow the actual
   // game to settle even when a long task breaks the recovery streak.
   await page.waitForFunction(()=>window.metricsNow().fx.includes('ปกติ'),null,{polling:40,timeout:18000});
   const recovered=await read();
   assert.equal(recovered.mode,'auto');assert(Number(recovered.fps)>20);
   const resumed=checkGaps(await measure());
   await page.selectOption('#effectsMode','full');
   const full=await read();
   assert.equal(full.fx,'เต็มรูปแบบ');assert.equal(full.hudFx,'เต็ม');
   await page.selectOption('#effectsMode','auto');
   // Simulate the visibility event, then wait for a new server snapshot
   // and a new draw. The deliberately long pause is not a missed frame.
   const hide=hidden=>page.evaluate(value=>{
     if(value)Object.defineProperty(document,'hidden',{configurable:true,value:true});
     else delete document.hidden;
     document.dispatchEvent(new Event('visibilitychange'));
   },hidden);
   await hide(true);
   const hidden=await read();
   assert.equal(hidden.state,'พักการวัด');assert.equal(hidden.fps,'—');
   await sleep(1200);
   assert.equal((await read()).frames,hidden.frames);
   await hide(false);
   await page.waitForFunction(n=>window.metricsNow().frames>n,hidden.frames,{polling:20});
   const wake=await read();
   assert.equal(wake.count,hidden.count);
   await close();
   await page.tap('#travel');
   await waitFor(()=>window.metricsNow().map==='town');
   await sleep(800);
   const idle=await read();
   await sleep(1200);
   const rest=await read();
   assert.equal(rest.frames,idle.frames);assert.equal(rest.hudFps,'—');
   assert.equal(rest.hudCount,idle.hudCount);
   await touch(await page.locator('#stick').boundingBox(),.22);
   await page.waitForFunction(n=>window.metricsNow().frames>n,rest.frames,{polling:20});
   await touch();
   assert.equal((await read()).hudCount,rest.hudCount);
   await open();
   await page.tap('#perfPin');
   await close();
   assert(!await page.locator('#perfHud').isVisible());
   assert.deepEqual(errors,[]);
   return {size,normal,slow,pinned,layout,limitedFx:limited.readout.hudFx,
     recoveryFps:recovered.fps,recoveryFx:recovered.fx,resumed,manualFx:full.fx,
     hiddenMs:1200,afterHidden:wake.count,restMs:1200,idleFps:rest.hudFps,afterRest:rest.hudCount};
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
