// World-space support emblems. Draw the footprint behind the party, then
// the side motifs in front. Both passes use the same confirmed event clock.
const colors={
 leaf:['#275b39','#88e95b','#f6ff99'],dew:['#246687','#66f1dd','#d9ffff'],
 mend:['#15674d','#51efa3','#e1ffed'],bloom:['#aa4365','#ff93ba','#ffec95'],
 flow:['#34409a','#6b9eff','#e6f5ff'],renew:['#237251','#52dfa8','#c9ff83'],
 spring:['#295697','#52cfff','#defcff'],ward:['#514a9d','#999aff','#eeebff'],
 rally:['#a23730','#ff8042','#fff68a'],shield:['#166e97','#54e7ff','#fffac2'],
 cleanse:['#745b99','#e8bcff','#fffef3']
};
const tau=Math.PI*2;
function fill(g,c,edge){
 g.fillStyle=c;g.fill();
 if(edge)stroke(g,edge,1.25);
}
function stroke(g,c,width){
 g.lineWidth=width;g.strokeStyle=c;g.stroke();
}
function oval(g,x,y,w,h,c,edge,tilt=0){
 g.beginPath();g.ellipse(x,y,w,h,tilt,0,tau);fill(g,c,edge);
}
function shine(g,x,y,r,p){
 g.beginPath();g.moveTo(x,y-r*1.2);
 g.quadraticCurveTo(x+.1*r,y-.1*r,x+r,y);
 g.quadraticCurveTo(x+.1*r,y+.1*r,x,y+r*1.2);
 g.quadraticCurveTo(x-.1*r,y+.1*r,x-r,y);
 g.quadraticCurveTo(x-.1*r,y-.1*r,x,y-r*1.2);
 fill(g,'#ffffee',p[0]);
}
function leaf(g,p){
 g.beginPath();g.moveTo(-5,5);
 g.quadraticCurveTo(-9,-5,6,-7);
 g.quadraticCurveTo(7,6,-5,5);
 fill(g,p[1],p[0]);
 g.beginPath();g.moveTo(-6,7);g.quadraticCurveTo(-1,0,3,-3);stroke(g,p[2],1.7);
}
function drop(g,p){
 g.beginPath();g.moveTo(0,-8);
 g.quadraticCurveTo(11,6,0,6);g.quadraticCurveTo(-11,6,0,-8);
 fill(g,p[1],p[0]);oval(g,-2,1,1.4,2.2,p[2],null,.4);
}
function flower(g,p){
 for(let i=0;i<5;i++){
  const a=i*tau/5;
  oval(g,4.2*Math.cos(a),4.2*Math.sin(a),3.6,2.8,p[1],p[0],a);
 }
 oval(g,0,0,3.2,3.2,p[2],p[0]);
}
function badge(g,p){
 g.beginPath();g.moveTo(-7,-5);g.lineTo(0,-8);g.lineTo(7,-5);
 g.quadraticCurveTo(7,5,0,9);g.quadraticCurveTo(-7,5,-7,-5);
 fill(g,p[1],p[0]);
 g.beginPath();g.moveTo(-4,-3);g.lineTo(0,-5);g.lineTo(4,-3);
 g.quadraticCurveTo(4,2,0,5);g.closePath();fill(g,p[2]);
}
function star(g,p){
 g.beginPath();g.moveTo(0,-8);
 for(let i=1;i<10;i++){
  const a=i*tau/10,r=i%2?4:8;
  g.lineTo(Math.sin(a)*r,-Math.cos(a)*r);
 }
 g.closePath();fill(g,p[2],p[0]);
 oval(g,0,0,2,2,'#fff');
}
function ground(g,key,p,t,full){
 const spread=1-(1-t)**3,r=20+spread*12;
 g.translate(0,14);
 if(key==='bloom'&&full){
  for(let i=0;i<8;i++){
   const a=i*tau/8+t*.65;
   oval(g,r*.84*Math.cos(a),r*.31*Math.sin(a),10,4,p[1]+'c5',p[2],Math.sin(2*a)*.4);
  }
 }
 if(key==='ward'){
  g.beginPath();
  for(let i=0;i<6;i++){
   const a=i*tau/6,x=r*Math.cos(a),y=.36*r*Math.sin(a);
   if(i)g.lineTo(x,y);else g.moveTo(x,y);
  }
  g.closePath();
 }else{
  g.beginPath();g.ellipse(0,0,r,r*.36,0,0,tau);
 }
 fill(g,p[1]+'36');stroke(g,p[0],3.8);stroke(g,p[1],2.2);
 if(!full)return;
 const pulse=key==='spring'||key==='renew'?Math.sin(t*tau*2):0;
 const inner=r*.76+2*pulse;
 g.beginPath();g.ellipse(0,0,inner,inner*.35,0,0,tau);
 stroke(g,p[2],1.3);
 for(let i=0;i<4;i++){
  const a=tau*(i*.25+t*.21);
  oval(g,r*Math.cos(a),r*.36*Math.sin(a),2.4,1.7,p[2]);
 }
}
function aura(g,key,p,t,full){
 const u=t*(2-t),pulse=Math.sin(t*Math.PI);
 // Even at peak, the central 32 px around the eyes are clear.
 for(let side=-1;side<=1;side+=2){
  g.save();g.scale(side,1);
  const lift=side===1?u:t;
  const y=7-lift*34,x=24+pulse*5;
  if(key==='shield'){
   // A high dome that settles down onto the footprint. This is the cast,
   // distinct from the directional flash when a later blow is absorbed.
   const w=24+8*pulse;
   g.beginPath();g.moveTo(0,-38);
   g.quadraticCurveTo(w+14,-34,w-6,12);
   g.quadraticCurveTo(w+3,-30,0,-38);
   fill(g,p[1]+'86');stroke(g,p[1],1.6);
   g.translate(w-1,-6-9*pulse);g.rotate(.35-t*.7);star(g,p);
  }else if(key==='ward'){
   if(full)for(let i=0;i<3;i++){
    const a=-29+i*15,b=23+5*pulse;
    g.beginPath();g.moveTo(b,a);g.lineTo(b+5,a+3);g.lineTo(b+5,a+10);
    g.lineTo(b,a+13);g.lineTo(b-5,a+10);g.lineTo(b-5,a+3);
    g.closePath();fill(g,p[1]+'54',p[2]);
   }
   g.translate(x,3-16*u);badge(g,p);
  }else if(key==='rally'){
   g.translate(x,y);
   for(let i=0;i<(full?2:1);i++){
    g.beginPath();g.moveTo(-7,0);g.lineTo(0,-7);g.lineTo(7,0);
    g.lineTo(7,6);g.lineTo(0,0);g.lineTo(-7,6);g.closePath();
    fill(g,i?p[1]:p[2],p[0]);g.translate(0,9);
   }
  }else if(key==='cleanse'){
   // A pair of feathers opens outwards as the last motes lift away.
   g.translate(19,5-15*u);g.rotate(-.45*pulse);
   g.beginPath();g.moveTo(0,0);
   g.quadraticCurveTo(0,-10,19,-14);
   g.quadraticCurveTo(16,-5,10,-4);g.lineTo(14,-3);
   g.quadraticCurveTo(10,4,0,0);fill(g,p[2],p[0]);
   if(full)shine(g,10,-18+5*t,4,p);
  }else if(key==='renew'||key==='flow'){
   const mana=key==='flow';
   g.beginPath();g.moveTo(19,11);
   g.quadraticCurveTo(44+4*pulse,y+7,23,y-3);
   g.quadraticCurveTo(37,y+8,19,11);fill(g,p[1],p[2]);
   g.translate(24,y-2);
   if(mana)shine(g,0,0,6,p);
   else{g.rotate(1.5*t-.5);leaf(g,p)}
  }else if(key==='mend'){
   g.translate(x,y);
   g.beginPath();g.moveTo(-7,0);g.lineTo(7,0);g.moveTo(0,-7);g.lineTo(0,7);
   stroke(g,p[0],7);stroke(g,p[2],4);
  }else if(key==='spring'){
   for(let i=0;i<(full?3:1);i++){
    const r=5-i;
    const bx=x+(i%2?6:-1),by=y+i*8;
    oval(g,bx,by,r,r,p[1]+'86',p[2]);
    oval(g,bx-1,by-1,1.3,1.3,'#fff');
   }
  }else{
   g.translate(x,y);
   if(key==='leaf'){g.rotate(-1.2+t*2);leaf(g,p)}
   if(key==='dew')drop(g,p);
   if(key==='bloom'){g.rotate(.8*t);flower(g,p)}
  }
  g.restore();
  if(full)shine(g,side*(35+5*pulse),-28+lift*38,2+1.7*pulse,p);
 }
}
export function paintSupport(g,key,x,y,age,detail,layer){
 if(!(detail>0&&age>=0&&age<680)||!Object.hasOwn(colors,key)||
    layer!=='ground'&&layer!=='aura')return;
 const t=age/680;
 g.save();g.translate(x,y);
 g.globalAlpha*=Math.min(1,.55+5*t,2.2*(1-t));
 g.lineJoin=g.lineCap='round';
 if(layer==='ground')ground(g,key,colors[key],t,detail>=2);
 else aura(g,key,colors[key],t,detail>=2);
 g.restore();
}
