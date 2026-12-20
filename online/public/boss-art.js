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
