/* FEED DAYS: normal wolf, approved 32-frame directional art. Visual effects only. */
(()=>{
 'use strict';
 const atlas=new Image();atlas.src='./assets/monsters/wolf-walk.webp?v=1';
 const feet=[[181,184,184,181],[164,175,171,171],[150,150,147,149],[164,165,155,164],[173,173,167,170],[167,170,160,169],[147,146,142,148],[167,163,163,171]],rows=[6,7,0,1,2,3,4,5],states=new WeakMap(),attacks=new WeakMap(),seen=new WeakSet(),deaths=[];
 const kingAtlas=new Image();kingAtlas.src='./assets/monsters/wolf-king-walk.webp?v=1';
 const kingFeet=[[177,176,179,185],[176,175,182,179],[154,145,147,158],[165,165,165,156],[163,163,170,163],[163,164,165,157],[147,144,153,151],[171,168,169,174]];
 const eligible=e=>!!e&&(e.boss?e.name==='ราชาหมาป่า':(e.name==='หมาป่า'||e.name==='หมาป่าฝูง'||e.name==='หมาป่าดุร้าย'));
 const variant=e=>e.boss&&e.name==='ราชาหมาป่า'?3:e.name==='หมาป่าฝูง'?1:e.name==='หมาป่าดุร้าย'?2:0;
 const ready=(kind=0)=>{const a=kind===3?kingAtlas:atlas;return a.complete&&a.naturalWidth===768&&a.naturalHeight===1536;};
 // Recolor one shared atlas once; preserve the alpha channel and all geometry.
 let packAtlas=null,packFailed=false,feralAtlas=null,feralFailed=false;
 function recolorPack(data){
  for(let i=0;i<data.length;i+=4){
   if(!data[i+3])continue;
   const r=data[i],g=data[i+1],b=data[i+2];
   // Strong warm red markings only; retain neutral fur and dark outlines.
   if(r>95&&r-g>42&&r-b>35&&g<r*.65&&b<r*.72){
    const k=Math.min(1,(r-Math.max(g,b))/100);
    data[i]=Math.round(r*(1-k)+Math.min(255,20+g*.45)*k);
    data[i+1]=Math.round(g*(1-k)+Math.min(255,r*.89+g*.23)*k);
    data[i+2]=Math.round(b*(1-k)+Math.min(255,r*1.08)*k);
   }else if(r>100&&g>85&&r-b>55&&g-b>45&&g>r*.67){
    // Golden eyes to green, preserving their highlight intensity.
    data[i]=Math.round(r*.34);data[i+1]=Math.min(255,Math.round(g*1.1));data[i+2]=Math.round(b*.55+g*.27);
   }
  }
 }
 // Selectively darken blue-gray fur, enrich red markings and warm the eye color.
 function recolorFeral(data){
  for(let i=0;i<data.length;i+=4){
   if(!data[i+3])continue;
   const r=data[i],g=data[i+1],b=data[i+2];
   if(r>95&&r-g>42&&r-b>35&&g<r*.65&&b<r*.72){
    data[i]=Math.min(255,Math.round(r*1.14+10));data[i+1]=Math.round(g*.66);data[i+2]=Math.round(b*.78);
   }else if(r>100&&g>85&&r-b>55&&g-b>45&&g>r*.67){
    data[i]=Math.min(255,Math.round(r*1.12));data[i+1]=Math.round(g*.36);data[i+2]=Math.max(12,Math.round(b*.7));
   }else if(b>g+8&&b>r+10&&b<195){
    const k=Math.min(1,(b-r)/32)*Math.min(1,(195-b)/40);
    data[i]=Math.round(r*(1-.12*k));data[i+1]=Math.round(g*(1-.34*k));data[i+2]=Math.round(b*(1-.25*k));
   }
  }
 }
 function source(kind){
  if(kind===3)return ready(3)?kingAtlas:null;
  if(!kind)return atlas;
  if(kind===1&&packAtlas)return packAtlas;
  if(kind===2&&feralAtlas)return feralAtlas;
  if((kind===1?packFailed:feralFailed)||!ready())return null;
  try{
   const c=document.createElement('canvas');c.width=768;c.height=1536;
   const g=c.getContext('2d',{willReadFrequently:true});if(!g)throw Error('canvas unavailable');
   g.drawImage(atlas,0,0);const a=g.getImageData(0,0,768,1536);(kind===1?recolorPack:recolorFeral)(a.data);g.putImageData(a,0,0);if(kind===1)packAtlas=c;else feralAtlas=c;return c;
  }catch(e){if(kind===1)packFailed=true;else feralFailed=true;return null;}
 }
 const rowFor=(dx,dy)=>rows[(Math.round(Math.atan2(dy,dx)*4/Math.PI)+8)%8];
 const size=78,deathMs=220,attackMs=110;
 const sizeFor=k=>k===3?124:size,deathFor=k=>k===3?260:deathMs,attackFor=k=>k===3?150:attackMs;
 const poses=[{frame:0,sx:1.04,sy:.84,reach:-4,lift:0},{frame:1,sx:.97,sy:1.06,reach:5,lift:5},{frame:2,sx:1.09,sy:.94,reach:15,lift:2},{frame:3,sx:1,sy:1,reach:3,lift:0}];
 function ellipse(g,x,y,rx,ry,color){g.fillStyle=color;g.beginPath();g.ellipse(x,y,rx,ry,0,0,Math.PI*2);g.fill();}
 function shadow(g,x,y,k=1){ellipse(g,x,y,25*k,25*k/3,'rgba(16,37,48,0.25)');}
 function sprite(g,x,y,row,frame,sx=1,sy=1,pack=0){const w=sizeFor(pack)*sx,h=sizeFor(pack)*sy,anchor=(pack===3?kingFeet:feet)[row][frame];g.imageSmoothingEnabled=true;g.drawImage(source(pack)||atlas,frame*192,row*192,192,192,x-w/2,y-h*anchor/192,w,h);}
 window.fdWolfAttack=function(e,target){
  if(!eligible(e)||!target)return;const dx=target.x-e.x,dy=target.y-e.y,d=Math.hypot(dx,dy);if(!Number.isFinite(d))return;
  attacks.set(e,{start:performance.now(),row:d>.01?rowFor(dx,dy):states.get(e)?.row??0,angle:d>.01?Math.atan2(dy,dx):Math.PI/2,reach:Math.min(1,d/40)});
 };
 function slash(g,x,y,angle,phase,kind=0){
  if(phase<2)return;g.save();g.translate(x,y);g.rotate(angle);
  g.globalAlpha=phase===2?.95:.25;g.lineCap='round';
  for(const [c,w,r] of (kind===1?[['#1364a9',6,24],['#32d9ff',3.5,26],['#e4ffff',1.2,28]]:kind===3?[['#b87912',9,42],['#ffd044',5,46],['#fff6c9',2,49]]:kind===2?[['#a40925',7,26],['#ff2538',4,29],['#fff0dc',1.5,31]]:[['#9e2337',6,24],['#ff5360',3.5,26],['#ffe1ce',1.2,28]])){
   g.strokeStyle=c;g.lineWidth=w;g.beginPath();g.arc(0,0,r,-.88,.88);g.stroke();
  }
  if(kind===3&&phase===2){g.strokeStyle='#ffe9a0';g.lineWidth=2;for(const j of [-1,0,1]){g.beginPath();g.moveTo(25,j*11-5);g.lineTo(51,j*11+5);g.stroke();}}
  if(kind===2&&phase===2){g.strokeStyle='#ff6b62';g.lineWidth=1.6;for(const j of [-1,0,1]){g.beginPath();g.moveTo(15,j*7-4);g.lineTo(32,j*7+4);g.stroke();}}
  g.restore();
 }
 window.fdWolfDraw=function(e,g){
  if(!eligible(e))return false;const kind=variant(e);if(!ready(kind)||!source(kind))return false;
  const now=performance.now(),fps=typeof perfConfig==='function'&&perfConfig().fps===30?6:8;
  let s=states.get(e);if(!s){s={x:e.x,y:e.y,row:0,last:now,moved:-Infinity,start:now};states.set(e,s);}
  const dx=e.x-s.x,dy=e.y-s.y;
  if(now-s.last>280){s.moved=-Infinity;s.start=now;}
  else if(dx*dx+dy*dy>.0025){if(now-s.moved>200)s.start=now;s.row=rowFor(dx,dy);s.moved=now;}
  s.x=e.x;s.y=e.y;s.last=now;
  const walking=now-s.moved<=200;
  let frame=walking?Math.floor((now-s.start)*fps/1000)%4:0,sx=1,sy=walking?1:1+Math.sin(now/420+e.x*.03)*.018,ox=0,oy=0,phase=-1,angle=0;
  const a=attacks.get(e);if(a){phase=Math.floor((now-a.start)/attackFor(kind));if(phase>=0&&phase<4){const q=poses[phase];s.row=a.row;frame=q.frame;sx=q.sx;sy=q.sy;angle=a.angle;ox=Math.cos(angle)*q.reach*a.reach;oy=Math.sin(angle)*q.reach*a.reach-q.lift;}else{attacks.delete(e);phase=-1;}}
  g.save();shadow(g,e.x,e.y+17,kind===3?1.65:1);sprite(g,e.x+ox,e.y+17+oy,s.row,frame,sx,sy,kind);if(phase>=2)slash(g,e.x+ox,e.y+5+oy,angle,phase,kind);g.restore();return true;
 };
 window.fdWolfClearDeaths=()=>{deaths.length=0;};
 window.fdWolfDeath=function(e,owner){
  if(!eligible(e)||!owner||owner.map!=='right'||seen.has(e))return;seen.add(e);const now=performance.now();
  for(let i=deaths.length-1;i>=0;i--)if(deaths[i].owner!==owner||now-deaths[i].start>=deathFor(deaths[i].pack)*4)deaths.splice(i,1);
  if(deaths.length>=24)deaths.shift();deaths.push({owner,x:e.x,y:e.y,pack:variant(e),row:attacks.get(e)?.row??states.get(e)?.row??0,start:now});attacks.delete(e);
 };
 // Option C: recoil, roll onto the side, settle, then dissolve.
 // Use the side-facing native sprite during the roll, with no alpha masking.
 function drawFall(g,d,phase,f){
  const side=[1,2,3,4].includes(d.row)?-1:1;
  const row=phase===0?d.row:side<0?2:6;
  const frame=[0,1,2,0][phase];
  const sx=[1,1.02,1.04,1.04][phase],sy=[1,.97,.62,.38][phase];
  const angle=side*[0,-.32,.68,.12][phase],lift=[0,7,2,0][phase];
  const x=d.x+side*[0,4,10,11][phase]+(phase===0?(Math.floor(f*4)%2?2:-2):0);
  const y=d.y+17;
  const w=sizeFor(d.pack)*sx,h=sizeFor(d.pack)*sy;
  // Rotate about the visible body's middle, not the padded cell center.
  const bodyCenter=-h*((d.pack===3?kingFeet:feet)[row][frame]/192-.36);
  g.save();g.translate(x,y+bodyCenter-lift);g.rotate(angle);
  g.imageSmoothingEnabled=true;
  g.drawImage(source(d.pack)||atlas,frame*192,row*192,192,192,-w/2,-h*.36,w,h);
  g.restore();
 }
 window.fdWolfDrawDeaths=function(owner,g,visible){
  const now=performance.now();
  for(let i=deaths.length-1;i>=0;i--){const d=deaths[i],duration=deathFor(d.pack),phase=Math.floor((now-d.start)/duration);
   if(d.owner!==owner||owner.map!=='right'||phase>=4){deaths.splice(i,1);continue;}
   if(phase<0||!visible(d.x,d.y,110))continue;
   const f=(now-d.start-phase*duration)/duration,alpha=phase===3?1-f:1;
   g.save();g.globalAlpha=alpha;shadow(g,d.x,d.y+17,[1,.95,.85,.75][phase]*(d.pack===3?1.65:1));
   if(ready(d.pack)&&source(d.pack))drawFall(g,d,phase,f);
   else ellipse(g,d.x,d.y+10,22,7,'#626780');
   g.restore();
  }
 };
})();
