/* FEED DAYS: Stone Guardian — eight-direction idle; movement uses a temporary static directional pose. */
(()=>{
'use strict';
const CELL=256,SIZE=168,ROWS=[6,7,0,1,2,3,4,5], states=new WeakMap();
let atlas=null;
function source(){
 if(!atlas){atlas=new Image();atlas.onload=()=>{if(typeof perfForceRender!=='undefined')perfForceRender=true;};atlas.src='./assets/monsters/stone-guardian-idle.webp?v=254';}
 return atlas.complete&&atlas.naturalWidth===1024&&atlas.naturalHeight===2048?atlas:null;
}
window.fdStoneGuardianDraw=(e,g)=>{
 if(!e||e.boss||e.name!=='ผู้พิทักษ์ศิลา')return false;
 const img=source();if(!img)return false;
 const now=performance.now();let s=states.get(e);
 if(!s){s={x:e.x,y:e.y,row:0,last:now,moved:-Infinity};states.set(e,s);}
 const dx=e.x-s.x,dy=e.y-s.y,d2=dx*dx+dy*dy;
 if(now-s.last>500||d2>8100)s.moved=-Infinity;
 else if(d2>.0025){s.row=ROWS[(Math.round(Math.atan2(dy,dx)*4/Math.PI)+8)%8];s.moved=now;}
 s.x=e.x;s.y=e.y;s.last=now;
 const moving=now-s.moved<=300;
 const offset=((Math.round(e.x*7+e.y*11)%2000)+2000)%2000;
 const f=moving?0:Math.floor((now+offset)/500)%4;
 const y=e.y+17;
 g.save();g.fillStyle='rgba(16,37,48,.25)';g.beginPath();g.ellipse(e.x,y,27,9,0,0,Math.PI*2);g.fill();
 g.imageSmoothingEnabled=true;
 g.drawImage(img,f*CELL,s.row*CELL,CELL,CELL,e.x-SIZE/2,y-SIZE*240/CELL,SIZE,SIZE);
 g.restore();return true;
};
})();
