// World-space artwork. The impact offset only affects the drawing, never AI or hit tests.
// Kinds 0–3 follow meadowMap.species, 4 and 5 are the two training slimes.
const creatureSides=[-1,1];
const creatureClamp=x=>Math.max(0,Math.min(1,x));
function creatureEase(x){
 const t=creatureClamp(x);
 return t*t*(3-2*t);
}
// The crystal branches share the normal antler pivot. Keep the inner
// tine low enough for the gold stagger stars between the antlers.
function crystalAntler(g,side,charge){
 g.save();g.scale(side,1);
 g.beginPath();g.moveTo(10,-34);
 g.lineTo(23,-48);g.lineTo(20,-56);g.lineTo(23,-61);
 g.lineTo(28,-56);g.lineTo(29,-51);g.lineTo(34,-56);
 g.lineTo(31,-70);g.lineTo(36,-75);g.lineTo(41,-70);
 g.lineTo(40,-62);g.lineTo(48,-68);g.lineTo(55,-68);
 g.lineTo(52,-61);g.lineTo(41,-55);g.lineTo(40,-51);
 g.lineTo(15,-34);g.closePath();
 // Outline and a translucent rim instead of a blur pass on every frame.
 g.strokeStyle='#63edff4a';g.lineWidth=6+charge*2;g.stroke();
 g.strokeStyle='#26224c';g.lineWidth=3.25;g.stroke();
 g.fillStyle='#68efff';g.fill();
 g.beginPath();g.moveTo(36,-73);g.lineTo(36,-68);
 g.lineTo(38,-54);g.lineTo(21,-40);g.lineTo(40,-52);
 g.lineTo(40,-55);g.lineTo(51,-62);g.lineTo(54,-67);
 g.lineTo(39,-58);g.lineTo(40,-70);g.closePath();
 g.moveTo(23,-60);g.lineTo(25,-49);g.lineTo(29,-51);g.lineTo(27,-56);g.closePath();
 g.fillStyle='#379cf3';g.fill();
 g.beginPath();g.moveTo(36,-73);g.lineTo(35,-69);
 g.lineTo(37,-55);g.lineTo(32,-70);g.closePath();
 g.moveTo(41,-60);g.lineTo(47,-66);g.lineTo(53,-67);g.closePath();
 g.moveTo(22,-45);g.lineTo(35,-56);g.lineTo(33,-52);g.closePath();
 g.fillStyle='#f6ffff';g.fill();
 const r=4+3*charge;
 g.beginPath();g.moveTo(37,-54-r*1.45);
 g.quadraticCurveTo(37,-54,37+r,-54);g.quadraticCurveTo(37,-54,37,-54+r*1.45);
 g.quadraticCurveTo(37,-54,37-r,-54);g.quadraticCurveTo(37,-54,37,-54-r*1.45);
 g.strokeStyle='#2365b4';g.lineWidth=1.9;g.stroke();
 g.fillStyle='#fff';g.fill();
 g.restore();
}
// step is a gait phase in radians. Attack time is relative to contact, so
// the windup, strike and recovery can share a clock with the damage label.
export function paintCreature(g,kind,age=-1,dir=0,power=0,dead=false,detail=2,pose=null){
 if(dead&&age>=800)return;
 const stag=kind===3,king=kind===5,boss=stag||king,jelly=kind===0||kind>=4;
 const t=age<0?0:age,hard=power>0||dead;
 const duration=hard?460:320,phase=creatureClamp(t/duration);
 const a=dir*Math.PI/4,dx=Math.cos(a),dy=Math.sin(a);
 const side=Math.abs(dx)>.01?Math.sign(dx):Math.sign(dy);
 const motion=detail===0?.16:1;
 const attack=dead?null:pose?.attack;
 const windup=Math.max(1,attack?.windup??110),at=attack?.t??220;
 const aim=(attack?.dir??0)*Math.PI/4,ax=Math.cos(aim),ay=Math.sin(aim);
 // Plant the feet, draw back, spring forward and settle on the same spot.
 const load=motion*creatureEase((1+at/windup)/.55)*(1-creatureEase(1+at/(windup*.45)));
 const thrust=motion*creatureEase(1+at/(windup*.45))*(1-creatureEase(at/220));
 const reach=thrust-load*.36;
 // A confirmed miss has its own clock. Incoming hits may still recoil
 // and blink without restarting the recovery or moving the ground marker.
 const stagger=stag&&!dead&&!attack&&Number.isFinite(pose?.stagger)&&
    pose.stagger>=0&&pose.stagger<2000?pose.stagger:null;
 const step=dead||stagger!==null?undefined:pose?.step;
 const stride=step==null?0:(motion-load-thrust)*(1-phase*(1-phase)*3);
 const swing=stride?Math.sin(step)*stride:0,trail=stride?Math.cos(step)*stride:0;
 const bounce=jelly||kind===1?Math.max(0,swing):Math.abs(swing);
 const rise=bounce*(stag?1.2:jelly?3:kind===1?4.5:1.8)+thrust*(stag?0:king?1.7:3);
 // A short shove, then a ballistic hop and a damped recovery. Heavy bosses brace.
 const weight=motion*(stag?.40:king?.56:1);
 const air=creatureClamp((t-18)/(hard?225:133));
 const hop=4*air*(1-air)*weight*(hard?11:4);
 const drive=1-(1-creatureClamp(t/(hard?142:82)))**3;
 const recoil=drive*(dead?1:1-creatureEase((phase-.32)/.68));
 const travel=recoil*weight*(hard?16:6)*(1-.7*thrust);
 const sag=dead?creatureEase((t-145)/183):0;
 const fade=dead?1-creatureEase((t-430)/270):1;
 const bend=motion*(.90*Math.sin(phase*Math.PI*2.7)*(1-phase)+.75*sag);
 const press=motion*(.18*creatureEase(t/34)*(1-creatureEase((t-34)/48))+
    .13*Math.max(0,1-Math.abs(t-(hard?243:151))/49)-hop*.006);
 const tilt=side*motion*(recoil*(boss?.075:.19)+sag*(stag?.28:jelly?.035:.78))+
    ax*reach*(boss?.065:.14)+swing*(stag?.018:jelly?.045:.036);
 const stomp=stag&&!dead&&!attack&&stagger===null&&detail>0&&Number.isFinite(pose?.stomp)&&
    pose.stomp>=-1400&&pose.stomp<320?pose.stomp:null;
 const wink=t>0&&(dead||phase<.62)||stomp!==null&&stomp>=0&&stomp<95;
 const feet=boss?18:14;
 const ink=stag?'#292444':'#2e2b3b',gold='#ffd472',snow='#fff9e3';
 function finish(c,w){
  g.fillStyle=c;g.fill();
  if(w){g.lineWidth=w;g.strokeStyle=ink;g.stroke()}
 }
 function oval(x,y,w,h,c,b=0,r=0){
  g.beginPath();g.ellipse(x,y,w,h,r,0,Math.PI*2);finish(c,b);
 }
 function stroke(x,y,u,v,w,c){
  g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.lineWidth=w;g.strokeStyle=c;g.stroke();
 }
 // Closed shape made of consecutive quadratic spans.
 function contour(c,b,x,y,...p){
  g.beginPath();g.moveTo(x,y);
  for(let i=0;i<p.length;i+=4)g.quadraticCurveTo(p[i],p[i+1],p[i+2],p[i+3]);
  g.closePath();finish(c,b);
 }
 function eye(s,x,y,r,color){
  x*=s;
  if(wink){
   const w=r*1.38;
   if(dead&&sag>.4)stroke(x-w,y-.5,x+w,y+.5,1.55*r/2.3,ink);
   else for(const k of creatureSides)stroke(x-s*w*.7,y,x+s*w*.75,y+k*r*.81,.84*r,ink);
   return;
  }
  oval(x,y,r,r*1.42,ink);
  oval(x,y+r*.66,r*.64,r*.48,color);
  oval(x-r*.27,y-r*.62,r*.39,r*.43,'#fff');
 }
 function moon(x,y,r,c){
  oval(x,y,r,r,gold,1);
  oval(x+.36*r,y-.30*r,r*.75,r*.75,c);
 }
 function slime(){
  const body=king?'#f09539':kind===0?'#319377':'#239f9c';
  const top=king?'#ffcf4f':kind===0?'#87dc96':'#63e3c4';
  const shine=king?'#ffe489':kind===0?'#b3e890':'#99f2d5';
  if(king){g.translate(0,-1.6);g.scale(1.31,1.33)}
  const shift=side*bend*4+trail*1.8+ax*reach*2;
  contour(body,1.8,0,13.7,-24,14,-22,0,-18,-21,shift,-21,18,-21,22,0,24,14,0,13.7);
  contour(top,0,-20,1,-16,-20,shift,-20,16,-20,20,1,19,8,0,8,-19,8,-20,1);
  oval(shift*.5-1,-10,14,7,shine);
  oval(-10+shift*.5,-12,4.2,1.85,snow,0,-.49);oval(-15,-8,1.5,1.2,snow);
  for(const s of creatureSides){
   oval(s*12,0,3,1.55,king?'#eb8744':kind?'#4ac6ae':'#64ba83');
   eye(s,7,-4,2.15,king?'#e5773d':'#35978d');
  }
  if(wink)oval(0,1,1.9,2,ink);
  else for(const s of creatureSides)stroke(0,.95,s*1.9,.1,1.25,ink);
  g.save();g.translate(shift,-19);g.rotate(-side*bend*.82-.24*swing-.17*ax*reach);
  if(kind===0){
   stroke(0,1,-1.5,-7.5,2.3,ink);
   contour('#6cb747',1.45,-1,-5,-11,-3,-14,-10,-4,-13,-1,-5);
   contour('#bcdf58',1.45,-1,-6,2,-16,13,-14,9,-4,-1,-6);
   stroke(0,-6,6,-10,1.1,'#548044');
  }else if(king){
   contour('#e8772d',1.4,-7,1,-9,-4,-9,-9,-6,-8,-4,-6,-2,-9,0,-11,2,-9,4,-6,6,-8,9,-9,9,-4,7,1,0,4,-7,1);
   stroke(-6,0,6,0,2.3,gold);
   for(const s of [-1,0,1])oval(s*8,-9+Math.abs(s)*1.2,1.7,1.7,gold,1);
   oval(0,-2,2.4,3,'#62f2da',1.15);
  }
  g.restore();
 }
 function mammal(){
  const bunny=kind===1,coat=bunny?'#fff3df':'#70819b',bib=bunny?'#efc2d0':'#d4e3ed';
  const lag=side*bend;
  g.save();g.translate(10,6);g.rotate(-.39*lag-.54*sag*side*motion+.27*trail-.22*thrust);
  if(bunny)oval(4,1,5.3,5.3,snow,1.55);
  else{
   contour('#516683',1.65,1,6,2,-9,11,-10,16,-11,18,-17,23,-7,16,1,11,6,1,6);
   contour(bib,0,11,-9,16,-10,18,-15,20,-8,16,-2,16,-5,13,-5,14,-8,11,-9);
  }
  g.restore();
  oval(0,4,13,10,bunny?'#dbaabe':'#455471',1.75);
  oval(0,6,9,7,bib);
  for(const s of creatureSides){
   const lift=bunny?bounce:Math.max(0,s*swing);
   const kick=s*lag*3+lift*3+load*1.8;
   oval(s*(9+s*lag-lift+thrust*2),11-kick,5.2,3.4,bunny?snow:'#a7b7c7',1.55,-s*.2+lag*.35+s*lift*.5);
  }
  g.save();g.translate(-lag*3+2*ax*reach,2.1*sag+2*ay*reach);g.rotate(-lag*.17-.05*trail);
  for(const s of creatureSides){
   const sweep=(bunny?.24:.09)*trail+.26*thrust;
   g.save();g.translate(s*7,-14);g.rotate(s*(.27+bend*.63+.75*sag+sweep)-lag*.25);
   if(bunny){
    oval(0,-9.5,5.2,11.6,coat,1.6);
    oval(0,-10,2.6,7.9,'#f793a7');
   }else{
    contour('#475a78',1.7,-7,0,-6,-9,0,-15,6,-12,7,0,0,3,-7,0);
    contour('#dc9098',0,-4,-2,-3,-7,0,-11,3,-9,4,-2,0,1,-4,-2);
   }
   g.restore();
  }
  oval(0,-5,18.3,13.05,bunny?'#e2b2b9':'#53647a',1.8);
  oval(0,-6,17.3,11.4,coat);
  if(bunny){
   moon(0,-13.6,3,coat);
   for(const s of creatureSides)oval(s*12,-1.5,3.4,1.95,'#ffb5b0');
  }else{
   for(const s of creatureSides){
    oval(s*6,.15,8.3,5.6,bib,0,-.25*s);
    stroke(s*4,-10,s*9,-12,1.8,'#bbd0dd');
   }
   contour('#a7bcd0',0,-4,-17,0,-18,4,-17,2,-13,0,-11,-2,-13,-4,-17);
  }
  for(const s of creatureSides)eye(s,7.45,-5.95,2.35,bunny?'#c15d65':'#f4ad46');
  oval(0,-2,2.05,1.49,bunny?'#dc7275':ink,bunny?.9:0);
  if(!wink){
   for(const s of creatureSides)stroke(0,-.3,s*2,1.1,1.1,ink);
  }
  g.restore();
 }
 function staggerStars(ms){
  // Stay in the gap between the antlers, below the boss HP bar. A fixed
  // emblem and lowered stance still identify the opening with FX disabled.
  const count=detail===2?3:detail===1?2:1;
  const a=detail?ms*Math.PI/570:0;
  g.save();g.translate(0,detail?-72:-60);
  if(detail===2){
   g.beginPath();g.ellipse(0,0,17,6.6,0,0,Math.PI*2);
   g.lineWidth=3;g.strokeStyle=ink;g.stroke();
   g.lineWidth=1.3;g.strokeStyle=gold;g.stroke();
  }
  for(let i=0;i<count;i++){
   const angle=a+i*2*Math.PI/count,depth=Math.sin(angle);
   const x=detail?17*Math.cos(angle):0,y=6.6*depth;
   const size=detail?6+1.3*depth:7;
   g.beginPath();g.moveTo(x,y-size);
   for(let k=1;k<10;k++){
    const theta=k*Math.PI/5,r=k%2?size*.53:size;
    g.lineTo(x+Math.sin(theta)*r,y-Math.cos(theta)*r);
   }
   g.closePath();finish('#ffe269',1.6);
   oval(x-1,y-1,1.45,1.45,snow);
  }
  g.restore();
 }
 function moonKing(){
  const lilac='#c6beff',crystal=!dead&&pose?.phase2===true;
  // Crouch, rise on the hind legs, then drive both forehooves down.
  // Zero belongs to the confirmed hit, never the end of a local timer.
  let raised=0,brace=0,land=0;
  if(stomp!==null){
   const ease=creatureEase;
   brace=ease((stomp+1400)/340)*(1-ease((stomp+1040)/400));
   raised=ease((stomp+1100)/840)*(1-ease((stomp+156)/156));
   land=ease((stomp+80)/120)*(1-ease((stomp-40)/280));
  }
  // The charge clock is independent of the normal attack, walk and stomp.
  // Plant the feet during the warning. Alternate the leading hoof as the
  // head dips into two galloping strides along the locked direction.
  const c=pose?.charge;
  const charge=detail>0&&stomp===null&&stagger===null&&!dead&&!attack&&Number.isFinite(c?.angle)&&
    Number.isFinite(c.t)&&c.t>=-1400&&c.t<400;
  let lean=0,fore=0,depth=0,run=0,gallop=0;
  if(charge){
   lean=creatureEase((c.t+1400)/810)*(1-creatureEase((c.t-290)/110));
   fore=Math.cos(c.angle)*lean;depth=Math.sin(c.angle)*lean;
   run=creatureEase(c.t/42)*lean;
   gallop=run*Math.sin(c.t*Math.PI/100);
  }
  const crouch=lean-run;
  let kneel=0,shake=0;
  if(stagger!==null){
   if(!detail)kneel=1;
   else{
    const collapse=creatureEase(stagger/135);
    const settle=creatureEase((stagger-135)/235);
    const recover=creatureEase((stagger-1730)/270);
    kneel=(.38+collapse*.79-settle*.17)*(1-recover);
    shake=kneel*Math.sin(stagger*.018)*(.36+.64*(1-settle));
   }
  }
  const chest=2*brace-8*raised+2.5*land+2*crouch-4*Math.abs(gallop)+2.4*kneel;
  for(const s of creatureSides){
   const x=17*s;
   const hoof=x+2*s+s*trail*1.8,lift=Math.max(0,s*swing)*5+load*2;
   if(kneel){
    // The knees buckle and the hooves skid out along the ground.
    const toe=hoof+10*s*kneel,knee=x+3*s*kneel;
    stroke(x,-8,knee,8,11,ink);
    stroke(knee,8,toe,14,11,ink);
    stroke(x,-8,knee,8,6.6,'#877acf');
    stroke(knee,8,toe-s*3,12,6.6,'#877acf');
    stroke(toe-s*4,13,toe-s*2,10,3.5,gold);
    if(detail===2&&stagger<280){
     const p=stagger/280,far=toe+s*(4+12*p);
     g.save();g.globalAlpha*=1-p;
     stroke(toe+s*5,16,far+s*7,16,1.6,snow);
     oval(far,12-40*p*(1-p),3,2.4,'#f4c68d',1);
     g.restore();
    }
   }else if(lean){
    const x1=hoof+3*s*crouch+9*s*fore*gallop;
    const y1=14-(7+3*depth)*Math.max(0,s*gallop);
    stroke(x,-8+chest,x1,y1,11,ink);
    stroke(x,-9+chest,x1,y1-3,6.6,'#877acf');
    stroke(x1-s*2,y1-4,x1+s*2,y1-4,3.7,gold);
   }else if(raised){
    // The rear hooves remain planted as the chest rises.
    const back=s*(18-7*raised),knee=s*(17+11*raised);
    const toe=hoof+15*s*raised,base=14-lift-18*raised;
    stroke(back,-4,back,13,10,ink);
    stroke(back,-4,back,10,6,'#7767bc');
    stroke(x,-8+chest,knee,-13*raised,11,ink);
    stroke(knee,-13*raised,toe,base,11,ink);
    stroke(x,-8+chest,knee,-13*raised,6.6,'#877acf');
    stroke(knee,-13*raised,toe-2*s*raised,base-3,6.6,'#877acf');
    stroke(toe-s*3,base-3,toe+s,base-5,3.7,gold);
   }else{
    stroke(x,-8,hoof,14-lift,11,ink);
    stroke(x,-9,hoof,11-lift,6.6,'#877acf');
    stroke(hoof-s,10-lift,hoof+s,10-lift,3.7,gold);
   }
  }
  oval(3*fore,-6+chest,29,21,'#7767bc',2.5);
  oval(3*fore,-3+chest,17,16,'#a391de');
  g.save();g.translate(-side*3*bend+ax*reach*3,6*bend+9*sag+thrust*(4+3*ay)-2*load+5*brace-10*raised+9*land);
  g.rotate(-side*bend*.16-.035*trail+ax*reach*.065);
  if(kneel){
   g.translate(2.2*shake,9*kneel);
   g.rotate(.125*shake);
  }
  if(lean){
   g.translate(8*fore,7*crouch+4*run+4*depth-4*Math.abs(gallop));
   g.rotate(.19*fore);
  }
  for(const s of creatureSides){
   if(kneel){
    g.save();g.translate(s*12,-36);g.rotate(s*.17*kneel);g.translate(-s*12,36);
   }else if(lean){
    // Pivot each antler at its root, folding the far one as the head turns.
    g.save();g.translate(s*12,-36);g.rotate(.15*fore+s*(.21*lean+.12*depth));g.translate(-s*12,36);
   }
   if(crystal)crystalAntler(g,s,pose.moon?raised:0);
   else for(const b of [6.9,3.7]){
    const c=b>4?ink:gold;
    stroke(s*12,-36,s*38,-54,b,c);
    stroke(s*38,-54,s*36,-72,b,c);
    stroke(s*28,-47,s*22,-65,b,c);
    stroke(s*38,-58,s*49,-66,b,c);
   }
   if(lean||kneel){
    if(!crystal)oval(s*36,-72,1.9,1.9,snow);
    if(lean&&detail===2){
     const q=lean*(4+Math.sin(c.t*.018));
     stroke(s*49-q,-66,s*49+q,-66,1.8,crystal?'#97ffff':gold);
     stroke(s*49,-66-q,s*49,-66+q,1.8,snow);
    }
    g.restore();
   }
   oval(28*s,-30,13,7,'#8374c0',2.1,-s*(.45-.42*bend));
   oval(29*s,-30,9,3.8,'#f2bdbc',0,-s*(.45-.42*bend));
   if(!crystal&&!lean&&!kneel)oval(s*36,-72,1.9,1.9,snow);

   if(raised&&detail===2){
    const r=raised*(5+Math.sin(stomp*.019));
    const u=s*49;
    stroke(u-r,-66,u+r,-66,2,crystal?'#97ffff':gold);
    stroke(u,-66-r*1.4,u,-66+r*1.4,2,snow);
   }
  }
  oval(0,-24,27,23.5,'#8981ce',2.5);
  oval(0,-26,25.5,20.7,lilac);
  oval(0,-14,15,9,snow);oval(0,-18,5.25,3.7,ink);
  for(const s of creatureSides){
   if(stagger!==null&&!wink){
    const x=s*12;
    g.beginPath();g.moveTo(x,-26);
    g.quadraticCurveTo(x+s*3,-29,x+2*s,-25);
    g.quadraticCurveTo(x-s*2,-21,x-s*4,-26);
    g.quadraticCurveTo(x-s*4,-31,x+2*s,-30);
    g.quadraticCurveTo(x+s*6,-29,x+s*4,-24);
    g.lineWidth=1.9;g.strokeStyle=ink;g.stroke();
   }else eye(s,12,-26,3.65,'#4cbab3');
   if(lean)stroke(s*7,-32+2*lean,s*15,-33,2*lean,ink);
   oval(s*19,-19,3.5,1.7,'#e89fba');
   for(let i=0;i<2;i++)oval(s*(12+i*5),-39+i*3,1.7,1.7,snow);
  }
  if(crystal){
   oval(0,-38,6.4,6.4,'#203c7e',1);
   oval(0,-38,5.8,5.8,'#a2fcff');
   oval(2.15,-40.2,4.2,4.2,'#3974b7');
   contour('#fff',0,2,-43.9,2.3,-40.3,5,-40,2.3,-39.7,2,-36.1,1.7,-39.7,-1,-40,1.7,-40.3,2,-43.9);
  }else moon(0,-38,6.2,lilac);
  g.restore();
  if(stomp!==null&&stomp>=0&&stomp<210){
   const q=stomp/210;
   g.save();g.globalAlpha*=1-q;
   for(const s of creatureSides){
    const x=s*(24+19*q);
    stroke(x,16,x+s*10,10-10*q,2.5,gold);
    if(detail===2){
     stroke(x,18,x+s*14,19,2,snow);
     oval(x+s*4,11-36*q*(1-q),2.4,2.4,gold,1);
    }
   }
   g.restore();
  }
 }
 g.save();g.lineCap=g.lineJoin='round';
 g.translate(dx*travel,dy*travel*.60);
 if(reach)g.translate(ax*reach*(boss?6:9),ay*reach*(boss?5:8));
 if(fade>0){
  g.save();g.globalAlpha*=fade;
  oval(Math.sin(tilt)*(stag?18:jelly?9:14),feet-1,(stag?39:king?30:20)*(1-(hop+rise)*.022),boss?7:5,'#14253848');
  // As the torso rolls, lower edge of the silhouette stays on the ground.
  const support=Math.abs(Math.sin(tilt))*(stag?21:king?19:jelly?13:9);
  g.translate(0,feet-hop-rise-support);g.rotate(tilt);
  const squash=press*(jelly?1.17:.68)+sag*motion*(jelly?.5:.16)+
     load*(jelly?.21:.09)-thrust*(jelly?.10:.03)-(jelly?swing*.085:0);
  g.scale(1+squash*.41,1-squash);
  g.translate(0,-feet);
  if(jelly)slime();else if(stag)moonKing();else mammal();
  g.restore();
 }
 if(stagger!==null)staggerStars(stagger);
 // A small leading edge reads even when the attack points into the screen.
 const flash=Math.min(36,windup);
 if(attack&&detail&&at>-flash&&at<120){
  g.save();g.globalAlpha*=creatureEase(1+at/flash)*(1-creatureEase(at/120));
  g.translate(0,stag?-15:-4);g.rotate(aim);
  const clearance=stag?12:king?16:kind===2||kind===4?9:20;
  const r=(boss?37:26)+Math.max(0,-ay)*clearance+Math.max(0,at)*.05,h=boss?15:10;
  g.beginPath();g.moveTo(r-5,-h);g.quadraticCurveTo(r+5,0,r-5,h);
  g.lineWidth=2.5;g.strokeStyle=boss?gold:snow;g.stroke();
  if(detail===2)stroke(r+4,0,r+9,0,2,boss?snow:gold);
  g.restore();
 }
 if(dead&&detail&&t>345){
  const n=detail===1?3:boss?11:7;
  const u=(t-345)/455;
  g.globalAlpha*=Math.sin(Math.PI*u);
  for(let i=0;i<n;i++){
   const theta=i*2.4+kind;
   const x=side*7+Math.cos(theta)*(boss?35:19)*(.5+u);
   const y=2+Math.sin(theta)*9-u*(32+11*(i%3));
   const r=1+1.8*Math.sin(Math.PI*u);
   if(i%2)oval(x,y,r*.66,r*.66,gold);
   else{
    stroke(x-r,y,x+r,y,1.55,gold);
    stroke(x,y-r*1.45,x,y+r*1.45,1.65,snow);
   }
  }
 }
 g.restore();
}
