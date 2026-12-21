import {paintBuff} from './buff-art.js?v=4.81.0';
import {paintBossTarget} from './target-art.js?v=4.81.0';
import {paintAilment,paintAilmentIcon,paintCriticalHeart,paintMendMarker} from './ailment-art.js?v=4.81.0';

// Keep control loss first. Every active condition gets its own counter,
// but only one body effect competes with the current attack and hit pose.
import {ailmentPriority as priority,criticalHP} from './stats.js?v=4.81.0';
const boonKeys=['shield','rally','ward','renew','spring'];
// Health, mana and protection all come from partyVitals. A partially
// depleted shield can have the same time remaining as a full one.
function buffTime(v,key){
 const pair=v?.[key];
 if(!Array.isArray(pair)||pair.length!==2)return 0;
 const [amount,left]=pair;
 return Number.isSafeInteger(amount)&&amount>0&&Number.isInteger(left)&&left>0&&left<100?left:0;
}
const edge={stun:'#ffd96a',root:'#b7f476',silence:'#ff9ba8',slow:'#83e4ff',poison:'#d8a0ff'};
const width=40,spacing=43;
// Prefer the name column. When a group is pressed against the top of
// the viewport, keep all hearts visible beside or just below the group.
const heartOffsets=[
 [0,73],[38,73],[-38,73],[0,103],[44,14],[-44,14],[78,73],[-78,73],
 [38,103],[-38,103],[0,133],[0,-47],[38,-47],[-38,-47],[76,-47],[-76,-47],
 [0,-79],[38,-79],[-38,-79],[76,-79],[-76,-79]
];
// Stay near the name even when the preferred spot holds a critical heart.
const mendOffsets=[[0,81],[36,81],[-36,81],[0,107],[36,107],[-36,107],
 [69,81],[-69,81],[0,139],[46,18],[-46,18],[69,107],[-69,107]];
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
 const tracks=new Map(),hearts=new Map(),positioned=[],actors=[];
 let self,map,moving=false,target=null,mend=null;
 function pause(){
  positioned.length=actors.length=0;moving=false;target=null;mend=null;
  for(const t of tracks.values())t.start=-Infinity;
 }
 function clear(){pause();tracks.clear();hearts.clear();self=map=undefined}
 function sync(s,hidden=false){
  const previous=target;
  const changed=syncTimers(s,hidden);
  const id=s.bossTarget;
  const hero=!hidden&&map==='meadow'&&s.bossState?.[2]>0&&!s.bossStagger&&id&&
    (id===self||s.partyVitals?.some(v=>v.id===id&&v.map===map&&v.hp>0))&&
    s.players.find(q=>q.id===id);
  const locked=s.bossWarning?.kind==='charge'||s.bossImpact?.kind==='charge';
  if(!hero)target=null;
  else if(target?.id!==id||target.locked!==locked){
    target={id,locked,half:18,start:null,placed:false,
      label:(locked?'ล็อก':'เล็ง')+(id===self?'คุณ':' '+hero.name)};
  }
  return changed||target!==previous;
 }
 function syncTimers(s,hidden){
  const zone=s.world.map;
  let changed=false;
  if(self!==s.self||map!==zone){
   changed=tracks.size>0||hearts.size>0;
   clear();self=s.self;map=zone;
  }
  if(hidden)pause();
  const party=s.partyVitals;
  // Stay asleep while HP fluctuates on the same side of the threshold.
  // Offscreen teammates still have the independent party list warning.
  for(const heart of hearts.values())heart.live=false;
  for(const v of party??[]){
   if(v.id===self||v.map!==map||!criticalHP(v)||!s.players.some(p=>p.id===v.id))continue;
   const heart=hearts.get(v.id);
   if(heart)heart.live=true;
   else{hearts.set(v.id,{live:true,half:16});changed=true}
  }
  for(const [id,heart] of hearts)if(!heart.live){hearts.delete(id);changed=true}
  // Only the owner and visible team members have authoritative timers.
  // Never infer conditions from damage, nearby characters, or local clocks.
  if(map==='town'||(!s.progress?.ailments&&!party?.length)){
   changed=changed||tracks.size>0;
   tracks.clear();
   return changed;
  }
  for(const t of tracks.values())t.live=false;
  function update(id,status,vitals){
   if(!status&&!vitals)return;
   // Fixed order, two digits per timer. Changes to party HP, MP or unrelated
   // stats must not wake the canvas or restart a condition animation.
   let value=0,buffs=0;
   if(status)for(const key of priority)value=value*100+seconds(status,key);
   if(vitals)for(const key of boonKeys)buffs=buffs*100+buffTime(vitals,key);
   if(!(value||buffs)||!s.players.some(p=>p.id===id))return;
   const shield=buffTime(vitals,'shield')?vitals.shield[0]:0;
   const prior=tracks.get(id);
   if(prior?.value===value&&prior.buffs===buffs&&prior.shield===shield){
    prior.live=true;
    return;
   }
   const keys=priority.filter(k=>seconds(status,k));
   const main=keys[0];
   const continuing=prior&&main&&seconds(prior.status,main)>=status[main];
   const start=hidden||!main?-Infinity:!continuing?null:prior.keys[0]===main?prior.start:-Infinity;
   const positive=buffs?{keys:boonKeys.filter(k=>buffTime(vitals,k)),vitals}:null;
   tracks.set(id,{live:true,keys,value,buffs,shield,status,start,positive});
   changed=true;
  }
  update(self,s.progress?.ailments,party?.find(v=>v.id===self&&v.map===map));
  for(const v of party??[])if(v.id!==self&&v.map===map)update(v.id,v.ailments,v);
  for(const [id,t] of tracks)if(!t.live){tracks.delete(id);changed=true}
  return changed;
 }
 function frame(now,recommended){
  mend=recommended&&recommended!==self?{id:recommended,half:16}:null;
  positioned.length=actors.length=0;moving=false;
  for(const heart of hearts.values()){heart.placed=false;heart.cx=undefined}
  if(target){
   target.placed=false;
   target.start??=now;
   target.phase=Math.min(1,Math.max(0,(now-target.start)/360));
  }
  for(const t of tracks.values()){
   t.start??=now;
   t.phase=Math.max(0,Math.min(1,(now-t.start)/700));
   t.placed=false;
  }
 }
 function body(g,p,x,y,mode){
  if(target&&target.id===p.id){
   target.x=x;target.y=y;target.placed=true;
   if(mode==='off')target.phase=1;
   if(target.phase<1)moving=true;
  }
  if(!tracks.size&&!hearts.size&&!mend)return;
  if(mend?.id===p.id){mend.x=x;mend.y=y;mend.placed=true}
  const heart=hearts.get(p.id);
  if(heart){heart.x=x;heart.y=y;heart.placed=true}
  const t=tracks.get(p.id);
  // Protect faces and names when the party stands in a vertical line.
  if(mend||hearts.size||t||p.id===self||p.id===target?.id)actors.push({x,y});
  if(!t)return;
  t.x=x;t.y=y;t.placed=true;
  // A mount or pet name needs extra space under the rider.
  t.below=y+(p.pet==='ม้า'?69:p.pet?53:39);
  if(!t.keys.length||mode==='off'||mode==='light'&&p.id!==self)return;
  const detail=mode==='light'||mode==='auto'&&p.id!==self&&tracks.size>3?1:2;
  if(t.phase<1)moving=true;
  paintAilment(g,t.keys[0],x,y,t.phase,detail);
 }
 function place(g,t,left,top,w,h,positive=false){
  if(!t?.placed||t.x<left||t.x>left+w||t.y<top||t.y>top+h)return;
  const row=positive?t.positive:t;
  if(!row?.keys.length)return;
  const half=(spacing*row.keys.length-3+(positive&&t.shield?38:0))/2;
  const x=Math.round(Math.max(left+half+4,Math.min(left+w-half-4,t.x)));
  // Negative conditions live above the name, party benefits below the
  // feet. Prefer a nearby clear row on either side over covering a face.
  function space(below,reserve=true){
   const step=below?26:hearts.size?-28:-26;
   let y=Math.round(below?t.below:t.y-72);
   while(y>=top+15&&y<=top+h-15){
    const blocked=reserve&&actors.some(p=>Math.abs(p.x-x)<half+52&&y>p.y-70&&y<p.y+32);
    if(!blocked&&!positioned.some(p=>Math.abs(p.cx-x)<p.half+half+3&&Math.abs(p.cy-y)<25))return y;
    y+=step;
   }
  }
  let y=space(positive);
  if(y===undefined||Math.abs(y-t.y)>100){
   const other=space(!positive);
   if(other!==undefined&&(y===undefined||Math.abs(other-t.y)<Math.abs(y-t.y)))y=other;
  }
  y??=space(positive,false)??space(!positive,false);
  if(y===undefined)return;
  row.cx=x;row.cy=y;row.half=half;positioned.push(row);
  if(positive){
   let cursor=x-half;
   for(const key of row.keys){
    const span=key==='shield'?78:width;
    const [amount,left]=row.vitals[key];
    paintBuff(g,key,cursor+span/2,y,amount,left);
    cursor+=span+3;
   }
   return;
  }
  for(let i=0;i<t.keys.length;i++){
   const key=t.keys[i],px=x+(i-(t.keys.length-1)/2)*spacing;
   pill(g,px,y,edge[key]);
   paintAilmentIcon(g,key,px-9,y);
   g.fillStyle='#fff';g.fillText(String(t.status[key]),px+9,y+5,17);
  }
 }
 function placeHeart(heart,left,top,w,h){
  const {x,y}=heart;
  if(!heart.placed||x<left||x>left+w||y<top||y>top+h)return;
  // Try above the name first. At the top edge move beside the head,
  // leaving the boss reticle, faces and other hearts unobscured.
  const side=x-left<w/2?1:-1;
  for(const [dx,dy] of heartOffsets){
   const cx=Math.round(Math.min(left+w-17,Math.max(left+17,x+side*dx)));
   const cy=Math.round(Math.max(top+15,y-dy));
   if(cy>top+h-15)continue;
   if(actors.some(p=>Math.abs(cx-p.x)<(cy<p.y-30?68:38)&&cy>p.y-70&&cy<p.y+33))continue;
   if(positioned.some(p=>Math.abs(cx-p.cx)<p.half+19&&Math.abs(cy-p.cy)<30))continue;
   heart.cx=cx;heart.cy=cy;
   positioned.push(heart);
   return;
  }
 }
 // This optional cue yields to hearts, boss targets, names and every timer.
 // Never clamp a hidden teammate to a screen edge or label a nearby actor.
 function placeMend(left,top,w,h,layout,obstacles){
  if(!mend?.placed)return;
  const {x,y}=mend;
  if(x<left||x>left+w||y<top||y>top+h)return;
  const side=x-left<w/2?1:-1;
  for(const [dx,dy] of mendOffsets){
   const cx=Math.round(x+dx*side),cy=Math.round(y-dy),u=cx-left,v=cy-top;
   if(u<17||u>w-17||v<17||v>h-19)continue;
   if(layout?.boxes.some(b=>u+17>b.left&&u-17<b.right&&v+19>b.top&&v-17<b.bottom))continue;
   if(actors.some(a=>Math.abs(cx-a.x)<(cy<a.y-29?70:41)&&cy>a.y-73&&cy<a.y+35))continue;
   if(positioned.some(p=>Math.abs(cx-p.cx)<p.half+18&&Math.abs(cy-p.cy)<32))continue;
   if(obstacles?.some(p=>Math.abs(cx-p.x)<p.half+17&&cy+19>p.top&&cy-17<p.bottom))continue;
   mend.cx=cx;mend.cy=cy;positioned.push(mend);return;
  }
 }
 // Reserve space before laying out timers. Paint after the skill label
 // connectors so a leader pointing at the ally cannot split the heart.
 function paintHearts(g){
  for(const heart of hearts.values())if(heart.cx!==undefined)paintCriticalHeart(g,heart.cx,heart.cy);
  if(mend?.cx!==undefined)paintMendMarker(g,mend.cx,mend.cy);
 }
 function counters(g,left,top,w,h,layout,obstacles){
  // Reserve this marker before arranging condition timers and combat text.
  // Use the rider's rendered position, not the raw movement snapshot.
  if(target?.placed&&target.x>=left&&target.x<=left+w&&target.y>=top&&target.y<=top+h){
   const side=target.y-top<98;
   const dx=side?(target.x-left<w/2?42:-42):0;
   const angle=side?Math.sign(dx)*Math.PI/2:0;
   target.cx=Math.max(left+20,Math.min(left+w-20,target.x+dx));
   target.cy=Math.max(top+20,target.y-(side?14:78));
   paintBossTarget(g,target.cx,target.cy,angle,target.phase,target.locked);
   positioned.push(target);
  }
  for(const heart of hearts.values())placeHeart(heart,left,top,w,h);
  if(tracks.size)drawTimers(g,left,top,w,h);
  placeMend(left,top,w,h,layout,obstacles);
 }
 function drawTimers(g,left,top,w,h){
  g.save();g.font='bold 15px system-ui';g.textAlign='center';
  for(const positive of [false,true]){
   place(g,tracks.get(self),left,top,w,h,positive);
   for(const [id,t] of tracks)if(id!==self)place(g,t,left,top,w,h,positive);
  }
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
 return {sync,frame,body,counters,paintHearts,avoid,clear,pause,active:()=>moving,targetLabel:()=>target?.label??''};
}
