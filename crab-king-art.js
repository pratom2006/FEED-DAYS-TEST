/* FEED DAYS Magic Crab King: approved native-detail boss sprites, rune aura and crystal burst. */
(()=>{
 'use strict';
 const atlas=new Image();atlas.src='./assets/monsters/magic-crab-king-walk.webp?v=1';
 const states=new WeakMap(),attacks=new WeakMap(),rows=[6,7,0,1,2,3,4,5];
 const eligible=e=>!!e&&!!e.boss&&e.name==='ราชาปูเวท';
 const rowFor=(dx,dy)=>rows[(Math.round(Math.atan2(dy,dx)*4/Math.PI)+8)%8];
 const poses=[{frame:0,sx:1.02,sy:.93,reach:-2},{frame:1,sx:.98,sy:.91,reach:5},{frame:2,sx:1.06,sy:.94,reach:14},{frame:3,sx:1,sy:1,reach:3}];
 window.fdCrabKingAttack=function(e,target){
  if(!eligible(e)||!target)return;
  const dx=target.x-e.x,dy=target.y-e.y,d=Math.hypot(dx,dy);
  if(!Number.isFinite(d))return;
  const row=d>.01?rowFor(dx,dy):states.get(e)?.row??0;
  const angle=d>.01?Math.atan2(dy,dx):Math.PI/2;
  attacks.set(e,{start:performance.now(),row,angle,reach:Math.min(1,d/35)});
 };
 // Four stages: brace, charge the claws, release a magic crescent toward target, settle.
 function magicStrike(ctx,x,y,angle,phase){
  if(phase<1)return;
  const radius=[0,24,47,54][phase];
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.globalAlpha=phase===3?.26:phase===1?.55:.95;
  ctx.lineCap='round';ctx.strokeStyle='#6728bf';ctx.lineWidth=7;
  ctx.beginPath();ctx.arc(0,0,radius,-.96,.96);ctx.stroke();
  ctx.strokeStyle='#cb67ff';ctx.lineWidth=4;ctx.beginPath();ctx.arc(0,0,radius,-.96,.96);ctx.stroke();
  ctx.strokeStyle='#f8dbff';ctx.lineWidth=1.8;ctx.beginPath();ctx.arc(0,0,radius+2,-.76,.76);ctx.stroke();
  ctx.fillStyle='#e0a3ff';
  for(let i=0;i<3;i++){const a=(i-1)*.74;ctx.beginPath();ctx.ellipse(Math.cos(a)*(radius+7),Math.sin(a)*(radius+7),2.6,1.7,a,0,Math.PI*2);ctx.fill();}
  ctx.restore();
 }
 // Four death stages, purely visual. Combat removal and loot are immediate.
 const deaths=[],seen=new WeakSet(),deathMs=260;
 window.fdCrabKingClearDeaths=()=>{deaths.length=0;};
 window.fdCrabKingDeath=function(e,owner){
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
 // Crystal burst: tremble, charge, fragment, dissolve into a rune circle.
 function crystal(ctx,x,y,r,angle){
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);
  ctx.fillStyle='#b85bfc';ctx.strokeStyle='#f4caff';ctx.lineWidth=1;
  ctx.beginPath();ctx.moveTo(0,-r);ctx.lineTo(r*.62,0);ctx.lineTo(0,r);ctx.lineTo(-r*.62,0);ctx.closePath();ctx.fill();ctx.stroke();
  ctx.restore();
 }
 function drawDeath(d,ctx,now){
  const phase=Math.floor((now-d.start)/deathMs);if(phase<0||phase>=4)return;
  const x=d.x,y=d.y+17,size=138,f=(now-d.start-phase*deathMs)/deathMs;
  ctx.save();ctx.globalAlpha=[1,.8,.45,.15][phase];const rx=47*[1,.85,.65,.3][phase];deathEllipse(ctx,x,y,rx,rx/3,'rgba(16,37,48,0.25)');ctx.globalAlpha=1;
  if(phase<3){
   const w=size*[1,.9,.72][phase],h=size*[.96,.72,.43][phase],shake=phase===0?(Math.floor((now-d.start)/45)%2?2:-2):0;
   ctx.globalAlpha=phase===2?.7:1;
   if(atlas.complete&&atlas.naturalWidth===768&&atlas.naturalHeight===1536){ctx.imageSmoothingEnabled=true;ctx.drawImage(atlas,phase*192,d.row*192,192,192,x+shake-w/2,y-h*166/192,w,h);}
   else deathEllipse(ctx,x,y-8,w*.3,h*.25,'#692bad');
   ctx.globalAlpha=1;
  }
  if(phase>=1){
   const r=[0,30,48,55][phase];ctx.globalAlpha=phase===3?.85*(1-f):.9;
   ctx.strokeStyle='#a64bff';ctx.lineWidth=3;ctx.beginPath();ctx.ellipse(x,y,r,r/3,0,0,Math.PI*2);ctx.stroke();
   ctx.strokeStyle='#f4caff';ctx.lineWidth=1;ctx.beginPath();ctx.ellipse(x,y,r*.8,r*.27,0,0,Math.PI*2);ctx.stroke();
   ctx.beginPath();ctx.moveTo(x-r*.65,y);ctx.lineTo(x,y-r*.23);ctx.lineTo(x+r*.65,y);ctx.lineTo(x,y+r*.23);ctx.closePath();ctx.stroke();
   for(let j=0;j<(phase===1?3:7);j++){const a=j*Math.PI*2/7;crystal(ctx,x+Math.cos(a)*r,y+Math.sin(a)*r*.35-(phase===2?18:phase===3?22+8*f:6),phase===2?7+j%2:4,a);}
   if(phase===3){ctx.fillStyle='#cf86ff';ctx.globalAlpha=.28*(1-f);ctx.beginPath();ctx.moveTo(x-5,y);ctx.lineTo(x-3,y-65);ctx.lineTo(x+3,y-65);ctx.lineTo(x+5,y);ctx.closePath();ctx.fill();}
  }
  ctx.restore();
 }
 window.fdCrabKingDeathLayers=function(layers,owner,ctx,visible){
  const now=performance.now();
  for(let i=deaths.length-1;i>=0;i--){
   const d=deaths[i];
   if(d.owner!==owner||owner.map!=='bottom'||now-d.start>=deathMs*4){deaths.splice(i,1);continue;}
   if(visible(d.x,d.y,110))layers.push({y:d.y+17,draw:()=>drawDeath(d,ctx,now)});
  }
 };
 // A bounded rune circle below the boss, distinct from the 25% ground shadow.
 function rune(ctx,x,y,now){
  const a=now/1800;
  ctx.save();ctx.translate(x,y);ctx.scale(1,.34);
  ctx.globalAlpha=.42;ctx.strokeStyle='#b05bfa';ctx.lineWidth=3;ctx.beginPath();ctx.arc(0,0,48,0,Math.PI*2);ctx.stroke();
  ctx.globalAlpha=.65;ctx.strokeStyle='#e8b6ff';ctx.lineWidth=1.4;ctx.beginPath();ctx.arc(0,0,39,0,Math.PI*2);ctx.stroke();
  for(let j=0;j<8;j++){const k=a+j*Math.PI/4;const px=Math.cos(k)*44,py=Math.sin(k)*44;ctx.beginPath();ctx.moveTo(px-2,py);ctx.lineTo(px,py-3);ctx.lineTo(px+2,py);ctx.lineTo(px,py+3);ctx.closePath();ctx.stroke();}
  ctx.restore();
 }
 window.fdCrabKingDraw=function(e,ctx){
  if(!eligible(e)||!atlas.complete||atlas.naturalWidth!==768||atlas.naturalHeight!==1536)return false;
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
   phase=Math.floor((now-a.start)/150);
   if(phase>=0&&phase<4){const q=poses[phase];s.row=a.row;frame=q.frame;sx=q.sx;sy=q.sy;angle=a.angle;ox=Math.cos(angle)*q.reach*a.reach;oy=Math.sin(angle)*q.reach*a.reach;}
   else{attacks.delete(e);phase=-1;}
  }
  const size=138,w=size*sx,h=size*sy;
  ctx.save();ctx.fillStyle='rgba(16,37,48,0.25)';ctx.beginPath();ctx.ellipse(e.x,e.y+17,47,47/3,0,0,Math.PI*2);ctx.fill();
  rune(ctx,e.x,e.y+17,now);
  ctx.imageSmoothingEnabled=true;ctx.drawImage(atlas,frame*192,s.row*192,192,192,e.x+ox-w/2,e.y+17+oy-h*166/192,w,h);
  // Small pulsing crystal highlight on the shell while idle.
  if(phase<0&&now-s.moved>200){
   const t=now/420+e.x*.03;
   ctx.globalAlpha=.26+.18*Math.sin(t);
   ctx.fillStyle='#f6c3ff';ctx.beginPath();ctx.ellipse(e.x+Math.cos(t)*4,e.y-43+Math.sin(t)*2,2,1.1,-.4,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;
  }
  if(phase>=1)magicStrike(ctx,e.x+ox,e.y+8+oy,angle,phase);
  ctx.restore();return true;
 };
})();
