// Local feet at (0,0). The caller places the animal, its shadow and its rider.
// A stride is one cycle in radians. Attack time is relative to contact in ms.
const sides=[-1,1];
const ink='#293148',snow='#fff9eb',gold='#ffda76';
const coats={wolf:['#95b6d9','#43597c','#eff9ff'],fox:['#f59c49','#79383b','#fff3d6'],
 horse:['#cc8356','#623b42','#ffdbb6'],dragon:['#65d4b1','#23796c','#dbffd3']};
function ease(t){
 t=Math.min(1,Math.max(0,t));
 return t*t*(3-2*t);
}
export function paintBuddy(g,kind,dir,step,attack){
 const horse=kind==='horse',dragon=kind==='dragon',fox=kind==='fox';
 const [coat,dark,cream]=coats[kind];
 const profile=dir===0||dir===4,back=dir>4;
 const turned=profile||back;
 const x=profile?1:dir===2||dir===6?0:.71;
 const y=profile?0:(back?-1:1)*(x ? .71 : 1);
 const at=attack?.t??220,wind=Math.max(1,attack?.windup??110);
 const strike=ease(1+at/(wind*.48))*(1-ease(at/220));
 const brace=ease((1+at/wind)/.52)*(1-ease(1+at/(wind*.48)));
 const skill=attack?.skill?strike:0,reach=strike-.46*brace;
 const moving=step==null?0:1-strike-brace;
 const stride=moving?Math.sin(step)*moving:0,lag=moving?Math.cos(step)*moving:0;
 const bob=(horse?1.2:1.7)*Math.abs(stride);
 const bodyY=(horse?-16:-10)-bob+brace*1.7;
 function fill(c,w){
  g.fillStyle=c;g.fill();
  if(w){g.strokeStyle=ink;g.lineWidth=w;g.stroke()}
 }
 function oval(cx,cy,a,b,c,w=0,r=0){
  g.beginPath();g.ellipse(cx,cy,a,b,r,0,Math.PI*2);fill(c,w);
 }
 function line(x1,y1,x2,y2,w,c){
  g.beginPath();g.moveTo(x1,y1);g.lineTo(x2,y2);
  g.lineWidth=w;g.strokeStyle=c;g.stroke();
 }
 function poly(c,w,...p){
  g.beginPath();g.moveTo(p[0],p[1]);
  for(let i=2;i<p.length;i+=2)g.lineTo(p[i],p[i+1]);
  g.closePath();fill(c,w);
 }
 function curve(c,w,...p){
  g.beginPath();g.moveTo(p[0],p[1]);
  for(let i=2;i<p.length;i+=4)g.quadraticCurveTo(p[i],p[i+1],p[i+2],p[i+3]);
  g.closePath();fill(c,w);
 }
 function eye(px,py,s=1){
  oval(px,py,s*2.05,s*2.85,'#15243b');
  oval(px+.25,py-s*1.1,s*.89,s*.92,'#fff');
  oval(px,py+s*1.45,s*.95,s*.52,kind==='wolf'?'#8cbfea':'#e3ae74');
  oval(px,py+3.48,s*2,.83,'#f69c91');
 }
 function tail(){
  g.save();g.translate(-x*(horse?12:6),bodyY-y*(horse?6:4));
  g.rotate(lag*.22+reach*.26);
  if(horse){
   curve(dark,1.45,0,-5,-11,-9,-14,1,-15,7,-18,9,-8,11,-5,4,-3,1,0,2);
   curve('#94514d',0,-3,-4,-12,-4,-12,3,-8,-2,-3,-2);
  }else if(dragon){
   curve(coat,1.5,1,4,-10,8,-14,-4,-10,0,0,-2);
   poly(gold,1.15,-15,-10,-11,-5,-13,-1,-17,-4);
  }else{
   // The cream tip follows the same rotating joint as the brush.
   curve(coat,1.5,1,4,-14,9,-15,-10,-7,-5,-5,-6,1,-5,1,4);
   poly(cream,0,-14,-8,-8,-5,-10,-4,-8,-2,-11,-2,-11,0);
  }
  g.restore();
 }
 function wing(s){
  g.save();g.translate(s*6,bodyY-1);g.scale(s,1);
  g.rotate(-.12+lag*.4+.43*skill+.28*brace);
  curve(dark,1.5,0,3,1,-11,16,-13,12,-8,16,-3,8,-4,8,2,4,0,0,3);
  poly('#9bf3d6',0,2,-1,4,-7,13,-11,7,-6);
  line(5,-6,8,-2,1.2,coat);
  g.restore();
 }
 // Diagonal pairs swing together. Lift only the travelling foot, planting
 // the opposite pair through the weight transfer and the contact frame.
 function leg(front,s){
  const k=s*front,spread=horse?7:4;
  const hip=front*x*(horse?10:5)+s*y*spread;
  const end=hip+x*k*stride*(horse?5:3.8)+front*x*reach*(horse?2:1);
  const depth=front*y-s*x;
  const lift=Math.max(0,k*lag)*(horse?4.5:2.8)+(front>0&&s<0?brace*(horse?7:3):0);
  const foot=(horse?-5:-3)+depth*1.6+y*k*stride*1.8-lift;
  const knee=(hip+end)/2+(front>0?1:-1)*lift*.35;
  const width=horse?4.1:3.5,shade=depth<0?dark:coat;
  g.beginPath();g.moveTo(hip,bodyY);
  g.lineTo(knee,foot-(horse?5:3));g.lineTo(end,foot);
  g.lineWidth=width+2;g.strokeStyle=ink;g.stroke();
  g.lineWidth=width;g.strokeStyle=shade;g.stroke();
  oval(end+x*.65,foot+1,horse?3.05:2.8,horse?2.25:1.8,horse?dark:cream,1.25);
 }
 function horseHead(){
  // Ears, swept forelock and rounded muzzle match the stable portrait.
  for(const s of sides){
   g.save();g.translate(s*6,-6);g.rotate(s*(.28+.12*lag)-.35*reach);
   oval(0,-3,2.75,5.5,coat,1.45);
   oval(0,-3,1.15,3,'#f3ad94');
   g.restore();
  }
  oval(0,0,10,10.7,coat,1.6);
  if(!back||x){
   for(const s of sides)if(!turned||s>0)eye(turned?5.8:x*4+s*4.5,-.35,.86);
   const mx=turned?6.7:5.5*x;
   oval(mx,6,7.85,4.85,cream,1.35);
   for(const s of sides)oval(mx+s*3,5,.72,1.1,ink);
   line(mx-1,8,mx+1,8,1,ink);
   line(-9,1,mx-6,4,1.9,'#8c4b36');
   oval(-7,2,1.65,1.65,gold,.85);
  }
  if(back){
   curve(dark,1.3,-6,-8,8,-11,5,4,3,12,-6,14,-1,9,-6,5,-11,-1,-6,-8);
  }else{
   poly(dark,1.25,-10,-3,-8,-9,-2,-12,6,-10,10,-6,6,-7,2,-3,1,-6,-5,-2,-4,-6);
   line(-6,-8,-2,-10,1.5,'#a45f51');
  }
 }
 function petHead(){
  for(const s of sides){
   g.save();g.translate(s*7,-5);g.rotate(s*(.12+.10*lag+.2*strike));
   if(dragon){
    poly(gold,1.3,-3,2,s*3,-11,4,1);
    poly(coat,1.2,s*3,4,s*9,1,s*6,9,0,10);
   }else{
    const high=fox?-12:-10;
    poly(coat,1.5,-s*5,0,s*5,high,s*4,4);
    poly(dark,0,0,-1,s*3,high+3.7,s*2,1);
   }
   g.restore();
  }
  oval(0,0,12.35,10.35,coat,1.5);
  if(!dragon){
   for(const s of sides)poly(coat,0,s*10,-2,s*14.2,4,s*10,5,s*12,6,s*5,8);
   for(const s of sides){
    line(s*11.5,-1,s*14.2,4,1.4,ink);
    line(s*14.2,4,s*11.6,6,1.4,ink);
    line(s*11.6,6,s*5,9.4,1.4,ink);
   }
   if(!fox){
    poly(coat,0,-5,-9,2,-13,1,-9,5,-9,3,-5);
    line(-5,-9,2,-13,1.35,ink);
    line(2,-13,1,-10,1.35,ink);
   }
  }
  const mx=back?6:5*x;
  if(back&&!x){
   if(dragon)poly(gold,1,0,-5,3,0,0,5,-3,0);
   else poly(cream,0,-6,5,0,8,6,5,0,6);
   return;
  }
  if(dragon){
   poly('#ffffb4',1,mx,-12,mx+2.8,-8,mx,-5,mx-2.8,-8);
   oval(mx,5.5,7.1,4.15,cream,1);
  }else if(fox){
   curve(cream,0,-11,5,-3,2,mx,5,8,2,11,5,1,14,-11,5);
  }else{
   curve(cream,0,-11,5,-7,-6,mx,1,9,-5,11,5,0,14,-11,5);
  }
  if(back){
   curve(coat,0,-10,4,-8,-8,0,-6,4,1,-4,7);
   line(-6,-5,-3,-1,1.2,dark);
  }
  if(turned)eye(back?7:5.6,-.33,1.08);
  else for(const s of sides)eye(x*3.9+s*4.95,-.33,s*x>0 ? .9 : 1);
  const nose=mx+(turned?3:0);
  if(dragon){
   for(const s of sides)oval(nose+s*1.8,4,.63,.7,ink);
  }else poly(ink,.85,nose-1.65,3.45,nose+1.65,3.45,nose,5);
  if(strike>.2){
   oval(nose,6,1.9,1+strike*1.4,ink);
   oval(nose,6.9,1.2,strike,dragon?gold:'#f49192');
  }else{
   g.beginPath();g.moveTo(nose-2.1,5.6);
   g.quadraticCurveTo(nose-1.15,7.6,nose,5.2);
   g.quadraticCurveTo(nose+1.15,7.6,nose+2.1,5.6);
   g.lineWidth=1;g.strokeStyle=ink;g.stroke();
  }
 }
 g.save();g.lineJoin=g.lineCap='round';
 if(dir>=3&&dir<=5)g.scale(-1,1);
 if(!back)tail();
 if(dragon&&!back){wing(-1);wing(1)}
 for(const front of sides)for(const s of sides)if(front*y-s*x<0)leg(front,s);
 oval(0,bodyY,(horse?11:8)+x*(horse?6:3),horse?10.4:8,coat,1.7);
 if(horse){
  oval(0,bodyY-5,10,6.5,'#944335',1.45);
  line(-7,bodyY,7,bodyY,1.6,gold);
 }else if(!back)oval(x*3,bodyY+2,5,4.8,cream);
 for(const front of sides)for(const s of sides)if(front*y-s*x>=0)leg(front,s);
 if(back)tail();
 if(dragon&&back){wing(-1);wing(1)}
 const hx=x*(horse?(back?20:17):7)+x*reach*(horse?2:2.6);
 const hy=bodyY-(horse?7:8)+y*(horse?(back?9:6):3)+reach*(horse?2:1.5)-skill*(horse?4:2);
 if(horse){
  oval(hx-x*4,hy+4,9,11,dark,1.55,x*.3);
  line(x*9,bodyY,hx,hy,12,coat);
 }
 g.save();g.translate(hx,hy);
 g.rotate(x*(reach*.15-skill*.22)+stride*.035);
 if(horse)horseHead();else petHead();
 g.restore();
 if(skill>.1){
  g.save();g.globalAlpha*=skill;
  const cx=hx+(horse?10:13),cy=hy-(horse?8:10)-skill*3;
  poly(gold,0,cx,cy-5,cx+1.2,cy-1,cx+4,cy,cx+1.2,cy+1,cx,cy+5,cx-1.2,cy+1,cx-4,cy,cx-1.2,cy-1);
  oval(cx,cy,1.3,1.3,snow);
  g.restore();
 }
 g.restore();
}
