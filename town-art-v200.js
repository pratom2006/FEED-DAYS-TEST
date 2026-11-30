/* FEED DAYS v2.0.0: painted town with hand-aligned collision and navigation. */
const FD_TOWN_W=1648,FD_TOWN_H=928,FD_TOWN_RADIUS=11,FD_TOWN_GRID=12;
const FD_TOWN_FOOT_OFFSET=30,FD_TOWN_FOOT_RADIUS=6;
const FD_TOWN_ROOTS=[{id:'market-tree',x:1121,y:202,rx:20,ry:10},{id:'bridge-tree',x:310,y:601,rx:21,ry:10},{id:'southwest-tree',x:463,y:800,rx:22,ry:11},{id:'wolf-path-tree',x:1018,y:808,rx:23,ry:11},{id:'east-tree',x:1596,y:369,rx:16,ry:9}];
// Standing lamps: physical bases only, no upper-body collision.
const FD_TOWN_LAMP_BASES=[{id:'west-lamp',x:630,y:334,rx:17,ry:9},{id:'east-lamp',x:873,y:334,rx:17,ry:9}];
const FD_TOWN_DEFAULT={x:753,y:616},FD_TOWN_VERSION=200;
const fdTownImage=new Image();
fdTownImage.onload=()=>{perfForceRender=true};
fdTownImage.src='./assets/maps/town-v200.webp?v=200';
const R=(x1,y1,x2,y2)=>[[x1,y1],[x2,y1],[x2,y2],[x1,y2]];
const FD_TOWN_POLYS=[
 [[0,0],[677,0],[677,118],[635,123],[563,100],[493,87],[405,52],[225,64],[182,125],[0,177]],
 [[820,0],[1438,0],[1464,63],[1415,94],[1320,77],[1270,105],[1190,111],[1135,102],[1065,103],[1015,109],[965,102],[820,119]],
 [[1564,0],[1648,0],[1648,181],[1607,148],[1582,87]],
 [[221,91],[318,77],[373,45],[460,79],[535,167],[550,251],[503,295],[416,299],[390,321],[263,302],[200,264],[194,195]],
 R(121,225,187,335),R(544,117,604,246),R(814,162,940,204),
 [[927,172],[998,168],[1085,200],[1111,254],[1093,322],[1030,334],[922,315],[909,263]],
 R(1100,247,1213,292),
 [[0,184],[47,200],[88,227],[122,260],[143,306],[101,349],[96,378],[0,416]],
 [[0,475],[73,455],[91,474],[123,480],[138,496],[206,474],[218,506],[206,538],[232,586],[269,628],[299,673],[307,708],[327,748],[357,780],[386,818],[389,857],[340,912],[0,928]],
 [[645,372],[680,356],[699,365],[716,339],[749,326],[789,349],[805,375],[837,364],[860,401],[859,468],[829,502],[780,505],[752,518],[705,504],[665,509],[640,478],[660,443]],
 R(409,482,492,593),R(364,578,433,620),
 R(880,574,964,630),R(839,630,879,653),
 R(617,690,701,835),R(802,690,880,835),R(400,818,694,871),R(810,818,1220,870),R(1367,818,1482,872),
 [[1059,475],[1103,464],[1120,505],[1119,552],[1140,578],[1175,585],[1210,615],[1211,667],[1182,690],[1115,671],[1070,635],[1040,597],[1047,549]],
 [[1131,418],[1175,391],[1245,374],[1295,367],[1307,393],[1298,469],[1264,489],[1225,471],[1197,513],[1168,522],[1137,503]],
 [[1288,440],[1316,393],[1350,367],[1394,347],[1432,369],[1473,394],[1492,448],[1482,515],[1448,551],[1310,551],[1281,517]],
 [[1492,399],[1542,407],[1600,447],[1630,481],[1648,535],[1648,680],[1607,709],[1512,736],[1465,715],[1459,671],[1508,645],[1523,598],[1537,556],[1502,535]],
 R(1221,671,1270,723),R(1445,675,1490,727),R(1295,107,1389,178),R(1502,186,1570,240),
 [[1510,265],[1557,243],[1598,274],[1567,292],[1543,305],[1525,321]],
 [[1477,790],[1545,765],[1606,752],[1648,770],[1648,928],[1484,928],[1456,885]],
 R(1409,875,1475,928),R(0,908,390,928)
].map(points=>({points,minX:Math.min(...points.map(p=>p[0])),maxX:Math.max(...points.map(p=>p[0])),minY:Math.min(...points.map(p=>p[1])),maxY:Math.max(...points.map(p=>p[1]))}));
function fdTownFootprintBlocked(list,x,y,r=FD_TOWN_FOOT_RADIUS){const footY=y+FD_TOWN_FOOT_OFFSET;return list.some(t=>((x-t.x)/(t.rx+r))**2+((footY-t.y)/(t.ry+r))**2<=1)}
function fdTownRootBlocked(x,y,r=FD_TOWN_FOOT_RADIUS){return fdTownFootprintBlocked(FD_TOWN_ROOTS,x,y,r)}
function fdTownLampBlocked(x,y,r=FD_TOWN_FOOT_RADIUS){return fdTownFootprintBlocked(FD_TOWN_LAMP_BASES,x,y,r)}
function fdTownBlocked(x,y,r=FD_TOWN_RADIUS){
 if(!Number.isFinite(x)||!Number.isFinite(y)||x<25||x>FD_TOWN_W-25||y<38||y>FD_TOWN_H-36)return true;
 for(const b of FD_TOWN_POLYS){
  if(x<b.minX-r||x>b.maxX+r||y<b.minY-r||y>b.maxY+r)continue;
  let inside=false;const poly=b.points;
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
   const [ax,ay]=poly[j],[bx,by]=poly[i],dx=bx-ax,dy=by-ay;
   if((ay>y)!==(by>y)&&x<(bx-ax)*(y-ay)/(by-ay)+ax)inside=!inside;
   const t=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy||1)));
   if((x-ax-t*dx)**2+(y-ay-t*dy)**2<r*r)return true;
  }if(inside)return true;
 }return fdTownRootBlocked(x,y)||fdTownLampBlocked(x,y);
}
function fdTownLineClear(a,b){
 const count=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/7));
 for(let i=1;i<=count;i++){const t=i/count;if(fdTownBlocked(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t))return false}
 return true;
}
function fdTownSlide(actor,dx,dy){
 const count=Math.max(1,Math.ceil(Math.hypot(dx,dy)/7));
 for(let i=0;i<count;i++){
  const nx=Math.max(25,Math.min(FD_TOWN_W-25,actor.x+dx/count)),ny=Math.max(38,Math.min(FD_TOWN_H-36,actor.y+dy/count));
  if(!fdTownBlocked(nx,ny)){actor.x=nx;actor.y=ny;continue}
  if(!fdTownBlocked(nx,actor.y))actor.x=nx;
  if(!fdTownBlocked(actor.x,ny))actor.y=ny;
 }
}
const FD_TOWN_COLS=Math.floor((FD_TOWN_W-50)/FD_TOWN_GRID)+1,FD_TOWN_ROWS=Math.floor((FD_TOWN_H-74)/FD_TOWN_GRID)+1;
let fdTownNav=null,fdTownRoute=[],fdTownRouteTarget=null;
function fdTownNode(i){return {x:25+(i%FD_TOWN_COLS)*FD_TOWN_GRID,y:38+Math.floor(i/FD_TOWN_COLS)*FD_TOWN_GRID}}
function fdTownGrid(){if(!fdTownNav){fdTownNav=new Uint8Array(FD_TOWN_COLS*FD_TOWN_ROWS);for(let i=0;i<fdTownNav.length;i++){const q=fdTownNode(i);fdTownNav[i]=fdTownBlocked(q.x,q.y)?0:1}}return fdTownNav}
function fdTownNearestNode(q,accept=null){const nav=fdTownGrid();let best=-1,bestD=Infinity;for(let i=0;i<nav.length;i++){if(!nav[i])continue;const a=fdTownNode(i),d=(a.x-q.x)**2+(a.y-q.y)**2;if(d<bestD&&(!accept||accept(a))){bestD=d;best=i}}return best}
function fdTownPath(start,goal){
 if(!fdTownBlocked(goal.x,goal.y)&&fdTownLineClear(start,goal))return [goal];
 const nav=fdTownGrid(),begin=fdTownNearestNode(start,q=>fdTownLineClear(start,q)),end=fdTownNearestNode(goal);
 if(begin<0||end<0)return [];
 const parent=new Int32Array(nav.length).fill(-1),cost=new Float64Array(nav.length).fill(Infinity),closed=new Uint8Array(nav.length),open=[begin];
 const endPos=fdTownNode(end),heur=i=>{const q=fdTownNode(i);return Math.hypot(q.x-endPos.x,q.y-endPos.y)/FD_TOWN_GRID};
 cost[begin]=0;let best=begin,bestH=heur(begin);
 while(open.length){
  let j=0;for(let k=1;k<open.length;k++)if(cost[open[k]]+heur(open[k])<cost[open[j]]+heur(open[j]))j=k;
  const i=open[j];open[j]=open[open.length-1];open.pop();if(closed[i])continue;closed[i]=1;
  const hh=heur(i);if(hh<bestH){best=i;bestH=hh}if(i===end){best=i;break}
  const c=i%FD_TOWN_COLS,r=Math.floor(i/FD_TOWN_COLS);
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
   if(!dx&&!dy)continue;const nc=c+dx,nr=r+dy;if(nc<0||nc>=FD_TOWN_COLS||nr<0||nr>=FD_TOWN_ROWS)continue;
   const ni=nr*FD_TOWN_COLS+nc;if(!nav[ni]||closed[ni])continue;
   if(dx&&dy&&(!nav[r*FD_TOWN_COLS+nc]||!nav[nr*FD_TOWN_COLS+c]))continue;
   if(!fdTownLineClear(fdTownNode(i),fdTownNode(ni)))continue;
   const g=cost[i]+(dx&&dy?Math.SQRT2:1);if(g<cost[ni]){cost[ni]=g;parent[ni]=i;open.push(ni)}
  }
 }
 const raw=[];for(let i=best;i>=0;i=parent[i])raw.push(fdTownNode(i));raw.reverse();
 if(best===end&&!fdTownBlocked(goal.x,goal.y)&&fdTownLineClear(raw.at(-1),goal))raw.push(goal);
 const route=[];let from=start;
 for(let i=0;i<raw.length;){let j=raw.length-1;while(j>i&&!fdTownLineClear(from,raw[j]))j--;if(!fdTownLineClear(from,raw[j]))break;route.push(raw[j]);from=raw[j];i=j+1}return route;
}
function fdTownSetTarget(q){if(p.map!=='town')return q;fdTownRoute=fdTownPath(p,q);fdTownRouteTarget=fdTownRoute.length?fdTownRoute.at(-1):null;return fdTownRouteTarget}
function fdTownWaypoint(target){if(p.map!=='town'||target!==fdTownRouteTarget)return target;while(fdTownRoute.length&&Math.hypot(p.x-fdTownRoute[0].x,p.y-fdTownRoute[0].y)<.5)fdTownRoute.shift();return fdTownRoute[0]||target}
function fdTownEnsurePosition(ch){if(ch.map==='town'&&(ch.fdTownMapVersion!==FD_TOWN_VERSION||fdTownBlocked(ch.x,ch.y))){Object.assign(ch,FD_TOWN_DEFAULT);ch.fdTownMapVersion=FD_TOWN_VERSION}}

// The original map is the exact source for the cut-out art. A small repair atlas
// removes the five trees from the ground before they are redrawn in depth order.
const FD_TOWN_TREES=[{"points":[[1010,58],[1020,36],[1052,18],[1096,8],[1134,18],[1162,40],[1194,70],[1210,98],[1202,124],[1188,144],[1164,158],[1144,164],[1146,186],[1172,212],[1150,218],[1126,208],[1108,216],[1086,208],[1100,190],[1100,164],[1066,156],[1036,144],[1020,122],[1006,90]],"patch":[1003,5,211,217,0],"foot":210},{"points":[[220,500],[230,478],[258,462],[290,454],[320,460],[358,474],[386,496],[398,524],[386,548],[368,562],[334,572],[332,588],[348,606],[334,620],[306,610],[290,620],[274,610],[290,592],[290,570],[264,562],[240,554],[224,536],[216,518]],"patch":[213,451,189,173,217],"foot":609},{"points":[[366,694],[380,666],[412,644],[442,630],[474,628],[504,644],[534,664],[552,690],[560,716],[546,740],[526,756],[494,766],[486,788],[504,804],[486,818],[462,806],[440,816],[426,810],[444,792],[440,764],[410,756],[386,742],[368,718]],"patch":[363,625,201,197,390],"foot":809},{"points":[[924,692],[940,662],[974,644],[1006,634],[1042,638],[1070,656],[1096,680],[1116,704],[1114,732],[1098,752],[1070,766],[1040,768],[1038,790],[1060,812],[1042,828],[1018,814],[996,826],[976,816],[998,796],[994,768],[960,760],[936,744],[920,720]],"patch":[917,631,203,201,587],"foot":820},{"points":[[1546,300],[1560,286],[1582,282],[1606,292],[1626,314],[1636,340],[1626,356],[1610,364],[1608,378],[1622,386],[1604,394],[1586,384],[1572,390],[1562,382],[1574,368],[1554,358],[1540,338],[1540,316]],"patch":[1537,279,103,119,788],"foot":387}];
const FD_TOWN_LAMPS=[{"points":[[629,231],[636,239],[638,247],[644,250],[651,259],[651,265],[643,269],[642,282],[648,286],[646,291],[637,296],[636,310],[641,314],[647,319],[650,337],[630,347],[610,338],[611,323],[619,317],[623,312],[624,297],[616,294],[614,286],[618,280],[615,270],[608,266],[608,259],[616,251],[623,248],[623,240]],"patch":[602,227,56,124,0],"foot":334},{"points":[[872,231],[879,239],[881,247],[887,250],[894,259],[894,265],[886,269],[885,282],[891,286],[889,291],[880,296],[879,310],[884,314],[890,319],[893,337],[873,347],[853,338],[854,323],[862,317],[866,312],[867,297],[859,294],[857,286],[861,280],[858,270],[851,266],[851,259],[859,251],[866,248],[866,240]],"patch":[845,227,56,124,124],"foot":334}];
const fdTownLampGround=new Image();
fdTownLampGround.onload=()=>{perfForceRender=true};
fdTownLampGround.src='./assets/maps/town-lamp-ground-v203.webp?v=203';
function fdTownLampLayersReady(){return fdTownImage.complete&&fdTownImage.naturalWidth&&fdTownLampGround.complete&&fdTownLampGround.naturalWidth}
const fdTownTreeGround=new Image();
fdTownTreeGround.onload=()=>{perfForceRender=true};
fdTownTreeGround.src='./assets/maps/town-tree-ground-v201.webp?v=201';
function fdTownLayersReady(){return fdTownImage.complete&&fdTownImage.naturalWidth&&fdTownTreeGround.complete&&fdTownTreeGround.naturalWidth}
function fdTownTreeClip(t){
 ctx.beginPath();t.points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.clip();
}
function fdTownDrawGround(map){
 if(map!=='town'||!fdTownImage.complete||!fdTownImage.naturalWidth)return false;
 ctx.drawImage(fdTownImage,0,0,FD_TOWN_W,FD_TOWN_H);
 if(fdTownLayersReady())fdTownRepairGround(FD_TOWN_TREES,fdTownTreeGround);
 if(fdTownLampLayersReady())fdTownRepairGround(FD_TOWN_LAMPS,fdTownLampGround);
 return true;
}
function fdTownRepairGround(list,atlas){
 for(const t of list){
  const [x,y,w,h,sy]=t.patch;
  if(!perfVisibleInCamera(x+w/2,y+h/2,Math.max(w,h)))continue;
  ctx.save();fdTownTreeClip(t);ctx.drawImage(atlas,0,sy,w,h,x,y,w,h);ctx.restore();
 }
}
function fdTownTreeOpacity(t,player){
 const [x,y,w,h]=t.patch,foot=player.y+FD_TOWN_FOOT_OFFSET;
 // Fade only when the player is behind and their body overlaps the tree.
 return foot<t.foot&&player.x+20>x&&player.x-20<x+w&&player.y+30>y&&player.y-40<y+h?.35:1;
}
function fdTownDrawTree(t){
 const [x,y,w,h]=t.patch;
 if(!perfVisibleInCamera(x+w/2,y+h/2,Math.max(w,h)))return;
 ctx.save();fdTownTreeClip(t);ctx.globalAlpha=fdTownTreeOpacity(t,p);
 const sx=fdTownImage.naturalWidth/FD_TOWN_W,sy=fdTownImage.naturalHeight/FD_TOWN_H;
 ctx.drawImage(fdTownImage,x*sx,y*sy,w*sx,h*sy,x,y,w,h);ctx.restore();
}
function fdTownDrawEntities(){
 const layers=[];
 if(fdTownLayersReady())for(const t of FD_TOWN_TREES)layers.push({y:t.foot,draw:()=>fdTownDrawTree(t)});
 if(fdTownLampLayersReady())for(const t of FD_TOWN_LAMPS)layers.push({y:t.foot,draw:()=>fdTownDrawTree(t)});
 for(const n of NPCS)if(perfVisibleInCamera(n.x,n.y))layers.push({y:n.y+24,draw:()=>drawNPC(n)});
 fdActivePets().forEach((c,i)=>{const q=fdCompanionPosition(c);layers.push({y:q.y+16,draw:()=>fdPetBody(c,i,false)})});
 const mount=fdActiveMount();if(mount){const q=fdCompanionPosition(mount);layers.push({y:p.riding?p.y+25:q.y+16,draw:()=>fdPetBody(mount,0,true)})}
 layers.push({y:p.y+FD_TOWN_FOOT_OFFSET,draw:()=>{if(typeof window.fdDrawGuardAura==='function')window.fdDrawGuardAura();drawPlayer()}});
 layers.sort((a,b)=>a.y-b.y);for(const l of layers)l.draw();
}

const fdTownDebugCollision=/(?:[?&])collision=1(?:&|$)/.test(location.search);
function fdTownDrawCollisionDebug(){
 if(!fdTownDebugCollision||p?.map!=='town')return;
 ctx.save();ctx.lineWidth=2;ctx.fillStyle='#ff343447';ctx.strokeStyle='#ff4545d9';
 for(const b of FD_TOWN_POLYS){ctx.beginPath();b.points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fill();ctx.stroke()}
 for(const t of FD_TOWN_ROOTS){ctx.fillStyle='#ff9a324c';ctx.strokeStyle='#ff9a32';ctx.beginPath();ctx.ellipse(t.x,t.y,t.rx,t.ry,0,0,Math.PI*2);ctx.fill();ctx.stroke()}
 for(const t of FD_TOWN_LAMP_BASES){ctx.fillStyle='#55dbe64c';ctx.strokeStyle='#55dbe6';ctx.beginPath();ctx.ellipse(t.x,t.y,t.rx,t.ry,0,0,Math.PI*2);ctx.fill();ctx.stroke()}
 ctx.strokeStyle='#ffffff';ctx.beginPath();ctx.arc(p.x,p.y+FD_TOWN_FOOT_OFFSET,FD_TOWN_FOOT_RADIUS,0,Math.PI*2);ctx.stroke();ctx.restore();
}
function fdTownDrawPortal(g){ctx.save();ctx.strokeStyle=g.color;ctx.lineWidth=2.5;ctx.globalAlpha=.68+Math.sin(Date.now()/300)*.18;ctx.beginPath();ctx.ellipse(g.x,g.y,28,14,0,0,Math.PI*2);ctx.stroke();ctx.restore();textLabel(g.label,g.x===42?100:g.x,g.y-32,'#fff4c5',14)}
