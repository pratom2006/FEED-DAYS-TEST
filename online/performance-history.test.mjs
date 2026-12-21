import test from 'node:test';
import assert from 'node:assert/strict';
import {frameMeter,installMonitor,performanceReport} from './public/performance-monitor.js';
import {pingHistory} from './public/ping.js';

test('consecutive gaps share the first observation, a normal frame starts a new burst and totals still count gaps',()=>{
 let time=500,reads=0;
 const ping=pingHistory();
 for(let i=0;i<5;i++)ping.record(210,'app;dur=190',{});
 const meter=frameMeter(()=>{reads++;return ping.timing()},()=>time);
 for(const t of [0,100,201])meter.frame(t,30,true);
 const first=meter.read().events;
 assert.deepEqual(first,[{at:500,cause:'เซิร์ฟเวอร์อาจตอบช้า',count:1,worst:101}]);
 time=800;
 for(let i=0;i<5;i++)ping.record(180,'app;dur=5',{});
 for(const t of [501,630,730,850])meter.frame(t,30,true);
 assert.equal(reads,2);
 assert.equal(first[0].count,1);
 const s=meter.read();
 assert.deepEqual(s.events,[
   {at:800,cause:'เครือข่ายอาจหน่วง',count:1,worst:120},
   {...first[0],count:3,worst:300}
 ]);
 assert.equal(s.stutters,4);
 assert.equal(s.worst,300);
});

test('only the last ten bursts remain, newest first, including on a long session',()=>{
 let time=0,t=0;
 const meter=frameMeter(()=>null,()=>++time);
 meter.frame(t,60,true);
 for(let i=0;i<10000;i++){
   meter.frame(t+=120,60,true);
   meter.frame(t+=17,60,true);
 }
 const s=meter.read();
 assert.equal(s.stutters,10000);
 assert.deepEqual(s.events.map(e=>e.at),[10000,9999,9998,9997,9996,9995,9994,9993,9992,9991]);
 assert.ok(s.events.every(e=>e.count===1&&!/Ping|เครือข่าย|เซิร์ฟเวอร์/.test(e.cause)));
 meter.reset();
 meter.frame(t+10000,60,true);
 assert.deepEqual(meter.read().events,[]);
});

test('the last draw counts, idle time, background and cap transitions never join bursts',()=>{
 const meter=frameMeter();
 meter.frame(0,30,true);
 meter.frame(140,30,false);
 meter.frame(10000,30,true);
 meter.frame(10140,30,true);
 meter.pause('paused');
 meter.frame(20000,30,true);
 meter.frame(20140,30,true);
 meter.frame(24000,15,true);
 meter.frame(24140,15,true);
 const s=meter.read();
 assert.deepEqual(s.events.map(e=>e.count),[1,1,1,1]);
 assert.equal(s.worst,140);
});

test('incomplete samples, mixed symptoms and missing server timing do not assign blame',()=>{
 const ping=pingHistory(),meter=frameMeter(ping.timing);
 for(let i=0;i<4;i++)ping.record(200,'app;dur=1',{});
 for(const t of [0,110,150])meter.frame(t,30,true);
 assert.match(meter.read().events[0].cause,/ข้อมูลยังไม่พอ/);
 for(let i=0;i<5;i++)ping.record(200,null,{});
 for(const t of [300,400])meter.frame(t,30,true);
 assert.match(meter.read().events[0].cause,/ยังแยกสาเหตุไม่ได้/);
 for(let t=500;t<=3100;t+=100)meter.frame(t,30,true);
 meter.frame(3300,30,true);
 const stored=meter.read().events[0];
 assert.equal(stored.cause,'ภาพสะดุดและ Ping สูง');
 ping.clear();
 meter.pause();
 assert.deepEqual(meter.read().events[0],stored);
 assert.doesNotMatch(performanceReport(meter.read(),30,'auto','auto',ping.summary()),/ภาพสะดุดและ Ping สูง|ประวัติ|\d\d:\d\d:\d\d/);
});

test('only an open history paints rows, which are reused, reset and removed on character exit',()=>{
 const node=()=>({children:[],setAttribute(){},append(...items){this.children.push(...items)},
   replaceChildren(){this.children=[]}});
 const nodes={},get=id=>nodes[id]??=node();
 const monitor=installMonitor(get);
 const panel=get('perfPanel'),history=get('perfHistory'),list=get('perfEvents');
 monitor.settings(30,'auto','auto');
 monitor.frame(0,30,true);
 monitor.frame(140,30,true);
 panel.open=true;panel.ontoggle();
 assert.equal(get('perfHistoryCount').textContent,'1 ช่วง');
 assert.equal(list.children.length,0);
 list.ownerDocument={createElement:node};
 history.open=true;history.ontoggle();
 const row=list.children[0];
 assert.match(row.children[0].textContent,/^\d\d:\d\d:\d\d$/);
 assert.equal(row.children[1].textContent,'140.0 ms');
 monitor.frame(320,30,true);
 assert.equal(list.children[0],row);
 assert.equal(row.children[1].textContent,'2 ครั้ง · สูงสุด 180.0 ms');
 get('perfReset').onclick();
 assert.equal(list.children.length,0);
 assert.equal(get('perfHistoryCount').textContent,'0 ช่วง');
 monitor.frame(500,30,true);monitor.frame(720,30,true);
 assert.equal(list.children.length,1);
 monitor.clear();
 assert.equal(list.children.length,0);
 assert.equal(get('perfHistoryCount').textContent,'0 ช่วง');
 assert.ok(!panel.open&&!history.open);
});
