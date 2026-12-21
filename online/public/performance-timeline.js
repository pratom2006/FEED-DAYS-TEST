// Both feeds use performance.now(): draw starts and completed syncs. Keep
// only per-second maxima, even when the performance menu is closed.
const span=30;
export const stutterThreshold=100;
export function timelineBuffer(){
 const slots=Array(span);
 let end;
 function slot(now){
   if(!Number.isFinite(now)||now<0)return;
   const second=Math.floor(now/1000);
   if(end===undefined||second>end)end=second;
   if(second<=end-span)return;
   const i=second%span;
   if(slots[i]?.second!==second)slots[i]={second,gap:null,ping:null};
   return slots[i];
 }
 function frame(now,gap){
   if(!Number.isFinite(gap)||gap<0)return false;
   const row=slot(now);
   if(!row)return false;
   // Null means no measured interval, zero means no stutter.
   const value=gap>stutterThreshold?gap:0;
   if(row.gap!==null&&value<=row.gap)return false;
   row.gap=value;
   return true;
 }
 function ping(now,total){
   if(!Number.isFinite(total)||total<0)return false;
   const row=slot(now);
   if(!row||row.ping!==null&&total<=row.ping)return false;
   row.ping=total;
   return true;
 }
 function snapshot(){
   if(end===undefined)return [];
   const result=[];
   for(let second=end-span+1;second<=end;second++){
     const row=slots[second%span];
     result.push(row?.second===second?{...row}:{second,gap:null,ping:null});
   }
   return result;
 }
 function clearPing(){for(const row of slots)if(row)row.ping=null}
 function clear(){slots.fill(undefined);end=undefined}
 return {frame,ping,snapshot,clearPing,clear};
}

// One shared vertical scale in milliseconds. Restart the line after any
// second without a response. Dots also show isolated samples.
export function plotTimeline(rows){
 let peak=0;
 for(const row of rows)peak=Math.max(peak,row.gap??0,row.ping??0);
 const scale=Math.max(300,Math.ceil(peak/100)*100);
 const y=ms=>Number((104-ms*100/scale).toFixed(2));
 let bars='',trace='',dots='',join=false;
 for(let i=0;i<rows.length;i++){
   const {gap,ping}=rows[i],x=5+i*10;
   if(gap>0)bars+='M'+x+' 104V'+y(gap);
   if(ping!==null){
     const point=x+' '+y(ping);
     trace+=(join?'L':'M')+point;
     dots+='M'+point+'h0.01';
   }
   join=ping!==null;
 }
 return {scale,bars,trace,dots};
}

const ms=value=>value.toFixed(1)+' ms';
function reading(row,online){
 if(!row||row.gap===null&&row.ping===null)return 'ไม่มีข้อมูลในวินาทีนี้';
 const gap=row.gap===null?'ภาพ —':row.gap?'สะดุด '+ms(row.gap):'ภาพไม่สะดุด';
 return online?gap+' · Ping '+(row.ping===null?'—':ms(row.ping)):gap;
}

export function installTimeline(get,panel,hud){
 const data=timelineBuffer(),seek=get('perfSeek'),live=get('perfLive');
 const origin=globalThis.performance?.timeOrigin??Date.now();
 // Align bins with the device's whole seconds while keeping both feeds
 // monotonic even if the clock changes during play.
 const offset=origin%1000;
 let online=false,dirty=false,next=0,frozen=false,displayed=[];
 function text(id,value){
   const node=get(id);
   if(node.textContent!==value)node.textContent=value;
 }
 function attr(node,key,value){
   if(node.getAttribute?.(key)!==value)node.setAttribute(key,value);
 }
 function paths(plot,mini){
   const prefix=mini?'perfMini':'perf';
   attr(get(prefix+'GapBars'),'d',plot.bars);
   attr(get(prefix+'PingTrace'),'d',plot.trace);
   attr(get(prefix+'PingDots'),'d',plot.dots);
 }
 function details(){
   const index=Number(seek.value),row=displayed[index];
   const time=row&&row.second>=0?new Date(origin-offset+row.second*1000).toTimeString().slice(0,8):'—';
   const value=reading(row,online);
   text('perfPointTime',time);
   text('perfPoint',value);
   attr(seek,'aria-valuetext',time+' · '+value);
   attr(get('perfCursor'),'x',String(index*10));
 }
 function mode(hold){
   frozen=hold;
   live.disabled=!hold;
   text('perfLive',hold?'ดูสด':'● สด');
   text('perfRight',hold?'ตอนหยุดกราฟ':'ล่าสุด');
   attr(get('perfTimeline'),'data-held',String(hold));
   if(!hold)seek.value=String(span-1);
 }
 function render(){
   const expanded=panel.open&&!frozen;
   if(!expanded&&hud.hidden)return;
   const rows=data.snapshot(),plot=plotTimeline(rows);
   if(!hud.hidden)paths(plot,true);
   if(expanded){
     displayed=rows;
     paths(plot,false);
     text('perfScale',String(plot.scale));
     text('perfHalf',String(plot.scale/2));
     get('perfPingLegend').hidden=!online;
     seek.disabled=!rows.length;
     details();
   }
   dirty=false;
 }
 function flush(){if(dirty)render()}
 function schedule(now,changed){
   dirty||=changed;
   if(!dirty||now<next)return;
   next=now+250;
   render();
 }
 function frame(now,gap){schedule(now,data.frame(now+offset,gap))}
 function network(now,total){
   online=true;
   if(now===undefined){
     data.clearPing();
     if(frozen)mode(false);
     render();
   }else schedule(now,data.ping(now+offset,total));
 }
 function reset(){
   data.clear();
   dirty=false;next=0;
   displayed=[];
   mode(false);
   const empty=plotTimeline([]);
   paths(empty,false);paths(empty,true);
   seek.disabled=true;
   details();
   render();
 }
 // Review exactly the graph the player touched. Real-time collection and
 // the pinned miniature continue while the expanded graph stays still.
 seek.oninput=()=>{mode(true);details()};
 // A native slider shortens its track by the thumb width and does not
 // fire input on its current value. Resolve taps against the SVG columns.
 seek.onpointerup=event=>{
   if(seek.disabled||event.isPrimary===false||event.button!==0)return;
   const {left,width}=seek.getBoundingClientRect();
   if(!width)return;
   const column=Math.floor((event.clientX-left)*span/width);
   seek.value=String(Math.max(0,Math.min(span-1,column)));
   mode(true);
   details();
 };
 seek.onkeydown=event=>{if(event.key!=='Escape')event.stopPropagation()};
 function resume(){mode(false);render()}
 live.onclick=resume;
 return {frame,network,reset,render,resume,flush};
}
