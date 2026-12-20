import {paintAilment,paintAilmentIcon} from './ailment-art.js?v=4.34.0';

// Keep control loss first. Every active condition gets its own counter,
// but only one body effect competes with the current attack and hit pose.
const priority=['stun','root','silence','slow','poison'];
const edge={stun:'#ffd96a',root:'#b7f476',silence:'#ff9ba8',slow:'#83e4ff',poison:'#d8a0ff'};
const width=40,spacing=43;
function pill(g,x,y,color){
 const left=x-width/2,right=x+width/2;
 g.beginPath();g.moveTo(left+7,y-11);g.lineTo(right-7,y-11);
 g.quadraticCurveTo(right,y-11,right,y-4);g.lineTo(right,y+4);
 g.quadraticCurveTo(right,y+11,right-7,y+11);g.lineTo(left+7,y+11);
 g.quadraticCurveTo(left,y+11,left,y+4);g.lineTo(left,y-4);
 g.quadraticCurveTo(left,y-11,left+7,y-11);g.closePath();
 g.fillStyle='#19243af2';g.fill();g.lineWidth=1.5;g.strokeStyle=color;g.stroke();
}
function seconds(v,key){
 const n=v?.[key];
 return Number.isInteger(n)&&n>0&&n<100?n:0;
}
export function ailmentMotion(){
 const tracks=new Map(),positioned=[];
 let self,map,moving=false;
 function pause(){
  positioned.length=0;moving=false;
  for(const t of tracks.values())t.start=-Infinity;
 }
 function clear(){pause();tracks.clear();self=map=undefined}
 function sync(s,hidden=false){
  const zone=s.world.map;
  let changed=false;
  if(self!==s.self||map!==zone){
   changed=tracks.size>0;
   clear();self=s.self;map=zone;
  }
  if(hidden)pause();
  const party=s.partyVitals;
  // Only the owner and visible team members have authoritative timers.
  // Never infer conditions from damage, nearby characters, or local clocks.
  if(map==='town'||(!s.progress?.ailments&&!party?.some(v=>v.ailments))){
   changed=changed||tracks.size>0;
   if(tracks.size){pause();tracks.clear()}
   return changed;
  }
  for(const t of tracks.values())t.live=false;
  function update(id,status){
   if(!status||!s.players.some(p=>p.id===id))return;
   // Fixed order, two digits per timer. Compare updates without arrays or JSON.
   let value=0;
   for(const key of priority)value=value*100+seconds(status,key);
   if(!value)return;
   const prior=tracks.get(id);
   if(prior?.value===value){prior.live=true;return}
   const keys=priority.filter(k=>seconds(status,k));
   // A change of seconds never restarts a cue. A fresh application can.
   const main=keys[0];
   const continuing=prior&&seconds(prior.status,main)>=status[main];
   const start=hidden?-Infinity:!continuing?null:prior.keys[0]===main?prior.start:-Infinity;
   tracks.set(id,{live:true,keys,value,status,start});
   changed=true;
  }
  update(self,s.progress?.ailments);
  for(const v of party??[])if(v.id!==self&&v.map===map)update(v.id,v.ailments);
  for(const [id,t] of tracks)if(!t.live){tracks.delete(id);changed=true}
  return changed;
 }
 function frame(now){
  positioned.length=0;moving=false;
  for(const t of tracks.values()){
   t.start??=now;
   t.phase=Math.max(0,Math.min(1,(now-t.start)/700));
   t.placed=false;
  }
 }
 function body(g,p,x,y,mode){
  const t=tracks.get(p.id);
  if(!t)return;
  t.x=x;t.y=y;t.placed=true;
  if(mode==='off'||mode==='light'&&p.id!==self)return;
  const detail=mode==='light'||mode==='auto'&&p.id!==self&&tracks.size>3?1:2;
  if(t.phase<1)moving=true;
  paintAilment(g,t.keys[0],x,y,t.phase,detail);
 }
 function place(g,t,left,top,w,h){
  if(!t?.placed||t.x<left||t.x>left+w||t.y<top||t.y>top+h)return;
  const half=(spacing*t.keys.length-3)/2;
  const x=Math.round(Math.max(left+half+4,Math.min(left+w-half-4,t.x)));
  let y=Math.round(t.y-72);
  // The owner keeps the closest row if several team members stack.
  const collides=()=>positioned.some(p=>Math.abs(p.cx-x)<p.half+half+3&&Math.abs(p.cy-y)<25);
  while(y>=top+15&&collides())y-=26;
  if(y<top+15){
   y=Math.round(t.y+46);
   while(y<=top+h-15&&collides())y+=26;
  }
  if(y>top+h-15)return;
  t.cx=x;t.cy=y;t.half=half;positioned.push(t);
  for(let i=0;i<t.keys.length;i++){
   const key=t.keys[i],px=x+(i-(t.keys.length-1)/2)*spacing;
   pill(g,px,y,edge[key]);
   paintAilmentIcon(g,key,px-9,y);
   g.fillStyle='#fff';g.fillText(String(t.status[key]),px+9,y+5,17);
  }
 }
 function counters(g,left,top,w,h){
  if(!tracks.size)return;
  g.save();g.font='bold 15px system-ui';g.textAlign='center';
  place(g,tracks.get(self),left,top,w,h);
  for(const [id,t] of tracks)if(id!==self)place(g,t,left,top,w,h);
  g.restore();
 }
 function avoid(x,y,top,margin){
  if(!positioned.length)return y;
  // Reserve space above the name even for poison pulses and friendly
  // heals. Damage still resolves immediately, independently of the cue.
  const overlap=()=>positioned.find(p=>Math.abs(x-p.cx)<p.half+margin&&Math.abs(y-6-p.cy)<23);
  const original=y;
  let p;
  while(y>=top+22&&(p=overlap()))y=p.cy-18;
  if(y<top+22){
   y=original;
   while((p=overlap()))y=p.cy+30;
  }
  return y;
 }
 return {sync,frame,body,counters,avoid,clear,pause,active:()=>moving};
}
