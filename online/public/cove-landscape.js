// A single chart of the tidal flats. The colored bands are all fordable.
// Only the cached world layer uses these drawing routines, never the tick.
export function paintCove(g){
 const W=1920,H=1280,tau=Math.PI*2;
 let seed=493;
 const rand=()=>(seed=seed*16807%2147483647)/2147483647;
 const jitter=n=>(rand()*2-1)*n;
 const point=(a,r)=>[Math.cos(a)*r,Math.sin(a)*r];
 function ink(color,width){
   if(width){g.strokeStyle=color;g.lineWidth=width;g.stroke()}
   else {g.fillStyle=color;g.fill()}
 }
 function oval(x,y,w,h,color,a=0){
   g.beginPath();g.ellipse(x,y,w,h,a,0,tau);ink(color);
 }
 function path(coords,color,width){
   g.beginPath();g.moveTo(coords[0],coords[1]);
   for(let i=2;i<coords.length;i+=2)g.lineTo(coords[i],coords[i+1]);
   ink(color,width);
 }
 function local(x,y,s,a=0){g.save();g.translate(x,y);g.scale(s,s);g.rotate(a)}
 function wash(x,y,r,color){
   if(!g.createRadialGradient)return;
   const f=g.createRadialGradient(x,y,0,x,y,r);
   f.addColorStop(0,color);f.addColorStop(1,color.slice(0,7)+'00');
   oval(x,y,r,r,f);
 }
 function glint(x,y,s){
   local(x,y,s);
   path([-8,0,-1,-2,0,-10,1,-2,8,0,1,2,0,10,-1,2],'#fcfff1da');
   g.restore();
 }
 g.save();g.lineJoin=g.lineCap='round';
 g.fillStyle='#20638a';g.fillRect(0,0,W,H);
 wash(780,175,780,'#27cab2bc');
 wash(1150,1050,900,'#1bc7d1bf');
 wash(180,770,630,'#4dbfbecc');
 wash(1850,85,610,'#4de4b395');
 // Overlapping pools of light, with broken caustics under the ripples.
 for(let i=0;i<290;i++){
   const x=rand()*W,y=rand()*H,r=25+rand()*96;
   oval(x,y,r,r*.68,i%3?'#9fffdf10':'#0f306c13',jitter(.75));
 }
 for(let i=0;i<470;i++){
   const x=rand()*W,y=rand()*H,w=9+rand()*30;
   path([x-w,y+4,x-w*.4,y-3,x+5,y-4,x+w*.4,y,x+w,y-3],'#97f5e52a',1+rand()*3);
   oval(x+w*.4,y+6,3+rand()*9,1,'#cafff467');
 }
 for(const [x,y] of [[722,216],[1058,630],[664,936],[1730,940],[1160,82],[368,533],[120,1068]]){
   for(let i=0;i<6;i++){
     local(x+jitter(70),y+jitter(38),.5+rand()*.72,-.54);
     oval(0,0,12,4,'#13497064');
     path([-8,0,-17,-5,-15,0,-17,5],'#13497064');
     oval(2,-2,5,1,'#8fe0cb45');g.restore();
   }
 }
 for(let i=0;i<118;i++){
   const x=rand()*W,y=rand()*H;
   glint(x,y,.25+rand()*.55);
   if(i%3===0)glint(x+9,y-6,.28);
 }

 // Rounded sandbars with indented headlands. Sample the shoreline once
 // to use the same bends for wet sand, whitecaps and receding surf.
 function sand(points,shade){
   const p=[],n=points.length/2;
   let left=W,right=0,top=H,bottom=0;
   for(let i=0;i<n;i++){
     const x=points[2*i],y=points[2*i+1],a=(i+n-1)%n,b=(i+1)%n;
     left=Math.min(x,left);right=Math.max(x,right);
     top=Math.min(y,top);bottom=Math.max(y,bottom);
     const x0=(points[2*a]+x)/2,y0=(points[2*a+1]+y)/2;
     const x1=(points[2*b]+x)/2,y1=(points[2*b+1]+y)/2;
     const steps=Math.max(1,Math.ceil(Math.hypot(x1-x0,y1-y0)/12));
     for(let k=0;k<steps;k++){
       const t=k/steps,u=1-t;
       p.push(u*u*x0+2*t*u*x+t*t*x1+jitter(2),u*u*y0+2*t*u*y+t*t*y1+jitter(2));
     }
   }
   p.push(p[0],p[1]);
   for(const [w,c] of [[130,'#7fffe513'],[95,'#9effdf28'],[61,'#89ffe047'],[35,'#92fdd76b'],[18,'#cdfce493'],[9,'#e3fff1cc']])path(p,c,w);
   path(p,shade);
   g.save();g.clip();
   path(p,'#c4916861',62);
   path(p,'#79c4aa99',36);
   path(p,'#b5dfbfb0',14);
   const w=right-left,h=bottom-top;
   for(let i=0;i<w*h/10000;i++){
     const x=left+rand()*w,y=top+rand()*h;
     oval(x,y,18+rand()*68,7+rand()*34,i%2?'#ffffcd20':'#c97c5d16',jitter(.28));
   }
   for(let i=0;i<w*h/1400;i++){
     const x=left+rand()*w,y=top+rand()*h;
     oval(x,y,1+rand()*4,1+rand()*1.6,i%3?'#ac66463a':'#fffbc084');
   }
   g.restore();
   for(let i=0;i<p.length-2;i+=2){
     const x=p[i],y=p[i+1];
     if(rand()>.52)path([x,y,p[i+2],p[i+3]],'#faffdfaf',2+rand()*4);
     if(rand()>.33)oval(x+jitter(11),y+jitter(11),1+rand()*3,1+rand()*2,'#f2ffeba1');
   }
 }
 sand([-80,-60,180,-80,264,76,388,60,547,132,492,231,683,245,779,430,604,504,414,391,323,346,181,457,35,362,-80,535],'#dfbb81');
 sand([-120,1008,96,885,97,697,315,681,452,533,533,618,466,717,693,780,573,853,452,844,535,997,322,1088,212,983,83,1025,-75,1219],'#dbb980');
 sand([478,1380,593,1104,796,1042,1040,1162,1100,1015,1076,853,1009,770,1085,575,908,448,989,358,1095,466,1261,394,1568,562,1658,706,1551,899,1686,980,1722,1197,1423,1237,1208,1139,1004,1309],'#d8ba83');
 sand([1180,-80,1291,174,1234,305,1433,375,1576,299,1712,389,1833,228,2048,295,1999,-70],'#e3be81');
 sand([2010,526,1811,740,1778,900,1950,1121,2011,1350],'#cda774');

 // A compass rose in the old tidal court. The faint inlay stays below
 // active boss warnings, with no solid rings or danger colors.
 const cx=1340,cy=740;
 local(cx,cy,1);
 wash(0,0,285,'#599e938f');
 for(let i=0;i<32;i++){
   const a=i*tau/32;
   if(i%7===3)continue;
   local(0,0,1,a);
   path([194,-16,212,-18,215,0,210,18,193,16,190,0],'#437e7555');
   path([196,-13,209,-15,211,0,208,14,195,12,193,0],'#efd49e94');
   if(i%4===0)path([178,0,198,-9,215,0,198,9],'#48887b99');
   g.restore();
 }
 for(let i=0;i<8;i++){
   local(0,0,1,i*tau/8);
   const tip=i%2?95:155;
   path([0,0,39,-18,tip,0,39,18],'#30696150');
   path([0,0,tip,0,39,18],'#fff0bf80');
   g.restore();
 }
 oval(0,0,41,41,'#54867b');oval(0,0,36,36,'#e0cb98');oval(0,0,28,28,'#68b9a5');
 path([0,-25,21,0,0,25,-21,0],'#399e9e');
 path([0,-25,21,0,-21,0],'#b4deb2');g.restore();

 function shell(x,y,s,a){
   local(x,y,s,a);
   oval(0,2,10,5,'#7d594657');
   for(let j=-2;j<=2;j++)oval(j*3,-1+Math.abs(j),3.4,7,'#cd7656',j*.3);
   for(let j=-2;j<=2;j++)oval(j*3,-2+Math.abs(j),2.9,6,'#ffdfa1',j*.3);
   for(let j=-2;j<=2;j++)oval(j*3,-3+Math.abs(j),1.1,4,'#fff4d3',j*.3);
   g.restore();
 }
 function star(x,y,s,a){
   local(x,y,s,a);
   const p=[];
   for(let i=0;i<10;i++)p.push(...point(tau*i/10,i%2?6:15));
   oval(0,3,14,7,'#60424e5e');
   path(p,'#b86650');g.scale(.88,.88);path(p,'#f5935a');
   for(let i=0;i<5;i++){
     const [x,y]=point(tau*i/5,6);
     oval(x,y,1.6,1.6,'#ffe4a3');
   }
   g.restore();
 }
 for(const [i,[x,y]] of [[353,116],[235,343],[498,270],[112,183],[617,450],[441,375],[389,882],[168,760],[318,994],[575,817],[1404,150],[1608,272],[1511,951],[1162,962],[772,1185],[979,1204],[1673,1076],[1200,522],[1633,105],[1540,1203],[712,1091],[133,946]].entries()){
   (i%2?star:shell)(x,y,.72+rand()*.5,jitter(3));
   for(let k=0;k<5;k++)oval(x+jitter(25),y+jitter(10),2.8,1.4,'#91604f67');
 }

 function rock(x,y,s){
   local(x,y,s);
   oval(2,5,28,10,'#11466475');
   path([-23,0,-17,-15,-6,-21,9,-20,21,-11,24,1,14,8,-9,8],'#214d69');
   path([-20,0,-16,-13,-6,-19,8,-18,19,-10,21,0,11,5,-8,6],'#487b88');
   path([-17,-10,-8,-17,7,-17,15,-12,-1,-7],'#89b6ad');
   path([18,-10,20,0,10,6,8,-4],'#29576f');
   path([-18,-10,-8,-17,3,-17],'#bddebc',2);g.restore();
 }
 function fan(x,y,s,pink){
   local(x,y,s,jitter(.26));
   const branches=[[0,0,1,-22,-4,-31,-2,-43],[0,-16,-14,-24,-17,-35],[-15,-29,-24,-30,-27,-38],[0,-7,14,-13,19,-24,18,-32],[13,-13,24,-12,28,-18],[0,-30,7,-34,10,-43]];
   for(const [edge,w] of [[pink?'#843f61':'#3b5383',9],[pink?'#ec7577':'#9a92cb',6]])
     for(const line of branches)path(line,edge,w);
   for(const line of branches){
     const [x,y]=line.slice(-2);
     oval(x-1,y,3,3,pink?'#ffd69a':'#f1d8fd');
   }
   g.restore();
 }
 function sprig(x,y,s){
   local(x,y,s);
   for(let i=-2;i<=2;i++){
     const w=17+rand()*13;
     local(0,0,1,i*.52);
     g.beginPath();g.moveTo(0,0);g.quadraticCurveTo(-11,-w*.68,0,-w);
     g.quadraticCurveTo(10,-w*.6,0,0);ink('#265e63');
     path([0,-3,0,-w+5],i%2?'#71c771':'#45af7d',5);
     path([0,-w*.58,0,-w+4],'#bfe588',2);g.restore();
   }
   g.restore();
 }
 // Low, broken columns mark the approach to the compass rose.
 function beacon(x,y,s){
   local(x,y,s);
   oval(7,4,52,16,'#113f6166');
   sprig(-23,1,1.15);
   for(const [h,w,d] of [[0,31,8],[-10,25,8],[-20,18,41],[-60,23,9]]){
     path([-w,h,-w,h-d,w,h-d,w,h,0,h+7],'#264b64');
     path([1-w,h-2,1-w,h-d,w-2,h-d,w-2,h-2,0,h+4],'#4d828c');
     path([1-w,h-2,1-w,h-d,-6,h-d,-7,h+1],'#79b2ae');
     path([-w,h-d,0,h-d-6,w,h-d,0,h-d+6],'#b3d4b9');
     path([w-4,h-d+3,w-4,h-3],'#26536c',3);
   }
   path([-21,-64,0,-58,21,-64],'#f1bf67',3);
   path([-16,-25,0,-21,16,-25],'#cf9453',3);
   path([0,-55,11,-40,0,-25,-11,-40],'#294f64');
   path([0,-51,7,-40,0,-29,-7,-40],'#ffc367');
   path([0,-47,5,-40,0,-33,-5,-40],'#27cdbf');
   path([-21,-79,-8,-70,8,-70,21,-79,16,-65,0,-62,-16,-65],'#d7944a');
   oval(0,-82,16,16,'#256795');oval(0,-83,14,14,'#56d1e6');
   oval(-3,-86,10,10,'#9dfff5');oval(-6,-89,4,3,'#ffffff');
   wash(0,-82,48,'#4ffff987');glint(9,-74,.9);
   rock(26,1,.53);sprig(28,3,.73);rock(-28,5,.36);
   g.restore();
 }
 function palm(x,y,s){
   local(x,y,s);
   oval(2,2,65,22,'#5c543d48');
   rock(11,0,.86);sprig(29,2,1.26);sprig(-25,4,1.06);
   path([-14,0,4,-28,7,-54,2,-76,16,-76,20,-50,16,-24,6,4],'#804e43');
   path([-9,0,6,-28,9,-54,6,-76,13,-76,15,-50,11,-25,1,1],'#dda560');
   for(let i=0;i<4;i++)path([i*3,-10-i*11,i*3+10,-8-i*11],'#955334',3);
   rock(-11,6,.44);rock(0,8,.29);
   g.save();g.translate(8,-69);g.scale(1,.65);
   for(let i=0;i<8;i++){
     local(0,0,.86+rand()*.18,i*tau/8+.22);
     const leaf=[0,0,8,-11,27,-20,40,-19,33,-11,45,-18,59,-12,49,-8,63,-9,77,6,56,1,45,4,38,-2,40,5,22,7,14,2,15,6,0,0];
     path(leaf,'#1f5b58',5);path(leaf,i%2?'#358968':'#30a67b');
     path([0,0,9,-10,27,-19,39,-18,31,-9,46,-17,57,-12,45,-7,63,-8,72,2,48,-5,26,-6],i%2?'#66bd68':'#85cb64');
     path([5,-3,24,-10,33,-11],'#cce773',2);
     g.restore();
   }
   g.restore();
   for(const [x,y] of [[-4,-69],[16,-67],[7,-54]]){
     oval(x,y,10,9,'#714648');oval(x-1,y-1,8,7,'#c4804a');oval(x-3,y-3,4,3,'#ffcd68');
   }
   g.restore();
 }
 function reef(x,y,s,k){
   local(x,y,s);
   if(k%2)g.scale(-1,1);
   oval(0,7,70,20,'#16386630');
   oval(0,3,56,18,'#153a5c61');
   rock(-17,-2,1.23);rock(20,-5,.87);
   if(k%4===2)sprig(16,-6,1.2);
   else fan(4,-7,.75+rand()*.38,k%3);
   sprig(-32,2,.78);
   if(k%5===0)fan(-23,4,.7,k%3===0);
   rock(18,3,.7);rock(-6,8,.58);
   sprig(33,6,.7);rock(-44,6,.36);rock(51,10,.23);
   if(k%2)star(6,11,.7,.49);else shell(10,10,.7,-.38);
   g.restore();
 }
 for(const [x,y,s] of [[84,134,1.06],[409,685,.86],[68,969,.78],[1782,173,1.12],[1836,209,.75],[700,1253,.94],[1889,1043,1.1]])palm(x,y,s);
 for(const [x,y,s] of [[798,592,1.06],[1172,562,.86],[1508,562,.86],[1172,930,.93],[1508,930,.93],[1270,352,.72]])beacon(x,y,s);
 for(const [i,[x,y,s]] of [[505,89,1.06],[747,363,.77],[672,77,.65],[174,548,1.31],[305,472,.55],[572,568,.9],[850,597,.68],[948,487,.68],[1023,153,1.15],[1175,327,.8],[1090,943,.81],[1033,1079,.75],[648,1052,1.03],[540,926,.71],[172,717,.92],[260,1040,.77],[449,1156,1.14],[146,1218,1.25],[866,1251,.8],[1711,328,.89],[1597,457,1.27],[1685,87,.95],[1470,67,.8],[1844,849,1.02],[1778,1097,.99],[1709,1236,1.22],[74,345,.7],[931,1010,.73],[1880,440,.61],[1280,182,.66],[1188,1191,.74],[1580,866,.65],[962,762,.77],[1132,574,.62]].entries())reef(x,y,s,i);
 for(let i=0;i<260;i++){
   const x=rand()*W,y=rand()*H;
   oval(x,y,2+rand()*3,2+rand()*1.3,'#3c58613d');
   oval(x-1,y-1,1.5,.8,'#fff7cfaa');
 }
 g.restore();
}
