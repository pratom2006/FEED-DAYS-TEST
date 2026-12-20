import {paintBossWarning,paintBossImpact} from './boss-art.js?v=4.36.0';

// The server decides whether the hero is in range and when the wave lands.
// Interpolate the gold clock between packets. Never turn a timer into a hit.
const impactMs=320;
function valid(a,s){
 return a&&Number.isSafeInteger(a.id)&&a.id>0&&Number.isFinite(a.x)&&Number.isFinite(a.y)&&
    a.x>=0&&a.x<=s.world.width&&a.y>=0&&a.y<=s.world.height&&Number.isSafeInteger(a.radius)&&a.radius>0&&a.radius<=256;
}
export function bossMotion(){
 let cue=null,running=false;
 function clear(){cue=null;running=false}
 function sync(s,hidden,now,rtt=0){
   if(hidden||s.world.map!=='meadow'||!s.bossState?.[2])return clear();
   const w=s.bossWarning,i=s.bossImpact;
   if(valid(w,s)&&Number.isFinite(w.duration)&&Number.isFinite(w.left)&&w.duration>0&&w.duration<=10000&&w.left>=0&&w.left<=w.duration&&typeof w.inside==='boolean'){
     // A duplicate baseline, or a slower link, must not rewind the ring.
     const end=now+Math.max(0,w.left-Math.min(250,Math.max(0,rtt/2)));
     const until=cue?.warning&&cue.id===w.id?Math.min(cue.until,end):end;
     cue={...w,warning:true,until};
   }else if(valid(i,s)&&Number.isFinite(i.age)&&i.age>=0&&i.age<impactMs){
     const start=now-i.age;
     const at=cue&&!cue.warning&&cue.id===i.id?Math.min(cue.at,start):start;
     cue={...i,warning:false,at};
   }else return clear();
   running=true;
 }
 function remaining(now){
   if(cue?.warning)return Math.min(cue.duration,Math.max(0,cue.until-now));
 }
 function stance(now){
   if(!cue)return;
   if(cue.warning)return -Math.max(1,remaining(now));
   if(now-cue.at<impactMs)return Math.max(0,now-cue.at);
 }
 function ground(g,now,mode){
   if(!cue)return;
   const {x,y,radius}=cue;
   // Character ground positions share the same 14-unit foot offset.
   if(cue.warning){
     const left=remaining(now);
     running=left>0;
     paintBossWarning(g,x,y+14,radius,1-left/cue.duration,cue.inside,mode);
   }else{
     const phase=Math.max(0,now-cue.at)/impactMs;
     running=phase<1;
     if(running)paintBossImpact(g,x,y+14,radius,phase,mode);
   }
 }
 function label(now){
   if(!cue?.warning)return '';
   const tenths=Math.ceil(remaining(now)/100);
   return (cue.inside?'⚠ ออกจากวง':'อยู่นอกวง')+' · '+(tenths?(tenths/10).toFixed(1)+' วิ':'ระวังกระทืบ');
 }
 return {sync,clear,ground,stance,label,active:()=>running};
}
