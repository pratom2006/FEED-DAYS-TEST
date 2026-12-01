/* FEED DAYS: Ancient Stone Golem — approved eight-direction walk atlas. */
(()=>{
'use strict';
const ROWS=[6,7,0,1,2,3,4,5], CELL=256, SIZE=144, FRAME_MS=230;
const states=new WeakMap();
let atlas=null;
function source(){
 if(!atlas){atlas=new Image();atlas.onload=()=>{if(typeof perfForceRender!=='undefined')perfForceRender=true;};atlas.src='./assets/monsters/ancient-stone-golem-walk.webp?v=250';}
 return atlas.complete&&atlas.naturalWidth===1024&&atlas.naturalHeight===2048?atlas:null;
}
window.fdGolemDraw=(e,g)=>{
 if(!e||e.boss||e.name!=='โกเลมหินโบราณ')return false;
 const img=source();if(!img)return false;
 const now=performance.now();
 let s=states.get(e);
 if(!s){s={x:e.x,y:e.y,row:0,last:now,moved:-Infinity,start:now};states.set(e,s);}
 const dx=e.x-s.x,dy=e.y-s.y;
 if(now-s.last>500||dx*dx+dy*dy>8100){s.moved=-Infinity;s.start=now;}
 else if(dx*dx+dy*dy>.0025){if(now-s.moved>320)s.start=now;s.row=ROWS[(Math.round(Math.atan2(dy,dx)*4/Math.PI)+8)%8];s.moved=now;}
 s.x=e.x;s.y=e.y;s.last=now;
 const moving=now-s.moved<=320,f=moving?Math.floor((now-s.start)/FRAME_MS)%4:1;
 const y=e.y+17;
 g.save();
 g.fillStyle='rgba(16,37,48,.25)';g.beginPath();g.ellipse(e.x,y,30,10,0,0,Math.PI*2);g.fill();
 g.imageSmoothingEnabled=true;
 g.drawImage(img,f*CELL,s.row*CELL,CELL,CELL,e.x-SIZE/2,y-SIZE*240/CELL,SIZE,SIZE);
 g.restore();return true;
};
})();
