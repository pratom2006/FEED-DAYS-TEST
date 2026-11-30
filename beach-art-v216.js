/* Magic Beach: independent eight-frame shore sprite, static sand and foot collision. */
const FD_BEACH_W=1648,FD_BEACH_H=928,FD_BEACH_GRID=12,FD_BEACH_FOOT=22,FD_BEACH_RADIUS=7,FD_BEACH_VERSION=216;
const FD_BEACH_ENTRY={x:875,y:193},FD_BEACH_GATE={x:875,y:92};
const fdBeachImage=new Image(),fdBeachWaveImage=new Image();
fdBeachImage.onload=fdBeachWaveImage.onload=()=>{perfForceRender=true};
fdBeachImage.src='./assets/maps/magic-beach-v215.webp?v=216';
fdBeachWaveImage.src='./assets/maps/magic-beach-waves-v215.webp?v=216';
const FD_BEACH_SHORE=[[690,928],[740,908],[800,889],[850,875],[900,842],[960,817],[1010,800],[1070,789],[1130,766],[1190,737],[1250,702],[1310,689],[1370,660],[1430,623],[1490,607],[1550,584],[1600,555],[1648,530]];
const FD_BEACH_POLYS=[
 [[0,0],[814,0],[814,62],[760,89],[680,98],[599,108],[551,110],[493,102],[425,126],[365,147],[305,145],[250,120],[210,115],[160,120],[100,150],[0,168]],
 [[0,249],[65,244],[102,254],[135,268],[151,295],[138,321],[70,331],[0,337]],
 [[942,0],[1648,0],[1648,128],[1580,111],[1522,103],[1475,92],[1400,91],[1358,107],[1285,99],[1209,106],[1155,93],[1094,73],[1010,71],[942,61]],
 [[1484,171],[1512,165],[1540,175],[1552,194],[1535,204],[1497,203],[1480,191]],
 [[0,800],[68,805],[101,774],[143,764],[183,780],[218,814],[246,845],[291,856],[322,885],[359,928],[0,928]],
 [[0,0],[25,0],[25,928],[0,928]],
 [[955,153],[982,137],[1038,134],[1086,148],[1109,175],[1082,187],[1000,192],[959,183]],
 [[1323,323],[1351,314],[1382,320],[1403,334],[1381,343],[1334,344]],
 [[241,471],[265,460],[301,469],[330,483],[308,498],[250,496]],
 [[647,202],[666,198],[683,207],[674,221],[645,220]],[[1540,452],[1580,445],[1616,450],[1624,471],[1589,484],[1544,478]]
].map(points=>({points,minX:Math.min(...points.map(q=>q[0])),maxX:Math.max(...points.map(q=>q[0])),minY:Math.min(...points.map(q=>q[1])),maxY:Math.max(...points.map(q=>q[1]))}));
// Trunks use foot-level ellipses, independent from the visible canopy.
const FD_BEACH_ROOTS=[{id:'west-palm',x:121,y:241,rx:19,ry:11},{id:'north-palm',x:459,y:143,rx:18,ry:10},{id:'east-palm-a',x:1520,y:165,rx:18,ry:10},{id:'east-palm-b',x:1570,y:181,rx:17,ry:10},{id:'southwest-palm',x:45,y:820,rx:21,ry:12}];
function fdBeachShoreY(x){if(x<FD_BEACH_SHORE[0][0])return 960;for(let i=1;i<FD_BEACH_SHORE.length;i++){const [a,b]=FD_BEACH_SHORE[i-1],[c,d]=FD_BEACH_SHORE[i];if(x<=c)return b+(d-b)*(x-a)/(c-a)}return 530}
function fdBeachBlocked(x,y,r=FD_BEACH_RADIUS){
 if(!Number.isFinite(x)||!Number.isFinite(y)||x<25||x>FD_BEACH_W-25||y<38||y>FD_BEACH_H-36)return true;
 const fy=y+FD_BEACH_FOOT;if(fy>=fdBeachShoreY(x)-r)return true;
 if(FD_BEACH_ROOTS.some(t=>((x-t.x)/(t.rx+r))**2+((fy-t.y)/(t.ry+r))**2<=1))return true;
 for(const b of FD_BEACH_POLYS){
 if(x<b.minX-r||x>b.maxX+r||fy<b.minY-r||fy>b.maxY+r)continue;
 if(fdForestInside(x,fy,b.points))return true;
 for(let i=0,j=b.points.length-1;i<b.points.length;j=i++){const [ax,ay]=b.points[j],[bx,by]=b.points[i],dx=bx-ax,dy=by-ay,k=Math.max(0,Math.min(1,((x-ax)*dx+(fy-ay)*dy)/(dx*dx+dy*dy||1)));if((x-ax-k*dx)**2+(fy-ay-k*dy)**2<r*r)return true}
 }return false;
}
function fdBeachLineClear(a,b){
 const count=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/7));
 for(let i=1;i<=count;i++){const t=i/count;if(fdBeachBlocked(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t))return false}
 return true;
}
function fdBeachSlide(actor,dx,dy){
 const count=Math.max(1,Math.ceil(Math.hypot(dx,dy)/7));
 for(let i=0;i<count;i++){
  const nx=Math.max(25,Math.min(FD_BEACH_W-25,actor.x+dx/count)),ny=Math.max(38,Math.min(FD_BEACH_H-36,actor.y+dy/count));
  if(!fdBeachBlocked(nx,ny)){actor.x=nx;actor.y=ny;continue}
  if(!fdBeachBlocked(nx,actor.y))actor.x=nx;
  if(!fdBeachBlocked(actor.x,ny))actor.y=ny;
 }
}
const FD_BEACH_COLS=Math.floor((FD_BEACH_W-50)/FD_BEACH_GRID)+1,FD_BEACH_ROWS=Math.floor((FD_BEACH_H-74)/FD_BEACH_GRID)+1;
let fdBeachNav=null,fdBeachRoute=[],fdBeachRouteTarget=null;
function fdBeachNode(i){return {x:25+(i%FD_BEACH_COLS)*FD_BEACH_GRID,y:38+Math.floor(i/FD_BEACH_COLS)*FD_BEACH_GRID}}
function fdBeachGrid(){if(!fdBeachNav){fdBeachNav=new Uint8Array(FD_BEACH_COLS*FD_BEACH_ROWS);for(let i=0;i<fdBeachNav.length;i++){const q=fdBeachNode(i);fdBeachNav[i]=fdBeachBlocked(q.x,q.y)?0:1}}return fdBeachNav}
function fdBeachNearestNode(q,accept=null){const nav=fdBeachGrid();let best=-1,bestD=Infinity;for(let i=0;i<nav.length;i++){if(!nav[i])continue;const a=fdBeachNode(i),d=(a.x-q.x)**2+(a.y-q.y)**2;if(d<bestD&&(!accept||accept(a))){bestD=d;best=i}}return best}
function fdBeachPath(start,goal){
 if(!fdBeachBlocked(goal.x,goal.y)&&fdBeachLineClear(start,goal))return [goal];
 const nav=fdBeachGrid(),begin=fdBeachNearestNode(start,q=>fdBeachLineClear(start,q)),end=fdBeachNearestNode(goal);
 if(begin<0||end<0)return [];
 const parent=new Int32Array(nav.length).fill(-1),cost=new Float64Array(nav.length).fill(Infinity),closed=new Uint8Array(nav.length),open=[begin];
 const endPos=fdBeachNode(end),heur=i=>{const q=fdBeachNode(i);return Math.hypot(q.x-endPos.x,q.y-endPos.y)/FD_BEACH_GRID};
 cost[begin]=0;let best=begin,bestH=heur(begin);
 while(open.length){
  let j=0;for(let k=1;k<open.length;k++)if(cost[open[k]]+heur(open[k])<cost[open[j]]+heur(open[j]))j=k;
  const i=open[j];open[j]=open[open.length-1];open.pop();if(closed[i])continue;closed[i]=1;
  const hh=heur(i);if(hh<bestH){best=i;bestH=hh}if(i===end){best=i;break}
  const c=i%FD_BEACH_COLS,r=Math.floor(i/FD_BEACH_COLS);
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
   if(!dx&&!dy)continue;const nc=c+dx,nr=r+dy;if(nc<0||nc>=FD_BEACH_COLS||nr<0||nr>=FD_BEACH_ROWS)continue;
   const ni=nr*FD_BEACH_COLS+nc;if(!nav[ni]||closed[ni])continue;
   if(dx&&dy&&(!nav[r*FD_BEACH_COLS+nc]||!nav[nr*FD_BEACH_COLS+c]))continue;
   if(!fdBeachLineClear(fdBeachNode(i),fdBeachNode(ni)))continue;
   const g=cost[i]+(dx&&dy?Math.SQRT2:1);if(g<cost[ni]){cost[ni]=g;parent[ni]=i;open.push(ni)}
  }
 }
 const raw=[];for(let i=best;i>=0;i=parent[i])raw.push(fdBeachNode(i));raw.reverse();
 if(best===end&&!fdBeachBlocked(goal.x,goal.y)&&fdBeachLineClear(raw.at(-1),goal))raw.push(goal);
 const route=[];let from=start;
 for(let i=0;i<raw.length;){let j=raw.length-1;while(j>i&&!fdBeachLineClear(from,raw[j]))j--;if(!fdBeachLineClear(from,raw[j]))break;route.push(raw[j]);from=raw[j];i=j+1}return route;
}
function fdBeachSetTarget(q){if(p.map!=='bottom')return q;fdBeachRoute=fdBeachPath(p,q);fdBeachRouteTarget=fdBeachRoute.length?fdBeachRoute.at(-1):null;return fdBeachRouteTarget}
function fdBeachWaypoint(target){if(p.map!=='bottom'||target!==fdBeachRouteTarget)return target;while(fdBeachRoute.length&&Math.hypot(p.x-fdBeachRoute[0].x,p.y-fdBeachRoute[0].y)<.5)fdBeachRoute.shift();return fdBeachRoute[0]||target}


function fdBeachEnsurePosition(ch){if(ch.map==='bottom'&&(ch.fdBeachMapVersion!==FD_BEACH_VERSION||fdBeachBlocked(ch.x,ch.y))){Object.assign(ch,FD_BEACH_ENTRY);ch.fdBeachMapVersion=FD_BEACH_VERSION}}
function fdBeachSpawnValid(q,player){return !fdBeachBlocked(q.x,q.y)&&Math.hypot(q.x-FD_BEACH_GATE.x,q.y-FD_BEACH_GATE.y)>150&&(!player||Math.hypot(q.x-player.x,q.y-player.y)>135)}
function fdBeachSpawn(around=null,player=null){
 for(let i=0;i<80;i++){const q=around&&i<40?{x:clamp(around.x+(Math.random()-.5)*430,40,FD_BEACH_W-40),y:clamp(around.y+(Math.random()-.5)*350,45,FD_BEACH_H-45)}:{x:45+Math.random()*(FD_BEACH_W-90),y:50+Math.random()*(FD_BEACH_H-100)};if(fdBeachSpawnValid(q,player))return q}
 const nav=fdBeachGrid();for(let i=0;i<nav.length;i++){if(!nav[i])continue;const q=fdBeachNode(i);if(fdBeachSpawnValid(q,player))return q}return {x:650,y:450};
}
function fdBeachSafeMob(q,player){return fdBeachSpawnValid(q,player)?q:fdBeachSpawn(q,player)}
const FD_BEACH_WAVE_FRAME_MS=320;
function fdBeachWaveFrame(now){return Math.floor(now/FD_BEACH_WAVE_FRAME_MS)%8}
const FD_BEACH_PALMS=[{"id":"west-palm","patch":[0,0,355,252,0],"spriteY":950,"foot":241},{"id":"north-palm","patch":[365,0,285,157,252],"spriteY":1202,"foot":143},{"id":"east-palms","patch":[1363,0,285,187,409],"spriteY":1359,"foot":181},{"id":"southwest-palm","patch":[0,482,294,354,596],"spriteY":1546,"foot":820}];
const fdBeachPalmAtlas=new Image();
let fdBeachPalmAlpha=null;
fdBeachPalmAtlas.onload=()=>{
 // Read alpha once for silhouette-based occlusion. A failed read only falls back to box checks.
 try{const c=document.createElement('canvas');c.width=355;c.height=950;const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(fdBeachPalmAtlas,0,950,355,950,0,0,355,950);const rgba=g.getImageData(0,0,355,950).data;fdBeachPalmAlpha=new Uint8Array(355*950);for(let i=0;i<fdBeachPalmAlpha.length;i++)fdBeachPalmAlpha[i]=rgba[i*4+3]}catch(e){}
 perfForceRender=true;
};
fdBeachPalmAtlas.src='./assets/maps/beach-palms-v218.webp?v=218';
function fdBeachPalmReady(){return !!(fdBeachPalmAtlas.complete&&fdBeachPalmAtlas.naturalWidth===355&&fdBeachPalmAtlas.naturalHeight===1900)}
function fdBeachPalmVisible(t){const [x,y,w,h]=t.patch;return perfVisibleInCamera(x+w/2,y+h/2,Math.max(w,h))}
// A gentle breeze bends the upper crown only. The lower trunk and roots stay fixed.
// Cached, bounded sprite strips avoid an extra animation loop and per-render allocations.
const FD_BEACH_WIND={
 'west-palm':{cut:165,amp:3.5,period:4.8,phase:.4},
 'north-palm':{cut:108,amp:2.6,period:4.3,phase:2.2},
 'east-palms':{cut:130,amp:3.2,period:5.2,phase:3.8},
 'southwest-palm':{cut:238,amp:4,period:4.6,phase:5.1}
};
const FD_BEACH_WIND_PAD=6,fdBeachWindCache=new Map();
function fdBeachWindTime(now=Date.now(),mode=typeof perfMode==='string'?perfMode:'balanced'){
 const fps=mode==='eco'?8:12;return Math.floor(now*fps/1000)/fps;
}
function fdBeachWindShift(t,row,time){
 const w=FD_BEACH_WIND[t.id];if(!w||row>=w.cut)return 0;
 const k=Math.max(0,Math.min(1,1-row/w.cut)),weight=k*k*(3-2*k);
 const phase=time*2*Math.PI/w.period+w.phase;
 return w.amp*weight*(.8*Math.sin(phase)+.2*Math.sin(phase*1.7+row*.035));
}
function fdBeachWindSprite(t,time){
 const [x,y,w,h]=t.patch;let entry=fdBeachWindCache.get(t.id);
 if(!entry){
  try{const canvas=document.createElement('canvas');canvas.width=w+2*FD_BEACH_WIND_PAD;canvas.height=h;const g=canvas.getContext('2d');if(!g)return null;entry={canvas,g,time:null};fdBeachWindCache.set(t.id,entry)}catch(e){return null}
 }
 if(entry.time===time)return entry.canvas;
 const g=entry.g,pad=FD_BEACH_WIND_PAD,cut=Math.min(h,FD_BEACH_WIND[t.id]?.cut||0);
 g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,w+2*pad,h);
 // Piecewise affine strips share exactly the same edge displacement; no vertical stretching.
 for(let row=0;row<cut;row+=8){
  const n=Math.min(8,cut-row),d0=fdBeachWindShift(t,row,time),d1=fdBeachWindShift(t,row+n,time),slope=(d1-d0)/n;
  g.setTransform(1,0,slope,1,pad+d0-slope*row,0);
  g.drawImage(fdBeachPalmAtlas,0,t.spriteY+row,w,n,0,row,w,n);
 }
 g.setTransform(1,0,0,1,0,0);
 if(cut<h)g.drawImage(fdBeachPalmAtlas,0,t.spriteY+cut,w,h-cut,pad,cut,w,h-cut);
 entry.time=time;return entry.canvas;
}
function fdBeachPalmOpacity(t,player,time=fdBeachWindTime()){
 const [x,y,w,h,sy]=t.patch;
 if(player.y+FD_BEACH_FOOT>=t.foot||player.x+20+FD_BEACH_WIND_PAD<x||player.x-20-FD_BEACH_WIND_PAD>=x+w||player.y+22<y||player.y-40>=y+h)return 1;
 if(!fdBeachPalmAlpha)return .35;
 for(const dx of [-18,-9,0,9,18])for(const dy of [-40,-25,-10,5,20]){
  const py=Math.round(player.y+dy-y),px=Math.round(player.x+dx-x-fdBeachWindShift(t,py,time));
  if(px>=0&&px<w&&py>=0&&py<h&&fdBeachPalmAlpha[(sy+py)*355+px]>96)return .35;
 }return 1;
}
function fdBeachDrawPalm(t){
 const [x,y,w,h]=t.patch;
 const time=fdBeachWindTime(),sprite=fdBeachWindSprite(t,time);
 ctx.save();ctx.globalAlpha=fdBeachPalmOpacity(t,p,time);
 if(sprite)ctx.drawImage(sprite,x-FD_BEACH_WIND_PAD,y);else ctx.drawImage(fdBeachPalmAtlas,0,t.spriteY,w,h,x,y,w,h);
 ctx.restore();
}
// Sand footstep dust: distance-driven, bounded, purely visual. No extra animation loop.
let fdBeachDustTracks=new WeakMap();
const fdBeachDust=[];
function fdBeachClearDust(){fdBeachDust.length=0;fdBeachDustTracks=new WeakMap();}
function fdBeachDustStep(actor,x,y,foot,now,eco,visible){
 if(!actor||!Number.isFinite(x)||!Number.isFinite(y))return;
 if(!visible(x,y,70)){fdBeachDustTracks.delete(actor);return;}
 let s=fdBeachDustTracks.get(actor);
 if(!s){fdBeachDustTracks.set(actor,{x,y,last:now,travel:0,side:1});return;}
 const dx=x-s.x,dy=y-s.y,d=Math.hypot(dx,dy),dt=now-s.last;
 s.x=x;s.y=y;s.last=now;
 // Teleports, returning to view, or tab pauses never create a trail.
 if(dt>250||d>44){s.travel=0;return;}
 if(d<.05)return;
 s.travel+=d;
 const stride=eco?16:12;
 if(s.travel<stride)return;
 s.travel%=stride;s.side=-s.side;
 const ux=dx/d,uy=dy/d,fx=x-ux*7+uy*s.side*3,fy=y+foot-uy*5-ux*s.side*2;
 // Do not create dust at or beyond the waterline.
 if(fy>=fdBeachShoreY(fx)-2)return;
 const cap=eco?42:76,count=eco?1:2;
 for(let j=0;j<count;j++){
  if(fdBeachDust.length>=cap)fdBeachDust.shift();
  const side=j===0?-1:1;
  fdBeachDust.push({x:fx+side*uy*3,y:fy-side*ux*2,vx:-ux*10+uy*side*6,vy:-uy*6-3,start:now,life:eco?300:360,r:2.2+j*.6});
 }
}
function fdBeachDrawDust(now,g,visible,eco){
 g.save();
 for(let i=fdBeachDust.length-1;i>=0;i--){
  const a=fdBeachDust[i],age=now-a.start;
  if(age>=a.life||age<0){fdBeachDust.splice(i,1);continue;}
  if(!visible(a.x,a.y,55))continue;
  const t=age/a.life,r=a.r*(1+t*.9),x=a.x+a.vx*age/1000,y=a.y+a.vy*age/1000;
  g.globalAlpha=.48*(1-t);g.fillStyle='#c6a16b';g.beginPath();g.ellipse(x,y,r,r*.58,0,0,Math.PI*2);g.fill();
  if(!eco){g.globalAlpha=.35*(1-t);g.fillStyle='#f6e1b6';g.beginPath();g.ellipse(x-.7,y-1,r*.72,r*.45,0,0,Math.PI*2);g.fill();}
 }
 g.restore();
}
function fdBeachDrawEntities(){
 const now=performance.now(),eco=typeof perfConfig==='function'&&perfConfig().fps===30;
 fdBeachDustStep(p,p.x,p.y,FD_BEACH_FOOT,now,eco,perfVisibleInCamera);
 for(const mob of enemies)if(mob.hp>0)fdBeachDustStep(mob,mob.x,mob.y,17,now,eco,perfVisibleInCamera);
 // The mounted player uses the player track; do not double-emit.
 fdActivePets().forEach(c=>{const q=fdCompanionPosition(c);fdBeachDustStep(c,q.x,q.y,16,now,eco,perfVisibleInCamera)});
 const dustMount=fdActiveMount();if(dustMount&&!p.riding){const q=fdCompanionPosition(dustMount);fdBeachDustStep(dustMount,q.x,q.y,16,now,eco,perfVisibleInCamera);}
 fdBeachDrawDust(now,ctx,perfVisibleInCamera,eco);
 if(typeof v09DrawGroundLoot==='function')v09DrawGroundLoot();
 const layers=[];
 window.fdWaveTurtleDeathLayers?.(layers,p,ctx,perfVisibleInCamera);window.fdMagicCrabDeathLayers?.(layers,p,ctx,perfVisibleInCamera);window.fdFireCrabDeathLayers?.(layers,p,ctx,perfVisibleInCamera);window.fdCrabKingDeathLayers?.(layers,p,ctx,perfVisibleInCamera);
 if(fdBeachPalmReady())for(const t of FD_BEACH_PALMS)if(fdBeachPalmVisible(t))layers.push({y:t.foot,draw:()=>fdBeachDrawPalm(t)});
 for(const mob of enemies)if(perfVisibleInCamera(mob.x,mob.y))layers.push({y:mob.y+17,draw:()=>{if(!(typeof window.fd96DrawEnemy==='function'&&window.fd96DrawEnemy(mob)))drawMonster(mob)}});
 fdActivePets().forEach((c,i)=>{const q=fdCompanionPosition(c);layers.push({y:q.y+16,draw:()=>fdPetBody(c,i,false)})});
 const mount=fdActiveMount();if(mount){const q=fdCompanionPosition(mount);layers.push({y:p.riding?p.y+FD_BEACH_FOOT-1:q.y+16,draw:()=>fdPetBody(mount,0,true)})}
 layers.push({y:p.y+FD_BEACH_FOOT,draw:()=>{if(typeof window.fdDrawGuardAura==='function')window.fdDrawGuardAura();drawPlayer()}});
 layers.sort((a,b)=>a.y-b.y);for(const l of layers)l.draw();
}
function fdBeachDrawGround(map){
 if(map!=='bottom'||!fdBeachImage.complete||!fdBeachImage.naturalWidth)return false;
 ctx.drawImage(fdBeachImage,0,0,FD_BEACH_W,FD_BEACH_H);
 if(fdBeachWaveImage.complete&&fdBeachWaveImage.naturalWidth===1996&&fdBeachWaveImage.naturalHeight===448&&perfVisibleInCamera(1149,704,500)){
 const frame=fdBeachWaveFrame(Date.now());ctx.drawImage(fdBeachWaveImage,(frame%4)*499,Math.floor(frame/4)*224,499,224,650,480,998,448);
 }
 if(fdBeachPalmReady())for(const t of FD_BEACH_PALMS){if(!fdBeachPalmVisible(t))continue;const [x,y,w,h,sy]=t.patch;ctx.drawImage(fdBeachPalmAtlas,0,sy,w,h,x,y,w,h)}
 return true;
}
function fdBeachDrawDebug(){
 if(!fdTownDebugCollision||p?.map!=='bottom')return;
 ctx.save();ctx.lineWidth=2;ctx.fillStyle='#ff343447';ctx.strokeStyle='#ff4545d9';
 for(const b of FD_BEACH_POLYS){ctx.beginPath();b.points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fill();ctx.stroke()}
 ctx.beginPath();FD_BEACH_SHORE.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.lineTo(FD_BEACH_W,FD_BEACH_H);ctx.closePath();ctx.fill();ctx.stroke();
 for(const t of FD_BEACH_ROOTS){ctx.fillStyle='#ff9a324c';ctx.strokeStyle='#ff9a32';ctx.beginPath();ctx.ellipse(t.x,t.y,t.rx,t.ry,0,0,Math.PI*2);ctx.fill();ctx.stroke()}
 ctx.strokeStyle='#fff';ctx.beginPath();ctx.arc(p.x,p.y+FD_BEACH_FOOT,FD_BEACH_RADIUS,0,Math.PI*2);ctx.stroke();ctx.restore();
}
