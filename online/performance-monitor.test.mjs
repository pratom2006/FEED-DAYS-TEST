import test from 'node:test';
import assert from 'node:assert/strict';
import {frameMeter,installMonitor} from './public/performance-monitor.js';

test('the value is measured draw intervals per elapsed second, independent of the selected cap',()=>{
 for(const [target,actual] of [[60,50],[45,36],[30,24],[15,15]]){
   const m=frameMeter();
   for(let i=0;i<actual;i++)m.frame(i*1000/actual,target,true);
   assert.equal(m.read().fps,undefined);
   m.frame(1000,target,true);
   assert.equal(m.read().fps,actual);
   assert.equal(m.read().stutters,0);
   assert.deepEqual(m.read().history,[{fps:actual,target}]);
 }
 const m=frameMeter();
 for(let i=0;i<8;i++)m.frame(i*150,30,true);
 assert.equal(m.read().fps,7000/1050);
 assert.equal(m.read().stutters,7);
});

test('gaps strictly over 100ms count once, including a long single hitch before animation stops',()=>{
 const m=frameMeter();
 for(const t of [0,100,200,300.01,400,505])m.frame(t,30,true);
 assert.equal(m.read().stutters,2);
 m.frame(1605,30,false);
 assert.equal(m.read().stutters,3);
 assert.equal(m.read().worst,1100);
 assert.equal(m.read().phase,'idle');
 assert.equal(m.read().fps,undefined);
 for(const t of [2000,3000,11000])m.frame(t,30,false);
 m.frame(20000,30,true);
 assert.equal(m.read().stutters,3);
 m.pause('paused');m.frame(60000,30,true);
 assert.equal(m.read().stutters,3);
 m.frame(60150,15,true);
 assert.equal(m.read().stutters,3);
 m.frame(60450,15,true);
 assert.equal(m.read().stutters,4);
 m.reset();
 assert.equal(m.read().stutters+m.read().history.length+m.read().worst,0);
 assert.equal(m.read().fps,undefined);
});

test('chart holds only twenty complete windows, each with its own target',()=>{
 const m=frameMeter();
 for(let i=0;i<=30;i++)m.frame(i*1000/30,30,true);
 for(let i=0;i<=20*15;i++)m.frame(2000+i*1000/15,15,true);
 const {history,stutters}=m.read();
 assert.equal(history.length,20);
 assert.ok(history.every(({fps,target})=>fps===15&&target===15));
 assert.equal(stutters,0);
 m.pause('paused');
 assert.deepEqual(m.read().history,history);
 m.reset();assert.equal(m.read().history.length,0);
});

test('unused DOM stays quiet, opening and pinning reveal live values, and reset clears both views',()=>{
 const dom={},get=id=>dom[id]??={setAttribute(k,v){this[k]=v},getAttribute(k){return this[k]}};
 const m=installMonitor(get),panel=get('perfPanel'),pin=get('perfPin');
 m.settings(30,'auto','auto');
 for(let i=0;i<=30;i++)m.frame(i*1000/30,30,true);
 m.settings(30,'auto','light');
 for(let i=1;i<=8;i++)m.frame(1000+i*125,30,true);
 assert.equal(dom.perfFps,undefined);
 assert.equal(dom.perfHudFps,undefined);
 assert.equal(dom.perfLow,undefined);
 panel.open=true;panel.ontoggle();
 assert.equal(dom.perfFps.textContent,'8.0');
 assert.equal(dom.perfWorst.textContent,'125.0 ms');
 assert.equal(dom.perfStutters.textContent,'8');
 assert.equal(dom.perfFx.textContent,'อัตโนมัติ · ลดชั่วคราว');
 assert.ok(dom.perfLow.d&&dom.perfSteady.d);
 pin.checked=true;pin.onchange();
 assert.equal(dom.perfHud.hidden,false);
 assert.equal(dom.perfHudFps.textContent,'8.0');
 assert.equal(dom.perfShort.textContent,'ลด');
 assert.equal(dom.perfHudStutters.textContent,'8');
 get('perfReset').onclick();
 assert.equal(dom.perfHudFps.textContent,'—');
 assert.equal(dom.perfStutters.textContent,'0');
 assert.equal(dom.perfHudStutters.textContent,'0');
 assert.equal(dom.perfLow.d+dom.perfSteady.d,'');
 assert.equal(dom.perfHudFx.textContent,'ลดชั่วคราว');
 m.frame(5000,30,false);get('perfReset').onclick();
 assert.equal(dom.perfState.textContent,'ฉากนิ่ง');
 m.clear();
 assert.ok(dom.perfHud.hidden&&!panel.open&&!pin.checked);
});
