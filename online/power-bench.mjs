// Local only. Use the same probe and device settings against both checkouts.
// CHROMIUM_BIN=/path/to/chromium node online/power-bench.mjs [1080x810] [--fps=30] [--save] [--root=../base485/online]
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {setTimeout as sleep} from 'node:timers/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const {chromium}=createRequire(import.meta.url)('playwright');
const args=process.argv.slice(2),save=args.includes('--save');
const fps=Number(args.find(a=>a.startsWith('--fps='))?.slice(6)??30);
const root=args.find(a=>a.startsWith('--root='))?.slice(7);
const dir=root?pathToFileURL(resolve(root)+'/'):new URL('.',import.meta.url);
const {createServer}=await import(new URL('server.mjs',dir));
const {default:{version}}=await import(new URL('package.json',dir),{with:{type:'json'}});
const sizes=args.filter(a=>!a.startsWith('--'));
if(!sizes.length)sizes.push('1080x810');
assert([30,45,60].includes(fps));
assert(args.every(a=>/^([1-9]\d*x[1-9]\d*|--save|--fps=\d+|--root=.+)$/.test(a)));

// Observe real draw starts and /sync request starts, without modifying the
// browser or simulation clocks. JS draw time includes canvas submission.
const probe=`
const realDraw=draw,realSync=sync;
let sample;
document.addEventListener('pointerdown',()=>{
 if(sample)sample.touchAt=performance.now();
},true);
draw=function(...a){
 const t=performance.now();
 realDraw(...a);
 if(sample)sample.frames.push([t,performance.now()-t,typeof paintRate==='number'?paintRate:fps]);
};
sync=function(...a){
 if(sample)sample.syncs++;
 return realSync(...a);
};
window.enterPower=(token)=>beginPlaying({name:'ลม',gender:'หญิง'},token);
window.readyPower=()=>snapshot?.world.map==='meadow'&&snapshot.herd.length>0&&!away&&!failures;
window.readPower=(start)=>{
 const me=localPlayer(snapshot),slime=snapshot.herd.find(row=>row[0]===1);
 const state={x:me.x,y:me.y,slimeHP:slime?.[4]??0,herd:snapshot.herd.length,
   fps,powerSave:document.getElementById('powerSave')?.checked??false,failed:failures};
 const now=performance.now();
 if(start){sample={frames:[],syncs:0,initial:state,start:now};return}
 const result={...sample,final:state,elapsed:now-sample.start};
 sample=null;
 return result;
};
`;
const round=x=>Math.round(x*100)/100;

function summarize({frames,syncs,touchAt,elapsed,initial,final},before,after){
 const times=frames.map(f=>f[1]),gaps=frames.slice(1).map((f,i)=>f[0]-frames[i][0]).sort((a,b)=>a-b);
 const pct=p=>gaps.length?round(gaps[Math.ceil(p*gaps.length)-1]):null;
 const cpu=key=>round((after[key]-before[key])*1000);
 const wake=frames.find(f=>f[0]>=touchAt);
 if(touchAt!==undefined)assert.equal(wake?.[2],fps,'first draw after touch must use full rate');
 assert.equal(initial.failed+final.failed,0);
 assert.equal(final.fps,fps);assert.equal(final.powerSave,save);
 return {elapsedMs:round(elapsed),draws:frames.length,drawsPerSecond:round(frames.length*1000/elapsed),
   rates:[...new Set(frames.map(f=>f[2]))],touchToDrawMs:wake?round(wake[0]-touchAt):null,
   gapMs:{p50:pct(.5),p95:pct(.95),max:pct(1)},drawJsMs:round(times.reduce((a,b)=>a+b,0)),
   rendererCpuMs:cpu('ProcessTime'),mainThreadCpuMs:cpu('ThreadTime'),syncs,
   herd:final.herd,moved:round(Math.hypot(final.x-initial.x,final.y-initial.y)),slimeDamage:initial.slimeHP-final.slimeHP};
}

async function run(browser,size){
 const [width,height]=size.split('x').map(Number);
 const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true});
 page.setDefaultTimeout(5000);
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 let world,db;
 const server=createServer(':memory:',(w,d)=>{world=w;db=d});
 try{
   await new Promise(done=>server.listen(0,'127.0.0.1',done));
   await db.auth({login:'localpower',password:'test-tablet-486'},true);
   assert(db.create('localpower',{slot:0,name:'ลม',gender:'หญิง'}));
   await page.route('**/game.js?*',async route=>{
     const response=await route.fetch();
     await route.fulfill({response,body:(await response.text())+probe});
   },{times:1});
   await page.addInitScript(({fps,save})=>{
     localStorage.setItem('feed-days.fps',String(fps));
     if(save)localStorage.setItem('feed-days.powerSave','1');
   },{fps,save});
   await page.goto('http://127.0.0.1:'+server.address().port);
   const cdp=await page.context().newCDPSession(page);
   await cdp.send('Performance.enable',{timeDomain:'threadTicks'});
   // CDP measures CPU for the isolated renderer process and its main
   // thread (a subset). Neither represents whole-device power or GPU use.
   async function cpu(){
     const {metrics}=await cdp.send('Performance.getMetrics');
     const m=Object.fromEntries(metrics.map(({name,value})=>[name,value]));
     assert(Number.isFinite(m.ProcessTime)&&Number.isFinite(m.ThreadTime));
     return m;
   }
   async function sample(duration,action){
     const before=await cpu();
     await page.evaluate(()=>window.readPower(true));
     if(action)await action();
     await sleep(duration);
     const data=await page.evaluate(()=>window.readPower(false));
     return summarize(data,before,await cpu());
   }
   // Spawn at the normal meadow entrance. Only passive slimes are in reach.
   const hero=world.join('ลม',db.load('localpower',0),'meadow');
   await page.evaluate(token=>window.enterPower(token),hero.token);
   await page.waitForFunction(()=>window.readyPower());
   await sleep(2400);
   async function point(selector,dx=0){
     const r=await page.locator(selector).boundingBox();
     return {x:r.x+r.width*(.5+dx),y:r.y+r.height/2};
   }
   const stick=await point('#stick',.32),attack=await point('#attack');
   const touch=p=>cdp.send('Input.dispatchTouchEvent',{type:p?'touchStart':'touchEnd',touchPoints:p?[p]:[]});
   const idle=await sample(5000);
   const movement=await sample(600,()=>touch(stick));
   await touch();
   const combat=await sample(2200,()=>touch(attack));
   await touch();
   await sleep(2850);
   const recovered=await sample(2000);
   // Exercise the game's actual visibility handler. This emulates the event,
   // not the operating system's suspension of a background browser process.
   const hide=hidden=>page.evaluate(value=>{
     if(value)Object.defineProperty(document,'hidden',{configurable:true,value:true});
     else delete document.hidden;
     document.dispatchEvent(new Event('visibilitychange'));
   },hidden);
   await hide(true);
   await sleep(200);
   const hidden=await sample(1000);
   await hide(false);
   const restored=await sample(600);
   for(const s of [idle,movement,combat,recovered,restored])assert(s.syncs>0&&s.draws>0&&s.herd>0);
   assert.equal(idle.moved+recovered.moved,0);assert(movement.moved>20&&combat.slimeDamage>0);
   assert.equal(hidden.draws+hidden.syncs,0);
   assert.deepEqual(idle.rates,[save?15:fps]);assert.deepEqual(recovered.rates,idle.rates);
   assert(movement.touchToDrawMs!==null&&combat.touchToDrawMs!==null);
   assert.deepEqual(combat.rates,[fps]);
   assert.deepEqual(errors,[]);
   return {size,fps,powerSave:save,idle,movement,combat,recovered,hidden,restored};
 }finally{
   await page.close();server.closeAllConnections();await new Promise(done=>server.close(done));
 }
}

const browser=await chromium.launch({executablePath:process.env.CHROMIUM_BIN,headless:true});
try{
 const runs=[];
 for(const size of sizes)runs.push(await run(browser,size));
 console.log(JSON.stringify({version,node:process.version,chromium:browser.version(),runs},null,2));
}finally{await browser.close()}
