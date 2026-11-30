/* FEED DAYS v2.2.5: painted Wolf Valley, three floor regions and three stair corridors. */
const FD_VALLEY_W=1648,FD_VALLEY_H=928,FD_VALLEY_GRID=12,FD_VALLEY_FOOT=22,FD_VALLEY_RADIUS=6,FD_VALLEY_VERSION=225;
const FD_VALLEY_ENTRY={x:148,y:492},FD_VALLEY_EAST_ENTRY={x:1480,y:553},FD_VALLEY_GATES=[{x:62,y:441},{x:1597,y:513}];
const fdValleyImage=new Image();fdValleyImage.onload=()=>{perfForceRender=true};fdValleyImage.src='./assets/maps/wolf-valley-v225.webp?v=225';
const FD_VALLEY_FLOORS=[
 {z:0,points:[[25,445],[102,456],[177,483],[245,501],[400,505],[615,505],[720,515],[835,540],[956,517],[1095,505],[1340,505],[1490,512],[1623,501],[1623,555],[1550,585],[1515,625],[1578,665],[1590,714],[1500,760],[1380,802],[1280,827],[1220,862],[1160,850],[1105,812],[1050,839],[1000,861],[927,848],[860,822],[790,800],[730,798],[656,835],[590,847],[540,837],[478,800],[403,784],[344,778],[280,769],[217,750],[167,701],[92,680],[67,630],[103,587],[85,548],[25,501]]},
 {z:1,points:[[150,314],[213,309],[280,309],[365,296],[466,297],[654,289],[728,285],[801,277],[870,254],[932,258],[1000,275],[1060,277],[1160,245],[1240,225],[1330,226],[1374,199],[1410,203],[1450,230],[1494,238],[1557,274],[1590,288],[1595,326],[1520,341],[1460,367],[1345,365],[1160,365],[1092,357],[1025,380],[955,393],[860,385],[760,378],[679,372],[613,363],[420,363],[331,365],[260,344],[185,343],[150,334]]},
 {z:2,points:[[105,137],[168,122],[245,128],[330,139],[397,129],[460,129],[545,123],[622,125],[690,131],[752,139],[783,154],[762,173],[681,181],[632,186],[470,197],[380,201],[270,203],[162,196],[105,180]]}
];
// Actual stair treads, excluding side pillars and retaining walls. Each joins two floors.
const FD_VALLEY_STAIRS=[
 {id:'left-lower',low:0,high:1,top:353,bottom:517,points:[[459,353],[576,353],[569,498],[569,517],[450,517],[450,498]]},
 {id:'right-lower',low:0,high:1,top:353,bottom:517,points:[[1194,353],[1299,353],[1292,498],[1292,517],[1181,517],[1181,498]]},
 {id:'upper',low:1,high:2,top:181,bottom:308,points:[[499,181],[596,181],[641,290],[641,308],[522,308],[522,290]]}
];
const FD_VALLEY_ROOTS=[
 {x:47,y:349,rx:15,ry:10},{x:258,y:335,rx:18,ry:10},{x:320,y:331,rx:18,ry:10},{x:865,y:237,rx:18,ry:10},{x:1072,y:272,rx:18,ry:10},{x:1183,y:246,rx:16,ry:10},
 {x:876,y:481,rx:19,ry:12},{x:938,y:501,rx:15,ry:9},{x:1576,y:493,rx:18,ry:10},{x:62,y:657,rx:19,ry:11},{x:1619,y:672,rx:16,ry:10},{x:511,y:653,rx:20,ry:13},
 {x:181,y:145,rx:13,ry:9},{x:290,y:135,rx:14,ry:9},{x:352,y:132,rx:14,ry:9},{x:450,y:126,rx:14,ry:9},{x:507,y:120,rx:14,ry:9},{x:592,y:122,rx:14,ry:9},
 {x:1320,y:213,rx:16,ry:10},{x:1474,y:221,rx:16,ry:10}
];
const FD_VALLEY_SOLIDS=[
 [[406,603],[444,598],[472,618],[475,646],[421,651],[396,635]],[[340,691],[424,674],[443,693],[426,709],[350,719]],
 [[621,681],[658,665],[687,669],[704,689],[697,701],[625,698]],
 [[1161,704],[1200,685],[1230,691],[1240,722],[1218,745],[1150,743]],
 [[1241,738],[1323,741],[1340,761],[1325,775],[1242,762]],
 [[760,514],[800,512],[825,541],[813,553],[762,550]],[[853,514],[885,505],[904,528],[892,548],[860,547]],
 [[186,441],[218,432],[242,448],[246,476],[204,485],[178,475]],
 [[1503,614],[1541,602],[1569,624],[1551,660],[1500,665]],
 [[749,331],[776,321],[800,336],[803,352],[751,358]],
 [[929,215],[963,208],[1006,230],[1018,260],[992,282],[944,278],[916,253]],
 [[1128,243],[1150,229],[1175,246],[1179,258],[1137,263]],
 [[1480,284],[1517,270],[1550,278],[1561,308],[1537,322],[1488,317]],
 [[674,143],[711,137],[738,149],[740,169],[690,177]],
 [[1390,178],[1415,179],[1437,190],[1433,202],[1394,203]]
];
function fdValleyRegion(x,fy){
 for(const s of FD_VALLEY_STAIRS)if(fdForestInside(x,fy,s.points))return s;
 return FD_VALLEY_FLOORS.find(s=>fdForestInside(x,fy,s.points))||null;
}
function fdValleyLevel(a){
 const fy=a.y+FD_VALLEY_FOOT,r=fdValleyRegion(a.x,fy);if(!r)return -1;
 return r.z??(r.low+(r.high-r.low)*Math.max(0,Math.min(1,(r.bottom-fy)/(r.bottom-r.top))));
}
function fdValleyBlocked(x,y,r=FD_VALLEY_RADIUS){
 if(!Number.isFinite(x)||!Number.isFinite(y)||x<25||x>FD_VALLEY_W-25||y<38||y>FD_VALLEY_H-36)return true;
 const fy=y+FD_VALLEY_FOOT;
 // Four foot-radius samples guarantee that the actor stays on the tread or flat ground.
 for(const [dx,dy] of [[0,0],[r,0],[-r,0],[0,r],[0,-r]])if(!fdValleyRegion(x+dx,fy+dy))return true;
 if(FD_VALLEY_ROOTS.some(t=>((x-t.x)/(t.rx+r))**2+((fy-t.y)/(t.ry+r))**2<=1))return true;
 for(const poly of FD_VALLEY_SOLIDS){if(fdForestInside(x,fy,poly))return true;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const [ax,ay]=poly[j],[bx,by]=poly[i],dx=bx-ax,dy=by-ay,k=Math.max(0,Math.min(1,((x-ax)*dx+(fy-ay)*dy)/(dx*dx+dy*dy||1)));if((x-ax-k*dx)**2+(fy-ay-k*dy)**2<r*r)return true}}
 return false;
}
function fdValleyLineClear(a,b){
 const count=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/4));
 for(let i=1;i<=count;i++){const t=i/count;if(fdValleyBlocked(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t))return false}
 return true;
}
function fdValleySlide(actor,dx,dy){
 const count=Math.max(1,Math.ceil(Math.hypot(dx,dy)/4));
 for(let i=0;i<count;i++){
  const nx=Math.max(25,Math.min(FD_VALLEY_W-25,actor.x+dx/count)),ny=Math.max(38,Math.min(FD_VALLEY_H-36,actor.y+dy/count));
  if(fdValleyLineClear(actor,{x:nx,y:ny})){actor.x=nx;actor.y=ny;continue}
  if(fdValleyLineClear(actor,{x:nx,y:actor.y}))actor.x=nx;
  if(fdValleyLineClear(actor,{x:actor.x,y:ny}))actor.y=ny;
 }
 actor.valleyZ=fdValleyLevel(actor);
}
const FD_VALLEY_COLS=Math.floor((FD_VALLEY_W-50)/FD_VALLEY_GRID)+1,FD_VALLEY_ROWS=Math.floor((FD_VALLEY_H-74)/FD_VALLEY_GRID)+1;
let fdValleyNav=null,fdValleyRoute=[],fdValleyRouteTarget=null;
function fdValleyNode(i){return {x:25+(i%FD_VALLEY_COLS)*FD_VALLEY_GRID,y:38+Math.floor(i/FD_VALLEY_COLS)*FD_VALLEY_GRID}}
function fdValleyGrid(){if(!fdValleyNav){fdValleyNav=new Uint8Array(FD_VALLEY_COLS*FD_VALLEY_ROWS);for(let i=0;i<fdValleyNav.length;i++){const q=fdValleyNode(i);fdValleyNav[i]=fdValleyBlocked(q.x,q.y)?0:1}}return fdValleyNav}
function fdValleyNearestNode(q,accept=null){const nav=fdValleyGrid();let best=-1,bestD=Infinity;for(let i=0;i<nav.length;i++){if(!nav[i])continue;const a=fdValleyNode(i),d=(a.x-q.x)**2+(a.y-q.y)**2;if(d<bestD&&(!accept||accept(a))){bestD=d;best=i}}return best}
function fdValleyPath(start,goal){
 if(!fdValleyBlocked(goal.x,goal.y)&&fdValleyLineClear(start,goal))return [goal];
 const nav=fdValleyGrid(),begin=fdValleyNearestNode(start,q=>fdValleyLineClear(start,q)),end=fdValleyNearestNode(goal);
 if(begin<0||end<0)return [];
 const parent=new Int32Array(nav.length).fill(-1),cost=new Float64Array(nav.length).fill(Infinity),closed=new Uint8Array(nav.length),open=[begin];
 const endPos=fdValleyNode(end),heur=i=>{const q=fdValleyNode(i);return Math.hypot(q.x-endPos.x,q.y-endPos.y)/FD_VALLEY_GRID};
 cost[begin]=0;let best=begin,bestH=heur(begin);
 while(open.length){
  let j=0;for(let k=1;k<open.length;k++)if(cost[open[k]]+heur(open[k])<cost[open[j]]+heur(open[j]))j=k;
  const i=open[j];open[j]=open[open.length-1];open.pop();if(closed[i])continue;closed[i]=1;
  const hh=heur(i);if(hh<bestH){best=i;bestH=hh}if(i===end){best=i;break}
  const c=i%FD_VALLEY_COLS,r=Math.floor(i/FD_VALLEY_COLS);
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
   if(!dx&&!dy)continue;const nc=c+dx,nr=r+dy;if(nc<0||nc>=FD_VALLEY_COLS||nr<0||nr>=FD_VALLEY_ROWS)continue;
   const ni=nr*FD_VALLEY_COLS+nc;if(!nav[ni]||closed[ni])continue;
   if(dx&&dy&&(!nav[r*FD_VALLEY_COLS+nc]||!nav[nr*FD_VALLEY_COLS+c]))continue;
   if(!fdValleyLineClear(fdValleyNode(i),fdValleyNode(ni)))continue;
   const g=cost[i]+(dx&&dy?Math.SQRT2:1);if(g<cost[ni]){cost[ni]=g;parent[ni]=i;open.push(ni)}
  }
 }
 const raw=[];for(let i=best;i>=0;i=parent[i])raw.push(fdValleyNode(i));raw.reverse();
 if(best===end&&!fdValleyBlocked(goal.x,goal.y)&&fdValleyLineClear(raw.at(-1),goal))raw.push(goal);
 const route=[];let from=start;
 for(let i=0;i<raw.length;){let j=raw.length-1;while(j>i&&!fdValleyLineClear(from,raw[j]))j--;if(!fdValleyLineClear(from,raw[j]))break;route.push(raw[j]);from=raw[j];i=j+1}return route;
}
function fdValleySetTarget(q){if(p.map!=='right')return q;fdValleyRoute=fdValleyPath(p,q);fdValleyRouteTarget=fdValleyRoute.length?fdValleyRoute.at(-1):null;return fdValleyRouteTarget}
function fdValleyWaypoint(target){if(p.map!=='right'||target!==fdValleyRouteTarget)return target;while(fdValleyRoute.length&&Math.hypot(p.x-fdValleyRoute[0].x,p.y-fdValleyRoute[0].y)<.5)fdValleyRoute.shift();return fdValleyRoute[0]||target}



function fdValleyCombatClear(a,b){return p?.map!=='right'||(Math.abs(fdValleyLevel(a)-fdValleyLevel(b))<=.28&&fdValleyLineClear(a,b))}
function fdValleyEnsurePosition(ch){if(ch.map!=='right')return;if(ch.fdValleyMapVersion!==FD_VALLEY_VERSION||fdValleyBlocked(ch.x,ch.y)){Object.assign(ch,FD_VALLEY_ENTRY);ch.fdValleyMapVersion=FD_VALLEY_VERSION}ch.valleyZ=fdValleyLevel(ch)}
function fdValleySpawnValid(q,player){return !fdValleyBlocked(q.x,q.y)&&Number.isInteger(fdValleyLevel(q))&&FD_VALLEY_GATES.every(g=>Math.hypot(q.x-g.x,q.y-g.y)>130)&&(!player||Math.hypot(q.x-player.x,q.y-player.y)>135)}
function fdValleySpawn(around=null,player=null){
 for(let i=0;i<120;i++){const q=around&&i<50?{x:clamp(around.x+(Math.random()-.5)*430,40,FD_VALLEY_W-40),y:clamp(around.y+(Math.random()-.5)*350,45,FD_VALLEY_H-45)}:{x:45+Math.random()*(FD_VALLEY_W-90),y:50+Math.random()*(FD_VALLEY_H-100)};if(fdValleySpawnValid(q,player))return q}
 const grid=fdValleyGrid();for(let i=0;i<grid.length;i++){if(!grid[i])continue;const q=fdValleyNode(i);if(fdValleySpawnValid(q,player))return q}return {x:760,y:650};
}
function fdValleySafeMob(q,player){return fdValleySpawnValid(q,player)?q:fdValleySpawn(q,player)}
const fdValleyActorRoutes=new WeakMap();
function fdValleyTravel(actor,goal,step){
 if(fdValleyBlocked(actor.x,actor.y))return;
 const d=Math.hypot(goal.x-actor.x,goal.y-actor.y);if(d<.5||step<=0)return;
 let next=goal;
 if(!fdValleyLineClear(actor,goal)){
  let cache=fdValleyActorRoutes.get(actor),now=Date.now();
  if(!cache||now-cache.at>1600||Math.hypot(goal.x-cache.x,goal.y-cache.y)>65){cache={at:now,x:goal.x,y:goal.y,route:fdValleyPath(actor,goal)};fdValleyActorRoutes.set(actor,cache)}
  while(cache.route.length&&Math.hypot(actor.x-cache.route[0].x,actor.y-cache.route[0].y)<1)cache.route.shift();
  next=cache.route[0];if(!next)return;
 }
 const dx=next.x-actor.x,dy=next.y-actor.y,dist=Math.hypot(dx,dy);if(dist>.01)fdValleySlide(actor,dx/dist*Math.min(step,dist),dy/dist*Math.min(step,dist));
}
function fdValleyDrawGround(map){if(map!=='right'||!fdValleyImage.complete||!fdValleyImage.naturalWidth)return false;ctx.drawImage(fdValleyImage,0,0,FD_VALLEY_W,FD_VALLEY_H);fdValleyDrawFlames();return true}
function fdValleyDrawFlames(){
 const fps=typeof perfMode!=='undefined'&&perfMode==='eco'?8:12,t=Math.floor(Date.now()*fps/1000)/fps;
 for(const [i,x,y] of [[0,1320,176],[1,1474,184]]){if(!perfVisibleInCamera(x,y,48))continue;ctx.save();ctx.globalAlpha=.18+.07*Math.sin(t*6+i*2);ctx.fillStyle='#ffbb3d';ctx.beginPath();ctx.ellipse(x,y,13+2*Math.sin(t*4+i),17,0,0,Math.PI*2);ctx.fill();ctx.globalAlpha=.55;ctx.fillStyle='#fff6b0';ctx.beginPath();ctx.moveTo(x-3,y+6);ctx.quadraticCurveTo(x-7,y-1,x+2*Math.sin(t*5+i),y-10-3*Math.sin(t*3+i));ctx.quadraticCurveTo(x+7,y-1,x+3,y+6);ctx.fill();ctx.restore()}
}
function fdValleyDrawPortal(g){ctx.save();ctx.strokeStyle=g.color;ctx.lineWidth=2.5;ctx.beginPath();ctx.ellipse(g.x,g.y+FD_VALLEY_FOOT,25,12,0,0,Math.PI*2);ctx.stroke();ctx.restore();textLabel(g.label,g.x<100?110:g.x-45,g.y-32,'#fff4c5',14)}
function fdValleyDrawDebug(){
 if(!fdTownDebugCollision||p?.map!=='right')return;
 ctx.save();ctx.lineWidth=2;
 const poly=(points,fill,stroke)=>{ctx.fillStyle=fill;ctx.strokeStyle=stroke;ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fill();ctx.stroke()};
 for(const f of FD_VALLEY_FLOORS){poly(f.points,['#2c9cff30','#6ca9ff40','#b689ff45'][f.z],'#76c5ff');const q=f.points[0];textLabel('Z'+f.z,q[0]+70,q[1]+20,'#fff',15)}
 for(const s of FD_VALLEY_STAIRS)poly(s.points,'#46e58566','#54ed98');
 for(const s of FD_VALLEY_SOLIDS)poly(s,'#ff343455','#ff4545');
 for(const t of FD_VALLEY_ROOTS){ctx.fillStyle='#ff9a3255';ctx.strokeStyle='#ff9a32';ctx.beginPath();ctx.ellipse(t.x,t.y,t.rx,t.ry,0,0,Math.PI*2);ctx.fill();ctx.stroke()}
 ctx.strokeStyle='#fff';ctx.beginPath();ctx.arc(p.x,p.y+FD_VALLEY_FOOT,FD_VALLEY_RADIUS,0,Math.PI*2);ctx.stroke();textLabel('Z '+fdValleyLevel(p).toFixed(2),p.x,p.y+48,'#fff',13);ctx.restore();
}
