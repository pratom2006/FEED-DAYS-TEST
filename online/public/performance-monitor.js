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
export function installMonitor(get){
 const meter=frameMeter();
 const panel=get('perfPanel'),pin=get('perfPin'),hud=get('perfHud');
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
   const value=s.fps===undefined?'—':s.fps.toFixed(1);
   const count=String(s.stutters);
   if(!hud.hidden){
     text('perfHudFps',value);
     text('perfHudStutters',count);
     const label=auto?(light?'ลดชั่วคราว':'ปกติ'):compact[effective];
     text('perfHudFx',label);
     text('perfShort',light?'ลด':label);
   }
   if(!panel.open)return;
   const state=s.phase==='idle'?'ฉากนิ่ง':s.phase==='paused'?'พักการวัด':
     s.fps===undefined?'กำลังวัด':s.rate===15?'ประหยัดพลังงาน':'กำลังเล่น';
   text('perfState',state);
   text('perfFps',value);
   text('perfStutters',count);
   text('perfFx',auto?(light?'อัตโนมัติ · ลดชั่วคราว':'อัตโนมัติ · ปกติ'):manual[effective]);
   text('perfTarget',String(target));
   text('perfWorst',s.worst?s.worst.toFixed(1)+' ms':'—');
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
 function clear(){
   hud.hidden=true;
   panel.open=pin.checked=false;
   meter.reset();
 }
 panel.ontoggle=paint;
 pin.onchange=()=>{hud.hidden=!pin.checked;paint()};
 get('perfReset').onclick=()=>{meter.reset();paint()};
 clear();
 return {frame,settings,pause,clear};
}
