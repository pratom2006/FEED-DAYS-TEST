import {direction,buddyDelay} from './hero.js?v=4.82.0';
import {paintBuddy} from './buddy-art.js?v=4.82.0';

// Only render coordinates live here. The actor, its owner and its target
// remain on the server's grid, even when the mount springs forward.
export const buddyKinds=Object.freeze({'หมาป่า':'wolf','จิ้งจอก':'fox','ม้า':'horse','มังกร':'dragon'});
const stride={wolf:38,fox:34,horse:52,dragon:47};
const tau=Math.PI*2, recovery=220;
const clamp=t=>Math.max(0,Math.min(1,t));
function oval(g,x,y,w,h,color){
 g.beginPath();g.ellipse(x,y,w,h,0,0,tau);g.fillStyle=color;g.fill();
}
function accent(g,kind,px,py,x,y,t){
 // This is an effect for a confirmed skill, not a client projectile.
 if(t<=0||t>=1)return;
 g.save();
 const pulse=Math.sin(t*Math.PI);
 g.globalAlpha*=pulse;
 if(kind==='dragon'){
   // The tip reaches the same point as the target's flinch.
   const dx=x-px,dy=y-py;
   for(let i=0;i<7;i++){
     const f=clamp(t*1.6-i*.065),r=5-i*.45;
     const u=px+dx*f,v=py+dy*f-Math.sin(f*Math.PI)*9;
     oval(g,u,v,r+1,r+1,'#ff8c3a');
     oval(g,u,v,r*.68,r*.65,i<2?'#fffbd4':'#ffdc69');
   }
 }else if(kind==='wolf'){
   for(let j=-1;j<=1;j+=2){
     const u=px+(x-px)*clamp(1.6*t),v=py+(y-py)*clamp(1.6*t);
     g.beginPath();g.moveTo(px,py+j*4);
     g.quadraticCurveTo((px+u)/2,(py+v)/2+j*9,u,v+j*3);
     g.strokeStyle='#bbfaff';g.lineWidth=2*pulse;g.stroke();
   }
 }else{
   const shield=kind==='horse';
   for(let i=0;i<5;i++){
     const a=i*tau/5+t*1.4,r=(shield?24:17)*pulse;
     oval(g,px+r*Math.cos(a),py+r*Math.sin(a)-t*7,2,2,shield?'#ffdd7f':'#ceff8e');
   }
 }
 g.restore();
}

export function buddyRenderer(make){
 const tracks=new Map(),tiles=new Map();
 let zone,owner,height,revision=0,highest=0,playing=false,own,previous;
 function pause(){tracks.clear();playing=false;own=previous=undefined}
 function clear(){
   pause();highest=0;zone=owner=undefined;
   for(const tile of tiles.values())tile.width=tile.height=0;
   tiles.clear();
 }
 function sync(s,hidden=false,now=0,fresh=false){
   if(s.self!==owner||zone!==s.world.map){
     pause();zone=s.world.map;owner=s.self;highest=0;
   }
   if(hidden||now<previous||now-previous>1000)pause();
   height=s.world.height??Infinity;previous=now;
   revision++;playing=false;own=undefined;
   if(!hidden)for(const p of s.players){
     if(!Object.hasOwn(buddyKinds,p.pet))continue;
     const petId=p.id===owner?s.companion?.petId:undefined;
     let b=tracks.get(p.id);
     if(!b||p.pet!==b.pet||b.petId!==petId){
       b={pet:p.pet,petId,phase:0,seat:{}};
       tracks.set(p.id,b);
     }
     if(fresh){
       b.x=b.walkAt=undefined;
       if(b.attack&&!s.buddyStrikes?.some(row=>row[1]===b.attack.seq))b.attack=null;
     }
     b.destX=p.x;b.destY=p.y;
     b.seen=revision;
   }
   for(const id of s.buddyStops??[]){
     const b=tracks.get(id);
     if(b)b.attack=null;
   }
   // Sequence numbers are global. Process the whole batch first, since
   // visible players can be iterated in a different order from their hits.
   let floor=highest;
   for(const [id,seq,dir,skill,first,last] of s.buddyStrikes??[]){
     floor=Math.max(floor,seq);
     const b=tracks.get(id);
     if(seq<=highest||b?.seen!==revision||seq<=b.attack?.seq)continue;
     const reaction=s.reactions?.find(r=>r[0]===seq);
     const fx=id===owner?s.fx?.find(r=>r[0]===first):undefined;
     b.attack={seq,dir,skill:!!skill,first,last,windup:buddyDelay(b.pet,skill),
       x:reaction?.[3]??fx?.[2],y:reaction?.[4]??fx?.[3],contact:null};
   }
   highest=floor;
   for(const [id,b] of tracks){
     if(b.seen!==revision)tracks.delete(id);
     else if(b.attack){playing=true;if(id===owner)own=b.attack}
   }
 }
 function frame(now){
   if(!playing)return;
   playing=false;own=undefined;
   for(const [id,b] of tracks)if(b.attack){
     const a=b.attack;
     a.contact??=now+a.windup;
     if(now-a.contact>=recovery)b.attack=null;
     else{playing=true;if(id===owner)own=a}
   }
 }
 function contactFor(id,kind){
   if(own&&id>=own.first&&id<=own.last&&kind!=='petHeal')return own.contact;
 }
 // West shares the east-facing art. At most 4 species × 5 directions
 // × (8 strides + 1 idle) canvases, independent of party size.
 function blit(g,kind,dir,step,x,y){
   const flip=dir>=3&&dir<=5;
   if(flip)dir=(12-dir)%8;
   const key=kind+'/'+dir+'/'+step;
   let tile=tiles.get(key);
   if(!tile){
     tile=make();
     tile.width=72;tile.height=60;
     const ctx=tile.getContext('2d');
     ctx.translate(36,54);
     paintBuddy(ctx,kind,dir,step<0?undefined:step*tau/8,null);
     tiles.set(key,tile);
   }
   if(flip){
     g.save();g.translate(x,y);g.scale(-1,1);g.drawImage(tile,-36,-54);g.restore();
   }else g.drawImage(tile,x-36,y-54);
 }
 function draw(g,p,now,mode='auto',self=p.id===owner){
   const kind=Object.hasOwn(buddyKinds,p.pet)?buddyKinds[p.pet]:null,mount=kind==='horse';
   const b=tracks.get(p.id);
   const track=b?.pet===p.pet?b:undefined;
   const y=p.y+(zone==='town'?15:0),x=p.x;
   // Curve around the owner near the left wall instead of swapping sides
   // in one frame. Never use the resulting offsets for movement or reach.
   const angle=Math.PI*clamp((x-32)/78);
   let px=mount?x:x+36*Math.cos(angle),py=y+16;
   if(!mount)py+=Math.min(34,Math.max(0,height-py-5))*Math.sin(angle);
   let step=-1,dir=direction(p.dx,p.dy);
   const detail=mode==='off'?0:mode==='light'?(self?1:0):mode==='auto'&&!self&&tracks.size>12?1:2;
   if(track){
     if(track.x!==undefined){
       const dx=px-track.x,dy=py-track.y,d=Math.hypot(dx,dy);
       if(d>.01&&d<90&&now>=track.at&&now-track.at<450){
         track.phase=(track.phase+d/stride[kind])%1;
         track.walkDir=direction(dx,dy);track.walkAt=now;
       }else if(d>=90)track.walkAt=undefined;
     }
     // Solo and slow links can have several draws between samples.
     // Keep the last phase briefly, but settle on the final stopped pose.
     if(!p.moving&&p.x===track.destX&&p.y===track.destY)track.walkAt=undefined;
     if(now-track.walkAt<180){
       if(!mount)dir=track.walkDir;
       if(detail){
         const skip=detail===1?2:1;
         step=(Math.round(track.phase*8/skip)*skip)%8;
       }
     }
     track.x=px;track.y=py;track.at=now;
   }
   let lift=mount&&step>=0?Math.abs(Math.sin(step*tau/8))*2:0;
   const a=track?.attack;
   let pose=null;
   if(a&&a.contact!==null){
     const t=now-a.contact;
     const u=clamp(1+t/a.windup);
     // Crouch, reach on the contact frame, then settle back at the owner's side.
     const reach=t<0?u*u*u-.28*Math.sin(Math.PI*u):1-clamp(t/recovery)**1.5;
     const dx=a.x===undefined?Math.cos(a.dir*Math.PI/4)*40:a.x-px;
     const dy=a.y===undefined?Math.sin(a.dir*Math.PI/4)*40:a.y+10-py;
     const dist=Math.hypot(dx,dy);
     dir=dist>3?direction(dx,dy):a.dir;
     let limit=mount?5:a.skill&&kind!=='wolf'?10:29;
     if(!mount&&dist>0){
       // Cap the component toward the owner. A lunge past the rider's
       // silhouette must not hide the pet or send it through the player.
       const toward=((x-px)*dx+(y+16-py)*dy)/(36*dist);
       if(toward>0)limit=Math.min(limit,5/toward);
     }
     const travel=reach*Math.min(limit,Math.max(0,dist-19))*(detail?1:.38)/Math.max(dist,1);
     px+=dx*travel;py+=dy*travel;
     lift=detail?Math.max(0,reach)*(mount?2:4):0;
     if(detail===2&&a.skill)accent(g,kind,px,py-18,a.x??px+dx,(a.y??py+dy)-7,(t+a.windup)/(a.windup*1.6));
     if(detail===2||detail===1&&self)pose={t,windup:a.windup,skill:a.skill};
   }
   const seat=track?.seat??{};
   seat.px=px;seat.py=py;seat.mount=mount;
   seat.x=mount?px:x;seat.y=mount?py-30-lift:y;
   if(kind){
     oval(g,px,py,mount?18:14,mount?5:4,'#18342550');
     if(pose){
       g.save();g.translate(px,py-lift);paintBuddy(g,kind,dir,undefined,pose);g.restore();
     }else blit(g,kind,dir,step,px,py-(mount?0:lift));
   }
   return seat;
 }
 return {sync,frame,draw,contactFor,active:()=>playing,pause,clear};
}
