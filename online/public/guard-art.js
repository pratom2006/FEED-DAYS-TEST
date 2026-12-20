// The caller anchors this layer at the visible hips after placing the rider.
// Local +X points back to the source of the confirmed blow.
const ward={edge:'#156784',halo:'#5cddff',light:'#e9ffff',glass:'#49ddff59'};
const barding={edge:'#954726',halo:'#ffbd42',light:'#fffbc4',glass:'#ffb73f57'};
const ember={edge:'#bb382f',halo:'#ff7951',light:'#fff5be'};

function glint(g,x,y,r,color){
 g.beginPath();g.moveTo(x+r,y);
 g.quadraticCurveTo(x,y,x,y-r*1.26);
 g.quadraticCurveTo(x,y,x-r,y);
 g.quadraticCurveTo(x,y,x,y+r*1.26);
 g.quadraticCurveTo(x,y,x+r,y);
 g.fillStyle=color.light;g.fill();
 g.strokeStyle=color.edge;g.lineWidth=.85;g.stroke();
}

function barrier(g,x,h,color,t,full){
 // The glass hugs the rim. Keep the centre clear of the face and hands.
 const end=x-h*.39;
 g.beginPath();g.moveTo(end,-h);
 g.quadraticCurveTo(x+h*.39,0,end,h);
 if(full){
  g.quadraticCurveTo(x-h*.24,0,end,-h);
  g.fillStyle=color.glass;g.fill();
  g.beginPath();g.moveTo(end,-h);
  g.quadraticCurveTo(x+h*.39,0,end,h);
  g.strokeStyle=color.edge;g.lineWidth=4.6;g.stroke();
 }
 g.strokeStyle=color.halo;g.lineWidth=full?3.2:2.8;g.stroke();
 g.strokeStyle=color.light;g.lineWidth=1.2;g.stroke();
 if(full){
  // Two points of light run along the bow as it disperses.
  const u=.28+.68*t;
  const gx=x-h*.39*u*u;
  glint(g,gx,h*u,2.6,color);
  glint(g,gx,-h*u,2.6,color);
 }
 // The horse armour has a diamond-shaped clasp, the party shield a star.
 if(color===barding){
  g.beginPath();g.moveTo(x-4,0);g.lineTo(x,-5);
  g.lineTo(x+4,0);g.lineTo(x,5);g.closePath();
  g.fillStyle=color.light;g.fill();
  g.strokeStyle=color.edge;g.lineWidth=1.2;g.stroke();
  if(full)glint(g,x,0,2.2,color);
 }else glint(g,x,0,full?5:3.5,color);
}

function hit(g,t,full){
 const strength=1-t*t;
 if(full){
  // Short, tapered shards fan towards the source, away from the player.
  for(let i=-2;i<=2;i++){
   const angle=i*.73,tip=5+(i%2?11:15)*t;
   const base=tip-(i%2?5:8)*strength,w=2*strength;
   g.save();g.rotate(angle);
   g.beginPath();g.moveTo(tip,0);g.lineTo(base+2*strength,w);
   g.lineTo(base,0);g.lineTo(base+2*strength,-w);g.closePath();
   g.fillStyle=ember.light;g.fill();
   g.strokeStyle=ember.edge;g.lineWidth=1.2;g.stroke();
   g.restore();
  }
 }
 g.beginPath();g.ellipse(0,0,3+8*t,4+10*t,0,0,2*Math.PI);
 g.lineWidth=2.6*strength;g.strokeStyle=ember.halo;g.stroke();
 glint(g,0,0,(full?7:5)*strength,ember);
}

export function paintGuard(g,dir,age,hurt,shield,horse,mounted,detail){
 if(!detail||!(age>=0&&age<320)||!Number.isInteger(dir)||dir<0||dir>7||
    !(hurt||shield||horse))return;
 const full=detail>=2,t=age/320,spread=t*(2-t);
 const angle=((dir+4)%8)*Math.PI/4;
 g.save();g.lineJoin=g.lineCap='round';
 g.translate(0,mounted?-1:-7);g.rotate(angle);
 g.globalAlpha*=Math.min(1,(1-t)*1.65);
 const x=(mounted?33:25)+4*spread,h=(mounted?22:17)*(1+spread*.24);
 if(horse)barrier(g,x,h,barding,spread,full);
 if(shield)barrier(g,horse?x-9:x,horse?h*.79:h,ward,spread,full);
 if(hurt){
  // A northern hit clips the hairline rather than crossing the eyes.
  // Compress it along the incoming axis to keep clear of the nameplate.
  if(dir===2){
   g.translate(mounted?30:24,9);g.scale(.59,.81);
  }else if(dir===1||dir===3){
   g.translate(mounted?23:20,dir===1?-6:6);g.scale(.86,.86);
  }else g.translate(mounted?18:15,0);
  hit(g,spread,full);
 }
 g.restore();
}
