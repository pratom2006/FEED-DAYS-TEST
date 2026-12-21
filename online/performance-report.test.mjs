import test from 'node:test';
import assert from 'node:assert/strict';
import {frameMeter,performanceReport,installMonitor} from './public/performance-monitor.js';
import {installPing} from './public/ping.js';

function setup(write,solo=false){
 const nodes={},get=id=>nodes[id]??={setAttribute(){},select(){this.selected=true}};
 let reads=0;
 const monitor=installMonitor(get,()=>source,write);
 const ping=solo?null:installPing(get,()=>{},monitor.network);
 // Display updates only need the last five timings. Sorting all 60 samples
 // and the command groups is reserved for the requested report.
 const source=ping&&{...ping,summary:()=>{reads++;return ping.summary()}};
 monitor.settings(30,'auto','auto');
 const panel=get('perfPanel');
 panel.open=true;panel.ontoggle();
 return {monitor,ping,panel,reads:()=>reads,copy:get('perfCopy'),note:get('perfCopyNote'),
   output:get('perfOutput'),reset:get('perfReset')};
}

test('combined report uses the same displayed FPS, last 20 windows and latest 60 syncs, with no command data',async()=>{
 let text;
 const {monitor:m,ping,copy,note,output,reads}=setup(value=>{text=value});
 m.frame(0,30,true);
 m.frame(1000,30,true);
 for(let i=1;i<=19*30;i++)m.frame(1000+i*1000/30,30,true);
 for(let i=1;i<=8;i++)m.frame(20000+i*125,30,true);
 m.settings(30,'auto','light');
 for(let ms=61;ms>=1;ms--)ping.finish(ping.begin(),{token:'secret',name:'player',attack:true},ms,10000-ms);
 assert.equal(reads(),0);
 const prior=ping.summary();
 await copy.onclick();
 assert.equal(reads(),1);
 assert.equal(text,[
   'FEED DAYS 4.94.0 · รายงานประสิทธิภาพ',
   'FPS 8.0 / เป้า 30 · กำลังเล่น',
   'FPS 20 ช่วงล่าสุด · เฉลี่ย 28.9 · ต่ำสุด 8.0',
   'สะดุด 9 ครั้ง (>100 ms) · ห่างสุด 1000.0 ms',
   'Ping 60 ตัวอย่าง · ล่าสุด 1.0 ms',
   'ค่ากลาง 30.5 ms · P95 57.0 ms',
   'เอฟเฟกต์ อัตโนมัติ · ลดชั่วคราว',
   'ประเมินเบื้องต้น · เครื่องอาจวาดภาพไม่ทัน'
 ].join('\n'));
 assert.deepEqual(ping.summary(),prior);
 assert.equal(note.textContent,'คัดลอกรายงานแล้ว');
 assert.ok(!copy.disabled&&output.hidden&&!output.value);
});

test('idle, paused and solo reports distinguish unavailable data from measured zero and 15 FPS power saving',async()=>{
 const meter=frameMeter();
 const report=()=>performanceReport(meter.read(),15,'off','off',{samples:0});
 assert.match(report(),/FPS — .*ฉากนิ่ง\nสะดุด 0 ครั้ง .*ห่างสุด —\nPing — · รอข้อมูล/);
 assert.doesNotMatch(report(),/เฉลี่ย|NaN|undefined|P95/);
 for(let i=0;i<=15;i++)meter.frame(i*1000/15,15,true);
 assert.match(report(),/FPS 15.0 \/ เป้า 15 · ประหยัดพลังงาน/);
 meter.pause('paused');
 assert.match(report(),/FPS — .*พักการวัด\nFPS 1 .*ต่ำสุด 15.0/);
 let text;
 const {monitor:m,copy,reset}=setup(s=>{text=s},true);
 reset.onclick();
 m.settings(30,'light','light');
 m.frame(0,30,true);
 await copy.onclick();
 assert.match(text,/กำลังวัด/);
 assert.match(text,/Ping — · เล่นคนเดียว\nเอฟเฟกต์ แบบเบา\nประเมินเบื้องต้น · กำลังเก็บข้อมูลภาพ$/);
});

test('a denied clipboard keeps the tapped snapshot selected even as sync and frame samples change',async()=>{
 let reject,attempts=0;
 const {monitor:m,ping,copy,note,output,panel}=setup(()=>{attempts++;return new Promise((_,fail)=>{reject=fail})});
 m.frame(0,30,true);m.frame(100,30,true);
 ping.finish(ping.begin(),{},0,0);
 const pending=copy.onclick();
 assert.ok(copy.disabled);
 await copy.onclick();
 assert.equal(attempts,1);
 assert.doesNotMatch(note.textContent,/แล้ว/);
 m.frame(500,30,true);ping.finish(ping.begin(),{},900,1);
 reject(new Error('denied'));await pending;
 assert.ok(!copy.disabled&&!output.hidden&&output.selected);
 assert.match(note.textContent,/แตะค้าง/);
 assert.match(output.value,/สะดุด 0 ครั้ง .*ห่างสุด 100.0 ms\nPing 1 ตัวอย่าง · ล่าสุด 0.0 ms/);
 assert.doesNotMatch(output.value,/900/);
 panel.open=false;panel.ontoggle();
 assert.ok(output.hidden&&!output.value&&!note.textContent);
});

test('combined reset discards outstanding sync and clipboard results and clears both sample histories',async()=>{
 const writes=[];
 const {monitor:m,ping,copy,note,output,reset}=setup(text=>new Promise((resolve,reject)=>writes.push({text,resolve,reject})));
 m.frame(0,30,true);m.frame(1000,30,true);
 ping.finish(ping.begin(),{},400,0);
 const sample=ping.begin(),old=copy.onclick();
 reset.onclick();ping.finish(sample,{},600,100);
 assert.equal(ping.summary().samples,0);
 const current=copy.onclick();
 writes[0].reject();await old;
 assert.ok(copy.disabled&&output.hidden&&!output.value);
 assert.match(writes[1].text,/สะดุด 0 ครั้ง .*ห่างสุด —\nPing — · รอข้อมูล/);
 assert.doesNotMatch(writes[1].text,/เฉลี่ย/);
 m.clear();
 writes[1].resolve();await current;
 assert.ok(!copy.disabled&&output.hidden&&!output.value&&!note.textContent);
});
