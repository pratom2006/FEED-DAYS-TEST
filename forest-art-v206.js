/* FEED DAYS v2.0.6: painted slime forest. All geometry is in the 1648x928 image coordinate space. */
const FD_FOREST_W=1648,FD_FOREST_H=928,FD_FOREST_GRID=12,FD_FOREST_VERSION=206,FD_FOREST_FOOT=22,FD_FOREST_RADIUS=7;
const FD_FOREST_ENTRY={x:1360,y:443};
const fdForestImage=new Image();
fdForestImage.onload=()=>{perfForceRender=true};
fdForestImage.src='./assets/maps/slime-forest-v206.webp?v=206';
const fRect=(x1,y1,x2,y2)=>[[x1,y1],[x2,y1],[x2,y2],[x1,y2]];
// Solid terrain: cliff edges, stream (split into sections at the two bridges),
// crystal beds, pools, rock outcrops and fences. Flowers and tall grass are walkable.
const FD_FOREST_POLYS=[
 [[0,0],[302,0],[302,130],[270,174],[251,203],[246,264],[217,298],[181,297],[169,310],[88,319],[0,334]],
 [[0,334],[71,334],[99,385],[137,406],[158,456],[161,511],[136,555],[104,590],[99,658],[160,686],[175,726],[179,792],[219,835],[256,888],[0,928]],
 [[299,0],[490,0],[490,75],[460,123],[432,166],[480,179],[528,197],[555,216],[579,239],[590,258],[560,269],[535,283],[504,266],[485,240],[442,224],[398,201],[358,179],[327,159],[303,120]],
 [[580,343],[603,329],[641,331],[652,346],[655,366],[688,384],[711,404],[737,413],[760,421],[801,441],[842,451],[889,458],[911,488],[929,539],[949,551],[908,567],[882,557],[866,520],[852,497],[813,478],[774,463],[739,452],[700,435],[655,409],[620,391],[599,373]],
 [[945,640],[964,619],[994,604],[1025,606],[1051,627],[1084,645],[1105,668],[1115,691],[1153,710],[1181,730],[1203,758],[1222,791],[1273,802],[1296,845],[1292,882],[1247,928],[1092,928],[1058,893],[1055,843],[1081,795],[1094,756],[1065,730],[1040,711],[1015,680],[985,669]],
 [[474,0],[603,0],[603,56],[582,97],[583,151],[545,164],[505,152],[494,127]],
 [[770,0],[912,0],[911,65],[865,92],[806,100],[782,79]],
 [[1182,0],[1290,0],[1290,96],[1268,127],[1200,120],[1182,80]],
 [[1400,0],[1648,0],[1648,352],[1600,365],[1540,322],[1490,302],[1449,251],[1436,209],[1398,169],[1390,112]],
 [[1648,532],[1585,538],[1526,554],[1480,602],[1452,652],[1449,725],[1480,762],[1460,810],[1400,854],[1320,885],[1310,928],[1648,928]],
 [[0,928],[0,874],[180,850],[246,826],[285,840],[312,870],[329,928]],
 [[319,928],[319,875],[365,846],[439,852],[486,877],[518,843],[556,842],[595,881],[634,928]],
 [[717,928],[750,893],[816,873],[859,866],[913,900],[949,928]],
 // Slime pools and rock rim
 [[1100,182],[1145,159],[1185,140],[1236,122],[1282,144],[1305,160],[1328,186],[1333,224],[1304,249],[1279,252],[1247,246],[1197,250],[1161,235],[1115,220]],
 [[278,733],[308,704],[350,696],[375,670],[425,670],[450,705],[487,718],[506,750],[508,781],[481,810],[445,826],[359,820],[315,806],[280,794]],
 // Rock beds and crystals
 [[358,243],[387,232],[424,239],[430,277],[407,292],[367,285]],
 [[560,358],[593,350],[616,370],[615,396],[578,408],[551,386]],
 [[559,439],[602,419],[641,427],[661,453],[659,483],[627,499],[578,492],[546,473]],
 [[676,454],[704,436],[730,455],[745,480],[728,510],[687,512],[664,490]],
 [[796,472],[824,451],[855,470],[872,502],[856,535],[808,540],[784,516]],
 [[1250,602],[1294,566],[1341,581],[1367,564],[1408,571],[1430,601],[1410,642],[1353,660],[1290,674],[1254,655]],
 [[1370,270],[1407,239],[1447,247],[1471,291],[1450,327],[1406,331],[1372,309]],
 [[94,605],[130,575],[174,575],[204,620],[194,659],[147,674],[101,650]],
 [[512,745],[542,735],[565,755],[562,780],[524,790]],
 [[1377,520],[1410,508],[1442,517],[1447,542],[1400,549]],
 // Fences: narrow footprints, not the air above.
 fRect(389,191,492,219),fRect(419,241,500,263),fRect(274,310,315,344),
 fRect(824,101,937,123),[[1070,315],[1141,291],[1148,315],[1075,340]],
 [[1280,330],[1322,330],[1367,348],[1401,380],[1453,390],[1453,412],[1385,402],[1351,372],[1317,350],[1280,350]],
 fRect(1580,390,1648,423),fRect(1390,498,1450,528),fRect(1567,498,1648,528),
 [[1135,645],[1241,618],[1248,640],[1137,671]],[[1023,555],[1062,566],[1063,598],[1049,600],[1020,578]],
 [[832,637],[876,657],[886,681],[864,692],[831,666]],fRect(700,784,765,804)
].map(points=>({points,minX:Math.min(...points.map(q=>q[0])),maxX:Math.max(...points.map(q=>q[0])),minY:Math.min(...points.map(q=>q[1])),maxY:Math.max(...points.map(q=>q[1]))}));
const FD_FOREST_ROOTS=[
 {id:'north-tree',x:677,y:172,rx:30,ry:15},{id:'west-tree',x:312,y:273,rx:20,ry:11},
 {id:'center-tree',x:777,y:495,rx:29,ry:15},{id:'middle-south-tree',x:479,y:619,rx:26,ry:13},
 {id:'south-tree',x:980,y:819,rx:25,ry:13},{id:'northeast-tree',x:1347,y:179,rx:28,ry:13},
 {id:'north-stump',x:1155,y:107,rx:29,ry:17},{id:'center-stump',x:1271,y:466,rx:25,ry:15},
 {id:'south-stump',x:1280,y:742,rx:27,ry:15},{id:'small-stump',x:735,y:531,rx:16,ry:10},
 {id:'gate-west',x:1473,y:440,rx:18,ry:10},{id:'gate-east',x:1561,y:440,rx:18,ry:10}
];
// The bridge decks are explicitly walkable across the stream.
const FD_FOREST_BRIDGES=[
 [[545,287],[569,270],[607,267],[645,280],[669,300],[650,314],[615,318],[584,340],[558,321]],
 [[887,584],[909,563],[940,556],[978,564],[1007,583],[1016,604],[987,609],[958,620],[937,640],[907,623]]
];
function fdForestInside(x,y,poly){
 let inside=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){
 const [ax,ay]=poly[j],[bx,by]=poly[i];if((ay>y)!==(by>y)&&x<(bx-ax)*(y-ay)/(by-ay)+ax)inside=!inside;
 }return inside;
}
function fdForestBlocked(x,y,r=FD_FOREST_RADIUS){
 if(!Number.isFinite(x)||!Number.isFinite(y)||x<25||x>FD_FOREST_W-25||y<38||y>FD_FOREST_H-36)return true;
 const fy=y+FD_FOREST_FOOT;if(fy>FD_FOREST_H-12)return true;
 if(FD_FOREST_ROOTS.some(t=>((x-t.x)/(t.rx+r))**2+((fy-t.y)/(t.ry+r))**2<=1))return true;
 if(FD_FOREST_BRIDGES.some(b=>fdForestInside(x,fy,b)))return false;
 for(const b of FD_FOREST_POLYS){
  if(x<b.minX-r||x>b.maxX+r||fy<b.minY-r||fy>b.maxY+r)continue;
  if(fdForestInside(x,fy,b.points))return true;
  for(let i=0,j=b.points.length-1;i<b.points.length;j=i++){
   const [ax,ay]=b.points[j],[bx,by]=b.points[i],dx=bx-ax,dy=by-ay;
   const k=Math.max(0,Math.min(1,((x-ax)*dx+(fy-ay)*dy)/(dx*dx+dy*dy||1)));
   if((x-ax-k*dx)**2+(fy-ay-k*dy)**2<r*r)return true;
  }
 }return false;
}
function fdForestLineClear(a,b){
 const count=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/7));
 for(let i=1;i<=count;i++){const t=i/count;if(fdForestBlocked(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t))return false}
 return true;
}
function fdForestSlide(actor,dx,dy){
 const count=Math.max(1,Math.ceil(Math.hypot(dx,dy)/7));
 for(let i=0;i<count;i++){
  const nx=Math.max(25,Math.min(FD_FOREST_W-25,actor.x+dx/count)),ny=Math.max(38,Math.min(FD_FOREST_H-36,actor.y+dy/count));
  if(!fdForestBlocked(nx,ny)){actor.x=nx;actor.y=ny;continue}
  if(!fdForestBlocked(nx,actor.y))actor.x=nx;
  if(!fdForestBlocked(actor.x,ny))actor.y=ny;
 }
}
const FD_FOREST_COLS=Math.floor((FD_FOREST_W-50)/FD_FOREST_GRID)+1,FD_FOREST_ROWS=Math.floor((FD_FOREST_H-74)/FD_FOREST_GRID)+1;
let fdForestNav=null,fdForestRoute=[],fdForestRouteTarget=null;
function fdForestNode(i){return {x:25+(i%FD_FOREST_COLS)*FD_FOREST_GRID,y:38+Math.floor(i/FD_FOREST_COLS)*FD_FOREST_GRID}}
function fdForestGrid(){if(!fdForestNav){fdForestNav=new Uint8Array(FD_FOREST_COLS*FD_FOREST_ROWS);for(let i=0;i<fdForestNav.length;i++){const q=fdForestNode(i);fdForestNav[i]=fdForestBlocked(q.x,q.y)?0:1}}return fdForestNav}
function fdForestNearestNode(q,accept=null){const nav=fdForestGrid();let best=-1,bestD=Infinity;for(let i=0;i<nav.length;i++){if(!nav[i])continue;const a=fdForestNode(i),d=(a.x-q.x)**2+(a.y-q.y)**2;if(d<bestD&&(!accept||accept(a))){bestD=d;best=i}}return best}
function fdForestPath(start,goal){
 if(!fdForestBlocked(goal.x,goal.y)&&fdForestLineClear(start,goal))return [goal];
 const nav=fdForestGrid(),begin=fdForestNearestNode(start,q=>fdForestLineClear(start,q)),end=fdForestNearestNode(goal);
 if(begin<0||end<0)return [];
 const parent=new Int32Array(nav.length).fill(-1),cost=new Float64Array(nav.length).fill(Infinity),closed=new Uint8Array(nav.length),open=[begin];
 const endPos=fdForestNode(end),heur=i=>{const q=fdForestNode(i);return Math.hypot(q.x-endPos.x,q.y-endPos.y)/FD_FOREST_GRID};
 cost[begin]=0;let best=begin,bestH=heur(begin);
 while(open.length){
  let j=0;for(let k=1;k<open.length;k++)if(cost[open[k]]+heur(open[k])<cost[open[j]]+heur(open[j]))j=k;
  const i=open[j];open[j]=open[open.length-1];open.pop();if(closed[i])continue;closed[i]=1;
  const hh=heur(i);if(hh<bestH){best=i;bestH=hh}if(i===end){best=i;break}
  const c=i%FD_FOREST_COLS,r=Math.floor(i/FD_FOREST_COLS);
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
   if(!dx&&!dy)continue;const nc=c+dx,nr=r+dy;if(nc<0||nc>=FD_FOREST_COLS||nr<0||nr>=FD_FOREST_ROWS)continue;
   const ni=nr*FD_FOREST_COLS+nc;if(!nav[ni]||closed[ni])continue;
   if(dx&&dy&&(!nav[r*FD_FOREST_COLS+nc]||!nav[nr*FD_FOREST_COLS+c]))continue;
   if(!fdForestLineClear(fdForestNode(i),fdForestNode(ni)))continue;
   const g=cost[i]+(dx&&dy?Math.SQRT2:1);if(g<cost[ni]){cost[ni]=g;parent[ni]=i;open.push(ni)}
  }
 }
 const raw=[];for(let i=best;i>=0;i=parent[i])raw.push(fdForestNode(i));raw.reverse();
 if(best===end&&!fdForestBlocked(goal.x,goal.y)&&fdForestLineClear(raw.at(-1),goal))raw.push(goal);
 const route=[];let from=start;
 for(let i=0;i<raw.length;){let j=raw.length-1;while(j>i&&!fdForestLineClear(from,raw[j]))j--;if(!fdForestLineClear(from,raw[j]))break;route.push(raw[j]);from=raw[j];i=j+1}return route;
}
function fdForestSetTarget(q){if(p.map!=='left')return q;fdForestRoute=fdForestPath(p,q);fdForestRouteTarget=fdForestRoute.length?fdForestRoute.at(-1):null;return fdForestRouteTarget}
function fdForestWaypoint(target){if(p.map!=='left'||target!==fdForestRouteTarget)return target;while(fdForestRoute.length&&Math.hypot(p.x-fdForestRoute[0].x,p.y-fdForestRoute[0].y)<.5)fdForestRoute.shift();return fdForestRoute[0]||target}

function fdForestEnsurePosition(ch){
 if(ch.map==='left'&&(ch.fdForestMapVersion!==FD_FOREST_VERSION||fdForestBlocked(ch.x,ch.y))){Object.assign(ch,FD_FOREST_ENTRY);ch.fdForestMapVersion=FD_FOREST_VERSION}
}

// v2.0.7: six independently sorted forest tree silhouettes.
const FD_FOREST_TREES=[{"id":"north-tree","points":[[589,0],[765,0],[785,23],[796,52],[785,72],[771,88],[755,99],[730,111],[703,117],[704,139],[713,159],[730,173],[716,182],[701,179],[686,184],[674,179],[660,184],[645,182],[635,175],[649,162],[657,143],[657,119],[632,113],[614,104],[601,91],[588,74],[580,52],[583,24]],"patch":[578,0,221,189,0],"foot":172},{"id":"west-tree","points":[[288,159],[305,153],[327,156],[347,166],[357,177],[371,188],[378,208],[370,226],[356,236],[338,240],[334,256],[343,271],[334,281],[322,277],[311,284],[302,279],[290,284],[281,276],[294,264],[300,249],[299,239],[281,236],[267,227],[256,211],[251,196],[261,182],[277,174]],"patch":[249,151,132,136,189],"foot":273},{"id":"center-tree","points":[[741,353],[759,350],[773,352],[786,360],[805,353],[824,363],[838,374],[852,384],[868,397],[874,414],[866,432],[856,443],[837,449],[812,448],[800,454],[798,471],[790,487],[780,496],[772,508],[763,507],[751,499],[738,504],[724,498],[727,488],[743,479],[752,464],[752,450],[734,446],[719,436],[708,421],[710,402],[718,387],[730,379]],"patch":[706,348,171,163,325],"foot":495},{"id":"middle-south-tree","points":[[459,504],[473,499],[492,503],[509,511],[522,523],[533,541],[540,557],[536,572],[526,582],[508,588],[500,590],[499,604],[506,616],[518,624],[507,630],[493,626],[482,633],[472,626],[459,631],[445,623],[456,613],[464,598],[463,588],[445,585],[430,578],[420,566],[417,549],[424,532],[438,520]],"patch":[415,497,128,139,488],"foot":619},{"id":"south-tree","points":[[955,693],[971,688],[988,690],[1002,699],[1019,707],[1033,722],[1042,737],[1050,752],[1042,768],[1033,779],[1018,783],[1000,785],[999,799],[1007,814],[1018,823],[1006,831],[993,827],[980,833],[967,827],[953,831],[939,824],[950,814],[957,803],[958,785],[942,783],[927,775],[916,763],[910,748],[916,729],[929,715],[940,705]],"patch":[908,686,145,150,627],"foot":819},{"id":"northeast-tree","points":[[1257,0],[1414,0],[1429,22],[1437,48],[1426,73],[1414,89],[1395,101],[1375,110],[1369,125],[1372,145],[1382,160],[1391,173],[1381,183],[1369,178],[1355,185],[1344,178],[1330,185],[1317,180],[1310,171],[1325,157],[1330,137],[1330,112],[1312,107],[1293,98],[1278,88],[1262,73],[1252,55],[1248,32]],"patch":[1246,0,194,190,777],"foot":179}];
const fdForestTreeGround=new Image();
fdForestTreeGround.onload=()=>{perfForceRender=true};
fdForestTreeGround.src='./assets/maps/slime-tree-ground-v207.webp?v=207';
function fdForestLayersReady(){
 return !!(fdForestImage.complete&&fdForestImage.naturalWidth&&fdForestTreeGround.complete&&fdForestTreeGround.naturalWidth>=221&&fdForestTreeGround.naturalHeight>=967);
}
function fdForestTreeVisible(t){
 const [x,y,w,h]=t.patch;
 return perfVisibleInCamera(x+w/2,y+h/2,Math.max(w,h));
}
function fdForestTreeClip(t){
 ctx.beginPath();t.points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.clip();
}
function fdForestDrawGround(map){
 if(map!=='left'||!fdForestImage.complete||!fdForestImage.naturalWidth)return false;
 ctx.drawImage(fdForestImage,0,0,FD_FOREST_W,FD_FOREST_H);
 if(typeof fdForestEnvironmentDraw==='function')fdForestEnvironmentDraw();
 if(fdForestLayersReady())for(const t of FD_FOREST_TREES){
  if(!fdForestTreeVisible(t))continue;
  const [x,y,w,h,sy]=t.patch;
  ctx.save();fdForestTreeClip(t);ctx.drawImage(fdForestTreeGround,0,sy,w,h,x,y,w,h);ctx.restore();
 }
 return true;
}
function fdForestTreeOpacity(t,player){
 const [x,y,w,h]=t.patch,foot=player.y+FD_FOREST_FOOT;
 if(foot>=t.foot||player.x+22<x||player.x-22>x+w||player.y+30<y||player.y-45>y+h)return 1;
 for(const dx of [-18,0,18])for(const dy of [-40,-20,0,20]){
  if(fdForestInside(player.x+dx,player.y+dy,t.points))return .35;
 }
 if(t.points.some(([px,py])=>Math.abs(px-player.x)<=18&&py>=player.y-40&&py<=player.y+20))return .35;
 return 1;
}
function fdForestDrawTree(t){
 const [x,y,w,h]=t.patch;
 const sx=fdForestImage.naturalWidth/FD_FOREST_W,sy=fdForestImage.naturalHeight/FD_FOREST_H;
 ctx.save();fdForestTreeClip(t);ctx.globalAlpha=fdForestTreeOpacity(t,p);
 ctx.drawImage(fdForestImage,x*sx,y*sy,w*sx,h*sy,x,y,w,h);ctx.restore();
}
function fdForestDrawEntities(){
 if(typeof v09DrawGroundLoot==='function')v09DrawGroundLoot();
 const layers=[];
 window.fdSlimeDeathLayers?.(layers,p,ctx,perfVisibleInCamera);
 if(fdForestLayersReady())for(const t of FD_FOREST_TREES){
  if(fdForestTreeVisible(t))layers.push({y:t.foot,draw:()=>fdForestDrawTree(t)});
 }
 for(const mob of enemies)if(perfVisibleInCamera(mob.x,mob.y)){
  layers.push({y:mob.y+17,draw:()=>{if(!(typeof window.fd96DrawEnemy==='function'&&window.fd96DrawEnemy(mob)))drawMonster(mob)}});
 }
 fdActivePets().forEach((c,i)=>{const q=fdCompanionPosition(c);layers.push({y:q.y+16,draw:()=>fdPetBody(c,i,false)})});
 const mount=fdActiveMount();if(mount){const q=fdCompanionPosition(mount);layers.push({y:p.riding?p.y+FD_FOREST_FOOT-1:q.y+16,draw:()=>fdPetBody(mount,0,true)})}
 layers.push({y:p.y+FD_FOREST_FOOT,draw:()=>{if(typeof window.fdDrawGuardAura==='function')window.fdDrawGuardAura();drawPlayer()}});
 layers.sort((a,b)=>a.y-b.y);for(const l of layers)l.draw();
}

function fdForestSpawnValid(q,player){return !fdForestBlocked(q.x,q.y)&&Math.hypot(q.x-1595,q.y-445)>150&&(!player||Math.hypot(q.x-player.x,q.y-player.y)>135)}
function fdForestSpawn(around=null,player=null){
 for(let i=0;i<80;i++){const q=around&&i<40?{x:clamp(around.x+(Math.random()-.5)*430,40,FD_FOREST_W-40),y:clamp(around.y+(Math.random()-.5)*350,45,FD_FOREST_H-45)}:{x:45+Math.random()*(FD_FOREST_W-90),y:50+Math.random()*(FD_FOREST_H-100)};if(fdForestSpawnValid(q,player))return q}
 const nav=fdForestGrid();for(let i=0;i<nav.length;i++){if(!nav[i])continue;const q=fdForestNode(i);if(fdForestSpawnValid(q,player))return q}
 return {x:650,y:680};
}
function fdForestSafeMob(q,player){return fdForestSpawnValid(q,player)?q:fdForestSpawn(q,player)}
function fdForestDrawDebug(){
 if(!fdTownDebugCollision||p?.map!=='left')return;
 ctx.save();ctx.lineWidth=2;
 for(const b of FD_FOREST_POLYS){ctx.fillStyle='#ff343447';ctx.strokeStyle='#ff4545d9';ctx.beginPath();b.points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fill();ctx.stroke()}
 for(const b of FD_FOREST_BRIDGES){ctx.fillStyle='#54d98c55';ctx.strokeStyle='#54d98c';ctx.beginPath();b.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fill();ctx.stroke()}
 for(const t of FD_FOREST_ROOTS){ctx.fillStyle='#ff9a324c';ctx.strokeStyle='#ff9a32';ctx.beginPath();ctx.ellipse(t.x,t.y,t.rx,t.ry,0,0,Math.PI*2);ctx.fill();ctx.stroke()}
 ctx.strokeStyle='#fff';ctx.beginPath();ctx.arc(p.x,p.y+FD_FOREST_FOOT,FD_FOREST_RADIUS,0,Math.PI*2);ctx.stroke();ctx.restore();
}
function fdWorldSetTarget(q){return p.map==='left'?fdForestSetTarget(q):p.map==='bottom'?fdBeachSetTarget(q):p.map==='right'?fdValleySetTarget(q):p.map==='meadow'?fdMeadowSetTarget(q):p.map==='ruins'?fdRuinsSetTarget(q):fdTownSetTarget(q)}
function fdWorldWaypoint(q){return p.map==='left'?fdForestWaypoint(q):p.map==='bottom'?fdBeachWaypoint(q):p.map==='right'?fdValleyWaypoint(q):p.map==='meadow'?fdMeadowWaypoint(q):p.map==='ruins'?fdRuinsWaypoint(q):fdTownWaypoint(q)}
