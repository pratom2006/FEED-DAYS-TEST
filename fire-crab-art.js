/* FEED DAYS Fire Crab: approved B lava design, fire claw strike and flame dissolution. */
(()=>{
 'use strict';
 const atlas=new Image();atlas.src='./assets/monsters/fire-crab-walk.webp?v=2';
 const states=new WeakMap(),attacks=new WeakMap(),rows=[6,7,0,1,2,3,4,5];
 const eligible=e=>!!e&&!e.boss&&e.name==='ปูเพลิง';
 const rowFor=(dx,dy)=>rows[(Math.round(Math.atan2(dy,dx)*4/Math.PI)+8)%8];
 // Foot anchors measured from the replacement sheet; no cropping or masking at runtime.
 const feet=[[116,116,111,116],[118,115,111,118],[104,107,103,103],[98,100,97,99],[110,107,107,110],[105,104,102,102],[97,97,92,97],[107,103,102,105]];
 const poses=[{frame:0,sx:1.03,sy:.91,reach:-3},{frame:1,sx:.96,sy:1.03,reach:3},{frame:2,sx:1.12,sy:.94,reach:15},{frame:3,sx:1,sy:1,reach:2}];
 window.fdFireCrabAttack=function(e,target){
  if(!eligible(e)||!target)return;
  const dx=target.x-e.x,dy=target.y-e.y,d=Math.hypot(dx,dy);
  if(!Number.isFinite(d))return;
  const row=d>.01?rowFor(dx,dy):states.get(e)?.row??0;
  const angle=d>.01?Math.atan2(dy,dx):Math.PI/2;
  attacks.set(e,{start:performance.now(),row,angle,reach:Math.min(1,d/35)});
 };
 // Four stages: brace, charge the claws, release a flame crescent toward target, settle.
 function fireStrike(ctx,x,y,angle,phase){
  if(phase<1)return;
  const radius=[0,17,30,35][phase];
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.globalAlpha=phase===3?.26:phase===1?.55:.95;
  ctx.lineCap='round';ctx.strokeStyle='#a83012';ctx.lineWidth=7;
  ctx.beginPath();ctx.arc(0,0,radius,-.96,.96);ctx.stroke();
  ctx.strokeStyle='#ff8624';ctx.lineWidth=4;ctx.beginPath();ctx.arc(0,0,radius,-.96,.96);ctx.stroke();
  ctx.strokeStyle='#fff2ad';ctx.lineWidth=1.8;ctx.beginPath();ctx.arc(0,0,radius+2,-.76,.76);ctx.stroke();
  ctx.fillStyle='#ffc54c';
  for(let i=0;i<3;i++){const a=(i-1)*.74;ctx.beginPath();ctx.ellipse(Math.cos(a)*(radius+7),Math.sin(a)*(radius+7),2.6,1.7,a,0,Math.PI*2);ctx.fill();}
  if(phase===2){for(const side of [-1,1])flame(ctx,radius*.8,side*radius*.52,4,Math.PI/2+side*.4);}
  ctx.restore();
 }
 // Four death stages, purely visual. Combat removal and loot are immediate.
 const deaths=[],seen=new WeakSet(),deathMs=220;
 window.fdFireCrabClearDeaths=()=>{deaths.length=0;};
 window.fdFireCrabDeath=function(e,owner){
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
 // Small animated flame shapes, bounded cost and no blur.
 function flame(ctx,x,y,r,angle){
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);
  ctx.fillStyle='#ff5316';ctx.beginPath();ctx.moveTo(-r*.65,0);ctx.quadraticCurveTo(-r,-r*.65,-r*.15,-r*1.65);ctx.quadraticCurveTo(r*.03,-r*.65,r*.44,-r*1.12);ctx.quadraticCurveTo(r*1.2,-r*.2,r*.6,0);ctx.closePath();ctx.fill();
  ctx.fillStyle='#ffd44a';ctx.beginPath();ctx.moveTo(-r*.28,0);ctx.quadraticCurveTo(-r*.4,-r*.4,0,-r*.9);ctx.quadraticCurveTo(r*.55,-r*.25,r*.28,0);ctx.closePath();ctx.fill();ctx.restore();
 }
 function drawDeath(d,ctx,now){
  const phase=Math.floor((now-d.start)/deathMs);if(phase<0||phase>=4)return;
  const x=d.x,y=d.y+17,size=68,f=(now-d.start-phase*deathMs)/deathMs;
  ctx.save();ctx.globalAlpha=[1,.8,.45,.15][phase];const rx=28*[1,.85,.65,.3][phase];deathEllipse(ctx,x,y,rx,rx/3,'rgba(16,37,48,0.25)');ctx.globalAlpha=1;
  if(phase<3){
   const w=size*[1,1.02,.86][phase],h=size*[.96,.78,.52][phase],shake=phase===0?(Math.floor((now-d.start)/45)%2?2:-2):0;
   ctx.globalAlpha=phase===2?.75:1;
   if(atlas.complete&&atlas.naturalWidth===512&&atlas.naturalHeight===1024){ctx.imageSmoothingEnabled=true;ctx.drawImage(atlas,phase*128,d.row*128,128,128,x+shake-w/2,y-h*feet[d.row][phase]/128,w,h);}
   else deathEllipse(ctx,x,y-8,w*.3,h*.25,'#bb3517');
   ctx.globalAlpha=1;
  }
  if(phase>=1){
   const r=[0,19,30,36][phase];ctx.globalAlpha=phase===3?.85*(1-f):.9;
   ctx.strokeStyle='#ff5819';ctx.lineWidth=3;ctx.beginPath();ctx.ellipse(x,y,r,r/3,0,0,Math.PI*2);ctx.stroke();
   ctx.strokeStyle='#ffdb75';ctx.lineWidth=1;ctx.beginPath();ctx.ellipse(x,y,r*.8,r*.27,0,0,Math.PI*2);ctx.stroke();
   ctx.beginPath();ctx.moveTo(x-r*.65,y);ctx.lineTo(x,y-r*.23);ctx.lineTo(x+r*.65,y);ctx.lineTo(x,y+r*.23);ctx.closePath();ctx.stroke();
   for(let j=0;j<(phase===1?3:7);j++){const a=j*Math.PI*2/7;flame(ctx,x+Math.cos(a)*r,y+Math.sin(a)*r*.35-(phase===2?18:phase===3?22+8*f:6),phase===2?4+j%2:2.5,a);}
   if(phase===2||phase===3){const fade=phase===3?1-f:1;ctx.globalAlpha=.82*fade;flame(ctx,x,y-4,phase===2?13:17,-.05);flame(ctx,x-12,y-2,phase===2?8:10,-.28);flame(ctx,x+13,y-2,phase===2?8:10,.28);}
  }
  ctx.restore();
 }
 window.fdFireCrabDeathLayers=function(layers,owner,ctx,visible){
  const now=performance.now();
  for(let i=deaths.length-1;i>=0;i--){
   const d=deaths[i];
   if(d.owner!==owner||owner.map!=='bottom'||now-d.start>=deathMs*4){deaths.splice(i,1);continue;}
   if(visible(d.x,d.y,110))layers.push({y:d.y+17,draw:()=>drawDeath(d,ctx,now)});
  }
 };
 window.fdFireCrabDraw=function(e,ctx){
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
  const size=68,w=size*sx,h=size*sy;
  ctx.save();ctx.fillStyle='rgba(16,37,48,0.25)';ctx.beginPath();ctx.ellipse(e.x,e.y+17,28,28/3,0,0,Math.PI*2);ctx.fill();
  ctx.imageSmoothingEnabled=true;ctx.drawImage(atlas,frame*128,s.row*128,128,128,e.x+ox-w/2,e.y+17+oy-h*feet[s.row][frame]/128,w,h);
  // The replacement sprite contains flames; add only a small idle ember.
  if(phase<0&&now-s.moved>200){const t=(now/420+e.x*.03)%1;ctx.globalAlpha=.45*(1-t);ctx.fillStyle='#ffc54c';ctx.beginPath();ctx.ellipse(e.x+3*Math.sin(t*6.28),e.y-30-t*8,1.4,1.8,0,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;}
  if(phase>=1)fireStrike(ctx,e.x+ox,e.y+8+oy,angle,phase);
  ctx.restore();return true;
 };
})();
