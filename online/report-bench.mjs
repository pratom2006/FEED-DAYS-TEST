// Optional local check. Install Playwright + Chromium. Run from the project root.
// CHROMIUM_BIN=/path/to/chromium node online/report-bench.mjs [1024x768 810x1080 390x844 844x390]
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {partyBenchmark} from './party-bench-fixture.mjs';
import {createServer,CONFIG} from './server.mjs';
import {study} from './skills.mjs';
import {receiver} from './public/wire.js';
import {api} from './load-local.mjs';

const {chromium}=createRequire(import.meta.url)('playwright');
const {prepare,peer}=partyBenchmark({study,CONFIG,receiver,api});
const sizes=process.argv.slice(2);
if(!sizes.length)sizes.push('1024x768','810x1080','390x844','844x390');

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

// Appended to this page's module only. Observe draw-start times and completed
// syncs before the click handler takes its snapshot. Never inject readings.
function observe(){
 const frames=[],times=[],frame=monitor.frame,finish=ping.finish;
 monitor.frame=(now,rate,continuing)=>{
   frames.push(now);
   return frame(now,rate,continuing);
 };
 ping.finish=(sample,cmd,total,now)=>{
   if(sample.generation===ping.begin().generation){
     times.push(total);
     if(times.length>60)times.shift();
   }
   return finish(sample,cmd,total,now);
 };
 const clipboard=navigator.clipboard;
 let writes=0,clicks=0,resets=0,sample,reset;
 window.clipboardMode=mode=>{
   Object.defineProperty(navigator,'clipboard',{configurable:true,value:mode==='missing'?undefined:{
     async writeText(text){
       writes++;
       if(mode==='denied')throw new DOMException('Test denial','NotAllowedError');
       await clipboard.writeText(text);
     }
   }});
 };
 window.readClipboard=()=>clipboard.readText();
 const value=id=>$('perf'+id).textContent;
 document.addEventListener('click',event=>{
   if(!event.isTrusted)return;
   if(event.target.closest('#perfReset')){
     frames.length=times.length=0;
     resets++;
   }
   if(event.target.closest('#perfCopy')){
     clicks++;
     sample={frames:frames.slice(),times:times.slice(),fps:value('Fps'),target:value('Target'),
       count:value('Stutters'),state:value('State'),fx:value('Fx')};
   }
 },true);
 $('perfReset').addEventListener('click',()=>{
   reset={samples:ping.summary().samples,count:value('Stutters'),fps:value('Fps'),worst:value('Worst'),
     hidden:$('perfOutput').hidden,output:$('perfOutput').value,note:value('CopyNote')};
 });
 window.audit=()=>({clicks,writes,resets,sample,reset,failures,party:snapshot?.partyVitals?.length,syncs:times.length});
 window.enter=({name,token,seq:n})=>{beginPlaying({name,gender:'หญิง'},token);seq=n+2};
}

// Recompute the one-second windows, strict >100 ms gaps and the nearest-rank
// percentile independently. Matching the complete text also checks that no
// character, request, location or account information was included.
function verify(text,{frames,times,fps,target,count,state,fx}){
 const readings=[],gaps=[];
 for(let i=1,start=0;i<frames.length;i++){
   gaps.push(frames[i]-frames[i-1]);
   const elapsed=frames[i]-frames[start];
   if(elapsed>=1000){
     readings.push(1000*(i-start)/elapsed);
     start=i;
   }
 }
 const ms=n=>n.toFixed(1)+' ms',stutters=gaps.filter(gap=>gap>100).length;
 assert.equal(target,'30');
 assert.equal(state,'กำลังเล่น');
 assert.equal(fps,readings.at(-1).toFixed(1));
 assert.equal(count,String(stutters));
 const recent=readings.slice(-20),mean=recent.reduce((a,b)=>a+b,0)/recent.length;
 const sorted=times.slice().sort((a,b)=>a-b),n=sorted.length;
 assert(n>0);
 const median=(sorted[Math.floor((n-1)/2)]+sorted[Math.floor(n/2)])/2;
 const p95=sorted[Math.ceil(n*.95)-1];
 const expected=[
   'FEED DAYS 4.89.0 · รายงานประสิทธิภาพ',
   'FPS '+fps+' / เป้า '+target+' · '+state,
   'FPS '+recent.length+' ช่วงล่าสุด · เฉลี่ย '+mean.toFixed(1)+' · ต่ำสุด '+Math.min(...recent).toFixed(1),
   'สะดุด '+count+' ครั้ง (>100 ms) · ห่างสุด '+ms(Math.max(...gaps)),
   'Ping '+n+' ตัวอย่าง · ล่าสุด '+ms(times.at(-1)),
   'ค่ากลาง '+ms(median)+' · P95 '+ms(p95),
   'เอฟเฟกต์ '+fx
 ];
 const lines=text.split('\n');
 assert.equal(lines.length,expected.length);
 expected.forEach((line,i)=>assert(lines[i]===line,'Incorrect report line '+(i+1)));
 return {fps,stutters,pingSamples:n,median:ms(median),p95:ms(p95),fx};
}

async function run(browser,size){
 assert(/^\d+x\d+$/.test(size));
 const [width,height]=size.split('x').map(Number);
 const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true});
 page.setDefaultTimeout(8000);
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 let world,db,tick;
 const server=createServer(':memory:',(w,d)=>{world=w;db=d;tick=w.tick;w.tick=()=>{}});
 let peers=[],jobs=[];
 try{
   await new Promise(done=>server.listen(0,'127.0.0.1',done));
   const port=server.address().port,origin='http://127.0.0.1:'+port;
   await db.auth({login:'localparty',password:'test-party-483'},true);
   await page.context().grantPermissions(['clipboard-read','clipboard-write'],{origin});
   await page.addInitScript(installGate);
   await page.route('**/game.js?*',async route=>{
     const response=await route.fetch();
     await route.fulfill({response,body:(await response.text())+'\n;('+observe.toString()+')()'});
   },{times:1});
   await page.goto(origin,{timeout:25000});
   await page.evaluate(()=>document.fonts.ready);
   world.tick=tick;
   const {lead,others,boss}=prepare(world,db);
   peers=others;
   jobs=peers.map((p,i)=>peer(port,p,i,boss).catch(e=>{errors.push(e.message);return 0}));
   await page.evaluate(p=>window.enter(p),lead);
   const wait=condition=>page.waitForFunction(condition,null,{polling:40});
   const audit=()=>page.evaluate(()=>window.audit());
   await wait(()=>window.audit().party===5);
   await page.tap('#menuJump');
   await page.tap('#perfPanel > summary');
   const button=page.locator('#perfCopy'),note=page.locator('#perfCopyNote'),output=page.locator('#perfOutput');
   assert.equal((await button.textContent()).trim(),'คัดลอกรายงาน');
   assert.equal(await note.getAttribute('role'),'status');
   const box=await button.boundingBox();
   assert(box.height>=40&&box.width>=40);
   assert(await page.locator('#perfPanel').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
   const sequences=new Set();
   page.on('request',r=>{
     const url=new URL(r.url());
     if(url.origin!==origin||url.pathname!=='/api/sync'||r.method()!=='POST'){
       errors.push('Unexpected network request while testing copy');
       return;
     }
     const {token,seq,...command}=r.postDataJSON();
     if(!Number.isInteger(seq)||sequences.has(seq))errors.push('Duplicate or invalid sync');
     if(/รายงานประสิทธิภาพ|perfCopy|fps|ping|stutter/i.test(url.search+JSON.stringify(command)))
       errors.push('Performance data in sync');
     sequences.add(seq);
   });
   async function reset(n){
     await page.tap('#perfReset');
     const state=await audit();
     assert.equal(state.resets,n);
     assert.deepEqual(state.reset,{samples:0,count:'0',fps:'—',worst:'—',hidden:true,output:'',note:''});
   }
   const read=()=>page.evaluate(()=>window.readClipboard());
   async function copy(mode){
     const before=await audit();
     await page.evaluate(mode=>window.clipboardMode(mode),mode);
     await button.tap();
     const after=await audit();
     assert.equal(after.clicks,before.clicks+1);
     assert.equal(after.writes,before.writes+(mode==='missing'?0:1));
     assert.equal(after.failures,0);
     if(mode==='native'){
       await wait(()=>document.getElementById('perfCopyNote').textContent==='คัดลอกรายงานแล้ว');
       assert(!await output.isVisible());
       return verify(await read(),after.sample);
     }
     await output.waitFor();
     assert.match(await note.textContent(),/แตะค้าง/);
     await output.scrollIntoViewIfNeeded();
     assert(await output.evaluate(el=>{
       const rect=el.getBoundingClientRect();
       return el.readOnly&&el.selectionStart===0&&el.selectionEnd===el.value.length&&el.value.length>0
         &&rect.left>=0&&rect.right<=innerWidth+1&&rect.top<innerHeight&&rect.bottom>0;
     }));
     return verify(await output.inputValue(),after.sample);
   }
   await reset(1);
   await wait(()=>Number(document.getElementById('perfFps').textContent)>20);
   const normal=await copy('native');
   await page.evaluate(()=>window.limitRefresh(true));
   await wait(()=>document.getElementById('perfFx').textContent.includes('ลด')&&
     Number(document.getElementById('perfFps').textContent)<10);
   // Exercise the rolling 60-sync cap once without slowing every viewport.
   if(size===sizes[0])await wait(()=>window.audit().syncs===60);
   const slow=await copy('native');
   assert(slow.stutters>normal.stutters);
   const prior=await read();
   await copy('denied');
   const frozen=await output.inputValue();
   const count=await page.locator('#perfStutters').textContent();
   await page.waitForFunction(old=>document.getElementById('perfStutters').textContent!==old,count,{polling:40});
   assert.equal(await output.inputValue(),frozen);
   await copy('missing');
   assert.equal(await read(),prior);
   await page.evaluate(()=>window.limitRefresh(false));
   await copy('native');
   await copy('denied');
   await reset(2);
   await wait(()=>Number(document.getElementById('perfFps').textContent)>20);
   const recovered=await copy('native');
   assert.deepEqual(errors,[]);
   return {size,normal,slow,recovered,taps:(await audit()).clicks,syncs:sequences.size};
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
