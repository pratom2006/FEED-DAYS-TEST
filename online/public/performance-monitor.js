// Draw-start intervals on the client's monotonic clock. Only bridge frames
// when the preceding frame explicitly requested more animation. Never start
// another animation loop, sample sync latency, or charge time spent paused.
const historySize=20,threshold=100;
export function frameMeter(){
 const history=[];
 let previous,start,intervals,rate,reading,stutters=0,worst=0,phase='idle';
 function pause(state='idle'){
   previous=start=reading=undefined;
   intervals=0;
   phase=state;
 }
 function reset(){
   stutters=worst=0;
   history.length=0;
   pause(phase==='active'?'waiting':phase);
 }
 function frame(now,target,continuing){
   if(rate!==target){
     rate=target;
     pause('waiting');
   }
   let changed=false;
   if(previous!==undefined){
     const gap=now-previous;
     if(gap>threshold){stutters++;changed=true}
     worst=Math.max(worst,gap);
     intervals++;
     const elapsed=now-start;
     if(elapsed>=1000){
       reading=intervals*1000/elapsed;
       if(history.length===historySize)history.shift();
       history.push({fps:reading,target});
       intervals=0;
       start=now;
       changed=true;
     }
   }
   if(!continuing){
     changed||=phase!=='idle';
     pause();
   }else{
     if(previous===undefined){start=now;phase='active';changed=true}
     previous=now;
   }
   return changed;
 }
 function read(){
   return {fps:reading,rate,phase,stutters,worst,history:history.slice()};
 }
 return {frame,pause,reset,read};
}

const manual={full:'เต็มรูปแบบ',light:'แบบเบา',off:'ปิด'};
const compact={full:'เต็ม',light:'เบา',off:'ปิด'};
function stateLabel(s){
 return s.phase==='idle'?'ฉากนิ่ง':s.phase==='paused'?'พักการวัด':
   s.fps===undefined?'กำลังวัด':s.rate===15?'ประหยัดพลังงาน':'กำลังเล่น';
}
function effectLabel(selected,effective){
 if(selected!=='auto')return manual[effective];
 return effective==='light'?'อัตโนมัติ · ลดชั่วคราว':'อัตโนมัติ · ปกติ';
}
const decimal=n=>Number.isFinite(n)?n.toFixed(1):'—';
const gapLabel=worst=>worst?decimal(worst)+' ms':'—';

// Read the two bounded histories only on request. Keep the clipboard payload
// independent of the player, the DOM, and raw sync requests.
export function performanceReport(s,target,selected,effective,ping){
 const lines=['FEED DAYS 4.89.0 · รายงานประสิทธิภาพ',
   'FPS '+decimal(s.fps)+' / เป้า '+(target??'—')+' · '+stateLabel(s)];
 const values=s.history.map(row=>row.fps);
 if(values.length){
   const avg=values.reduce((sum,n)=>sum+n,0)/values.length;
   lines.push('FPS '+values.length+' ช่วงล่าสุด · เฉลี่ย '+decimal(avg)+' · ต่ำสุด '+decimal(Math.min(...values)));
 }
 lines.push('สะดุด '+s.stutters+' ครั้ง (>'+threshold+' ms) · ห่างสุด '+gapLabel(s.worst));
 if(ping?.samples){
   lines.push('Ping '+ping.samples+' ตัวอย่าง · ล่าสุด '+decimal(ping.last)+' ms',
     'ค่ากลาง '+decimal(ping.mid)+' ms · P95 '+decimal(ping.p95)+' ms');
 }else lines.push(ping?'Ping — · รอข้อมูล':'Ping — · เล่นคนเดียว');
 lines.push('เอฟเฟกต์ '+effectLabel(selected,effective));
 return lines.join('\n');
}

export function installMonitor(get,getPing=()=>null,write=text=>navigator.clipboard.writeText(text)){
 const meter=frameMeter();
 const panel=get('perfPanel'),pin=get('perfPin'),hud=get('perfHud');
 const copy=get('perfCopy'),note=get('perfCopyNote'),output=get('perfOutput');
 let generation=0;
 let selected='auto',effective='auto',target;
 function text(id,value){
   const el=get(id);
   if(el.textContent!==value)el.textContent=value;
 }
 function chart(history){
   // Twenty bars maximum, painted only while the menu is expanded.
   // Height is FPS relative to each sample's own target, including 15 FPS.
   let steady='',low='';
   for(let i=0;i<history.length;i++){
     const {fps,target}=history[i],ratio=fps/target;
     const d='M'+((historySize-history.length+i)*10+5)+' 30V'+Math.max(1,30-Math.round(ratio*29));
     if(ratio<.8)low+=d;
     else steady+=d;
   }
   for(const [id,d] of [['perfSteady',steady],['perfLow',low]]){
     const path=get(id);
     if(path.getAttribute?.('d')!==d)path.setAttribute('d',d);
   }
 }
 function paint(){
   if(!panel.open&&hud.hidden)return;
   const s=meter.read(),auto=selected==='auto',light=auto&&effective==='light';
   const value=decimal(s.fps);
   const count=String(s.stutters);
   if(!hud.hidden){
     text('perfHudFps',value);
     text('perfHudStutters',count);
     const label=auto?(light?'ลดชั่วคราว':'ปกติ'):compact[effective];
     text('perfHudFx',label);
     text('perfShort',light?'ลด':label);
   }
   if(!panel.open)return;
   text('perfState',stateLabel(s));
   text('perfFps',value);
   text('perfStutters',count);
   text('perfFx',effectLabel(selected,effective));
   text('perfTarget',String(target));
   text('perfWorst',gapLabel(s.worst));
   chart(s.history);
 }
 function settings(rate,mode,detail){
   if(rate===target&&mode===selected&&detail===effective)return;
   if(rate!==target)meter.pause('waiting');
   target=rate;selected=mode;effective=detail;
   paint();
 }
 function frame(now,rate,continuing){
   if(meter.frame(now,rate,continuing))paint();
 }
 function pause(){
   meter.pause('paused');
   paint();
 }
 function clearCopy(){
   generation++;
   copy.disabled=false;
   note.textContent=output.value='';
   output.hidden=true;
 }
 copy.onclick=async()=>{
   if(copy.disabled)return;
   clearCopy();
   const start=generation;
   const report=performanceReport(meter.read(),target,selected,effective,getPing()?.summary());
   copy.disabled=true;
   note.textContent='กำลังคัดลอก…';
   try{
     // Write within the original tap so browsers can use transient activation.
     await write(report);
     if(start===generation){
       note.textContent='คัดลอกรายงานแล้ว';
       note.scrollIntoView?.({block:'nearest'});
     }
   }catch{
     if(start!==generation)return;
     note.textContent='แตะค้างที่ข้อความแล้วเลือกคัดลอก';
     output.value=report;
     output.hidden=false;
     output.focus?.({preventScroll:true});
     output.select();
     output.setSelectionRange?.(0,report.length);
     output.scrollIntoView?.({block:'nearest'});
   }finally{
     if(start===generation)copy.disabled=false;
   }
 };
 function clear(){
   clearCopy();
   hud.hidden=true;
   panel.open=pin.checked=false;
   meter.reset();
 }
 panel.ontoggle=()=>{if(!panel.open)clearCopy();paint()};
 panel.onkeydown=e=>{if(e.key===' ')e.stopPropagation()};
 pin.onchange=()=>{hud.hidden=!pin.checked;paint()};
 get('perfReset').onclick=()=>{clearCopy();meter.reset();getPing()?.reset();paint()};
 clear();
 return {frame,settings,pause,clear};
}
