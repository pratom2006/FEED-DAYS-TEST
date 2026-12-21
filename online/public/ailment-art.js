// A single, server-confirmed condition is drawn over the body. The compact
// glyphs are independent so every active countdown can remain visible.
const gold='#ffe45e',coral='#ff8b9a',green='#b7f476',blue='#7ae0ff',violet='#e5a1ff';
const ink='#292038',white='#fffce6',tau=2*Math.PI;
// A stationary badge remains readable with motion or combat effects off.
export function paintCriticalHeart(g,x,y){
 g.save();g.translate(x,y);g.lineJoin=g.lineCap='round';
 g.beginPath();g.moveTo(0,11);
 g.quadraticCurveTo(-13,2,-13,-4);g.quadraticCurveTo(-13,-11,-6,-11);
 g.quadraticCurveTo(-2,-11,0,-7);g.quadraticCurveTo(2,-11,6,-11);
 g.quadraticCurveTo(13,-11,13,-4);g.quadraticCurveTo(13,2,0,11);
 g.closePath();stroke(g,'#51142d',5);stroke(g,'#fff3e5',2.5);
 g.fillStyle='#f53256';g.fill();
 g.beginPath();g.moveTo(-8,-1);g.lineTo(-4,-1);g.lineTo(-2,-5);
 g.lineTo(1,4);g.lineTo(3,-1);g.lineTo(8,-1);stroke(g,'#fffdf5',2);
 g.restore();
}
// Stable gold cross and a small downward tip, also readable with effects off.
export function paintMendMarker(g,x,y){
 g.save();g.translate(x,y);g.lineJoin=g.lineCap='round';
 g.beginPath();g.moveTo(-5,10);g.lineTo(0,16);g.lineTo(5,10);
 g.closePath();g.fillStyle='#472708';g.fill();
 g.beginPath();g.moveTo(-4,-12);g.lineTo(4,-12);g.lineTo(4,-4);g.lineTo(12,-4);
 g.lineTo(12,4);g.lineTo(4,4);g.lineTo(4,11);g.lineTo(0,14);
 g.lineTo(-4,11);g.lineTo(-4,4);g.lineTo(-12,4);g.lineTo(-12,-4);
 g.lineTo(-4,-4);g.closePath();
 stroke(g,'#462604',5);stroke(g,'#fff7cf',2.5);
 g.fillStyle='#ffcf45';g.fill();
 g.beginPath();g.moveTo(-2,-9);g.lineTo(2,-9);stroke(g,'#fff6c6',2);
 g.beginPath();g.moveTo(-9,2);g.lineTo(-2,2);g.lineTo(-2,9);
 g.lineTo(0,11);g.lineTo(2,9);g.lineTo(2,2);g.lineTo(9,2);
 stroke(g,'#e69418',1.8);
 g.restore();
}
function stroke(g,c,w){
 g.strokeStyle=c;g.lineWidth=w;g.stroke();
}
function fill(g,c,edge=ink){
 g.fillStyle=c;g.fill();
 if(edge)stroke(g,edge,1.3);
}
function oval(g,x,y,w,h,c,edge){
 g.beginPath();g.ellipse(x,y,w,h,0,0,tau);fill(g,c,edge);
}
function star(g){
 g.beginPath();g.moveTo(0,-7);
 for(let i=1;i<10;i++){
  const a=i*tau/10,r=i%2?3.7:7.2;
  g.lineTo(r*Math.sin(a),-r*Math.cos(a));
 }
 g.closePath();fill(g,gold);
 oval(g,-1,-1,1.45,1.45,white,null);
}
function mute(g){
 g.beginPath();g.moveTo(-4,6);
 g.lineTo(-4,3.5);g.quadraticCurveTo(-7,3,-7,-1);
 g.quadraticCurveTo(-7,-6,0,-6);g.quadraticCurveTo(7,-6,7,-1);
 g.quadraticCurveTo(7,4,0,4);g.lineTo(-4,6);g.closePath();
 fill(g,'#fff3ef');
 for(let i=-1;i<=1;i++)oval(g,3.3*i,-1,1,1,ink,null);
 g.beginPath();g.moveTo(-5.8,-6);g.lineTo(5.7,5.9);
 stroke(g,ink,3.2);stroke(g,coral,2);
}
function lock(g){
 g.beginPath();g.moveTo(-4,0);g.lineTo(-4,-3);
 g.quadraticCurveTo(-4,-6.5,0,-6.5);
 g.quadraticCurveTo(4,-6.5,4,-3);g.lineTo(4,0);
 stroke(g,ink,3);stroke(g,white,1.8);
 g.beginPath();g.moveTo(-6,-1);g.lineTo(6,-1);
 g.lineTo(6,6);g.lineTo(-6,6);g.closePath();fill(g,green);
 oval(g,0,2.5,1.2,1.9,ink,null);
}
function down(g){
 g.beginPath();g.moveTo(-6,-4);g.lineTo(0,0);g.lineTo(6,-4);
 g.lineTo(6,.4);g.lineTo(0,4.4);g.lineTo(-6,.4);g.closePath();
 fill(g,blue);
}
function skull(g){
 g.beginPath();g.moveTo(-4,6);g.lineTo(-4,3.3);
 g.quadraticCurveTo(-7,3,-7,-1);g.quadraticCurveTo(-7,-7,0,-7);
 g.quadraticCurveTo(7,-7,7,-1);g.quadraticCurveTo(7,3,4,3.3);
 g.lineTo(4,6);g.closePath();fill(g,violet);
 for(let s=-1;s<=1;s+=2){
  oval(g,s*2.8,-.8,1.85,2.1,ink,null);
  g.beginPath();g.moveTo(s*1.45,4);g.lineTo(s*1.45,6);stroke(g,ink,1);
 }
}
function slow(g){
 g.translate(0,-3);down(g);g.translate(0,6);down(g);
}
const glyphs={stun:star,silence:mute,root:lock,slow,poison:skull};
export function paintAilmentIcon(g,key,x,y){
 if(!Object.hasOwn(glyphs,key))return;
 g.save();g.translate(x,y);g.lineJoin='round';
 glyphs[key](g);g.restore();
}
function dizzy(g,t,full){
 // Short arcs only at the sides of the head. The orbit turns through one
 // revolution and finishes exactly where the resting stars belong.
 const a=tau*t;
 for(let s=-1;s<=1;s+=2){
  g.save();g.scale(s,1);
  if(full){
   g.beginPath();g.moveTo(15,-35);
   g.quadraticCurveTo(35,-32,20,-17);stroke(g,ink,3);stroke(g,gold,1.5);
   oval(g,22-5*s*Math.cos(a),-24-5*s*Math.sin(a),2,2,white);
  }
  g.translate(25+4*s*Math.cos(a),-25+6*s*Math.sin(a));
  g.rotate(.3+s*a);star(g);g.restore();
 }
}
function vines(g,t,full){
 const reach=17+7*t;
 for(let s=-1;s<=1;s+=2){
  g.save();g.scale(s,1);
  g.beginPath();g.moveTo(-1,12);
  g.quadraticCurveTo(reach,16,reach,7);
  g.quadraticCurveTo(reach,3,reach-5,5);stroke(g,ink,5);stroke(g,'#88c950',2.8);
  if(full){
   g.beginPath();g.moveTo(reach-1,11);
   g.quadraticCurveTo(reach+4,5,reach+10,6);
   g.quadraticCurveTo(reach+8,14,reach-1,11);fill(g,green);
   g.beginPath();g.moveTo(7,13);g.lineTo(11,7);g.lineTo(14,14);
   g.closePath();fill(g,green);
  }
  g.restore();
 }
 g.translate(0,12);lock(g);
}
function bubble(g,x,y,r){
 oval(g,x,y,r,r,'#ce76ffbf');oval(g,x-.28*r,y-.28*r,.34*r,.34*r,white,null);
}
export function paintAilment(g,key,x,y,phase,detail){
 if(!(detail>0&&phase>=0&&phase<=1)||!Object.hasOwn(glyphs,key))return;
 const t=phase*(2-phase),peak=4*t*(1-t),full=detail>=2;
 g.save();g.translate(x,y);g.lineJoin=g.lineCap='round';
 if(key==='stun')dizzy(g,t,full);
 if(key==='root')vines(g,t,full);
 if(key==='silence'){
  g.translate(26,-15-5*t);
  const r=1.3+.18*peak;
  g.scale(r,r);mute(g);
  if(full)for(let i=-1;i<=1;i+=2){
   g.beginPath();g.moveTo(2*i,-8);g.lineTo(3*i,-10-2*peak);stroke(g,coral,1.6);
  }
 }
 if(key==='slow')for(let s=-1;s<=1;s+=2){
  g.save();g.translate(s*23,-11+t*17);
  if(full){
   g.beginPath();g.moveTo(-3,-10);g.lineTo(-3,-14-5*peak);
   g.moveTo(2,-8);g.lineTo(2,-11-3*peak);stroke(g,blue,1.7);
  }
  slow(g);g.restore();
 }
 if(key==='poison'){
  if(full){
   bubble(g,-29,2-16*t,3.4);
   bubble(g,31,6-11*t,3);
   bubble(g,23,-12-15*t,3.5);
  }
  bubble(g,-21,9-12*t,5);
  g.translate(22,4-t*15);skull(g);
 }
 g.restore();
}
