import test from 'node:test';
import assert from 'node:assert/strict';
import {frameMeter,assessPerformance,installMonitor} from './public/performance-monitor.js';
import {pingHistory,installPing} from './public/ping.js';

function windows(rates,target=30,m=frameMeter(),start=0){
 m.frame(start,target,true);
 for(const fps of rates){
   for(let i=1;i<=fps;i++)m.frame(start+i*1000/fps,target,true);
   start+=1000;
 }
 return m;
}
function timings(...pairs){
 const h=pingHistory();
 for(const [ms,duration] of pairs)h.record(ms,duration===undefined?null:'app;dur='+duration,{});
 return h;
}
const fast=[10,1],slow=[250,2],app=[250,180],unknown=[250];
const five=pair=>timings(...Array(5).fill(pair));
const state=(m,h)=>assessPerformance(m.read(),h?.timing()).state;

test('wait for uninterrupted frame windows and online syncs, but do not wait for syncs in solo',()=>{
 const m=windows([30,30]);
 assert.equal(state(m,five(slow)),'waiting');
 for(let i=1;i<=30;i++)m.frame(2000+i*1000/30,30,true);
 assert.equal(state(m,timings(slow,slow,slow,slow)),'waiting');
 assert.equal(state(m),'stable');
 assert.match(assessPerformance(m.read()).advice,/เล่นคนเดียว/);
 assert.equal(state(m,five(fast)),'stable');
});

test('each FPS sample uses the actual cap and the 80% threshold is strict',()=>{
 for(const target of [15,30,45,60]){
   const boundary=target*.8;
   assert.equal(state(windows([target,boundary,boundary-1],target),five(fast)),'stable');
   assert.equal(state(windows([boundary-1,target,boundary-1],target),five(fast)),'frame');
 }
 assert.equal(state(windows([15,15,15],15)),'stable');
 assert.equal(state(windows([15,15,15],30)),'frame');
});

test('two long gaps can signal a frame problem even with high average FPS and expire from the rolling window',()=>{
 const m=frameMeter();
 m.frame(0,30,true);
 for(let i=0;i<6;i++){
   const gap=i<2?101:100;
   for(let j=0;j<=26;j++)m.frame(i*1000+gap+(1000-gap)*j/26,30,true);
   if(i===2)assert.equal(state(m,five(fast)),'frame');
   if(i>=3)assert.equal(state(m,five(fast)),'stable');
 }
 assert.equal(m.read().stutters,2);
 assert.ok(m.read().history.every(w=>w.fps===27));
});

test('pausing, going idle, changing targets and resetting all invalidate earlier evidence',()=>{
 const m=windows([8,8,8]);
 assert.equal(state(m),'frame');
 m.pause('paused');
 assert.equal(state(m),'waiting');
 assert.equal(m.read().history.length,3);
 windows([30,30],30,m,8000);
 assert.equal(state(m),'waiting');
 m.frame(10100,30,false);
 assert.equal(m.read().recent.length,0);
 windows([30,30,30],30,m,13000);
 assert.equal(state(m),'stable');
 m.frame(16500,15,true);
 assert.equal(state(m),'waiting');
 assert.ok(m.read().stutters>0);
 m.reset();
 assert.equal(m.read().recent.length,0);
 assert.equal(m.read().stutters,0);
});

test('a single Ping spike or high P95 cannot outweigh the last five samples',()=>{
 const m=windows([30,30,30]),h=five(slow);
 assert.equal(state(m,h),'network');
 for(let i=0;i<3;i++)h.record(10,'app;dur=1',{});
 assert.equal(h.summary().p95,250);
 assert.equal(state(m,h),'stable');
 assert.equal(state(m,timings(fast,fast,slow,slow,[149.99,1])),'stable');
 assert.equal(state(m,timings(fast,fast,slow,slow,[150,30])),'network');
 h.clear();
 assert.equal(state(m,h),'waiting');
});

test('require a majority of paired timings for server or network hints, and never infer them from missing headers',()=>{
 const m=windows([30,30,30]);
 for(const [h,expected] of [
   [five(app),'server'],[five([200,120]),'server'],[five([200,40]),'network'],
   [five([200,80]),'latency'],[five(unknown),'latency'],[five([200,210]),'latency'],
   [timings(slow,slow,app,app,unknown),'latency'],[timings(slow,slow,slow,app,app),'network'],
   [timings(app,app,app,fast,fast),'server']
 ]){
   assert.equal(state(m,h),expected);
   assert.deepEqual(h.summary().timing,h.timing());
 }
});

test('mixed symptoms never pin blame on the connection, even with little measured server work',()=>{
 const m=windows([8,8,8]);
 for(const h of [five(app),five(slow),five(unknown)])assert.equal(state(m,h),'mixed');
 assert.equal(state(m,five(fast)),'frame');
 assert.equal(state(m),'frame');
});

test('visible diagnosis and copied snapshot agree after each sync, including Ping-only reset and late replies',async()=>{
 const nodes={},get=id=>nodes[id]??={setAttribute(k,v){this[k]=v}};
 let text;
 const monitor=installMonitor(get,()=>ping,value=>{text=value});
 const ping=installPing(get,()=>{},monitor.network);
 monitor.settings(30,'auto','auto');
 windows([30,30,30],30,monitor);
 const send=([ms,duration])=>ping.finish({...ping.begin(),header:'app;dur='+duration},{token:'private'},ms,10);
 for(let i=0;i<5;i++)send(fast);
 assert.equal(nodes.perfAnalysis,undefined);
 const panel=get('perfPanel');
 panel.open=true;panel.ontoggle();
 async function verify(expected){
   assert.equal(get('perfAnalysis')['data-state'],expected);
   await get('perfCopy').onclick();
   assert.equal(text.split('\n').at(-1),'ประเมินเบื้องต้น · '+get('perfDiagnosis').textContent);
   assert.doesNotMatch(text,/private|undefined|NaN/);
 }
 await verify('stable');
 for(const pair of [app,app,app])send(pair);
 await verify('server');
 const stale=ping.begin();
 get('pingReset').onclick();
 ping.finish(stale,{},1900,20);
 await verify('waiting');
 for(let i=0;i<5;i++)send(unknown);
 await verify('latency');
 for(let i=0;i<5;i++)send(slow);
 await verify('network');
 get('perfReset').onclick();
 await verify('waiting');
});
