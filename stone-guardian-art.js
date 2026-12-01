/* FEED DAYS: Stone Guardian — Master Design 3 approved idle, walk and attack. */
(()=>{
'use strict';
const CELL=320,SIZE=200,ROWS=[6,7,0,1,2,3,4,5], states=new WeakMap();
let atlas=null,walkAtlas=null,attackAtlas=null;
const attacks=new WeakMap(), ATTACK_CELL=480, ATTACK_SIZE=300, ATTACK_ANCHOR=390;
const rowFor=(dx,dy)=>ROWS[(Math.round(Math.atan2(dy,dx)*4/Math.PI)+8)%8];
function attackSource(){
 if(!attackAtlas){attackAtlas=new Image();attackAtlas.onload=()=>{if(typeof perfForceRender!=='undefined')perfForceRender=true;};attackAtlas.src='./assets/monsters/stone-guardian-master3-attack.webp?v=257';}
 return attackAtlas.complete&&attackAtlas.naturalWidth===1920&&attackAtlas.naturalHeight===3840?attackAtlas:null;
}
window.fdStoneGuardianAttack=(e,target)=>{
 if(!e||e.boss||e.name!=='ผู้พิทักษ์ศิลา'||!target)return;
 const dx=target.x-e.x,dy=target.y-e.y;if(!Number.isFinite(dx)||!Number.isFinite(dy))return;
 attacks.set(e,{start:performance.now(),row:Math.hypot(dx,dy)>.01?rowFor(dx,dy):(states.get(e)?.row??0)});
};
// North attack uses an independent effect behind the body; preserve approved poses.
function northFx(g,x,y,age){
 const t=Math.max(0,Math.min(1,(age-300)/330));if(t>=1)return;
 g.save();g.translate(x,y-35);g.globalAlpha*=1-t;
 const r=15+38*t;g.strokeStyle='#c747ff';g.lineWidth=3;g.beginPath();g.ellipse(0,0,r,r*.42,0,0,Math.PI*2);g.stroke();
 g.strokeStyle='#f5c8ff';g.lineWidth=1.4;g.beginPath();g.ellipse(0,0,r*.77,r*.30,0,0,Math.PI*2);g.stroke();
 for(let i=0;i<5;i++){const a=i*Math.PI*2/5;g.fillStyle=i%2?'#dca3ff':'#9843db';g.beginPath();g.moveTo(Math.cos(a)*r,Math.sin(a)*r*.38);g.lineTo(Math.cos(a)*r*.65-2,Math.sin(a)*r*.25-9*(1-t));g.lineTo(Math.cos(a)*r*.65+2,Math.sin(a)*r*.25);g.closePath();g.fill();}
 g.restore();
}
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
 const img=source(),walk=walkSource(),atk=attackSource();if(!img||!walk)return false;
 const now=performance.now();let s=states.get(e);
 if(!s){s={x:e.x,y:e.y,row:0,last:now,moved:-Infinity,start:now};states.set(e,s);}
 const dx=e.x-s.x,dy=e.y-s.y,d2=dx*dx+dy*dy;
 if(now-s.last>500||d2>8100){s.moved=-Infinity;s.start=now;}
 else if(d2>.0025){if(now-s.moved>300)s.start=now;s.row=ROWS[(Math.round(Math.atan2(dy,dx)*4/Math.PI)+8)%8];s.moved=now;}
 s.x=e.x;s.y=e.y;s.last=now;
 const moving=now-s.moved<=300;
 const offset=((Math.round(e.x*7+e.y*11)%2000)+2000)%2000;
 let chosen=moving&&walk?walk:img;
 let f=moving?(walk?Math.floor((now-s.start)/230)%4:0):Math.floor((now+offset)/500)%4;
 const a=attacks.get(e),age=a?now-a.start:-1;
 const active=!!a&&age>=0&&age<630;
 if(a&&!active)attacks.delete(e);
 if(active){s.row=a.row;if(atk){chosen=atk;f=age<100?0:age<300?1:age<450?2:3;}}
 const y=e.y+17;
 g.save();g.fillStyle='rgba(16,37,48,.25)';g.beginPath();g.ellipse(e.x,y,32,10,0,0,Math.PI*2);g.fill();
 g.imageSmoothingEnabled=true;
 if(active&&atk&&s.row===4&&age>=300)northFx(g,e.x,y,age);
 if(chosen===atk&&atk)g.drawImage(atk,f*ATTACK_CELL,s.row*ATTACK_CELL,ATTACK_CELL,ATTACK_CELL,e.x-ATTACK_SIZE/2,y-ATTACK_SIZE*ATTACK_ANCHOR/ATTACK_CELL,ATTACK_SIZE,ATTACK_SIZE);
 else g.drawImage(chosen,f*CELL,s.row*CELL,CELL,CELL,e.x-SIZE/2,y-SIZE*300/CELL,SIZE,SIZE);
 g.restore();return true;
};
})();
