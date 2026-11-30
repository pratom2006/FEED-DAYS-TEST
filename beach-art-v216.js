/* Magic Beach: independent eight-frame shore sprite, static sand and foot collision. */
const FD_BEACH_W=1648,FD_BEACH_H=928,FD_BEACH_GRID=12,FD_BEACH_FOOT=22,FD_BEACH_RADIUS=7,FD_BEACH_VERSION=216;
const FD_BEACH_ENTRY={x:875,y:193},FD_BEACH_GATE={x:875,y:92};
const fdBeachImage=new Image(),fdBeachWaveImage=new Image();
fdBeachImage.onload=fdBeachWaveImage.onload=()=>{perfForceRender=true};
fdBeachImage.src='./assets/maps/magic-beach-v215.webp?v=216';
fdBeachWaveImage.src='./assets/maps/magic-beach-waves-v215.webp?v=216';
const FD_BEACH_SHORE=[[690,928],[740,908],[800,889],[850,875],[900,842],[960,817],[1010,800],[1070,789],[1130,766],[1190,737],[1250,702],[1310,689],[1370,660],[1430,623],[1490,607],[1550,584],[1600,555],[1648,530]];
const FD_BEACH_POLYS=[
 [[0,0],[814,0],[814,62],[760,89],[680,98],[599,119],[551,154],[493,172],[425,172],[365,147],[305,150],[247,197],[233,256],[193,291],[162,322],[0,337]],
 [[942,0],[1648,0],[1648,197],[1590,207],[1510,207],[1450,180],[1390,155],[1358,107],[1285,99],[1209,106],[1155,93],[1094,73],[1010,71],[942,61]],
 [[0,740],[68,749],[122,760],[174,782],[217,818],[258,839],[306,880],[359,928],[0,928]],
 [[0,0],[25,0],[25,928],[0,928]],[[0,502],[42,497],[63,516],[57,545],[35,565],[0,568]],
 [[955,153],[982,137],[1038,134],[1086,148],[1109,175],[1082,187],[1000,192],[959,183]],
 [[1323,323],[1351,314],[1382,320],[1403,334],[1381,343],[1334,344]],
 [[241,471],[265,460],[301,469],[330,483],[308,498],[250,496]],
 [[647,202],[666,198],[683,207],[674,221],[645,220]],[[1540,452],[1580,445],[1616,450],[1624,471],[1589,484],[1544,478]]
].map(points=>({points,minX:Math.min(...points.map(q=>q[0])),maxX:Math.max(...points.map(q=>q[0])),minY:Math.min(...points.map(q=>q[1])),maxY:Math.max(...points.map(q=>q[1]))}));
const FD_BEACH_ROOTS=[{x:147,y:290,rx:24,ry:13},{x:482,y:151,rx:23,ry:12},{x:1513,y:180,rx:21,ry:12},{x:1567,y:187,rx:19,ry:11},{x:43,y:818,rx:25,ry:15}];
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
function fdBeachDrawGround(map){
 if(map!=='bottom'||!fdBeachImage.complete||!fdBeachImage.naturalWidth)return false;
 ctx.drawImage(fdBeachImage,0,0,FD_BEACH_W,FD_BEACH_H);
 if(fdBeachWaveImage.complete&&fdBeachWaveImage.naturalWidth===1996&&fdBeachWaveImage.naturalHeight===448&&perfVisibleInCamera(1149,704,500)){
 const frame=fdBeachWaveFrame(Date.now());ctx.drawImage(fdBeachWaveImage,(frame%4)*499,Math.floor(frame/4)*224,499,224,650,480,998,448);
 }return true;
}
function fdBeachDrawDebug(){
 if(!fdTownDebugCollision||p?.map!=='bottom')return;
 ctx.save();ctx.lineWidth=2;ctx.fillStyle='#ff343447';ctx.strokeStyle='#ff4545d9';
 for(const b of FD_BEACH_POLYS){ctx.beginPath();b.points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fill();ctx.stroke()}
 ctx.beginPath();FD_BEACH_SHORE.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.lineTo(FD_BEACH_W,FD_BEACH_H);ctx.closePath();ctx.fill();ctx.stroke();
 for(const t of FD_BEACH_ROOTS){ctx.fillStyle='#ff9a324c';ctx.strokeStyle='#ff9a32';ctx.beginPath();ctx.ellipse(t.x,t.y,t.rx,t.ry,0,0,Math.PI*2);ctx.fill();ctx.stroke()}
 ctx.strokeStyle='#fff';ctx.beginPath();ctx.arc(p.x,p.y+FD_BEACH_FOOT,FD_BEACH_RADIUS,0,Math.PI*2);ctx.stroke();ctx.restore();
}
