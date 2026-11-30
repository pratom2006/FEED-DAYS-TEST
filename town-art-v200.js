/* FEED DAYS v2.0.0: painted town with hand-aligned collision and navigation. */
const FD_TOWN_W=1648,FD_TOWN_H=928,FD_TOWN_RADIUS=11,FD_TOWN_GRID=16;
const FD_TOWN_DEFAULT={x:753,y:616},FD_TOWN_VERSION=200;
const fdTownImage=new Image();
fdTownImage.onload=()=>{perfForceRender=true};
fdTownImage.src='./assets/maps/town-v200.webp?v=200';
const R=(x1,y1,x2,y2)=>[[x1,y1],[x2,y1],[x2,y2],[x1,y2]];
const FD_TOWN_POLYS=[
 [[0,0],[677,0],[677,118],[635,123],[563,100],[493,87],[405,52],[225,64],[182,125],[0,177]],
 [[820,0],[1438,0],[1464,63],[1415,94],[1320,77],[1270,105],[1190,111],[1190,156],[1066,220],[1015,159],[965,102],[820,119]],
 [[1564,0],[1648,0],[1648,181],[1607,148],[1582,87]],
 [[221,91],[318,77],[373,45],[460,79],[535,167],[550,251],[503,295],[416,299],[390,321],[263,302],[200,264],[194,195]],
 R(121,225,187,335),R(544,117,604,246),R(814,162,940,204),
 [[927,172],[998,168],[1085,200],[1111,254],[1093,322],[1030,334],[922,315],[909,263]],
 R(1100,247,1213,292),R(611,235,650,343),R(850,235,892,343),
 [[0,184],[47,200],[88,227],[122,260],[143,306],[101,349],[96,378],[0,416]],
 [[0,475],[73,455],[91,474],[123,480],[138,496],[206,474],[218,506],[206,538],[232,586],[269,628],[299,673],[307,708],[327,748],[357,780],[386,818],[389,857],[340,912],[0,928]],
 [[645,372],[680,356],[699,365],[716,339],[749,326],[789,349],[805,375],[837,364],[860,401],[859,468],[829,502],[780,505],[752,518],[705,504],[665,509],[640,478],[660,443]],
 [[235,479],[285,456],[337,459],[377,483],[401,522],[384,555],[348,569],[340,612],[282,621],[265,594],[230,566],[214,524]],
 R(409,482,492,593),R(364,578,433,620),
 [[374,680],[406,643],[467,628],[524,645],[559,689],[556,738],[511,767],[500,818],[432,823],[420,769],[385,755],[363,718]],
 [[936,660],[978,635],[1040,640],[1091,665],[1118,715],[1101,758],[1055,777],[1049,822],[991,824],[977,778],[940,764],[921,721]],
 R(880,574,964,630),R(839,630,879,653),
 R(617,690,701,835),R(802,690,880,835),R(400,818,694,871),R(810,818,1220,870),R(1367,818,1482,872),
 [[1059,475],[1103,464],[1120,505],[1119,552],[1140,578],[1175,585],[1210,615],[1211,667],[1182,690],[1115,671],[1070,635],[1040,597],[1047,549]],
 [[1131,418],[1175,391],[1245,374],[1295,367],[1307,393],[1298,469],[1264,489],[1225,471],[1197,513],[1168,522],[1137,503]],
 [[1288,440],[1316,393],[1350,367],[1394,347],[1432,369],[1473,394],[1492,448],[1482,515],[1448,551],[1310,551],[1281,517]],
 [[1492,399],[1542,407],[1600,447],[1630,481],[1648,535],[1648,680],[1607,709],[1512,736],[1465,715],[1459,671],[1508,645],[1523,598],[1537,556],[1502,535]],
 R(1221,671,1270,723),R(1445,675,1490,727),R(1295,107,1389,178),R(1502,186,1570,240),
 [[1510,265],[1557,243],[1598,274],[1648,270],[1648,362],[1610,379],[1557,369],[1525,333]],
 [[1477,790],[1545,765],[1606,752],[1648,770],[1648,928],[1484,928],[1456,885]],
 R(1409,875,1475,928),R(0,908,390,928)
].map(points=>({points,minX:Math.min(...points.map(p=>p[0])),maxX:Math.max(...points.map(p=>p[0])),minY:Math.min(...points.map(p=>p[1])),maxY:Math.max(...points.map(p=>p[1]))}));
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
 }return false;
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
function fdTownWaypoint(target){if(p.map!=='town'||target!==fdTownRouteTarget)return target;while(fdTownRoute.length&&Math.hypot(p.x-fdTownRoute[0].x,p.y-fdTownRoute[0].y)<3)fdTownRoute.shift();return fdTownRoute[0]||target}
function fdTownEnsurePosition(ch){if(ch.map==='town'&&(ch.fdTownMapVersion!==FD_TOWN_VERSION||fdTownBlocked(ch.x,ch.y))){Object.assign(ch,FD_TOWN_DEFAULT);ch.fdTownMapVersion=FD_TOWN_VERSION}}
function fdTownDrawGround(map){if(map!=='town'||!fdTownImage.complete||!fdTownImage.naturalWidth)return false;ctx.drawImage(fdTownImage,0,0,FD_TOWN_W,FD_TOWN_H);return true}
function fdTownDrawPortal(g){ctx.save();ctx.strokeStyle=g.color;ctx.lineWidth=2.5;ctx.globalAlpha=.68+Math.sin(Date.now()/300)*.18;ctx.beginPath();ctx.ellipse(g.x,g.y,28,14,0,0,Math.PI*2);ctx.stroke();ctx.restore();textLabel(g.label,g.x===42?100:g.x,g.y-32,'#fff4c5',14)}
