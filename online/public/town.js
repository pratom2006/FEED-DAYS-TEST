/* FEED DAYS v2.0.0: painted town with hand-aligned collision and navigation. */
const FD_TOWN_W=1648,FD_TOWN_H=928,FD_TOWN_RADIUS=11,FD_TOWN_GRID=12;
const FD_TOWN_FOOT_OFFSET=30,FD_TOWN_FOOT_RADIUS=6;
const FD_TOWN_ROOTS=[{id:'market-tree',x:1121,y:202,rx:20,ry:10},{id:'bridge-tree',x:310,y:601,rx:21,ry:10},{id:'southwest-tree',x:463,y:800,rx:22,ry:11},{id:'wolf-path-tree',x:1018,y:808,rx:23,ry:11},{id:'east-tree',x:1596,y:369,rx:16,ry:9}];
// Standing lamps: physical bases only, no upper-body collision.
const FD_TOWN_LAMP_BASES=[{id:'west-lamp',x:630,y:334,rx:17,ry:9},{id:'east-lamp',x:873,y:334,rx:17,ry:9}];
// South exit arch: only its two stone feet occupy ground space.
const FD_TOWN_GATE_BASES=[{id:'south-gate-west',x:680,y:810,rx:24,ry:15},{id:'south-gate-east',x:825,y:810,rx:24,ry:15}];
// Direction sign: only the stone base blocks the character's feet.
const FD_TOWN_SIGN_BASES=[{id:'bridge-direction-sign',x:456,y:583,rx:15,ry:8}];
const FD_TOWN_DEFAULT={x:753,y:616},FD_TOWN_VERSION=200;
// Coordinates are player anchors. Feet are 30 units below the anchor.
// Keep the centre aisle and all twelve meeting positions outside both gates.
export const townGates=[
 {map:'field',name:'ลานฝึก',x:580,y:764},
 {map:'meadow',name:'ทุ่งแสงจันทร์',x:926,y:764}
];
export function townGateAt(x,y){
 for(const gate of townGates){
  if((gate.x-x)**2+(gate.y-y)**2<=31**2)return gate;
 }
}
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
 R(364,578,433,620),
 R(880,574,964,630),R(839,630,879,653),
 R(400,818,665,871),R(850,818,1220,870),R(1367,818,1482,872),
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
function fdTownGateBlocked(x,y,r=FD_TOWN_FOOT_RADIUS){return fdTownFootprintBlocked(FD_TOWN_GATE_BASES,x,y,r)}
function fdTownSignBlocked(x,y,r=FD_TOWN_FOOT_RADIUS){return fdTownFootprintBlocked(FD_TOWN_SIGN_BASES,x,y,r)}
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
 }return fdTownRootBlocked(x,y)||fdTownLampBlocked(x,y)||fdTownGateBlocked(x,y)||fdTownSignBlocked(x,y);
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

export {FD_TOWN_W,FD_TOWN_H,FD_TOWN_DEFAULT,fdTownSlide,fdTownBlocked,fdTownLineClear};
