// Transient canvas effects only. The caller owns the clocks and world position.
const fxInk={
 none:'#db753b',sword:'#ee9131',staff:'#10b3a5',dagger:'#4284d5',
 dual:'#438cc5',greatsword:'#d87137',spear:'#169792',bow:'#d59625'
};
const fxCore='#ffffe7';
// Projected offsets of the weapon tips on the third animation frame.
const fxSpearSide=[2,2,9,1,-2,-1,3,4];
const fxDaggerSide=[1,2,6,6,3,6,9,5];
const fxCrystalReach=[40,29,26,35,40,31,34,41],fxCrystalSide=[-9,-6,20,21,9,13,12,6];
function fxSpark(g,x,y,r,ink){
 g.beginPath();g.moveTo(x-r,y);
 g.quadraticCurveTo(x,y,x,y-r*1.24);
 g.quadraticCurveTo(x,y,x+r,y);
 g.quadraticCurveTo(x,y,x,y+r*1.24);
 g.quadraticCurveTo(x,y,x-r,y);
 g.fillStyle=fxCore;g.fill();
 g.strokeStyle=ink;g.lineWidth=.85;g.stroke();
}
function fxRing(g,x,y,w,h,ink,weight){
 g.beginPath();g.ellipse(x,y,w,h,0,0,Math.PI*2);
 g.lineWidth=weight;g.strokeStyle=ink;g.stroke();
}
// A curved, tapered ribbon. The normal points toward the target.
function fxSweep(g,x,y,span,curve,width,ink){
 g.beginPath();g.moveTo(x-curve,y-span);
 g.quadraticCurveTo(x+curve+width,y,x-curve,y+span);
 g.quadraticCurveTo(x+curve-width,y,x-curve,y-span);
 g.fillStyle=ink;g.fill();
}
function fxStreak(g,x,y,length,w,ink){
 g.beginPath();g.moveTo(x-length,y);g.lineTo(x-length*.25,y-w);
 g.lineTo(x,y);g.lineTo(x-length*.25,y+w);g.closePath();
 g.fillStyle=ink;g.fill();
}
function fxEnabled(weapon,dir,t,detail){
 return detail>0&&t>0&&t<1&&Number.isInteger(dir)&&dir>=0&&dir<8&&Object.hasOwn(fxInk,weapon);
}

export function paintWeaponFX(g,weapon,dir,phase,left=false,detail=2){
 if(!fxEnabled(weapon,dir,phase,detail)||phase<=.36)return;
 if((weapon==='bow'||weapon==='staff')&&phase<.5)return;
 // Ease in near the end of windup, release on frame three, then dissipate.
 const u=(phase-.36)/.64,peak=Math.min(1,u/.42,(1-u)/.47);
 const full=detail>=2,ink=weapon==='dual'&&left?'#b96d9a':fxInk[weapon];
 g.save();g.globalAlpha*=peak;
 g.translate(0,-4);g.rotate(dir*Math.PI/4);
 if(weapon==='sword'||weapon==='greatsword'||weapon==='dual'){
  const heavy=weapon==='greatsword',pair=weapon==='dual';
  const turn=pair?(left?1:-1):(dir===0||dir===1?1:-1);
  const span=(heavy?31:pair?21:25)*(.6+.4*peak);
  const radius=(heavy?50:pair?39:42)+u*3;
  const width=heavy?7:pair?4:5;
  // Mirror the two hands about the attack axis.
  g.rotate(turn*(1.05*u-.58)+(pair?-turn*.27:heavy?.03:.14));
  fxSweep(g,radius,0,span,span*.38,width,ink);
  fxSweep(g,radius+.4,0,span*.94,span*.32,width*.55,fxCore);
  if(full){
   fxSweep(g,radius-width-2,-turn*4,span*.66,span*.25,1.35,fxCore);
   fxSpark(g,radius-1,turn*span*.34,heavy?5:3.6,ink);
  }
 }else if(weapon==='dagger'||weapon==='spear'){
  const lance=weapon==='spear',x=(lance?49:36)+6*(u-.4);
  const y=lance?fxSpearSide[dir]:fxDaggerSide[dir];
  // Long thrusts leave converging streaks, short jabs a compact glint.
  for(const s of [-1,1]){
   const edge=y+s*(lance?6:4);
   fxStreak(g,x,edge,lance?28:16,1.85,ink);
   fxStreak(g,x-1,edge,lance?23:13,.86,fxCore);
  }
  if(full){
   fxSpark(g,x+1,y,lance?4:5,ink);
   if(lance)fxRing(g,x-10,y,3.5,9+3*u,fxCore,1.15);
  }
 }else if(weapon==='bow'){
  // Expanding air pulse at the grip. The actual arrow travels separately.
  const t=(phase-.5)*2;
  if(dir>4)g.translate(dir===6?0:7,dir===5?-7:dir===6?-13:7);
  const x=23+t*10,r=4+t*13;
  fxRing(g,x,0,r*.41,r,ink,2.7);fxRing(g,x,0,r*.41,r,fxCore,1.35);
  if(full){
   for(const s of [-1,1])fxSpark(g,x+4,s*(r+1),3,ink);
   fxRing(g,x+5,0,r*.24,r*.68,fxCore,1);
  }
 }else if(weapon==='staff'){
  // The crystal sits off-axis from the hands at each projected facing.
  const x=fxCrystalReach[dir],y=fxCrystalSide[dir];
  const r=9+8*u;
  fxRing(g,x,y,r,r,ink,2.6);fxRing(g,x,y,r,r,fxCore,1.15);
  if(full)for(let k=0;k<3;k++){
   const a=u*1.7+k*Math.PI*2/3;
   fxSpark(g,x+r*Math.cos(a),y+r*Math.sin(a),3.9,ink);
  }
 }else{
  const x=(dir>4?31:18)+u*9;
  fxSweep(g,x,7,10,6,4,ink);fxSweep(g,x,7,9,5,2,fxCore);
  if(full)fxSweep(g,x+5,7,6,3,1.8,fxCore);
 }
 g.restore();
}

export function paintImpact(g,weapon,dir,t,detail=2){
 if(!fxEnabled(weapon,dir,t,detail))return;
 const ink=fxInk[weapon],peak=Math.min(1,t*4,(1-t)/.7),travel=t*(2-t);
 const heavy=weapon==='greatsword',magic=weapon==='staff',full=detail>=2;
 const size=heavy?1.3:weapon==='dagger'?.8:1;
 g.save();g.globalAlpha*=peak;g.rotate(dir*Math.PI/4);g.scale(size,size);
 if(full){
  if(magic||weapon==='none'||weapon==='bow'){
   const r=4+(magic?19:14)*travel;
   fxRing(g,0,0,r,r,ink,2.4);fxRing(g,0,0,r,r,fxCore,1);
  }
  const count=heavy?7:weapon==='bow'||weapon==='spear'?3:5;
  for(let i=0;i<count;i++){
   const a=count===3?(i-1)*.69:i*Math.PI*2/count+.3;
   const radius=6+(i%2?16:19)*travel;
   g.save();g.rotate(a);
   if(magic)fxSpark(g,radius,0,2.8,ink);
   else{
    fxStreak(g,radius,0,8*peak,1.9,ink);
    fxStreak(g,radius-1,0,5*peak,1,fxCore);
   }
   g.restore();
  }
 }
 if(weapon==='sword'||weapon==='dual'||heavy){
  g.rotate(-.7);
  fxSweep(g,0,0,15*peak,1,4,ink);fxSweep(g,0,0,14*peak,1,2,fxCore);
  if(weapon==='dual'){g.rotate(1.4);fxSweep(g,0,0,12*peak,1,3,'#bd679a')}
 }
 fxSpark(g,0,0,(magic?9:7)*peak,ink);
 g.restore();
}
