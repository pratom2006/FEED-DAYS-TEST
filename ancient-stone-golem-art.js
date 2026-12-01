/* FEED DAYS: Ancient Stone Golem — idle, walk, ground smash and death. */
(()=>{
'use strict';
const ROWS=[6,7,0,1,2,3,4,5], CELL=256, SIZE=144, FRAME_MS=230;
const states=new WeakMap(), attacks=new WeakMap();
let atlas=null, attackAtlas=null, deathAtlas=null;
const deaths=[], deathSeen=new WeakSet();
const eligible=e=>!!e&&!e.boss&&e.name==='โกเลมหินโบราณ';
const rowFor=(dx,dy)=>ROWS[(Math.round(Math.atan2(dy,dx)*4/Math.PI)+8)%8];
function makeImage(path){const img=new Image();img.onload=()=>{if(typeof perfForceRender!=='undefined')perfForceRender=true;};img.src=path;return img;}
function source(attack=false){
 const img=attack?(attackAtlas??=makeImage('./assets/monsters/ancient-stone-golem-attack.webp?v=251')):(atlas??=makeImage('./assets/monsters/ancient-stone-golem-walk.webp?v=250'));
 return img.complete&&img.naturalWidth===1024&&img.naturalHeight===2048?img:null;
}
function deathSource(){
 const img=deathAtlas??=makeImage('./assets/monsters/ancient-stone-golem-death.webp?v=252');
 return img.complete&&img.naturalWidth===1024&&img.naturalHeight===2048?img:null;
}
window.fdGolemClear=()=>{deaths.length=0;};
window.fdGolemDeath=(e,owner)=>{
 if(!eligible(e)||owner?.map!=='ruins'||deathSeen.has(e))return;
 deathSeen.add(e);deathSource();
 const now=performance.now();
 for(let i=deaths.length-1;i>=0;i--)if(deaths[i].owner!==owner||now-deaths[i].start>=1600)deaths.splice(i,1);
 if(deaths.length>=24)deaths.shift();
 deaths.push({owner,x:e.x,y:e.y,row:attacks.get(e)?.row??states.get(e)?.row??0,start:now});
 attacks.delete(e);states.delete(e);
};
window.fdGolemDeathLayers=(layers,owner,g,visible)=>{
 const now=performance.now();
 for(let i=deaths.length-1;i>=0;i--){
  const d=deaths[i],age=now-d.start;
  if(d.owner!==owner||owner?.map!=='ruins'||age>=1600){deaths.splice(i,1);continue;}
  if(age<0||!visible(d.x,d.y,160))continue;
  const img=deathSource();if(!img)continue;
  const frame=age<240?0:age<520?1:age<820?2:3;
  const fade=age<1160?1:Math.max(0,1-(age-1160)/440),y=d.y+17;
  layers.push({y,draw:()=>{
   g.save();g.globalAlpha*=fade;g.fillStyle='rgba(16,37,48,.25)';
   g.beginPath();g.ellipse(d.x,y,30,10,0,0,Math.PI*2);g.fill();
   g.imageSmoothingEnabled=true;
   g.drawImage(img,frame*CELL,d.row*CELL,CELL,CELL,d.x-SIZE/2,y-SIZE*240/CELL,SIZE,SIZE);
   g.restore();
  }});
 }
};
window.fdGolemAttack=(e,target)=>{
 if(!eligible(e)||!target)return;const dx=target.x-e.x,dy=target.y-e.y;if(!Number.isFinite(dx)||!Number.isFinite(dy))return;
 const dist=Math.hypot(dx,dy),angle=dist>.01?Math.atan2(dy,dx):Math.PI/2;
 attacks.set(e,{start:performance.now(),row:dist>.01?rowFor(dx,dy):(states.get(e)?.row??0),angle});
};
// Eight reusable 128px emerald masks, generated once from existing ready poses.
const idleGlowMasks=new Map(), IDLE_STRETCH=[1,1.008,1.016,1.008], IDLE_LIGHT=[.08,.20,.34,.20];
function idleGlow(img,row){
 if(idleGlowMasks.has(row))return idleGlowMasks.get(row);
 let mask=null;
 try{
  const c=document.createElement('canvas');c.width=c.height=128;
  const g=c.getContext('2d',{willReadFrequently:true});
  g.drawImage(img,0,row*CELL,CELL,CELL,0,0,128,128);
  const data=g.getImageData(0,0,128,128),p=data.data;
  for(let i=0;i<p.length;i+=4){
   const r=p[i],green=p[i+1],b=p[i+2],a=p[i+3];
   const weight=Math.max(0,Math.min(1,(green-Math.max(r,b)-34)/75))*Math.max(0,Math.min(1,(green-115)/90));
   p[i]=177;p[i+1]=255;p[i+2]=110;p[i+3]=Math.round(a*weight);
  }
  g.putImageData(data,0,0);mask=c;
 }catch(e){/* Browser restrictions: retain normal idle sprite. */}
 idleGlowMasks.set(row,mask);return mask;
}
function fx(g,x,y,age){
 const t=Math.max(0,Math.min(1,(age-440)/500));if(t>=1)return;
 g.save();g.translate(x,y);g.globalAlpha=(1-t)*.85;
 const r=9+t*45;g.strokeStyle='#62ff32';g.lineWidth=3*(1-t)+.5;g.beginPath();g.ellipse(0,0,r,r*.34,0,0,Math.PI*2);g.stroke();
 g.strokeStyle='#ecffc0';g.lineWidth=1;g.beginPath();g.ellipse(0,0,r*.77,r*.26,0,0,Math.PI*2);g.stroke();
 for(let i=0;i<6;i++){const a=i*Math.PI/3+.3,dx=Math.cos(a)*(9+25*t),dy=Math.sin(a)*(5+10*t)-Math.sin(t*Math.PI)*(14+i%3*4);g.fillStyle=i%2?'#8f8067':'#c0ae87';g.beginPath();g.moveTo(dx-2,dy);g.lineTo(dx,dy-3);g.lineTo(dx+3,dy-1);g.lineTo(dx+2,dy+2);g.closePath();g.fill();}
 g.restore();
}
window.fdGolemDraw=(e,g)=>{
 if(!eligible(e))return false;
 const img=source();if(!img)return false;const atk=source(true);deathSource();
 const now=performance.now();
 let s=states.get(e);
 if(!s){s={x:e.x,y:e.y,row:0,last:now,moved:-Infinity,start:now};states.set(e,s);}
 const dx=e.x-s.x,dy=e.y-s.y;
 if(now-s.last>500||dx*dx+dy*dy>8100){s.moved=-Infinity;s.start=now;}
 else if(dx*dx+dy*dy>.0025){if(now-s.moved>320)s.start=now;s.row=rowFor(dx,dy);s.moved=now;}
 s.x=e.x;s.y=e.y;s.last=now;
 const moving=now-s.moved<=320;let f=moving?Math.floor((now-s.start)/FRAME_MS)%4:1,chosen=img;
 const a=attacks.get(e),age=a?now-a.start:-1;
 if(a&&age>=940)attacks.delete(e);
 else if(a&&age>=0){s.row=a.row;if(atk){chosen=atk;f=age<180?0:age<440?1:age<620?2:3;}}
 const idle=!!atk&&!moving&&!(a&&age>=0&&age<940);
 if(idle){chosen=atk;f=0;}
 const phase=Math.floor((now+((Math.round(e.x*7+e.y*11)%2000+2000)%2000))/500)%4;
 const h=SIZE*(idle?IDLE_STRETCH[phase]:1);
 const y=e.y+17;
 g.save();
 g.fillStyle='rgba(16,37,48,.25)';g.beginPath();g.ellipse(e.x,y,30,10,0,0,Math.PI*2);g.fill();
 g.imageSmoothingEnabled=true;
 g.drawImage(chosen,f*CELL,s.row*CELL,CELL,CELL,e.x-SIZE/2,y-h*240/CELL,SIZE,h);
 if(idle){
  const mask=idleGlow(atk,s.row);
  if(mask){g.save();g.globalAlpha*=IDLE_LIGHT[phase];g.drawImage(mask,e.x-SIZE/2,y-h*240/CELL,SIZE,h);g.restore();}
 }
 if(a&&atk&&age>=440&&age<940)fx(g,e.x+Math.cos(a.angle)*22,y+Math.sin(a.angle)*12,age);
 g.restore();return true;
};
})();
