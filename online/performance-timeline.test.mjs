import test from 'node:test';
import assert from 'node:assert/strict';
import {timelineBuffer,plotTimeline} from './public/performance-timeline.js';
import {installMonitor} from './public/performance-monitor.js';
import {installPing} from './public/ping.js';

test('pair peaks by clock second, never by sample number or last known ping',()=>{
 const data=timelineBuffer();
 assert.deepEqual(data.snapshot(),[]);
 data.frame(1000,100);
 data.ping(1400,60);
 data.ping(1999.99,0);
 data.frame(2000,101);
 data.frame(2001,210);
 data.frame(2050,50);
 data.ping(2100,340);
 data.ping(2200,10);
 data.frame(3300,145);
 data.ping(5000,0);
 const rows=data.snapshot();
 assert.deepEqual(rows.slice(-5),[
   {second:1,gap:0,ping:60},
   {second:2,gap:210,ping:340},
   {second:3,gap:145,ping:null},
   {second:4,gap:null,ping:null},
   {second:5,gap:null,ping:0}
 ]);
 data.clearPing();
 assert.ok(data.snapshot().every(row=>row.ping===null));
 assert.equal(data.snapshot().at(-4).gap,210);
 assert.equal(rows.at(-4).ping,340);
});

test('missing seconds break the trace and single points remain distinct from missing data',()=>{
 const data=timelineBuffer();
 data.ping(4000,100);data.ping(5000,200);
 data.frame(6000,400);data.ping(7000,0);
 const plot=plotTimeline(data.snapshot());
 assert.equal(plot.scale,400);
 assert.equal(plot.bars,'M285 104V4');
 assert.equal(plot.trace,'M265 79L275 54M295 104');
 assert.equal(plot.dots.match(/M/g).length,3);
 data.ping(7400,450.1);
 assert.equal(plotTimeline(data.snapshot()).scale,500);
});

test('ring expires both sources after 30 seconds, including long pauses and late stale samples',()=>{
 const data=timelineBuffer();
 for(const n of [NaN,Infinity,-1]){
   data.frame(n,120);data.ping(n,10);
   data.frame(100,n);data.ping(100,n);
 }
 assert.deepEqual(data.snapshot(),[]);
 for(let i=0;i<36000;i++){
   data.ping(i*1000,i);
   data.frame(i*1000+800,180);
 }
 const rows=data.snapshot();
 assert.equal(rows.length,30);
 assert.equal(rows[0].ping,35970);
 data.frame(80000000,20);
 data.ping(1000,500);
 assert.deepEqual(data.snapshot().filter(r=>r.gap!==null||r.ping!==null),[{second:80000,gap:0,ping:null}]);
 data.clear();
 assert.deepEqual(data.snapshot(),[]);
});

// Put synthetic samples 50 ms into a local clock second, away from the
// boundary, even when performance.timeOrigin has a fractional part.
const start=2050-performance.timeOrigin%1000;
function fixture(solo=false){
 const nodes={},get=id=>nodes[id]??={
   setAttribute(key,val){this[key]=val},getAttribute(key){return this[key]},
   getBoundingClientRect(){return {left:11,width:180}}
 };
 let ping;
 const meter=installMonitor(get,()=>ping);
 if(!solo)ping=installPing(get,()=>{},meter.network);
 meter.settings(30,'auto','auto');
 const panel=get('perfPanel'),seek=get('perfSeek'),pin=get('perfPin');
 const open=()=>{panel.open=true;panel.ontoggle()};
 const sync=(now,ms)=>ping.finish(ping.begin(),{token:'private'},ms,now);
 return {meter,ping,sync,open,panel,seek,pin,get};
}

test('opening the graph reveals measured gaps while closed, taps hold both readings and the HUD stays live',()=>{
 const {get,open,meter,sync,seek,pin}=fixture();
 meter.frame(start,30,true);
 meter.frame(start+150,30,true);
 sync(start+300,240);
 assert.equal(get('perfGapBars').d,'');
 assert.equal(get('perfPingTrace').d,'');
 open();
 const point=get('perfPoint');
 assert.equal(point.textContent,'สะดุด 150.0 ms · Ping 240.0 ms');
 assert.equal(get('perfPingLegend').hidden,false);
 assert.equal(get('perfPointTime').textContent,new Date(performance.timeOrigin+start).toTimeString().slice(0,8));
 pin.checked=true;pin.onchange();
 const old=get('perfPingTrace').d;
 seek.onpointerup({clientX:188,button:0});
 assert.equal(get('perfLive').disabled,false);
 sync(start+1100,420);
 assert.equal(get('perfPingTrace').d,old);
 assert.notEqual(get('perfMiniPingTrace').d,old);
 assert.equal(point.textContent,'สะดุด 150.0 ms · Ping 240.0 ms');
 get('perfLive').onclick();
 assert.equal(get('perfPingTrace').d,get('perfMiniPingTrace').d);
 assert.equal(point.textContent,'ภาพ — · Ping 420.0 ms');
 seek.value='28';seek.oninput();
 assert.equal(point.textContent,'สะดุด 150.0 ms · Ping 240.0 ms');
 assert.match(seek['aria-valuetext'],/150\.0 ms/);
});

test('every tapped column maps to its center on a narrow screen, including the current value',()=>{
 const {meter,open,seek,get}=fixture(true);
 meter.frame(start,30,true);
 meter.frame(start+120,30,true);
 open();
 for(let i=0;i<30;i++){
   seek.onpointerup({clientX:11+(i+.5)*6,button:0});
   assert.equal(seek.value,String(i));
   assert.equal(get('perfCursor').x,String(i*10));
   assert.equal(get('perfTimeline')['data-held'],'true');
   get('perfLive').onclick();
 }
 assert.equal(get('perfPoint').textContent,'สะดุด 120.0 ms');
 assert.equal(get('perfPingLegend').hidden,true);
 assert.equal(get('perfPingTrace').d,'');
});

test('manual resets, stale replies and character exit cannot repopulate an old chart',()=>{
 const {meter,ping,sync,get,seek,open,pin}=fixture();
 open();pin.checked=true;pin.onchange();
 meter.frame(start,30,true);meter.frame(start+120,30,true);
 sync(start+410,155);
 const old=ping.begin();
 seek.oninput();
 get('pingReset').onclick();
 ping.finish(old,{},800,start+820);
 assert.equal(get('perfPingTrace').d,'');
 assert.notEqual(get('perfGapBars').d,'');
 assert.equal(get('perfPoint').textContent,'สะดุด 120.0 ms · Ping —');
 for(const reset of [get('perfReset').onclick,meter.clear]){
   sync(start+1000,220);
   seek.oninput();
   reset();
   for(const key of ['GapBars','PingTrace','PingDots']){
     assert.equal(get('perf'+key).d,'');
     assert.equal(get('perfMini'+key).d,'');
   }
   assert.equal(get('perfLive').disabled,true);
   assert.equal(seek.disabled,true);
   assert.equal(get('perfPointTime').textContent,'—');
 }
});

test('pause, idle and cap switches never turn intentional gaps into stalls',()=>{
 const {meter,open,get}=fixture(true);
 open();
 meter.frame(start,30,true);
 meter.pause();
 meter.frame(start+60000,30,true);
 meter.frame(start+62000,15,true);
 meter.frame(start+62065,15,false);
 meter.frame(start+68000,15,true);
 assert.equal(get('perfGapBars').d,'');
 assert.equal(get('perfStutters').textContent,'0');
});
