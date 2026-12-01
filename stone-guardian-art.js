/* FEED DAYS: Stone Guardian — Master Design 3 approved idle and walk. */
(()=>{
'use strict';
const CELL=320,SIZE=200,ROWS=[6,7,0,1,2,3,4,5], states=new WeakMap();
let atlas=null,walkAtlas=null;
function source(){
 if(!atlas){atlas=new Image();atlas.onload=()=>{if(typeof perfForceRender!=='undefined')perfForceRender=true;};atlas.src='./assets/monsters/stone-guardian-master3-idle.webp?v=256';}
 return atlas.complete&&atlas.naturalWidth===1280&&atlas.naturalHeight===2560?atlas:null;
}
function walkSource(){
 if(!walkAtlas){walkAtlas=new Image();walkAtlas.onload=()=>{if(typeof perfForceRender!=='undefined')perfForceRender=true;};walkAtlas.src='./assets/monsters/stone-guardian-master3-walk.webp?v=256';}
 return walkAtlas.complete&&walkAtlas.naturalWidth===1280&&walkAtlas.naturalHeight===2560?walkAtlas:null;
}
window.fdStoneGuardianDraw=(e,g)=>{
 if(!e||e.boss||e.name!=='ผู้พิทักษ์ศิลา')return false;
 const img=source(),walk=walkSource();if(!img||!walk)return false;
 const now=performance.now();let s=states.get(e);
 if(!s){s={x:e.x,y:e.y,row:0,last:now,moved:-Infinity,start:now};states.set(e,s);}
 const dx=e.x-s.x,dy=e.y-s.y,d2=dx*dx+dy*dy;
 if(now-s.last>500||d2>8100){s.moved=-Infinity;s.start=now;}
 else if(d2>.0025){if(now-s.moved>300)s.start=now;s.row=ROWS[(Math.round(Math.atan2(dy,dx)*4/Math.PI)+8)%8];s.moved=now;}
 s.x=e.x;s.y=e.y;s.last=now;
 const moving=now-s.moved<=300;
 const offset=((Math.round(e.x*7+e.y*11)%2000)+2000)%2000;
 const chosen=moving&&walk?walk:img;
 const f=moving?(walk?Math.floor((now-s.start)/230)%4:0):Math.floor((now+offset)/500)%4;
 const y=e.y+17;
 g.save();g.fillStyle='rgba(16,37,48,.25)';g.beginPath();g.ellipse(e.x,y,32,10,0,0,Math.PI*2);g.fill();
 g.imageSmoothingEnabled=true;
 g.drawImage(chosen,f*CELL,s.row*CELL,CELL,CELL,e.x-SIZE/2,y-SIZE*300/CELL,SIZE,SIZE);
 g.restore();return true;
};
})();
