/* FEED DAYS: baby dragon; approved independent directional art, visual only. */
(()=>{
 'use strict';
 let atlas=null;
 function source(){if(!atlas){atlas=new Image();atlas.src='./assets/pets/baby-dragon-walk.webp?v=1';}return atlas.complete&&atlas.naturalWidth===768&&atlas.naturalHeight===1536?atlas:null;}
 const feet=[[171,170,173,171],[164,165,167,166],[157,159,157,157],[162,163,161,160],[162,162,162,162],[162,158,169,158],[158,156,162,162],[154,154,164,165]],rows=[6,7,0,1,2,3,4,5],states=new WeakMap(),attacks=new WeakMap(),seats=new WeakMap(),ms=120,deathMs=220;
 const rowFor=(dx,dy)=>rows[(Math.round(Math.atan2(dy,dx)*4/Math.PI)+8)%8];
 const poses=[{f:0,sx:1.01,sy:.95,r:-3,l:0},{f:1,sx:.95,sy:1.11,r:0,l:6},{f:2,sx:1.07,sy:.95,r:11,l:3},{f:3,sx:1,sy:1,r:2,l:0}];
 // Seat offsets are approximate draw-only anchors, indexed in S, SW, W, NW, N, NE, E, SE order.
 const seatX=[0,9,15,10,0,-10,-15,-9],seatY=[-30,-33,-32,-35,-32,-35,-32,-33];
 function shadow(g,x,y,size,k=1){g.fillStyle='rgba(16,37,48,0.25)';const r=size*.30*k;g.beginPath();g.ellipse(x,y,r,r/3,0,0,Math.PI*2);g.fill();}
 function sprite(g,img,x,y,row,f,w,h){g.imageSmoothingEnabled=true;g.drawImage(img,f*192,row*192,192,192,x-w/2,y-h*feet[row][f]/192,w,h);}
 const isMob=e=>!!e&&!e.boss&&e.name==='ลูกมังกรอัคคี';
 const mountSize=e=>isMob(e)?92:e.owner&&e.owner.activeMount===e.id?116:72;
 const riding=e=>!!(!isMob(e)&&e.owner?.riding&&e.owner.activeMount===e.id);
 window.fdDragonAttack=(e,target)=>{
  if(!e||!target)return;const dx=target.x-e.x,dy=target.y-e.y,d=Math.hypot(dx,dy);if(!Number.isFinite(d))return;
  attacks.set(e,{start:performance.now(),row:d>.01?rowFor(dx,dy):states.get(e)?.row??0,angle:d>.01?Math.atan2(dy,dx):Math.PI/2,reach:Math.min(1,d/40)});
 };
 // Directional breath is purely visual; damage remains in systems.js.
 function fire(g,x,y,angle,phase,size){
  if(phase<1)return;g.save();g.translate(x,y);g.rotate(angle);
  const reach=phase===1?23:phase===2?55:46;
  g.globalAlpha=[0,.62,.95,.28][phase];
  const mouth=size*.22;
  for(const [color,wide,stretch] of [['#cc3016',10,1],['#ff8c22',7,.91],['#fff19a',3.5,.77]]){
   g.fillStyle=color;g.beginPath();g.moveTo(mouth,0);g.quadraticCurveTo(mouth+reach*.55,-wide,mouth+reach*stretch,-wide*.42);g.lineTo(mouth+reach*stretch,wide*.42);g.quadraticCurveTo(mouth+reach*.55,wide,mouth,0);g.closePath();g.fill();
  }
  if(phase===2){g.fillStyle='#ffcf54';for(const j of [-1,1]){g.beginPath();g.ellipse(mouth+reach*.8,j*11,3,1.7,j*.3,0,Math.PI*2);g.fill();}}
  g.restore();
 }
 window.fdDragonDraw=(e,g)=>{
  if(!e)return false;const img=source();if(!img)return false;
  const now=performance.now(),mounted=riding(e),size=mountSize(e);
  const fps=typeof perfConfig==='function'&&perfConfig().fps===30?(mounted?8:6):(mounted?12:8);
  let s=states.get(e);if(!s||s.mounted!==mounted){s={mounted,x:e.x,y:e.y,row:0,last:now,moved:-Infinity,start:now};states.set(e,s);}
  const dx=e.x-s.x,dy=e.y-s.y;
  if(now-s.last>280||dx*dx+dy*dy>8100){s.moved=-Infinity;s.start=now;}
  else if(dx*dx+dy*dy>.0025){if(now-s.moved>200)s.start=now;s.row=rowFor(dx,dy);s.moved=now;}
  s.x=e.x;s.y=e.y;s.last=now;
  const walking=now-s.moved<=200;let f=walking?Math.floor((now-s.start)*fps/1000)%4:0,sx=1,sy=walking?1:1+Math.sin(now/420)*.018,ox=0,oy=0,phase=-1,angle=0;
  const a=attacks.get(e);if(a){phase=Math.floor((now-a.start)/ms);if(phase>=0&&phase<4){const q=poses[phase];angle=a.angle;if(!mounted){s.row=a.row;f=q.f;sx=q.sx;sy=q.sy;ox=Math.cos(angle)*q.r*a.reach;oy=Math.sin(angle)*q.r*a.reach-q.l;}}else{attacks.delete(e);phase=-1;}}
  const foot=e.y+(mounted?10:17),hover=mounted?7+Math.sin(now/135)*3:0;
  g.save();shadow(g,e.x,foot,size);sprite(g,img,e.x+ox,foot+oy-hover,s.row,f,size*sx,size*sy);if(phase>=1)fire(g,e.x+ox,foot-size*.36+oy-hover,angle,phase,size);g.restore();
  if(mounted)seats.set(e.owner,{id:e.id,map:e.owner.map,x:seatX[s.row],y:seatY[s.row]-hover,at:now});
  return true;
 };
 window.fdDragonSeat=owner=>{const s=owner&&seats.get(owner);return s&&owner.riding&&owner.activeMount===s.id&&owner.map===s.map&&performance.now()-s.at<200?s:null;};
 window.fdDragonMonsterAttack=(e,target)=>{if(isMob(e))window.fdDragonAttack(e,target);};
 window.fdDragonMonsterDraw=(e,g)=>isMob(e)&&window.fdDragonDraw(e,g);
 const deaths=[],seen=new WeakSet();
 window.fdDragonMonsterClear=()=>{deaths.length=0;};
 window.fdDragonMonsterDeath=(e,owner)=>{
  if(!isMob(e)||!owner||owner.map!=='ashlands'||seen.has(e))return;
  seen.add(e);const now=performance.now();
  for(let i=deaths.length-1;i>=0;i--)if(deaths[i].owner!==owner||now-deaths[i].data.start>=deathMs*4)deaths.splice(i,1);
  if(deaths.length>=24)deaths.shift();
  deaths.push({owner,map:owner.map,data:window.fdDragonPetSnapshot(e)});
 };
 window.fdDragonMonsterDrawDeaths=(owner,g,visible)=>{
  const now=performance.now();for(let i=deaths.length-1;i>=0;i--){const d=deaths[i],a=d.data;if(d.owner!==owner||d.map!==owner.map||now-a.start>=deathMs*4){deaths.splice(i,1);continue;}if(visible(a.x,a.y,130))window.fdDragonPetRenderFall(a,g,now);}
 };
 window.fdDragonPetSnapshot=e=>{const d={x:e.x,y:e.y,row:attacks.get(e)?.row??states.get(e)?.row??0,start:performance.now(),ms:deathMs,size:mountSize(e),mounted:riding(e)};attacks.delete(e);states.delete(e);if(e.owner)seats.delete(e.owner);return d;};
 window.fdDragonPetRenderFall=(d,g,now)=>{
  const age=now-d.start,phase=Math.floor(age/deathMs);if(phase<0||phase>=4)return;const img=source();if(!img)return;
  const side=[1,2,3,4].includes(d.row)?-1:1,row=phase===0?d.row:side<0?2:6,f=[0,1,2,0][phase],w=d.size*[1,1.02,1.04,1.04][phase],h=d.size*[1,.97,.64,.43][phase],y=d.y+(d.mounted?10:17);
  g.save();g.globalAlpha=phase===3?1-(age%deathMs)/deathMs:1;shadow(g,d.x,y,d.size,[1,.95,.85,.75][phase]);g.translate(d.x+side*[0,3,7,9][phase],y-h*(feet[row][f]/192-.36)-[0,5,2,0][phase]);g.rotate(side*[0,-.18,.48,.1][phase]);g.imageSmoothingEnabled=true;g.drawImage(img,f*192,row*192,192,192,-w/2,-h*.36,w,h);g.restore();
 };
})();
