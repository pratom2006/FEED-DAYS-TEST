// The outer edge never moves. The rising gold ring is a clock, not a
// change to the server's hit radius. Draw on the ground before the actors.
const tau=Math.PI*2,ink='#481e36',coral='#ff6860',gold='#ffdb76',cream='#fff9d4';
function stroke(g,c,w){g.strokeStyle=c;g.lineWidth=w;g.stroke()}
function fill(g,c){g.fillStyle=c;g.fill()}
function circle(g,r){g.beginPath();g.ellipse(0,0,r,r,0,0,tau)}
function detailed(mode){return mode==='full'||mode==='auto'}

// Four crescents echo the marking on the Moon Stag's forehead.
function moons(g,r){
 g.save();g.rotate(Math.PI/4);
 for(let i=0;i<4;i++){
  g.beginPath();g.moveTo(r-10,-6);
  g.quadraticCurveTo(r+1,0,r-10,6);
  g.quadraticCurveTo(r-5,0,r-10,-6);
  stroke(g,ink,2);fill(g,gold);g.rotate(Math.PI/2);
 }
 g.restore();
}
// Double chevrons signal "move out" without relying on a colour change.
function escape(g,r){
 g.save();
 for(let i=0;i<4;i++){
  g.beginPath();
  for(let j=0;j<2;j++){
   const x=r-5-j*6;
   g.moveTo(x-4,-5);g.lineTo(x,0);g.lineTo(x-4,5);
  }
  stroke(g,ink,4);stroke(g,cream,2.1);g.rotate(Math.PI/2);
 }
 g.restore();
}
export function paintBossWarning(g,x,y,r,progress,inside,mode='auto'){
 if(!(r>0&&Number.isFinite(r)&&progress>=0&&progress<=1))return;
 g.save();g.translate(x,y);g.lineCap=g.lineJoin='round';
 circle(g,r);fill(g,inside?'#b5143969':'#cc284442');
 stroke(g,ink,5);stroke(g,coral,3);
 // Keep both the danger boundary and the timer visible even with FX off.
 const clock=r*(.26+.74*progress);
 circle(g,clock);fill(g,inside?'#ff5e4660':'#ff705038');
 stroke(g,ink,3.5);stroke(g,progress>.8?cream:gold,2);
 if(r>=28){
  if(detailed(mode)){
   // Fine gold ticks split the approach into equal sectors.
   g.beginPath();
   for(let i=1;i<16;i+=2){
    const a=i*tau/16,c=Math.cos(a),s=Math.sin(a);
    g.moveTo(c*(r-6),s*(r-6));g.lineTo(c*(r-2),s*(r-2));
   }
   stroke(g,cream,1.7);moons(g,r);
  }
  if(inside)escape(g,r);
 }
 g.restore();
}
export function paintBossImpact(g,x,y,r,phase,mode='auto'){
 if(mode==='off'||!(phase>=0&&phase<1&&r>0&&Number.isFinite(r)))return;
 const t=phase,u=1-(1-t)**3,reach=r*(.35+.65*u);
 g.save();g.translate(x,y);g.globalAlpha*=1-t*t;
 g.lineJoin='round';
 circle(g,r);fill(g,'#ff794331');stroke(g,coral,3*(1-t));
 circle(g,reach);stroke(g,ink,5-3*t);stroke(g,cream,3-2*t);
 if(detailed(mode)){
  // Short, tapering fractures spread behind a single shock front.
  g.save();
  for(let i=0;i<8;i++){
   g.rotate(tau/8);g.beginPath();
   const a=reach*(i%2?.94:.73);
   g.moveTo(.17*a,-2);g.lineTo(.5*a,-6);g.lineTo(a*.64,1);
   g.lineTo(a,-2);g.lineTo(.61*a,5);g.lineTo(.47*a,-1);
   g.lineTo(.17*a,2);g.closePath();
   stroke(g,ink,1.7);fill(g,gold);
  }
  g.restore();
  // Fragments move radially while gravity acts only along world Y.
  g.translate(0,-t*(1-t)*r*.86);g.rotate(.28);
  for(let i=0;i<8;i++){
   g.beginPath();
   const x=reach*(i%2?.66:.82);
   g.moveTo(x-4,1);g.lineTo(x,-4);g.lineTo(x+4,1);
   g.lineTo(x,4);g.closePath();
   fill(g,coral);stroke(g,ink,1.5);g.rotate(tau/8);
  }
 }
 g.restore();
}

// The second stomp has two escape routes. A single wide stroke covers the
// dangerous band exactly and leaves both the center and the far side open.
function moonBand(g,inner,outer,color){
 circle(g,(inner+outer)/2);stroke(g,color,outer-inner);
}
function exits(g,inner,outer){
 g.save();g.rotate(Math.PI/8);
 for(let i=0;i<8;i++){
  g.beginPath();
  for(const dir of [-1,1]){
   const edge=dir<0?inner:outer;
   for(let j=0;j<2;j++){
    const x=edge-dir*(6+j*6);
    g.moveTo(x-5*dir,-6);g.lineTo(x,0);g.lineTo(x-5*dir,6);
   }
  }
  stroke(g,ink,4.5);stroke(g,cream,2.4);
  g.rotate(Math.PI/4);
 }
 g.restore();
}
export function paintMoonWarning(g,x,y,inner,outer,t,inside,mode='auto'){
 if(!(inner>0&&inner<outer&&Number.isFinite(outer)&&t>=0&&t<=1))return;
 g.save();g.translate(x,y);g.lineCap=g.lineJoin='round';
 moonBand(g,inner,outer,inside?'#bd174598':'#bd214a73');
 circle(g,inner);fill(g,'#58fadc23');
 const mid=(inner+outer)/2;
 // Four arcs fill clockwise without moving either damage boundary.
 for(let i=0;i<4;i++){
  const start=(i-1)*tau/4;
  g.beginPath();g.ellipse(0,0,mid,mid,0,start,start+tau/4);
  stroke(g,'#521c49aa',6);
  if(t>0){
   g.beginPath();g.ellipse(0,0,mid,mid,0,start,start+t*tau/4);
   stroke(g,t>.8?cream:gold,3.6);
  }
 }
 for(const r of [inner,outer]){
  circle(g,r);stroke(g,ink,5.5);stroke(g,coral,3);
 }
 if(detailed(mode))moons(g,mid+6);
 if(outer-inner>=44)exits(g,inner,outer);
 g.restore();
}
export function paintMoonImpact(g,x,y,inner,outer,t,mode='auto'){
 if(mode==='off'||!(inner>0&&inner<outer&&Number.isFinite(outer)&&t>=0&&t<1))return;
 g.save();g.translate(x,y);g.globalAlpha*=1-t*t;
 const mid=(inner+outer)/2,delta=(outer-inner)/2*(1-(1-t)**3);
 moonBand(g,inner,outer,'#ff975da1');
 for(const r of [mid-delta,mid+delta]){
  circle(g,r);stroke(g,'#c43b59',7-3*t);stroke(g,cream,4-3*t);
 }
 if(detailed(mode)){
  g.rotate(t*.2);
  for(let i=0;i<16;i++){
   g.rotate(tau/16);
   const x=mid+(i%2?1:-1)*delta*.7,k=4+5*Math.sin(t*Math.PI);
   g.beginPath();g.moveTo(x-k,0);g.lineTo(x,-4);g.lineTo(x+k,0);g.lineTo(x,4);
   g.closePath();stroke(g,ink,2);fill(g,i%2?gold:cream);
  }
 }
 g.restore();
}
