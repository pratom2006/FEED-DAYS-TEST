import {ailmentMotion} from './ailment-motion.js?v=4.99.0';
import {supportMotion} from './support-motion.js?v=4.99.0';
import {skillMotion} from './skill-motion.js?v=4.99.0';
import {paintGuard} from './guard-art.js?v=4.99.0';
import {paintWeaponFX,paintImpact} from './combat-fx.js';
import {heroGait} from './hero-gait.js?v=4.99.0';
import {crabGear,wearsSapphire} from './stats.js?v=4.99.0';
// Shared appearance bits. No item IDs or inventory data leave the server.
export const slots=['head','armor','arms','pants','feet','neck','ring','cape','wings'];
// Keep the original presence bits even for the sapphire variants.
const shellArmor=1<<10,clawRing=1<<11;
export function appearance(gender,equipment){
 let mask=gender==='หญิง'?1:0;
 if(equipment)for(let i=0;i<slots.length;i++)if(equipment[slots[i]])mask|=2<<i;
 if(wearsSapphire(equipment,crabGear[1]))mask|=shellArmor;
 if(wearsSapphire(equipment,crabGear[0]))mask|=clawRing;
 return mask;
}
// Both the wearer and observers read the same public appearance bits.
export function sapphireLook(look){
 return (look&(shellArmor|clawRing))===(shellArmor|clawRing);
}
export function direction(dx,dy){
 return dx||dy?(Math.round(Math.atan2(dy,dx)*4/Math.PI)+8)%8:2;
}
// Staff stays upright for gathering, then points along the projected cast.
// The hand, crystal and light all use the same local coordinate system.
export function castPose(dir,frame){
 const a=dir*Math.PI/4,dx=Math.cos(a),dy=Math.sin(a);
 const side=dy<-.1?1:dy>.1?-1:Math.sign(dx);
 const reach=[0,3,5,Math.abs(dy)<.1?9:13,8][frame];
 const x=dx*reach+side*[0,11,12,6,8][frame];
 const y=[0,-5,-11,-6,-4][frame]+dy*reach*.65;
 const tilt=frame===3?Math.atan2(dx*1.05+side*.36,.42-dy*.9)
    :side*[0,.52,.35,0,.62][frame];
 return {x,y,tilt};
}
// Pull back along the facing axis before extending the right hand.
export function thrustPose(dir,frame){
 const a=dir*Math.PI/4,x=Math.cos(a),y=Math.sin(a);
 const high=y<-.1;
 const reach=[0,4,-3,high?18:15,6][frame],side=[0,9,11,high?(x<-.1?1:9):6,8][frame];
 // Lift the point clear of the head on north-facing windups.
 const tilt=high&&frame!==3?[0,1.15,1.47,0,1.02][frame]:a+Math.PI/2+[0,-.5,-.2,0,.12][frame];
 return {x:x*reach-y*side,y:y*reach*(high?1:.78)+x*side*.28-5,tilt};
}
// Both hands follow the same rigid grip. Tilt is clockwise from vertical.
export function greatPose(dir,frame,step=0){
 const a=dir*Math.PI/4,dx=Math.cos(a),dy=Math.sin(a);
 const side=Math.abs(dx)<.1?(dy>0?-1:1):Math.sign(dx);
 const x=[dx*7+side*2+step,side*8,side*10,dx*11-dy*3,dx*9-side*3][frame];
 const y=[-3+dy*4,-7+dy*3,-13,-4+dy*9,-1+dy*6][frame];
 const tilt=[side*1.15,side*.78,side*.28,a+Math.PI/2,a+Math.PI/2+side*(dy<-.1?.44:.68)][frame];
 const u=Math.sin(tilt),v=-Math.cos(tilt);
 return {x,y,tilt,right:[x+3*u,y+3*v],left:[x-3*u,y-3*v]};
}
// Rigid shaft: rear hand pushes, guide hand slides slightly during the lunge.
export function spearPose(dir,frame,step=0){
 const a=dir*Math.PI/4,dx=Math.cos(a),dy=Math.sin(a);
 const side=dx<-.1?-1:dx>.1?1:dy>0?-1:1;
 const ready=side*(1.04+step*.045);
 const wind=dir===2?1:side;
 const tilt=[ready,side*1.27,a+Math.PI/2-wind*.14,a+Math.PI/2,a+Math.PI/2-wind*.28][frame];
 const reach=[2,3,-5,9,4][frame];
 const x=dx*reach-dy*(dir===2&&frame>=2?9:frame===3?3:5);
 const y=-3+dy*reach*.7+(frame===2?1:0);
 const u=Math.sin(tilt),v=-Math.cos(tilt),slide=frame===3?4:6;
 return {x,y,tilt,lean:[0,0,-2,3,0][frame],bob:[0,0,1,1,0][frame],right:[x-5*u,y-5*v],left:[x+slide*u,y+slide*v]};
}
// Right hand pulls the nock while the left hand anchors the grip.
// Positions are local to the leaning torso. Angle points along the arrow.
const arrowLength=23;
export function bowPose(dir,frame,step=0){
 const aim=dir*Math.PI/4,dx=Math.cos(aim),dy=Math.sin(aim);
 const side=dx<-.1?-1:dx>.1?1:dy>0?1:-1;
 const profile=Math.abs(dy)<.1,back=dy<-.1;
 const angle=aim+side*[(profile?1.24:.62)+.05*step,.16,0,0,profile?.93:.28][frame];
 const reach=[10+step,16,20,20,13][frame];
 // On the far side of the head, project the bow past the leading shoulder.
 const offset=dir===6?-13:back?side*10:frame===0?dy*9:0;
 const x=dx*reach+offset,y=dy*reach+[0,-3,-5,-5,-1][frame];
 const u=Math.cos(angle),v=Math.sin(angle);
 const draw=[9,11,16,7,9][frame],bend=[9,10,11,7,9][frame];
 const nock=[x-u*draw,y-v*draw];
 const right=frame===0?[-dy*10+dx*(4-3*step),-1+dx*3]:
   frame===3?[x-u*23,y-v*23]:frame===4?[-dy*8,-3+dx*2]:nock;
 return {x,y,angle,draw,bend,half:Math.sqrt(23**2-(draw-bend)**2),
   lean:[0,0,-1,1,0][frame],bob:[0,0,-1,0,1][frame],right,left:[x,y],
   tip:[nock[0]+u*arrowLength,nock[1]+v*arrowLength]};
}
// Same arrow for the nocked sprite and the independently moving projectile.
export function paintArrow(g,x,y,angle){
 g.save();g.translate(x,y);g.rotate(angle);g.lineCap=g.lineJoin='round';
 const ink='#302634';
 function shape(color,...points){
  g.beginPath();g.moveTo(points[0],points[1]);
  for(let i=2;i<points.length;i+=2)g.lineTo(points[i],points[i+1]);
  g.closePath();g.fillStyle=color;g.fill();g.strokeStyle=ink;g.lineWidth=.9;g.stroke();
 }
 g.beginPath();g.moveTo(-arrowLength,0);g.lineTo(-4,0);
 g.lineWidth=2.6;g.strokeStyle=ink;g.stroke();
 g.lineWidth=1;g.strokeStyle='#ffe5a0';g.stroke();
 shape('#e86847',-23,-2.6,-18,-2.6,-15,0,-18,2.6,-23,2.6,-21,0);
 shape('#4ab3ac',0,0,-6,3,-5,0,-6,-3);
 g.beginPath();g.moveTo(-4,-1.4);g.lineTo(-1.7,-.3);g.strokeStyle='#edfffd';g.stroke();
 g.restore();
}
function brace(g,guard,aiming){
 if(aiming)return;
 g.translate(guard.x,guard.y);
 g.rotate(guard.tilt);
}
// Anchor at hips. +Y is south. Both feet and hands follow the same stride.
export function paintHero(g,look,weapon,dir,walk,attack,mounted=false,left=false,accents=true,layers=null,guard=null){
 const dual=weapon==='dual';
 const a=dir*Math.PI/4,dx=Math.round(Math.cos(a)*100)/100,dy=Math.round(Math.sin(a)*100)/100;
 const back=dy<0,profile=dy===0,girl=look&1,cap=look&2,armor=look&4;
 const step=mounted?0:[0,1,0,-1,0][walk],lift=mounted?0:[0,0,1,0,-1][walk];
 const casting=weapon==='staff'&&attack;
 const thrust=weapon==='dagger'&&attack;
 const spear=weapon==='spear',bow=weapon==='bow';
 const heavy=bow?bowPose(dir,attack,step):spear?spearPose(dir,attack,step):weapon==='greatsword'?greatPose(dir,attack,step):null;
 const bob=(lift?-1.7:0)+(heavy?.bob??(heavy?[0,1,-1,2,1][attack]:0)),lean=heavy?.lean??(heavy?[0,-1,-3,4,2][attack]:thrust?[0,0,-2,4,1][attack]:casting?[0,-1,-1.5,2.5,.5][attack]:attack>=3?2:0);
 const pose=thrust?thrustPose(dir,attack):casting?castPose(dir,attack):null;
 const ink='#302634',skin='#ffd3aa',hair=girl?'#693d40':'#413145',shine=girl?'#ab6050':'#715164';
 const shell=look&shellArmor,sapphire='#2668dd',gold='#ffd34b',ice='#65ecff';
 const leather='#955139',trim='#ffc86a',cloth=shell?sapphire:armor?'#884b37':'#fff9df',jade='#218580';
 function fill(color,w=1.25,edge=ink){
  g.fillStyle=color;g.fill();if(w){g.lineWidth=w;g.strokeStyle=edge;g.stroke()}
 }
 function oval(x,y,w,h,c,b=1.25,r=0){
  g.beginPath();g.ellipse(x,y,w,h,r,0,Math.PI*2);fill(c,b);
 }
 function shape(path,c,w=1.25){g.beginPath();path();g.closePath();fill(c,w)}
 function line(x,y,u,v,w,c){
  g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.strokeStyle=c;g.lineWidth=w;g.stroke();
 }
 function limb(x,y,u,v,w,c){line(x,y,u,v,w+2,ink);line(x,y,u,v,w,c)}
 function poly(c,...p){shape(()=>{g.moveTo(p[0],p[1]);for(let i=2;i<p.length;i+=2)g.lineTo(p[i],p[i+1])},c)}
 g.save();g.lineJoin=g.lineCap='round';
 const side=profile?.36:Math.abs(dx)>.5?.76:1;
 function leg(s){
  const k=s*step,hip=s*4*side,x=hip+dx*k*6+(mounted?s*5:0),y=(mounted?8:13)+dy*k*3.2-Math.max(0,s*lift)*3;
  limb(hip,2,x,y-2,5.1,skin);
  limb(hip,1,x*.76,y*.5,6,look&16?'#53735e':'#394358');
  if(look&32)limb(x,y-5,x,y,5.3,leather);
  oval(x+dx*1.2,y,3.6+Math.abs(dx),2.3,look&32?leather:'#664039');
  line(x-1,y-1,x+1,y-1,1,look&32?trim:skin);
 }
 // In a varied crowd, share independent layers across outfits. Each key
 // contains only the equipment bits and poses which that drawing reads.
 function part(key,large,paint){
  const dest=g;
  layers(dest,key,large,ctx=>{
   g=ctx;g.lineJoin=g.lineCap='round';paint();g=dest;
  });
 }
 function legs(){leg(dx>=0?-1:1);leg(dx>=0?1:-1)}
 if(layers)part('legs/'+[look&48,dir,walk,mounted].join('/'),false,legs);
 else legs();
 // Hips and feet stay planted. Apply the same shoulder movement to the
 // hands, torso and weapon, leaving a drawn arrow at its release point.
 if(guard)brace(g,guard,bow&&attack);
 const tx=dx*lean,ty=bob+dy*lean*.5;
 // Integer blits prevent interpolating tiny pixel details twice.
 g.translate(layers?Math.round(tx):tx,layers?Math.round(ty):ty);
 function cloak(){
  if(look&256){
   poly('#21556a',-7,-11,7,-11,11-dx*5,7,1-dx*5,10,-11-dx*5,7);
   line(-9-dx*5,6,1-dx*5,8,1.3,trim);line(1-dx*5,8,9-dx*5,6,1.3,trim);
  }
  if(look&512)for(const s of [-1,1]){
   g.save();g.scale(s,1);
   for(let i=2;i>=0;i--){
    const x=21-i*2,y=-17+i*7;
    shape(()=>{g.moveTo(3,-4);g.quadraticCurveTo(8,y-1,x,y);g.quadraticCurveTo(x-2,y+12,3,-2)},['#78d8ac','#49ad91',jade][i]);
    line(7,-5,x-4,y+3,1,'#dcffac');
   }
   g.restore();
  }
 }
 function wearCloak(){
  if(!(look&768))return;
  if(layers)part('cloak/'+[look&768,dir].join('/'),false,cloak);
  else cloak();
 }
 if(!back)wearCloak();
 function curvedBow(){
  const {draw,bend,half}=heavy;
  // The two segments of string keep their length as the limbs flex.
  for(const s of [-1,1]){
   const h=s*half,t=-bend;
   line(t,h,-draw,0,1.35,'#563745');line(t,h,-draw,0,.54,'#fff3cd');
   shape(()=>{
    g.moveTo(-1.6,0);g.quadraticCurveTo(-2,h*.51,t-1,h);
    g.quadraticCurveTo(t+1,h*.79,t+1.5,h*.78);
    g.quadraticCurveTo(3,h*.51,1.6,0);
   },'#bc6c37',1.15);
   g.beginPath();g.moveTo(.6,s*5);g.quadraticCurveTo(.3,h*.5,t+2.7,h*.77);
   g.strokeStyle='#ffcf6e';g.lineWidth=1.1;g.stroke();
   oval(t,h,1.7,1.7,trim,.8);
   poly(jade,-2,s*3,-2.5,s*7,0,s*10,2,s*6,2,s*3);
   line(-2,s*4,2,s*4,1.5,trim);
  }
  limb(0,-3,0,3,2.5,leather);
 }
 function shoulderPlate(x,y,w,h){
  if(!shell){oval(x,y,w,h,cloth);return}
  const s=x<0?-1:1;
  poly(sapphire,x-3*s,y-2,x+2*s,y-3,x+5*s,y-5,x+4*s,y+2,x,y+4,x-3*s,y+2);
  line(x-1.6*s,y-1,x+2*s,y-1.8,1.4,ice);
  line(x,y+2.7,x+3*s,y+1.3,1.5,gold);
 }
 function ring(x,y,r){
  if(look&clawRing){
   oval(x,y,2.3,2.2,gold,.7);
   oval(x,y,1.55,1.5,sapphire,0);
   oval(x-.5,y-.6,.7,.7,ice,0);
  }else if(look&128)oval(x,y,r,r,trim,.5);
 }
 function twoHands(){
  const {x,y,tilt,right,left}=heavy;
  for(const s of [-1,1]){
   const [hx,hy]=s===1?right:left,ax=-dy*s*7,ay=-9+dx*s*2;
   const pull=bow&&s===1&&(attack===2||attack===3)?9:0;
   const ex=(ax+hx)/2-dy*s*2-dx*pull,ey=(ay+hy)/2+3-dy*pull*.35;
   limb(ax,ay,ex,ey,4.7,skin);limb(ex,ey,hx,hy,4.6,look&8?leather:skin);
   shoulderPlate(ax,ay,3.7,3.2);
   if(look&8)oval(ex,ey,2.9,2.2,trim);
  }
  g.save();g.translate(x,y);g.rotate(bow?heavy.angle:tilt);
  if(bow)curvedBow();
  else if(spear){
   limb(0,24,0,-26,2.7,'#865335');
   line(-.6,20,-.6,-24,.65,'#ebac63');
   oval(0,23,1.9,2.4,trim,.9);
   poly('#c94b44',0,-25,-5,-15,-2,-16,-1,-11,1,-23);
   poly('#69bfb1',0,-38,-4,-27,0,-23,4,-27);
   poly('#dcffec',0,-36,0,-24,3,-27);
   line(-2,-23,2,-23,2,trim);
   if(accents&&attack===3){
    line(-5,-22,-5,-34,1.4,'#feffdc');
    line(5,-18,5,-30,1.25,'#fff2a2');
   }
  }else{
  if(accents&&attack===3){
   for(const k of [1,2]){
    const sign=dx<0?-1:1;
    g.beginPath();g.moveTo(-6*sign,-34+k*3);
    g.quadraticCurveTo(-15*sign,-29+k*3,-21*sign,-16+k*3);
    g.strokeStyle=k===1?'#fff7cb':'#ffc761';g.lineWidth=k===1?2:1;g.stroke();
   }
  }
  limb(0,8,0,-8,3.1,'#774438');
  poly('#587087',-4,-7,-5,-28,0,-37,5,-28,4,-7);
  poly('#d4f5fa',0,-36,4.6,-28,3.9,-8,1.7,-8,2,-27);
  line(-1,-12,-1,-26,1.1,'#ffe4a1');
  poly(trim,-8,-10,0,-8,8,-10,7,-6,0,-5,-7,-6);
  oval(0,-7,2.3,2.3,jade,.9);oval(0,8,2.1,2,trim);
  }
  g.restore();
  if(bow&&(attack===1||attack===2))paintArrow(g,...heavy.tip,heavy.angle);
  for(const [hx,hy] of [left,right])oval(hx,hy,2.9,2.9,skin,1);
  ring(right[0],right[1],1.2);
 }
 // Right hand projects to viewer left when facing south.
 function arm(right){
  const sign=right?1:-1,ox=-dy*sign,oy=dx*sign;
  const swing=(dual?right!==left:right)&&attack,reach=swing?[0,2,4,12,9][attack]:2+step*sign*4;
  let x=ox*10+dx*reach+(profile&&right&&!swing?dx*4:0),y=-1+oy*3+dy*reach*.62-(swing?[0,6,11,3,0][attack]:0);
  let pairTilt;
  if(dual){
   const outward=profile?(oy>0?dx:-dx):Math.sign(ox);
   const ready=outward*(profile?1.15:.97);
   const extension=swing?[0,3,-1,back?17:12,7][attack]:profile?(attack?-6:outward*dx*6)+step*sign*2:step*sign*3;
   x=ox*(swing&&attack===3?(back?9:6):11)+dx*extension;
   y=-2+oy*3.5+dy*extension*.75-(swing?[0,5,10,2,0][attack]:0);
   pairTilt=swing?[0,ready*.65,ready*.36,a+Math.PI/2+sign*.18,a+Math.PI/2-sign*.94][attack]:ready;
   if(profile&&!swing&&attack)pairTilt=-dx*1.38;
   if(back&&swing){
    y-=attack===3?6:2;
    if(attack<3)pairTilt=outward*(attack===1?1.22:.85);
   }
  }
  if(pose){
   if(right){x=pose.x;y=pose.y}
   else{x=ox*8+dx*(thrust?(attack===3?-5:3):attack===3?10:4);y=-5+oy*3+(attack===3?dy*6:0)}
  }
  const shoulder=ox*7,sy=-9+oy*2;
  limb(shoulder,sy,x,y,4.8,look&8?leather:skin);
  shoulderPlate(shoulder,sy,3.9,3.6);
  if(look&8)oval(x,y-2,3.2,2,trim);
  oval(x,y,3,2.9,skin);
  if(!right&&!dual)return;
  if(right)ring(x-1,y,1.3);
  if(weapon==='none')return;
  g.save();g.translate(x,y);
  const tilt=back?1:profile?dx:dx<0?-1:dx>0?1:-1;
  const angle=swing?[0,-.85,-1.48,.05,.72][attack]:0;
  const turn=back||dx<=0?-1:1;
  g.rotate(dual?pairTilt:pose?pose.tilt:swing?a+Math.PI/2+angle*turn:tilt*(weapon==='staff'?(back&&dx<0?1.05:profile?.6:.34):.93));
  limb(0,4,0,-5,2,'#85472f');
  if(dual){
   if(accents&&swing&&attack===3){
    line(sign*4,-13,sign*6,-22,1.6,'#fff5ba');
    line(sign*7,-14,sign*9,-19,1,'#bafff5');
   }
   poly('#94bcd4',-2,-4,-2.8,-17,0,-24,2.8,-17,2,-4);
   line(-.8,-6,-.8,-18,1.3,'#fff');
   limb(-4,-4,4,-4,2.2,trim);oval(0,-4,1.6,1.6,right?jade:'#a24a5c',.7);
   oval(0,4,1.5,1.5,trim,.7);
  }else if(weapon==='dagger'){
   if(accents&&attack===3){
    line(-4,-8,-3,-19,1.4,'#ffefac');line(4,-6,3,-16,1.1,'#fff7c8');
    line(0,-20,0,-24,1.5,'#fff7c8');
   }
   poly('#9bc9d8',-2.5,-4,-2.5,-13,0,-19,2.5,-12,2,-4);
   line(-.6,-6,-.6,-14,1.1,'#f6ffff');
   limb(-4,-4,4,-4,1.8,trim);oval(0,-4,1.4,1.4,'#2c6873',.55);
   oval(0,4,1.4,1.4,trim,.7);
  }else if(weapon==='staff'){
   if(accents&&pose){
    const r=[0,7,10,13,8][attack];
    oval(0,-23,r,r,'#56ffdf55',0);
    g.beginPath();g.ellipse(0,-23,r-1,r-1,0,0,Math.PI*2);
    g.strokeStyle='#dbffff';g.lineWidth=1;g.stroke();
    for(let k=0;k<4;k++){
     const t=k*Math.PI/2+attack*.52;
     const u=Math.cos(t),v=Math.sin(t);
     line(u*(r-2),v*(r-2)-23,u*(r+2),v*(r+2)-23,1.4,'#fffdd0');
    }
   }
   limb(0,11,0,-21,2.5,leather);
   oval(0,-22,5,5,trim);poly('#61eddc',0,-29,3,-23,0,-19,-3,-23);
   if(accents&&pose)oval(0,-23,attack===3?3.4:1.9,attack===3?4.6:2.5,'#e5ffff',0);
   oval(-.8,-24,1,1,'white',0);
  }else{
   poly('#cc8344',-2,-4,-2.6,-21,0,-27,2.6,-21,2,-4);
   line(-1,-6,-1,-21,1.3,'#ffe19b');
   limb(-5,-5,5,-5,2.3,trim);oval(0,-5,1.9,1.9,jade,.85);
   oval(0,4,1.7,1.7,trim,.8);
  }
  oval(0,0,2.6,2.3,skin,.9);g.restore();
  if(right)ring(x-1,y,1.3);
 }
 function hands(right){
  const paint=heavy?twoHands:()=>arm(right);
  if(!layers){paint();return}
  const movingGrip=attack&&(heavy||pose||(dual?right!==left:right))?0:step;
  const mask=12|shellArmor|(heavy||right?128|clawRing:0);
  const key=['hands',look&mask,weapon,dir,movingGrip,attack,left,right,accents].join('/');
  part(key,true,paint);
 }
 function torso(){
 oval(0,-4,8.1,9.7,cloth);
 poly(cloth,-6,-9,6,-9,8,2,-8,2);
 if(shell){
  poly('#203284',-7,-6,0,-3,7,-6,6,0,-6,0);
  for(const s of [-1,1])line(s*6,-8,dx*4,-3,1.8,gold);
  if(back||!(look&64))oval(dx*4,-4,1.7,2.2,ice,.8);
 }else if(armor){line(-5,-8,5,0,2,trim);line(5,-8,-5,0,2,trim)}
 limb(-6,1,6,1,2.4,'#63343a');oval(dx*4,1,1.7,1.7,trim,.7);
 if(!back&&look&64){line(-4,-9,dx*4,-4,1.3,trim);line(4,-9,dx*4,-4,1.3,trim);oval(dx*4,-4,2,2,'#52e4cb',.8)}
 }
 function head(){
 if(girl){
  const tx=-dx*12+step*1.4;
  oval(tx,1,8,13,hair,1.3,dx*.28);
  oval(tx,-9,5,3,jade);
 }
 oval(0,-1,15,14,hair);
 if(!back){
  const cx=dx*3.4;
  oval(cx,2,12.5,10.7,skin);
  for(const s of [-1,1]){
   if(profile&&s*dx<0)continue;
   const ex=cx+s*5.3+dx*2;
   if(guard?.wince){
    line(ex-s*2,3.5,ex+s*1.7,1.7,1.55,ink);
    line(ex-s*2,3.5,ex+s*1.7,4.5,1.35,ink);
   }else{
    oval(ex,3,2,3.2,ink,0);oval(ex,4.2,1.25,1.3,'#995344',0);oval(ex-.5,1.6,.86,.95,'white',0);
   }
   oval(ex+s*1.4,6.4,2,1,'#f49a83',0);
  }
  const mx=cx+dx*4;
  if(guard?.wince)oval(mx,7.4,1.25,1.35,'#954343',.85);
  else{line(mx-1,7.4,mx,8,.9,ink);line(mx,8,mx+1,7.4,.9,ink)}
  g.save();if(dx<0)g.scale(-1,1);
  shape(()=>{g.moveTo(-14,5);g.quadraticCurveTo(-18,-15,0,-15);g.quadraticCurveTo(13,-15,15,-2);g.lineTo(7,-6);g.lineTo(9,-2);g.quadraticCurveTo(3,-3,1,-7);g.quadraticCurveTo(-2,-2,-8,0);g.lineTo(-7,-4);g.lineTo(-12,6)},hair);
  if(profile)oval(-6,-2,8,10,hair,0);
  g.restore();
 }else if(girl){
  oval(-dx*8,-5,5,3,jade);oval(-dx*9,4,7,11,hair,1.2,dx*.28);
 }
 if(!cap){
  oval(-5,-10,5,1.6,shine,0,-.38);oval(2,-11,1.7,1,shine,0);
  if(girl){oval(-10,-5,3,3,jade,.8);oval(-10,-5,1.4,1.4,trim,0)}
  else poly(hair,-5,-13,-2,-18,1,-14,6,-17,5,-12);
 }else{
  oval(0,-11,14,7,jade);oval(dx*3,-7,16,3.2,'#195766');
  line(-11,-10,11,-10,1.6,trim);oval(-7,-11,2.5,2.5,trim,.8);
 }
 }
 const farRight=dx<0||(dx===0&&back);
 if(heavy&&back)hands();
 if(!heavy&&(profile||back))hands(farRight);
 if(!heavy&&back&&!profile)hands(!farRight);
 if(layers)part('body/'+[look&(68|shellArmor),dir].join('/'),false,torso);
 else torso();
 if(back)wearCloak();
 if(!heavy&&!profile&&!back)hands(false);
 g.save();g.translate(0,-21+(guard?.nod??0));
 if(layers)part('head/'+[look&3,dir,girl?step:0,!!guard?.wince].join('/'),false,head);
 else head();
 g.restore();
 if(!back)hands(heavy?undefined:profile?!farRight:true);
 g.restore();
}

// A visual projectile follows the confirmed target. Combat stays on the server.
export function arrowFlight(g,x,y,tx,ty,dir,t){
 const a=dir*Math.PI/4,dx=Math.cos(a),dy=Math.sin(a);
 const {tip,lean,bob}=bowPose(dir,3);
 const dist=Math.hypot(tx-x,ty-y);
 // Never launch beyond a point-blank target and fly backwards.
 const scale=Math.min(1,dist/70);
 const fromX=x+(tip[0]+dx*lean)*scale,fromY=y+(tip[1]+bob+dy*lean*.5)*scale;
 const u=tx-fromX,v=ty-fromY;
 const arc=Math.min(11,dist*.05);
 paintArrow(g,fromX+u*t,fromY+v*t-4*arc*t*(1-t),Math.atan2(v-4*arc*(1-2*t),u));
}
// Wire codes 0..63. Keep indices stable across versions, including bare hands.
const hitWeapons=['none','sword','staff','dagger','dual','greatsword','spear','bow'];
export function weaponHitCode(weapon,dx,dy){
 const i=hitWeapons.indexOf(weapon);
 return i<0?undefined:i*8+direction(dx,dy);
}
function poseMs(weapon){
 return weapon==='dagger'?40:weapon==='dual'?44:weapon==='greatsword'||weapon==='bow'?80:weapon==='spear'?60:48;
}
// Shared with the server so the creature and impact use the same contact frame.
export function weaponContactDelay(code){
 if(!Number.isInteger(code)||code<0||code>=hitWeapons.length*8)return 0;
 const weapon=hitWeapons[code>>3];
 return weapon==='bow'?0:2*poseMs(weapon);
}
export function buddyDelay(pet,skill){
 return !skill?100:pet==='หมาป่า'?130:pet==='มังกร'?150:120;
}
// Automatic detail is deterministic and viewer-relative. Limit decoration only;
// silhouettes, projectiles, combat labels and skill radii remain visible.
export function weaponDetail(mode,rank){
 if(mode==='off')return 0;
 if(mode==='light')return rank===0?1:0;
 if(mode==='full')return 2;
 return rank<=3?2:rank<=11?1:0;
}
// A single four-point jewel, shared across all poses and all players.
// The dark blue edge also keeps the white core legible on bright sand.
function sapphireSprite(make){
 const tile=make();
 tile.width=tile.height=32;
 const g=tile.getContext('2d');
 g.translate(16,16);
 for(const [r,color] of [[16,'#337cff21'],[12,'#38bcff46'],[9,'#74ecff69']]){
  g.beginPath();g.ellipse(0,0,r,r,0,0,Math.PI*2);
  g.fillStyle=color;g.fill();
 }
 function star(w,h,c,color){
  g.beginPath();g.moveTo(0,-h);
  g.lineTo(c,-c);g.lineTo(w,0);g.lineTo(c,c);g.lineTo(0,h);
  g.lineTo(-c,c);g.lineTo(-w,0);g.lineTo(-c,-c);g.closePath();
  g.fillStyle=color;g.fill();
 }
 star(13,16,5,'#155bd4');
 star(11,14,3.8,'#6ff4ff');
 star(7,11,2.3,'#fff');
 return tile;
}
// Paint a feathered wave once. The bright rim dissolves into the regular
// glints without leaving a hard outline that looks like a targeting circle.
function sapphireWave(make){
 const tile=make();
 tile.width=tile.height=128;
 const g=tile.getContext('2d');
 g.translate(64,64);
 const light=g.createRadialGradient(0,0,0,0,0,64);
 for(const [offset,color] of [
  [0,'#3c98ff12'],[.47,'#247fff52'],[.66,'#1483ff9c'],[.75,'#37dfffad'],
  [.79,'#c4fbffdf'],[.815,'#64eeffb0'],[.88,'#1f94ff5a'],[1,'#297bff00']
 ])light.addColorStop(offset,color);
 g.fillStyle=light;
 g.fillRect(-64,-64,128,128);
 return tile;
}
function sapphirePulse(make,onLocalPulse){
 const looks=new Map(),pulses=new Map(),duration=850;
 let revision=0,tile;
 function clear(){looks.clear();pulses.clear()}
 function restrict(mode){
  for(const [id,p] of pulses)if(mode==='off'||mode==='light'&&!p.own)pulses.delete(id);
 }
 // Track confirmed public looks only. A new baseline, a new arrival or
 // re-entering view with the set already equipped is never an equip event.
 function sync(players,now,self,fresh,changed,mode){
  if(fresh)clear();
  if(looks.size&&!changed)return;
  revision++;
  for(const p of players){
   const full=sapphireLook(p.look),own=p.id===self,last=looks.get(p.id);
   if(full&&last&&!last.full&&mode!=='off'&&(own||mode!=='light')){
    pulses.set(p.id,{own,start:own?null:now});
   }
   if(!full)pulses.delete(p.id);
   if(last){last.full=full;last.seen=revision}
   else looks.set(p.id,{full,seen:revision});
  }
  if(looks.size!==players.length)for(const [id,last] of looks){
   if(last.seen!==revision){looks.delete(id);pulses.delete(id)}
  }
 }
 function paint(g,p,x,y,now,covered){
  const pulse=pulses.get(p.id);
  if(!pulse)return;
  const starting=pulse.start===null;
  if(starting){
   // The bag can cover the wearer on a portrait screen. Start on the
   // first unobscured frame, independently of everyone else's animation.
   if(covered?.(x,y))return;
   pulse.start=now;
  }
  const t=Math.max(0,(now-pulse.start)/duration);
  if(t>=1){pulses.delete(p.id);return}
  tile??=sapphireWave(make);
  const alpha=g.globalAlpha;
  const w=32+74*t*(2-t),h=w*.61;
  g.globalAlpha=alpha*.92*Math.min(1,t*6)*(1-t*t)**2;
  g.drawImage(tile,x-w/2,y+1-h/2,w,h);
  g.globalAlpha=alpha;
  if(starting)onLocalPulse?.();
 }
 function active(now){
  if(!pulses.size)return false;
  for(const [id,pulse] of pulses){
   if(pulse.start===null)continue;
   if(now-pulse.start<duration)return true;
   pulses.delete(id);
  }
  return false;
 }
 return {sync,paint,active,restrict,clear};
}
// Alternate the two sides, keeping the entire drift below the nameplate.
const glints=[[-22,-10],[22,4],[18,-15],[-17,11]];
// Bounded cache shared across players with the same appearance and pose.
export function heroRenderer(make,onLocalPulse){
 const cache=new Map(),parts=new Map(),swings=new Map(),flights=new Map();
 const gait=heroGait(),spells=skillMotion(),support=supportMotion(),conditions=ailmentMotion();
 const pulse=sapphirePulse(make,onLocalPulse);
 let layered=false,viewer,jewel;
 function sparkles(g,p,x,y,now,mode,still,covered){
  if(!sapphireLook(p.look)||mode==='off'||(mode==='light'&&p.id!==viewer))return false;
  if(!still)pulse.paint(g,p,x,y,now,covered);
  jewel??=sapphireSprite(make);
  const alpha=g.globalAlpha;
  const count=still||mode==='light'?2:glints.length;
  // Keep the phase stable over sync and map refreshes without tracking particles.
  const phase=now/2850+(String(p.id).charCodeAt(0)%17)/17;
  for(let i=0;i<count;i++){
   const t=still ? .5 : (phase+i/count)%1;
   const pulse=Math.sin(Math.PI*t);
   const size=(7+10*pulse)*(i<2?1:.78);
   const sx=x+glints[i][0]+(i%2?1:-1)*3*pulse;
   const sy=y+glints[i][1]-12*t;
   g.globalAlpha=alpha*pulse*pulse*(still ? .58 : .91);
   g.drawImage(jewel,sx-size/2,sy-size/2,size,size);
  }
  g.globalAlpha=alpha;
  return !still;
 }
 function pause(){
  conditions.pause();support.clear();spells.pause();gait.clear();pulse.clear();
  // Keep the identities until sync so a fast resume cannot replay the same strike.
  for(const s of swings.values()){s.start=-Infinity;s.pending=false}
  for(const f of flights.values())f.start=-Infinity;
 }
 function clear(){conditions.clear();support.clear();spells.clear();cache.clear();parts.clear();swings.clear();flights.clear();gait.clear();pulse.clear();layered=false;jewel=null}
 // Reuse the oldest canvas on eviction. The two pools together hold at
 // most 128 × 112² + 192 × 48² RGBA pixels, regardless of session duration.
 function blit(g,key,large,paint,x=0,y=0){
  const pool=large?cache:parts,size=large?112:48,half=size/2;
  let tile=pool.get(key);
  if(!tile){
   if(pool.size>=(large?128:192)){
    const oldest=pool.keys().next().value;
    tile=pool.get(oldest);pool.delete(oldest);
    tile.getContext('2d').clearRect(-half,-half,size,size);
   }else{
    tile=make();
    if(tile.width!==size)tile.width=size;
    if(tile.height!==size)tile.height=size;
    tile.getContext('2d').translate(half,half);
   }
   paint(tile.getContext('2d'));
  }else pool.delete(key);
  pool.set(key,tile);
  g.drawImage(tile,x-half,y-half);
 }
 function sync(players,now,self,freshScene=false,action){
  viewer=self;
  gait.sync(players,freshScene);
  layered=false;
  if(players.length>24){
   const looks=new Set();
   for(const p of players){
    looks.add(p.look+'/'+p.weapon);
    if(looks.size>24){layered=true;break}
   }
  }
  if(!swings.size&&!flights.size&&!players.some(p=>p.attacking||p.shot))return;
  const live=new Set(),shooting=new Set(),others=[];
  const me=players.find(p=>p.id===self);
  for(const p of players){
   const prior=flights.get(p.id);
   const fresh=p.shot&&prior?.shot[0]!==p.shot[0];
   const start=p.shot?.[5]?now-160:now;
   if(p.shot){
    shooting.add(p.id);
    // Between packets the bow moves with the archer, then the launch point stays fixed.
    const flight=fresh?{start,dir:direction(p.dx,p.dy)}:prior;
    flight.shot=p.shot;
    if(!p.shot[5]){
     flight.x=p.x;flight.y=p.y-(p.pet==='ม้า'?14:0);
    }else{
     flight.x=p.shot[2];flight.y=p.shot[3]-(p.shot[6]?14:0);
    }
    if(fresh)flights.set(p.id,flight);
   }
   if(!p.attacking)continue;
   live.add(p.id);
   const last=swings.get(p.id);
   const confirmed=p===me?action:spells.casting(p.id)&&'skill';
   if(confirmed||fresh||!last||last.strike!==p.strike||last.weapon!==p.weapon){
    const ms=poseMs(p.weapon);
    // Spells resolve immediately, so show their release pose on frame one.
    // An arrow in flight keeps its own release clock through any later cast.
    const offset=confirmed==='skill'?2*ms:p.shot?.[5]?160:0;
    swings.set(p.id,{start:now-offset,strike:p.strike,weapon:p.weapon,ms,rank:0,
      spell:confirmed==='skill',pending:!p.shot||confirmed==='skill',offset});
   }
   const swing=swings.get(p.id);
   if(me&&p!==me){
    swing.distance=(p.x-me.x)**2+(p.y-me.y)**2;
    others.push(swing);
   }else swing.rank=0;
  }
  // Only rank on changed network snapshots, never sort per rendered frame.
  if(others.length>3)others.sort((a,b)=>a.distance-b.distance);
  for(let i=0;i<others.length;i++)others[i].rank=i+1;
  for(const id of swings.keys())if(!live.has(id))swings.delete(id);
  for(const id of flights.keys())if(!shooting.has(id))flights.delete(id);
 }
 // A packet can arrive just after drawing or during a slow frame. Start
 // melee and recoil on the same displayed frame, not at network receipt.
 function frame(now,recommended){
  conditions.frame(now,recommended);spells.frame(now);
  for(const s of swings.values())if(s.pending){
   s.start=now-s.offset;s.pending=false;
  }
 }
 function arrows(g,now,herd,monster,point){
  for(const {shot,start,dir,x,y} of flights.values()){
   const [,id,,,ms]=shot;
   const t=(now-start-160)/ms;
   if(t<0||t>1)continue;
   const row=id?herd?.find(m=>m[0]===id):null;
   if(id?!row:!monster?.hp)continue;
   const shown=id?point?.(id):null;
   const tx=id?(shown?.x??row[2]):monster.x,ty=(id?(shown?.y??row[3]):monster.y)-5;
   arrowFlight(g,x,y,tx,ty,dir,t);
  }
 }
 function draw(g,p,x,y,now,mode='auto',guard){
  const dir=direction(p.dx,p.dy),mount=p.pet==='ม้า';
  const walk=gait.pose(p,now);
  const swing=swings.get(p.id),ms=swing?.ms??48,age=now-(swing?.start??now);
  const attack=p.attacking&&age<4*ms?1+Math.max(0,Math.floor(age/ms)):0;
  const left=p.weapon==='dual'&&attack>0&&p.strike>0&&p.strike%2===0;
  const detail=attack&&swing&&!swing.spell?weaponDetail(mode,swing.rank):0;
  const accents=attack>0&&detail===2;
  const px=Math.round(x),py=Math.round(y);
  // Blend existing part layers around the hip. Sub-frame recoil values
  // never enter a cache key or allocate a new full-body frame.
  if(guard||layered&&p.id!==viewer){
   g.save();g.translate(px,py);
   paintHero(g,p.look,p.weapon,dir,walk,attack,mount,left,accents,blit,guard);
   g.restore();
  }else{
   const key=[p.look,p.weapon,dir,walk,attack,mount,left,accents].join('/');
   blit(g,key,true,ctx=>paintHero(ctx,p.look,p.weapon,dir,walk,attack,mount,left,accents),px,py);
  }
  if(detail){
   const phase=age/(4*ms);
   if(phase>.36){
    g.save();g.translate(px,py);
    if(guard)brace(g,guard,p.weapon==='bow');
    paintWeaponFX(g,p.weapon,dir,phase,left,detail);
    g.restore();
   }
  }
  if(guard){
   g.save();g.translate(px,py);
   paintGuard(g,guard.dir,guard.age,guard.hurt,guard.shield,guard.horse,mount,guard.detail);
   g.restore();
  }
 }
 function impact(g,code,x,y,elapsed,mode='auto'){
  if(!Number.isInteger(code)||code<0||code>=hitWeapons.length*8)return;
  const weapon=hitWeapons[code>>3],detail=weaponDetail(mode,0);
  // A bow hit arrives after flight. Melee hits are immediate on the server,
  // so align the visual spark with the third pose on the client.
  const t=(elapsed-weaponContactDelay(code))/200;
  if(!detail||t<=0||t>=1)return;
  g.save();g.translate(x,y);paintImpact(g,weapon,code&7,t,detail);g.restore();
 }
 function active(now){
  if(conditions.active()||spells.active()||pulse.active(now))return true;
  for(const {start,ms} of swings.values())if(now-start<4*ms)return true;
  for(const {start,shot} of flights.values())if(now-start<160+shot[4])return true;
  return false;
 }
 return {draw,sparkles,pulse,arrows,impact,spells,support,conditions,sync,frame,active,pause,clear,contactDelay:weaponContactDelay};
}
