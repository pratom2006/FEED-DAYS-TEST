// One confirmed cast, drawn in world space. The endpoint is already hit at
// age zero. Trails shrink toward it, never scheduling a second impact.
const tau=Math.PI*2,cream='#ffffec';
const palettes={
 spark:['#ab3428','#ff802a','#ffef72'],rush:['#12695f','#2fe6aa','#dbffd5'],
 wave:['#294899','#59a9ff','#dcffff'],frost:['#205b98','#61dbff','#f0ffff'],
 ray:['#b7731a','#ffcc46','#ffffe0'],quake:['#6e3727','#f6a34c','#ffef96'],
 star:['#a34278','#ff96a8','#fff083'],lunar:['#473197','#a888ff','#e2faff']
};
function fill(g,c,edge){
 g.fillStyle=c;g.fill();
 if(edge){g.lineWidth=1.25;g.strokeStyle=edge;g.stroke()}
}
function ring(g,x,y,w,h,c,weight){
 g.beginPath();g.ellipse(x,y,w,h,0,0,tau);
 g.lineWidth=weight;g.strokeStyle=c;g.stroke();
}
function twinkle(g,x,y,r,c){
 g.beginPath();g.moveTo(x,y-r*1.35);
 g.quadraticCurveTo(x+r*.1,y-r*.18,x+r,y);
 g.quadraticCurveTo(x+r*.1,y+r*.18,x,y+r*1.35);
 g.quadraticCurveTo(x-r*.1,y+r*.18,x-r,y);
 g.quadraticCurveTo(x-r*.1,y-r*.18,x,y-r*1.35);
 fill(g,cream,c);
}
function ribbon(g,x,y,span,bend,width,c){
 g.beginPath();g.moveTo(x-bend,y-span);
 g.quadraticCurveTo(x+bend+width,y,x-bend,y+span);
 g.quadraticCurveTo(x+bend-width,y,x-bend,y-span);
 fill(g,c);
}
function streak(g,d,y,w,color){
 g.beginPath();g.moveTo(-d,y);g.lineTo(0,y-w);g.lineTo(w*1.8,y);
 g.lineTo(0,y+w);g.closePath();fill(g,color);
}
function flame(g,x,y,r){
 g.save();g.translate(x,y);g.scale(r,r);
 g.beginPath();g.moveTo(-.95,-.75);
 g.quadraticCurveTo(-.87,-.45,-.55,-.4);
 g.quadraticCurveTo(-.75,-1.16,.12,-1.8);
 g.quadraticCurveTo(.04,-1,.64,-.55);
 g.lineTo(.82,-.97);
 g.quadraticCurveTo(1.5,.79,0,.89);
 g.quadraticCurveTo(-1.24,.82,-.95,-.75);
 g.fillStyle='#ff7930';g.fill();g.lineWidth=1.4/r;g.strokeStyle='#ad3428';g.stroke();
 g.beginPath();g.moveTo(-.14,-.83);
 g.quadraticCurveTo(1.01,.46,.03,.7);
 g.quadraticCurveTo(-.89,.54,-.14,-.83);
 fill(g,'#fff26f');
 g.restore();
}
function ice(g,u,full,p){
 ring(g,0,9,18+u*15,7+u*5,p[1],2);
 // Ice crystals grow outwards, leaving a gap over the target's face.
 for(let i=-1;i<=1;i++){
  const h=(i?20:10)*(1+u*.82),x=i*(15+u*5);
  g.save();g.translate(x,10);g.rotate(i*.38);
  g.beginPath();g.moveTo(-7,-h*.36);g.lineTo(0,-h);
  g.lineTo(7,-h*.36);g.lineTo(0,2);g.closePath();fill(g,p[1],p[0]);
  if(full){
   g.beginPath();g.moveTo(-6,-h*.37);g.lineTo(0,-h+2);
   g.lineTo(0,-2);g.closePath();fill(g,p[2]);
   if(i)twinkle(g,0,-h,4,p[0]);
  }
  g.restore();
 }
}
function directed(g,key,p,d,t,u,full){
 // Local +X is the cast direction. Trim the beam at the caster's hand.
 const tail=Math.max(0,d-26)*(1-t*t),w=1-t;
 if(key==='rush'){
  const reach=(7+u*18),h=13+10*u;
  for(let i=0;i<(full?3:1);i++){
   const x=reach-i*13;
   ring(g,x,0,h*.36-i,h-i*3,p[0],3.8-i*.7);
   ring(g,x,0,h*.36-i,h-i*3,p[2],2-i*.5);
  }
  if(full)for(let i=-1;i<=1;i+=2)streak(g,tail,i*9,2.5*w,p[1]);
 }else if(key==='wave'){
  g.rotate(-.5+t*.86);
  const x=5+21*u,span=27+13*u;
  ribbon(g,x,0,span,22,10*w+2,p[0]);
  ribbon(g,x+.5,0,span-2,22,9*w+1,p[1]);
  ribbon(g,x+2,0,span-4,22,5*w,p[2]);
  if(full){
   ribbon(g,x-11,-5,span*.82,16,2.3*w,p[2]);
   twinkle(g,x-3,span*.46,6,p[0]);
  }
 }else if(key==='ray'){
  if(tail>0){
   streak(g,tail,0,7*w,p[0]);streak(g,tail,0,6*w,p[1]);
   streak(g,tail,0,3*w,cream);
   if(full)for(let i=1;i<=2;i++){
    const x=-tail*i/3,h=(10+u*7)*w;
    ring(g,x,0,h*.33,h,p[1],2);twinkle(g,x,-h,3,p[0]);
   }
  }
  twinkle(g,0,0,12+4*u,p[0]);
 }else{
  if(tail>0){
   streak(g,tail*w,0,6*w,p[1]);
   streak(g,tail*w,0,3*w,p[2]);
  }
  g.rotate(-.42+t*.72);g.translate(-12*u,-13*u);
  flame(g,1,0,11-4*t);
  if(full)for(let i=0;i<5;i++){
   const a=i*tau/5,r=14+u*(i%2?24:16);
   flame(g,Math.cos(a)*r,Math.sin(a)*r,4.3-2*t);
  }
 }
}
function quake(g,r,u,t,p,full){
 const reach=36+(r-36)*u;
 // Fractures spread from the target. Stones rise and fall under gravity.
 const n=full?7:4;
 for(let i=0;i<n;i++){
  const angle=i*tau/n+.27;
  g.save();g.rotate(angle);
  const bend=(i%2?1:-1)*reach*.068;
  g.beginPath();g.moveTo(13,-2);
  g.lineTo(.39*reach,bend-2);g.lineTo(.54*reach,-bend-1.5);
  g.lineTo(.82*reach,bend*.7);g.lineTo(.57*reach,-bend+2);
  g.lineTo(.4*reach,bend+3);g.lineTo(13,3);g.closePath();
  g.globalAlpha*=.78;fill(g,p[1],p[0]);g.restore();
  if(full){
   const x=(10+reach*.52)*Math.cos(angle),y=(10+reach*.52)*Math.sin(angle)-64*t*(1-t);
   g.beginPath();g.moveTo(x-5,y);g.lineTo(x-3,y-5);g.lineTo(x+3,y-4);
   g.lineTo(x+5,y+3);g.lineTo(x-1,y+5);g.closePath();fill(g,'#c78b58',p[0]);
   g.beginPath();g.moveTo(x-4,y);g.lineTo(x-3,y-4);
   g.lineTo(x+3,y-3);g.closePath();fill(g,p[2]);
  }
 }
 ring(g,0,0,reach,reach,p[2],3-2*t);
}
function meteor(g,x,y,r,p,t){
 g.save();g.translate(x,y);g.rotate(2.36);
 const d=r*(4-3*t);
 streak(g,d,0,r*.6,p[1]);streak(g,d,0,r*.26,cream);
 g.rotate(.2+t);
 g.beginPath();
 for(let i=0;i<10;i++){
  const a=i*tau/10,b=i%2?r*.51:r;
  if(!i)g.moveTo(b,0);else g.lineTo(Math.cos(a)*b,Math.sin(a)*b);
 }
 g.closePath();fill(g,p[2],p[0]);g.restore();
}
function crescent(g,x,y,r,p,a){
 g.save();g.translate(x,y);g.rotate(a);
 g.beginPath();g.moveTo(0,-r);
 g.quadraticCurveTo(-r*.98,-.94*r,-r*.98,0);
 g.quadraticCurveTo(-r*.98,.94*r,0,r);
 g.quadraticCurveTo(-r*1.17,0,0,-r);
 fill(g,p[2],p[0]);g.restore();
}
function field(g,key,p,r,t,u,full,layer){
 // Ground rings, cracks and orbiting stars pass beneath names and HP bars.
 // Only the central star or crescent flashes in front of the victim.
 const moon=key==='lunar',wave=38+(r-38)*u;
 if(layer!=='ground'&&key!=='quake'){
  if(moon){
   crescent(g,0,0,26+10*u,p,.55+u*1.9);
   if(full)twinkle(g,14,-17,8-3*t,p[0]);
  }else meteor(g,5,2,14-5*t,p,t);
 }
 if(layer==='impact')return;
 ring(g,0,0,r,r,p[0],3.4);ring(g,0,0,r,r,p[1],1.8);
 if(key==='quake'){quake(g,r,u,t,p,full);return}
 ring(g,0,0,wave,wave,p[2],2.5-t);
 if(full)for(let i=0;i<6;i++){
  const a=tau*i/6+(moon?t:-.3),dx=Math.cos(a),dy=Math.sin(a);
  twinkle(g,r*dx,r*dy,5,p[0]);
  if(i%2)twinkle(g,wave*dx,wave*dy,7-3*t,p[0]);
  else if(moon)crescent(g,wave*dx,wave*dy,10,p,a+Math.PI);
  else meteor(g,wave*dx,wave*dy,7,p,t);
 }
}
export function paintSkill(g,key,sx,sy,x,y,radius,age,detail=2,layer){
 if(!Object.hasOwn(palettes,key)||!(age>=0&&age<520)||!(detail>0))return;
 const area=key==='star'||key==='quake'||key==='lunar';
 if(!area&&layer==='ground')return;
 if(area&&!(radius>0&&Number.isFinite(radius)))return;
 const t=age/520,u=t*(2-t),full=detail>=2,p=palettes[key];
 g.save();g.translate(x,y);g.lineJoin='round';
 g.globalAlpha*=Math.min(1,1.72*(1-t));
 if(area)field(g,key,p,radius,t,u,full,layer);
 else if(key==='frost')ice(g,u,full,p);
 else{
  g.translate(0,-6);g.rotate(Math.atan2(y-sy,x-sx));
  directed(g,key,p,Math.hypot(x-sx,y-sy),t,u,full);
 }
 g.restore();
}
