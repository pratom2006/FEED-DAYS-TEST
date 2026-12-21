import {isWildMap} from './stats.js?v=4.97.0';
import {paintChargeWarning,paintChargeTrail} from './charge-art.js?v=4.97.0';
import {paintBossWarning,paintBossImpact,paintMoonWarning,paintMoonImpact} from './boss-art.js?v=4.97.0';

// The server decides whether the hero is in range and when the wave lands.
// Interpolate the gold clock between packets. Never turn a timer into a hit.
const impactMs=320,dashMs=400,staggerMs=2000;
function validShape(a,s){
 if(a.kind===undefined)return true;
 if(a.kind==='moon')return Number.isSafeInteger(a.inner)&&a.inner>0&&a.inner<a.radius;
 return a.kind==='charge'&&Number.isFinite(a.tx)&&Number.isFinite(a.ty)&&
   a.tx>=0&&a.tx<=s.world.width&&a.ty>=0&&a.ty<=s.world.height&&
   (a.tx!==a.x||a.ty!==a.y)&&Math.hypot(a.tx-a.x,a.ty-a.y)<=241;
}
function valid(a,s){
 return a&&Number.isSafeInteger(a.id)&&a.id>0&&Number.isFinite(a.x)&&Number.isFinite(a.y)&&
    a.x>=0&&a.x<=s.world.width&&a.y>=0&&a.y<=s.world.height&&Number.isSafeInteger(a.radius)&&a.radius>0&&a.radius<=256&&validShape(a,s);
}
export function bossMotion(){
 let cue=null,running=false,phase2=false;
 function clearCue(){cue=null;running=false}
 function clear(){clearCue();phase2=false}
 function sync(s,hidden,now,rtt=0){
   if(hidden||!isWildMap(s.world.map)||!s.bossState?.[2])return clear();
   // HP controls the appearance. Only the server can start a second ring.
   phase2=s.bossState[2]>0&&s.bossState[2]*2<=s.world.species?.[3]?.hp;
   const w=s.bossWarning,i=s.bossImpact,d=s.bossStagger;
   const duration=i?.kind==='charge'?dashMs:impactMs;
   if(!w&&!i&&Number.isSafeInteger(d?.id)&&d.id>0&&d.duration===staggerMs&&
       Number.isFinite(d.left)&&d.left>0&&d.left<=staggerMs){
     // Never infer a miss just because the charge ended on this screen.
     const end=now+Math.max(0,d.left-Math.min(250,Math.max(0,rtt/2)));
     const until=cue?.kind==='stagger'&&cue.id===d.id?Math.min(cue.until,end):end;
     cue={kind:'stagger',id:d.id,until,duration:staggerMs};
     running=now<until;
     return;
   }else if(valid(w,s)&&Number.isFinite(w.duration)&&Number.isFinite(w.left)&&w.duration>0&&w.duration<=10000&&w.left>=0&&w.left<=w.duration&&typeof w.inside==='boolean'){
     // A duplicate baseline, or a slower link, must not rewind the ring.
     const end=now+Math.max(0,w.left-Math.min(250,Math.max(0,rtt/2)));
     const until=cue?.warning&&cue.id===w.id?Math.min(cue.until,end):end;
     cue={...w,warning:true,until};
   }else if(valid(i,s)&&Number.isFinite(i.age)&&i.age>=0&&i.age<duration&&
      (i.kind!=='charge'||i.duration===dashMs)){
     const start=now-i.age;
     const at=cue?.warning===false&&cue.id===i.id?Math.min(cue.at,start):start;
     cue={...i,warning:false,at,duration};
   }else return clearCue();
   if(cue.kind==='charge')cue.angle=Math.atan2(cue.ty-cue.y,cue.tx-cue.x);
   running=true;
 }
 function remaining(now){
   if(cue?.until!==undefined)return Math.min(cue.duration,Math.max(0,cue.until-now));
 }
 function stagger(now){
   if(cue?.kind==='stagger'&&now<cue.until)return staggerMs-remaining(now);
 }
 // Only a confirmed dash authorizes movement along the locked line.
 function dash(){return !cue?.warning&&cue?.kind==='charge'?cue:null}
 function charge(now){
   if(cue?.kind!=='charge')return;
   const t=cue.warning?-Math.max(1,remaining(now)):Math.max(0,now-cue.at);
   if(t<dashMs)return {t,angle:cue.angle};
 }
 function stance(now){
   if(!cue||cue.kind!==undefined&&cue.kind!=='moon')return;
   if(cue.warning)return -Math.max(1,remaining(now));
   if(now-cue.at<impactMs)return Math.max(0,now-cue.at);
 }
 // Adaptive detail only changes impacts. Keep the selected warning
 // artwork and its clock identical through both quality transitions.
 function ground(g,now,mode,warningMode=mode){
   if(!cue)return;
   const {x,y,tx,ty,radius,kind}=cue;
   if(kind==='stagger'){running=now<cue.until;return}
   // Character ground positions share the same 14-unit foot offset.
   if(cue.warning){
     const left=remaining(now);
     running=left>0;
     const fraction=1-left/cue.duration;
     if(kind==='charge')paintChargeWarning(g,x,y+14,tx,ty+14,radius,fraction,cue.inside,warningMode);
     else if(kind==='moon')paintMoonWarning(g,x,y+14,cue.inner,radius,fraction,cue.inside,warningMode);
     else paintBossWarning(g,x,y+14,radius,fraction,cue.inside,warningMode);
   }else{
     const phase=Math.max(0,now-cue.at)/cue.duration;
     running=phase<1;
     if(!running)return;
     if(kind==='charge')paintChargeTrail(g,x,y+14,tx,ty+14,radius,phase,mode);
     else if(kind==='moon')paintMoonImpact(g,x,y+14,cue.inner,radius,phase,mode);
     else paintBossImpact(g,x,y+14,radius,phase,mode);
   }
 }
 // Both the battlefield and the open healer dialog use this compensated
 // deadline. A stale snapshot must not borrow a different attack's clock.
 function warningTenths(now,warning=cue){
   if(!cue?.warning||warning?.id!==cue.id||warning.kind!==cue.kind||warning.inside!==cue.inside)return 0;
   return Math.ceil(remaining(now)/100);
 }
 function label(now){
   if(cue?.kind==='stagger'&&now<cue.until)return 'ชะงัก · สวนกลับ '+(Math.ceil(remaining(now)/100)/10).toFixed(1)+' วิ';
   if(!cue?.warning)return '';
   const tenths=warningTenths(now);
   if(cue.kind==='moon')return (cue.inside?'⚠ เข้ากลางหรือถอยไกล':'พ้นวงแหวน')+' · '+(tenths?(tenths/10).toFixed(1)+' วิ':'ระวังวงแหวน');
   if(cue.kind==='charge')return (cue.inside?'⚠ หลบด้านข้าง':'พ้นแนวพุ่ง')+' · '+(tenths?(tenths/10).toFixed(1)+' วิ':'ระวังพุ่งชน');
   return (cue.inside?'⚠ ออกจากวง':'อยู่นอกวง')+' · '+(tenths?(tenths/10).toFixed(1)+' วิ':'ระวังกระทืบ');
 }
 return {sync,clear,ground,stance,charge,dash,stagger,label,active:()=>running,
   warningTenths,warningActive:now=>!!cue?.warning&&now<cue.until,
   phase2:()=>phase2,moon:()=>cue?.kind==='moon'};
}
