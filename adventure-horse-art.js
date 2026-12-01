/* FEED DAYS: adventure horse; approved independent directional art, visual only. */
(()=>{
 'use strict';
 let atlas=null;
 function source(){if(!atlas){atlas=new Image();atlas.src='./assets/pets/adventure-horse-walk.webp?v=1';}return atlas.complete&&atlas.naturalWidth===768&&atlas.naturalHeight===1536?atlas:null;}
 const rows=[6,7,0,1,2,3,4,5],states=new WeakMap(),attacks=new WeakMap(),seats=new WeakMap(),ms=120,deathMs=220;
 const rowFor=(dx,dy)=>rows[(Math.round(Math.atan2(dy,dx)*4/Math.PI)+8)%8];
 const poses=[{f:0,sx:1.01,sy:.95,r:-3,l:0},{f:1,sx:.95,sy:1.11,r:0,l:6},{f:2,sx:1.07,sy:.95,r:11,l:3},{f:3,sx:1,sy:1,r:2,l:0}];
 // Seat offsets are approximate draw-only anchors, indexed in S, SW, W, NW, N, NE, E, SE order.
 const seatX=[0,9,13,10,0,-10,-13,-9],seatY=[-29,-32,-32,-34,-30,-34,-32,-32];
 function shadow(g,x,y,size,k=1){g.fillStyle='rgba(16,37,48,0.25)';const r=size*.30*k;g.beginPath();g.ellipse(x,y,r,r/3,0,0,Math.PI*2);g.fill();}
 function sprite(g,img,x,y,row,f,w,h){g.imageSmoothingEnabled=true;g.drawImage(img,f*192,row*192,192,192,x-w/2,y-h*182/192,w,h);}
 const mountSize=e=>e.owner?.activeMount===e.id?112:74;
 const riding=e=>!!(e.owner?.riding&&e.owner.activeMount===e.id);
 window.fdHorseAttack=(e,target)=>{
  if(!e||!target)return;const dx=target.x-e.x,dy=target.y-e.y,d=Math.hypot(dx,dy);if(!Number.isFinite(d))return;
  attacks.set(e,{start:performance.now(),row:d>.01?rowFor(dx,dy):states.get(e)?.row??0,angle:d>.01?Math.atan2(dy,dx):Math.PI/2,reach:Math.min(1,d/40)});
 };
 function kick(g,x,y,angle,phase){if(phase<2)return;g.save();g.translate(x,y);g.rotate(angle);g.globalAlpha=phase===2?.9:.25;g.lineCap='round';for(const [c,w,r] of [['#b57a23',6,26],['#ffd36c',3,28],['#fff5c5',1,30]]){g.strokeStyle=c;g.lineWidth=w;g.beginPath();g.arc(0,0,r,-.8,.8);g.stroke();}g.restore();}
 window.fdHorseDraw=(e,g)=>{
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
  const foot=e.y+(mounted?10:17);
  g.save();shadow(g,e.x,foot,size);sprite(g,img,e.x+ox,foot+oy,s.row,f,size*sx,size*sy);if(phase>=2)kick(g,e.x+ox,foot-17+oy,angle,phase);g.restore();
  if(mounted)seats.set(e.owner,{id:e.id,map:e.owner.map,x:seatX[s.row],y:seatY[s.row]+(walking?[0,-2,0,-2][f]:0),at:now});
  return true;
 };
 window.fdHorseSeat=owner=>{const s=owner&&seats.get(owner);return s&&owner.riding&&owner.activeMount===s.id&&owner.map===s.map&&performance.now()-s.at<200?s:null;};
 window.fdHorsePetSnapshot=e=>{const d={x:e.x,y:e.y,row:attacks.get(e)?.row??states.get(e)?.row??0,start:performance.now(),ms:deathMs,size:mountSize(e),mounted:riding(e)};attacks.delete(e);states.delete(e);if(e.owner)seats.delete(e.owner);return d;};
 window.fdHorsePetRenderFall=(d,g,now)=>{
  const age=now-d.start,phase=Math.floor(age/deathMs);if(phase<0||phase>=4)return;const img=source();if(!img)return;
  const side=[1,2,3,4].includes(d.row)?-1:1,row=phase===0?d.row:side<0?2:6,f=[0,1,2,0][phase],w=d.size*[1,1.02,1.04,1.04][phase],h=d.size*[1,.97,.64,.43][phase],y=d.y+(d.mounted?10:17);
  g.save();g.globalAlpha=phase===3?1-(age%deathMs)/deathMs:1;shadow(g,d.x,y,d.size,[1,.95,.85,.75][phase]);g.translate(d.x+side*[0,3,7,9][phase],y-h*(182/192-.36)-[0,5,2,0][phase]);g.rotate(side*[0,-.18,.48,.1][phase]);g.imageSmoothingEnabled=true;g.drawImage(img,f*192,row*192,192,192,-w/2,-h*.36,w,h);g.restore();
 };
})();
