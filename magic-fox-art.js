/* FEED DAYS: approved Magic Fox directional atlas; visual-only companion renderer. */
(()=>{
 'use strict';
 let atlas=null;
 function source(){if(!atlas){atlas=new Image();atlas.src='./assets/pets/magic-fox-walk.webp?v=1';}return atlas.complete&&atlas.naturalWidth===768&&atlas.naturalHeight===1536?atlas:null;}
 const feet=[[181,179,178,181],[174,175,167,170],[149,149,147,147],[148,145,145,145],[168,164,167,165],[160,156,156,156],[143,142,141,145],[164,159,161,160]],rows=[6,7,0,1,2,3,4,5],states=new WeakMap(),attacks=new WeakMap(),size=68,ms=110,deathMs=200;
 const rowFor=(dx,dy)=>rows[(Math.round(Math.atan2(dy,dx)*4/Math.PI)+8)%8];
 const poses=[{f:0,sx:1.05,sy:.88,r:-3,l:0},{f:1,sx:.96,sy:1.06,r:4,l:5},{f:2,sx:1.08,sy:.94,r:11,l:2},{f:3,sx:1,sy:1,r:2,l:0}];
 function shadow(g,x,y,k=1){g.fillStyle='rgba(16,37,48,0.25)';g.beginPath();g.ellipse(x,y,20*k,20*k/3,0,0,Math.PI*2);g.fill();}
 function sprite(g,img,x,y,row,f,sx=1,sy=1){const w=size*sx,h=size*sy;g.imageSmoothingEnabled=true;g.drawImage(img,f*192,row*192,192,192,x-w/2,y-h*feet[row][f]/192,w,h);}
 window.fdFoxAttack=(e,target)=>{
  if(!e||!target)return;const dx=target.x-e.x,dy=target.y-e.y,d=Math.hypot(dx,dy);if(!Number.isFinite(d))return;
  attacks.set(e,{start:performance.now(),row:d>.01?rowFor(dx,dy):states.get(e)?.row??0,angle:d>.01?Math.atan2(dy,dx):Math.PI/2,reach:Math.min(1,d/40)});
 };
 function magic(g,x,y,angle,phase){
  if(phase<1)return;g.save();g.translate(x,y);g.rotate(angle);g.globalAlpha=[0,.55,.95,.24][phase];
  const radius=[0,13,27,34][phase];g.lineCap='round';
  for(const [color,w,r] of [['#7139cf',6,radius],['#c989ff',3.5,radius+1],['#fff0ff',1.1,radius+2]]){g.strokeStyle=color;g.lineWidth=w;g.beginPath();g.arc(0,0,r,-.83,.83);g.stroke();}
  if(phase===2){g.fillStyle='#f7cfff';for(const a of [-.65,0,.65]){g.beginPath();g.ellipse(Math.cos(a)*34,Math.sin(a)*34,2.5,1.5,a,0,Math.PI*2);g.fill();}}
  g.restore();
 }
 window.fdFoxDraw=(e,g)=>{
  if(!e)return false;const img=source();if(!img)return false;
  const now=performance.now(),fps=typeof perfConfig==='function'&&perfConfig().fps===30?6:8;
  let s=states.get(e);if(!s){s={x:e.x,y:e.y,row:0,last:now,moved:-Infinity,start:now};states.set(e,s);}
  const dx=e.x-s.x,dy=e.y-s.y;
  if(now-s.last>280){s.moved=-Infinity;s.start=now;}
  else if(dx*dx+dy*dy>.0025){if(now-s.moved>200)s.start=now;s.row=rowFor(dx,dy);s.moved=now;}
  s.x=e.x;s.y=e.y;s.last=now;
  const walking=now-s.moved<=200;let f=walking?Math.floor((now-s.start)*fps/1000)%4:0,sx=walking?1:1+Math.sin(now/620)*.012,sy=walking?1:1+Math.sin(now/420)*.018,ox=0,oy=0,phase=-1,angle=0;
  const a=attacks.get(e);if(a){phase=Math.floor((now-a.start)/ms);if(phase>=0&&phase<4){const p=poses[phase];s.row=a.row;f=p.f;sx=p.sx;sy=p.sy;angle=a.angle;ox=Math.cos(angle)*p.r*a.reach;oy=Math.sin(angle)*p.r*a.reach-p.l;}else{attacks.delete(e);phase=-1;}}
  g.save();shadow(g,e.x,e.y+17);sprite(g,img,e.x+ox,e.y+17+oy,s.row,f,sx,sy);if(phase>=1)magic(g,e.x+ox,e.y+oy,angle,phase);g.restore();return true;
 };
 window.fdFoxPetSnapshot=e=>{const d={x:e.x,y:e.y,row:attacks.get(e)?.row??states.get(e)?.row??0,start:performance.now(),ms:deathMs};attacks.delete(e);states.delete(e);return d;};
 window.fdFoxPetRenderFall=(d,g,now)=>{
  const age=now-d.start,phase=Math.floor(age/deathMs);if(phase<0||phase>=4)return;const img=source();if(!img)return;
  const side=[1,2,3,4].includes(d.row)?-1:1,row=phase===0?d.row:side<0?2:6,f=[0,1,2,0][phase],w=size*[1,1.02,1.04,1.04][phase],h=size*[1,.97,.63,.42][phase],y=d.y+17;
  g.save();g.globalAlpha=phase===3?1-(age%deathMs)/deathMs:1;shadow(g,d.x,y,[1,.95,.85,.75][phase]);g.translate(d.x+side*[0,3,7,9][phase],y-h*(feet[row][f]/192-.36)-[0,5,2,0][phase]);g.rotate(side*[0,-.18,.48,.1][phase]);g.imageSmoothingEnabled=true;g.drawImage(img,f*192,row*192,192,192,-w/2,-h*.36,w,h);g.restore();
 };
})();
