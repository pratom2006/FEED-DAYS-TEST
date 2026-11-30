/* FEED DAYS Wave Turtle: approved D design; directional walk and visual wave strike. */
(()=>{
 'use strict';
 const atlas=new Image();atlas.src='./assets/monsters/wave-turtle-walk.webp?v=1';
 const states=new WeakMap(),attacks=new WeakMap(),rows=[6,7,0,1,2,3,4,5];
 const eligible=e=>!!e&&!e.boss&&e.name==='เต่าคลื่น';
 const rowFor=(dx,dy)=>rows[(Math.round(Math.atan2(dy,dx)*4/Math.PI)+8)%8];
 const poses=[{frame:0,sx:1.02,sy:.93,reach:-2},{frame:1,sx:.98,sy:.91,reach:5},{frame:2,sx:1.06,sy:.94,reach:14},{frame:3,sx:1,sy:1,reach:3}];
 window.fdWaveTurtleAttack=function(e,target){
  if(!eligible(e)||!target)return;
  const dx=target.x-e.x,dy=target.y-e.y,d=Math.hypot(dx,dy);
  if(!Number.isFinite(d))return;
  const row=d>.01?rowFor(dx,dy):states.get(e)?.row??0;
  const angle=d>.01?Math.atan2(dy,dx):Math.PI/2;
  attacks.set(e,{start:performance.now(),row,angle,reach:Math.min(1,d/35)});
 };
 // Four stages: brace, gather water, release a crest toward target, settle.
 function waterStrike(ctx,x,y,angle,phase){
  if(phase<1)return;
  const radius=[0,14,27,32][phase];
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.globalAlpha=phase===3?.26:phase===1?.55:.95;
  ctx.lineCap='round';ctx.strokeStyle='#147dbd';ctx.lineWidth=7;
  ctx.beginPath();ctx.arc(0,0,radius,-.96,.96);ctx.stroke();
  ctx.strokeStyle='#45d9ff';ctx.lineWidth=4;ctx.beginPath();ctx.arc(0,0,radius,-.96,.96);ctx.stroke();
  ctx.strokeStyle='#e4ffff';ctx.lineWidth=1.8;ctx.beginPath();ctx.arc(0,0,radius+2,-.76,.76);ctx.stroke();
  ctx.fillStyle='#9cefff';
  for(let i=0;i<3;i++){const a=(i-1)*.74;ctx.beginPath();ctx.ellipse(Math.cos(a)*(radius+7),Math.sin(a)*(radius+7),2.6,1.7,a,0,Math.PI*2);ctx.fill();}
  ctx.restore();
 }
 // Four death stages, purely visual. Combat removal and loot are immediate.
 const deaths=[],seen=new WeakSet(),deathMs=220;
 window.fdWaveTurtleClearDeaths=()=>{deaths.length=0;};
 window.fdWaveTurtleDeath=function(e,owner){
  if(!eligible(e)||!owner||owner.map!=='bottom'||seen.has(e))return;
  seen.add(e);
  const now=performance.now();
  for(let i=deaths.length-1;i>=0;i--)if(deaths[i].owner!==owner||now-deaths[i].start>=deathMs*4)deaths.splice(i,1);
  if(deaths.length>=24)deaths.shift();
  deaths.push({owner,x:e.x,y:e.y,row:attacks.get(e)?.row??states.get(e)?.row??0,start:now});
  attacks.delete(e);
 };
 function deathEllipse(ctx,x,y,rx,ry,color){
  ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fill();
 }
 // Option D: royal water energy release, four visual phases.
 function deathStar(ctx,x,y,r){
  ctx.fillStyle='#dfffff';ctx.beginPath();ctx.moveTo(x,y-r);ctx.lineTo(x+r*.22,y-r*.22);ctx.lineTo(x+r*.65,y);ctx.lineTo(x+r*.22,y+r*.22);ctx.lineTo(x,y+r);ctx.lineTo(x-r*.22,y+r*.22);ctx.lineTo(x-r*.65,y);ctx.lineTo(x-r*.22,y-r*.22);ctx.closePath();ctx.fill();
 }
 function deathCrest(ctx,x,y,k,flip){
  ctx.save();ctx.translate(x,y);ctx.scale(k*flip,k);
  ctx.fillStyle='#1289d1';ctx.strokeStyle='#68eaff';ctx.lineWidth=1.6;
  ctx.beginPath();ctx.moveTo(-20,7);ctx.bezierCurveTo(-17,-7,-8,-28,10,-29);ctx.bezierCurveTo(23,-29,27,-16,18,-11);ctx.bezierCurveTo(18,-21,5,-19,3,-10);ctx.bezierCurveTo(0,-2,12,4,20,7);ctx.quadraticCurveTo(0,15,-20,7);ctx.closePath();ctx.fill();ctx.stroke();
  ctx.strokeStyle='#edffff';ctx.lineWidth=2;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(-11,-4);ctx.bezierCurveTo(-6,-20,7,-29,17,-22);ctx.stroke();ctx.restore();
 }
 function drawDeath(d,ctx,now){
  const phase=Math.floor((now-d.start)/deathMs);
  if(phase<0||phase>=4)return;
  const x=d.x,y=d.y+17,size=72;
  const f=(now-d.start-phase*deathMs)/deathMs;
  ctx.save();ctx.globalAlpha=[1,.83,.48,.15][phase];
  const rx=22*[1,.83,.65,.3][phase];deathEllipse(ctx,x,y,rx,rx/3,'rgba(16,37,48,0.25)');ctx.globalAlpha=1;
  const ready=atlas.complete&&atlas.naturalWidth===512&&atlas.naturalHeight===1024;
  // The shell remains visible during the main wave burst, disappearing only in frame 4.
  if(phase<3){
   const w=size*[1,.86,.74][phase],h=size*[.96,.65,.47][phase],shake=phase===0?(Math.floor((now-d.start)/45)%2?2:-2):0;
   ctx.globalAlpha=phase===2?.8:1;
   if(ready){ctx.imageSmoothingEnabled=true;ctx.drawImage(atlas,phase*128,d.row*128,128,128,x+shake-w/2,y-h*120/128,w,h);}
   else deathEllipse(ctx,x,y-8,22*(w/size),15*(h/size),'#2586bb');
   ctx.globalAlpha=1;
  }
  if(phase===0){
   ctx.globalAlpha=.8;deathStar(ctx,x-23,y-37,4);deathStar(ctx,x+22,y-36,4);ctx.globalAlpha=1;
  }else{
   const radius=[0,19,32,38][phase]+(phase===3?4*f:0);
   ctx.globalAlpha=[0,.78,1,.86*(1-f)][phase];
   // Bright two-tone rings; no blur, shaders, or per-frame image processing.
   for(const [c,l] of [['#1479bc',5],['#40dfff',3],['#dcffff',1]]){
    ctx.strokeStyle=c;ctx.lineWidth=l;ctx.beginPath();ctx.ellipse(x,y,radius,radius*.32,0,0,Math.PI*2);ctx.stroke();
   }
   if(phase<3){
    deathCrest(ctx,x-16,y-5,phase===1?.67:1.02,1);
    deathCrest(ctx,x+17,y-7,phase===1?.58:.91,-1);
    if(phase===2)deathCrest(ctx,x+2,y-19,1.04,1);
   }
   const count=phase===1?4:7;
   for(let j=0;j<count;j++){
    const angle=j*Math.PI*2/count+.35,px=x+Math.cos(angle)*(radius+3),py=y+Math.sin(angle)*radius*.4-(phase===2?12:5),r=phase===3?1.7:2.7+j%2;
    deathEllipse(ctx,px,py,r,r*.72,'#63dfff');
    deathEllipse(ctx,px-r*.2,py-r*.22,r*.28,r*.22,'#e4ffff');
   }
   if(phase===3){
    // Light beams and four-point sparkles, inspired by the approved option D.
    ctx.fillStyle='#57d9ff';ctx.globalAlpha=.24*(1-f);
    for(const side of [-1,0,1]){ctx.beginPath();ctx.moveTo(x+side*7,y-2);ctx.lineTo(x+side*23-3,y-31-12*(1-Math.abs(side)));ctx.lineTo(x+side*23+3,y-31-12*(1-Math.abs(side)));ctx.closePath();ctx.fill();}
    ctx.globalAlpha=.92*(1-f);deathStar(ctx,x,y-42-4*f,8);deathStar(ctx,x-24,y-27,5);deathStar(ctx,x+23,y-33,6);deathStar(ctx,x+10,y-18,3);
   }
  }
  ctx.restore();
 }
 window.fdWaveTurtleDeathLayers=function(layers,owner,ctx,visible){
  const now=performance.now();
  for(let i=deaths.length-1;i>=0;i--){
   const d=deaths[i];
   if(d.owner!==owner||owner.map!=='bottom'||now-d.start>=deathMs*4){deaths.splice(i,1);continue;}
   if(visible(d.x,d.y,110))layers.push({y:d.y+17,draw:()=>drawDeath(d,ctx,now)});
  }
 };
 window.fdWaveTurtleDraw=function(e,ctx){
  if(!eligible(e)||!atlas.complete||atlas.naturalWidth!==512||atlas.naturalHeight!==1024)return false;
  const now=performance.now(),fps=typeof perfConfig==='function'&&perfConfig().fps===30?6:8;
  let s=states.get(e);if(!s){s={x:e.x,y:e.y,row:0,last:now,moved:-Infinity,start:now};states.set(e,s);}
  const dx=e.x-s.x,dy=e.y-s.y;
  if(now-s.last>280){s.moved=-Infinity;s.start=now;}
  else if(dx*dx+dy*dy>.0025){if(now-s.moved>200)s.start=now;s.row=rowFor(dx,dy);s.moved=now;}
  s.x=e.x;s.y=e.y;s.last=now;
  let frame=now-s.moved<=200?Math.floor((now-s.start)*fps/1000)%4:0;
  let sx=1,sy=1,ox=0,oy=0,phase=-1,angle=0;
  const a=attacks.get(e);
  if(a){
   phase=Math.floor((now-a.start)/120);
   if(phase>=0&&phase<4){const q=poses[phase];s.row=a.row;frame=q.frame;sx=q.sx;sy=q.sy;angle=a.angle;ox=Math.cos(angle)*q.reach*a.reach;oy=Math.sin(angle)*q.reach*a.reach;}
   else{attacks.delete(e);phase=-1;}
  }
  const size=72,w=size*sx,h=size*sy;
  ctx.save();ctx.fillStyle='rgba(16,37,48,0.25)';ctx.beginPath();ctx.ellipse(e.x,e.y+17,22,22/3,0,0,Math.PI*2);ctx.fill();
  ctx.imageSmoothingEnabled=true;ctx.drawImage(atlas,frame*128,s.row*128,128,128,e.x+ox-w/2,e.y+17+oy-h*120/128,w,h);
  // Small moving highlight on the shell while idle; walking frames already animate the crest.
  if(phase<0&&now-s.moved>200){
   const t=now/420+e.x*.03;
   ctx.globalAlpha=.26+.18*Math.sin(t);
   ctx.fillStyle='#c4f9ff';ctx.beginPath();ctx.ellipse(e.x+Math.cos(t)*4,e.y-23+Math.sin(t)*2,2,1.1,-.4,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;
  }
  if(phase>=1)waterStrike(ctx,e.x+ox,e.y+8+oy,angle,phase);
  ctx.restore();return true;
 };
})();
