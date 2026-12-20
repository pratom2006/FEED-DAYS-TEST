// Local +X runs from the fixed origin to the locked point. Half-circles
// include the danger behind the starting point and beyond the destination.
const pi=Math.PI,ink='#542038',amber='#ffcd58',cream='#fff7c5';
function stroke(g,c,w){g.strokeStyle=c;g.lineWidth=w;g.stroke()}
function fill(g,c){g.fillStyle=c;g.fill()}
function capsule(g,d,r){
 g.beginPath();g.moveTo(0,-r);g.lineTo(d,-r);
 g.ellipse(d,0,r,r,0,-pi/2,pi/2);
 g.lineTo(0,r);g.ellipse(0,0,r,r,0,pi/2,pi*1.5);g.closePath();
}
function valid(d,r,t){
 return Number.isFinite(d)&&d>0&&Number.isFinite(r)&&r>0&&t>=0&&t<=1;
}
function exits(g,d,r){
 g.beginPath();
 for(let i=1;i<=3;i++)for(let s=-1;s<=1;s+=2){
  const x=d*i/4;
  for(let j=0;j<2;j++){
   const y=s*(r-3-j*5);
   g.moveTo(x-5,y-3.5*s);g.lineTo(x,y);g.lineTo(x+5,y-3.5*s);
  }
 }
 stroke(g,ink,4);stroke(g,cream,2);
}
function arrows(g,d,h){
 // A long central shaft ends in a solid arrowhead. Repeat the chevrons
 // so the direction stays visible when someone stands near the end.
 g.beginPath();
 for(let i=1;i<=3;i++){
  const x=d*i/4;
  g.moveTo(x-h,-h);g.lineTo(x,0);g.lineTo(x-h,h);
  g.lineTo(x-1.65*h,h);g.lineTo(x-.65*h,0);g.lineTo(x-1.65*h,-h);g.closePath();
 }
 g.moveTo(d*.8,-3);g.lineTo(d-2,-3);g.lineTo(d-2,-h*1.5);
 g.lineTo(d+h*1.8,0);g.lineTo(d-2,h*1.5);g.lineTo(d-2,3);g.lineTo(d*.8,3);g.closePath();
 stroke(g,ink,3);fill(g,amber);
}
export function paintChargeWarning(g,x,y,tx,ty,radius,progress,inside,mode='auto'){
 const dx=tx-x,dy=ty-y,d=Math.hypot(dx,dy),r=radius;
 if(!valid(d,r,progress))return;
 g.save();g.translate(x,y);g.rotate(Math.atan2(dy,dx));g.lineJoin=g.lineCap='round';
 capsule(g,d,r);fill(g,inside?'#c11b3e8c':'#c5364c65');
 stroke(g,ink,5);stroke(g,'#ff8d50',3);
 // The gold clock advances down both rails while the perimeter stays fixed.
 const travel=d*progress;
 capsule(g,travel,r);fill(g,inside?'#ff73296e':'#ff964755');
 g.beginPath();g.moveTo(0,-r);g.lineTo(travel,-r);
 g.ellipse(travel,0,r,r,0,-pi/2,pi/2);g.lineTo(0,r);
 stroke(g,ink,3.8);stroke(g,cream,2);
 if(r>=16&&d>=50){
  if(mode==='full'||mode==='auto'){
   g.beginPath();
   for(let i=1;i<=8;i++)for(let s=-1;s<=1;s+=2){
    const px=d*(i-.5)/8;
    g.moveTo(px-2,(r-4)*s);g.lineTo(px+1,(r-9)*s);
   }
   stroke(g,amber,1.6);
  }
  arrows(g,d,Math.min(10,r*.34,d*.11));
  if(inside)exits(g,d,r);
 }
 g.restore();
}
export function paintChargeTrail(g,x,y,tx,ty,radius,progress,mode='auto'){
 const dx=tx-x,dy=ty-y,d=Math.hypot(dx,dy),r=radius;
 if(mode==='off'||!valid(d,r,progress)||progress===0||progress===1)return;
 const head=d*progress,reach=Math.min(head,124);
 g.save();g.translate(x,y);g.rotate(Math.atan2(dy,dx));g.translate(head,0);
 g.lineJoin=g.lineCap='round';g.globalAlpha*=Math.min(1,progress*6,(1-progress)*5);
 // A tapered wake follows the server's position. No beam ahead of the stag.
 g.beginPath();g.moveTo(0,-r*.86);g.quadraticCurveTo(-reach*.2,0,-reach,0);
 g.quadraticCurveTo(-reach*.2,0,0,r*.86);g.closePath();fill(g,'#ff9d4266');
 for(let s=-1;s<=1;s+=2){
  const h=s*r;
  g.beginPath();g.moveTo(-reach,h*.61);
  g.quadraticCurveTo(-reach*.43,h*.52,0,h*.84);
  g.quadraticCurveTo(-reach*.44,h*.37,-reach,h*.61);
  fill(g,amber);stroke(g,cream,1.1);
 }
 if(mode==='full'||mode==='auto'){
  g.beginPath();
  for(let i=0;i<7;i++){
   const t=(progress*2+i/7)%1;
   const px=-reach*t,py=(i%2?1:-1)*r*(.3+t*.56),a=4*Math.sin(pi*t);
   g.moveTo(px-a,py);g.quadraticCurveTo(px,py,px,py-a*1.5);
   g.quadraticCurveTo(px,py,px+a,py);g.quadraticCurveTo(px,py,px,py+a*1.5);
   g.quadraticCurveTo(px,py,px-a,py);g.closePath();
  }
  stroke(g,'#9e471e',2.3);fill(g,cream);stroke(g,cream,.9);
 }
 g.restore();
}
