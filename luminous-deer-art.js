/* FEED DAYS: Luminous Deer, visual-only monster animation. */
(()=>{
'use strict';
let atlas=null;
const rows=[6,7,0,1,2,3,4,5],feet=[180,180,180,180,180,180,180,180],states=new WeakMap(),attacks=new WeakMap(),deaths=[],seen=new WeakSet(),size=100,attackMs=120,fallMs=220;
const eligible=e=>!!e&&!e.boss&&e.name==='กวางเรืองแสง';
const rowFor=(dx,dy)=>rows[(Math.round(Math.atan2(dy,dx)*4/Math.PI)+8)%8];
function source(){if(!atlas){atlas=new Image();atlas.src='./assets/monsters/luminous-deer-walk.webp?v=1';}return atlas.complete&&atlas.naturalWidth===768&&atlas.naturalHeight===1536?atlas:null;}
function shadow(g,x,y,k=1){g.fillStyle='rgba(16,37,48,.25)';g.beginPath();g.ellipse(x,y,17*k,17*k/3,0,0,Math.PI*2);g.fill();}
function sprite(g,img,row,f,x,y,w=size,h=size){g.imageSmoothingEnabled=true;g.drawImage(img,f*192,row*192,192,192,x-w/2,y-h*feet[row]/192,w,h);}
window.fdDeerAttack=(e,target)=>{if(!eligible(e)||!target)return;const dx=target.x-e.x,dy=target.y-e.y,d=Math.hypot(dx,dy);if(!Number.isFinite(d))return;attacks.set(e,{start:performance.now(),row:d>.01?rowFor(dx,dy):states.get(e)?.row??0,angle:d>.01?Math.atan2(dy,dx):Math.PI/2,reach:Math.min(1,d/35)});};
window.fdDeerDraw=(e,g)=>{
 if(!eligible(e))return false;const img=source();if(!img)return false;
 const now=performance.now(),fps=typeof perfConfig==='function'&&perfConfig().fps===30?6:8;
 let s=states.get(e);if(!s){s={x:e.x,y:e.y,row:0,last:now,moved:-Infinity,start:now};states.set(e,s);}
 const dx=e.x-s.x,dy=e.y-s.y;
 if(now-s.last>280||dx*dx+dy*dy>8100){s.moved=-Infinity;s.start=now;}
 else if(dx*dx+dy*dy>.0025){if(now-s.moved>200)s.start=now;s.row=rowFor(dx,dy);s.moved=now;}
 s.x=e.x;s.y=e.y;s.last=now;
 const moving=now-s.moved<=200;let f=moving?Math.floor((now-s.start)*fps/1000)%4:0,sx=1,sy=moving?1:1+Math.sin(now/420)*.018,ox=0,oy=0,phase=-1,angle=0;
 const a=attacks.get(e);if(a){phase=Math.floor((now-a.start)/attackMs);if(phase>=0&&phase<4){s.row=a.row;f=phase;angle=a.angle;const l=[-2,1,5,0][phase]*a.reach;ox=Math.cos(angle)*l;oy=Math.sin(angle)*l-[0,3,2,0][phase];sx=[1.03,.96,1.08,1][phase];sy=[.94,1.04,.96,1][phase];}else{attacks.delete(e);phase=-1;}}
 const y=e.y+17;g.save();shadow(g,e.x,y,1.25);sprite(g,img,s.row,f,e.x+ox,y+oy,size*sx,size*sy);
 if(phase>=1){g.save();g.translate(e.x+ox,y-45+oy);g.rotate(angle);g.globalAlpha=[0,.4,.88,.25][phase];g.lineCap='round';for(const [c,w,r] of [['#388ae9',6,22+phase*7],['#70edff',3,24+phase*7],['#e7ffff',1,25+phase*7]]){g.strokeStyle=c;g.lineWidth=w;g.beginPath();g.arc(0,0,r,-.82,.82);g.stroke();}g.fillStyle='#bafaff';for(let i=-1;i<=1;i++){g.beginPath();g.ellipse(20+phase*8,i*10,2.5,2.5,0,0,Math.PI*2);g.fill();}g.restore();}g.restore();return true;
};
window.fdDeerClear=()=>{deaths.length=0;};
window.fdDeerDeath=(e,owner)=>{if(!eligible(e)||owner?.map!=='meadow'||seen.has(e))return;seen.add(e);const now=performance.now();for(let i=deaths.length-1;i>=0;i--)if(deaths[i].owner!==owner||now-deaths[i].start>=fallMs*4)deaths.splice(i,1);if(deaths.length>=24)deaths.shift();deaths.push({owner,x:e.x,y:e.y,row:attacks.get(e)?.row??states.get(e)?.row??0,start:now});attacks.delete(e);states.delete(e);};
window.fdDeerDeathLayers=(layers,owner,g,visible)=>{
 const now=performance.now();for(let i=deaths.length-1;i>=0;i--){const d=deaths[i],age=now-d.start,phase=Math.floor(age/fallMs);if(d.owner!==owner||owner.map!=='meadow'||phase>=4){deaths.splice(i,1);continue;}if(phase<0||!visible(d.x,d.y,110))continue;const img=source();if(!img)continue;
 layers.push({y:d.y+17,draw:()=>{const side=[1,2,3,4].includes(d.row)?-1:1,row=phase===0?d.row:side<0?2:6,f=[0,1,2,0][phase],w=size*[1,1.02,1.04,1.04][phase],h=size*[1,.97,.64,.43][phase],y=d.y+17;g.save();g.globalAlpha=phase===3?1-(age%fallMs)/fallMs:1;shadow(g,d.x,y,[1,.95,.85,.75][phase]);g.translate(d.x+side*[0,3,7,9][phase],y-h*(feet[row]/192-.36)-[0,5,2,0][phase]);g.rotate(side*[0,-.18,.48,.1][phase]);g.imageSmoothingEnabled=true;g.drawImage(img,f*192,row*192,192,192,-w/2,-h*.36,w,h);g.restore();}});
 }
};
})();
