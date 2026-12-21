// Cove actors share the combat clock, ground pivot and tile sizes with the meadow.
// Only sprite coordinates move in this renderer. Collision and aim stay server-side.
const sides=[-1,1],ink='#1d254b',white='#fffce6',gold='#ffd34b';
function ease(t){
 t=Math.min(1,Math.max(0,t));
 return t*t*(3-2*t);
}

export function paintCoveCreature(g,kind,age=-1,dir=0,power=0,dead=false,detail=2,pose={}){
 if(dead&&age>=800)return;
 pose??={};
 const king=kind===3,ice=king&&pose.phase2;
 const motion=detail?1:.16;
 const at=dead?null:pose.attack,t=at?.t??220,wind=Math.max(1,at?.windup??110);
 const release=ease(1+t/(wind*.48));
 const hit=motion*release*(1-ease(t/220));
 const pull=motion*ease((1+t/wind)*2)*(1-release);
 const aim=(at?.dir??0)*Math.PI/4;
 const charge=dead||at||!detail?null:pose.charge;
 const surge=charge?ease(1+charge.t/128)*(1-ease(charge.t/400)):0;
 const brace=charge?ease(1+charge.t/1400)*(1-surge)*(1-ease(charge.t/120)):0;
 const stomp=dead||at||!detail?undefined:pose.stomp;
 const lift=stomp==null?0:ease(1+stomp/1250)*(1-ease(1+stomp/180));
 const slam=stomp==null?0:ease(1+stomp/180)*(1-ease(stomp/320));
 const daze=dead||at?undefined:pose.stagger;
 const dizzy=daze!=null&&daze>=0&&daze<2000;
 const slump=dizzy?detail?1-ease((daze-1580)/420):1:0;
 const gait=dead||dizzy||pose.step==null?0:motion*(1-hit);
 const walk=gait*Math.sin(pose.step??0),beat=gait*Math.cos(pose.step??0);
 const fade=dead?1-ease((age-420)/330):1;
 const fall=dead?ease((age-115)/230):0;
 const heavy=power>0||dead,impact=Math.max(0,age)/(heavy?460:320);
 const push=ease(impact*3)*(dead?1:1-ease((impact-.33)/.67));
 const blink=dead||age>=0&&impact<.6||slam>.87;
 const angle=dir*Math.PI/4;
 const recoil=push*(king?.35:1)*(heavy?14:6);
 const leap=Math.sin(Math.min(1,impact*1.9)*Math.PI)*(king?1:heavy?10:4);
 const reach=(hit-pull*.42)*(king?4:7);
 const dx=Math.cos(angle)*recoil+Math.cos(aim)*reach-4*brace*Math.cos(charge?.angle??0);
 const dy=Math.sin(angle)*recoil+Math.sin(aim)*reach-3*brace*Math.sin(charge?.angle??0);
 const lean=(dx*.011+walk*.038+fall*(king?.32:.72)+slump*.08*Math.sin((daze??0)/153))*motion;
 const feet=king?18:14;
 const squash=.14*pull+.1*brace+.14*slam+.26*slump+.47*motion*fall-.05*lift;
 const bob=(kind===2?beat*3:Math.abs(walk)*(king?1.2:2))+motion*(leap+hit*2);

 function finish(c,w){
  g.fillStyle=c;g.fill();
  if(w){g.lineWidth=w;g.strokeStyle=ink;g.stroke()}
 }
 function oval(x,y,a,b,c,w=0,r=0){
  g.beginPath();g.ellipse(x,y,a,b,r,0,Math.PI*2);finish(c,w);
 }
 function path(c,w,x,y,...p){
  g.beginPath();g.moveTo(x,y);
  for(let i=0;i<p.length;i+=4)g.quadraticCurveTo(p[i],p[i+1],p[i+2],p[i+3]);
  g.closePath();finish(c,w);
 }
 function line(c,w,x,y,...p){
  g.beginPath();g.moveTo(x,y);
  for(let i=0;i<p.length;i+=2)g.lineTo(p[i],p[i+1]);
  if(w){g.strokeStyle=c;g.lineWidth=w;g.stroke()}
  else {g.closePath();finish(c,0)}
 }
 function star(x,y,r,c=white){
  line(c,0,x,y-r*1.4,x+r*.26,y-r*.24,x+r,y,x+r*.26,y+r*.24,x,y+r*1.4,x-r*.26,y+r*.24,x-r,y,x-r*.26,y-r*.24);
 }
 function face(y,sep,cheek){
  for(const s of sides){
   const x=s*sep;
   oval(x+s*3,y+3,3.1,1.55,cheek);
   if(blink)line(ink,1.8,x+s*2,y-2,x-s*2,y,x+s*2,y+1.7);
   else{
    oval(x,y,2.6,3.9,ink);
    oval(x-.6,y-1.5,1.15,1.35,white);
   }
  }
  line(ink,1.5,-2,y+2.6,0,y+4,2,y+2.6);
 }
 function claw(boss){
  const c=boss?ice?'#43efff':'#308afa':'#ff794e';
  const shade=boss?ice?'#2176de':'#3344b8':'#d44849';
  const glint=boss?'#b8fbff':'#ffcd78';
  const gap=motion*(hit+slam+surge);
  path(c,1.8,-8,2,-12,-4,-7,-10,-4,-9,-1,-3-gap*3,3,-9,4,-14,
    14,-9,11,1,9,9,1,10,-6,11,-8,2);
  path(shade,0,-8,0,-2,8,7,2,10,0,10,-4,12,5,3,8,-5,12,-8,0);
  path(glint,0,3,-5,5,-8,5,-11,9,-8,8,-4,6,-6,3,-5);
  if(boss){
   line('#78f0ff',0,-6,1,-2,-1,6,-2,1,4);
   line('#165bbc',0,-6,1,1,4,3,8,-4,7);
   star(6,-7,2);
  }else oval(5,-4,1.7,2,white);
 }
 function hermit(){
  for(const s of sides){
   for(let i=0;i<2;i++)oval(s*(10+6*i),10-i-s*walk*2,5,3.1,'#fc8752',1.7,-s*.48);
  }
  // Pearl whorl with a cool reflected rim and a warm sunlit edge.
  oval(-2,-21,19.5,20,'#b498dc',2.1,-.35);
  oval(-2,-24,17.5,16.5,'#98e3ed');
  oval(-2,-25,16,15,'#ffefd5');
  oval(-2,-25,12.6,12,'#efaec5');
  oval(-3,-26,10.5,10,'#fffce8');
  oval(-1,-25,8,7,'#bd9edf');
  oval(-1,-24,5.3,5,'#fff1d4');
  oval(-3,-24,2.5,2.4,'#e79cbb');
  oval(-12,-33,4.4,2.2,white,0,-.65);
  oval(10,-37,5.3,5.3,'#9adeff',1.6);
  oval(9,-38,3.5,3.2,'#fffdff');
  star(13,-41,4);
  oval(0,-2,17,13,'#ff874f',2);
  oval(0,2,13,8,'#ffdb91');
  for(const s of sides)oval(s*7,-10,5.3,6.4,'#ff9d57',1.65);
  oval(0,-6,11,5.4,'#ff9d57');
  face(-8,7,'#e35651');
  for(const s of sides){
   g.save();g.scale(s,1);g.translate(20+hit*3,-3+s*walk*2.6-hit*5);
   g.rotate(.25+s*walk*.19-.45*pull);claw(false);g.restore();
  }
 }
 function turtle(){
  for(const s of sides){
   for(let i=0;i<2;i++)oval(s*(14+6*i),9-i*9+s*walk*(i?2:-2),7,4.5,
    i?'#45a9a4':'#7be4b0',1.8,s*(.6+i*.24));
  }
  oval(0,-10,24.5,17,'#ffcf73',2);
  oval(0,-14,22,17,'#227281',2);
  for(const s of sides){
   g.save();g.scale(s,1);
   line('#56bc95',0,12,-21,16,-23,20,-16,20,-10,12,-11,8,-15);
   line('#a5f2a8',0,12,-21,16,-23,18,-19,13,-18,9,-15);
   g.restore();
  }
  line('#59cea4',0,-7,-27,0,-29,7,-27,10,-21,6,-16,-6,-16,-10,-21);
  line('#d2f6a1',0,-7,-27,0,-29,7,-27,8,-24,-8,-24);
  g.save();g.translate(-3,-25);g.rotate(walk*.08);
  for(const [w,c] of [[7,ink],[3.7,'#ff7682']]){
   line(c,w,0,0,-1,-11,-5,-17);
   line(c,w,-1,-10,4,-15,4,-20);
   line(c,w,-1,-5,-9,-8,-10,-12);
   line(c,w,6,0,11,-6,11,-12);
   line(c,w,11,-6,16,-8);
  }
  for(const [x,y] of [[-5,-17],[4,-20],[-10,-12],[11,-12],[16,-8]])oval(x,y-.65,1.6,1.3,'#ffd8aa');
  g.restore();
  oval(0,-2,15,13,'#75ddae',2);
  oval(0,3,12,7,'#fff2b7');
  for(const s of sides)oval(s*3,-11,2.1,1.6,'#36ac92');
  face(-3,7,'#ff9679');
 }
 function ray(){
  g.save();g.translate(1,-13);g.rotate(beat*.16);
  for(const [c,w] of [[ink,6],['#54cafa',2.8]])line(c,w,0,0,11,-11,12,-21,7,-28);
  line(ink,0,11,-22,-2,-30,3,-31,-6,-40,11,-35,7,-32,13,-29);
  line(gold,0,9,-25,2,-29,6,-30,-1,-37,8,-34,5,-32,11,-28);
  g.restore();
  for(const s of sides){
   g.save();g.scale(s,1);g.translate(9,-12);g.rotate(.24*walk+motion*(.35*hit-.32*pull));
   path('#3157b1',2,0,-3,14,-14,30,-15,24,-9,22,-1,18,12,0,13);
   path('#51b5f6',0,0,-3,13,-12,27,-13,16,-8,14,1,9,8,1,9);
   line(gold,0,3,1,18,-9,16,-4,24,-8,11,5,12,0,5,6);
   g.restore();
  }
  oval(0,-8,18,16,'#3b92ed',2);
  oval(0,-3,16,11,'#c4f6fc');
  for(const s of sides)oval(s*11,4,4.2,6,'#c4f6fc',1.55,-s*.4);
  line(gold,0,0,-22,5,-17,0,-12,-5,-17);
  line(white,0,0,-22,0,-17,-5,-17);
  face(-5,7,'#f79984');
 }
 function kingCrab(){
  const blue=ice?'#33d6f7':'#306dda',rim=ice?'#bffcff':'#5de5ff';
  for(const s of sides){
   g.save();g.scale(s,1);
   for(let i=0;i<3;i++){
    const x=24+8*i,y=14-i*4+(i===1?-1:1)*s*walk*3;
    path(blue,2.5,11,-7-i*4,x,-14-i*4,x+4,y,x-7,y-9,10,0);
    line(rim,0,x-7,y-13,x-2,y-9,x+1,y-4,x-5,y-9);
   }
   g.restore();
  }
  oval(0,-7,28,20,'#e47653',3);
  oval(0,-5,22,16,'#ffcd7f');
  line('#e98455',2,-17,4,0,6,17,4);
  path(blue,3,-33,-18,-38,-28,-36,-36,-29,-34,-25,-33,0,-59,25,-33,
   30,-34,36,-36,38,-27,33,-18,30,2,0,1,-30,2,-33,-18);
  path('#1f358c',0,-32,-18,-2,-8,32,-18,26,0,0,0,-26,0,-32,-18);
  for(const s of sides){
   g.save();g.scale(s,1);
   line(rim,0,3,-32,18,-34,29,-28,34,-32,29,-23,19,-29);
   line('#90efff',0,18,-34,15,-32,23,-30);
   if(dizzy||blink)line(white,3,17,-17,9,-12,18,-10);
   else{
    path(ink,2,6,-16,17,-19,23,-24,24,-8,15,-8,8,-8,6,-16);
    path(ice?'#ff657a':gold,0,8,-15,15,-16,21,-21,20,-10,14,-10,10,-10,8,-15);
    oval(13,-13,1.9,3,ink);
    oval(15,-15,1.25,1.25,white);
   }
   line(white,0,5,-6,11,-7,7,-1);
   g.restore();
  }
  line(ink,2,-5,-5,0,-7,5,-5);
  // Crown and inset sapphire remain clear of both claws in the raised stance.
  for(const w of [5,0])line(w?ink:gold,w,-16,-36,-20,-54,-9,-48,0,-64,9,-48,20,-54,16,-36,0,-32,-16,-36);
  line('#eb8646',0,-16,-41,0,-39,16,-41,15,-36,0,-33,-15,-36);
  line(white,0,-6,-51,0,-63,1,-47);
  for(const s of sides)oval(s*19,-54,3.2,3.2,gold,2);
  const gem=ice?'#ff4588':'#1575ed';
  for(const w of [4,0])line(w?ink:gem,w,0,-48,9,-37,0,-24,-9,-37,0,-48);
  line(ice?'#ffa9cf':rim,0,0,-48,0,-36,-9,-37);
  line(ice?'#ab2378':'#3943bc',0,9,-37,0,-24,0,-36);
  star(-2,-40,3+lift+brace);
  if(pose.moon&&lift){
   oval(0,-67,9*lift,9*lift,white);
   oval(3*lift,-69,7.4*lift,7.4*lift,'#7c61e6');
  }
  for(const s of sides){
   g.save();g.scale(s,1);
   const x=40-7*hit-4*lift-11*slam-4*surge;
   const y=-16-23*lift-8*pull+12*slam-11*brace+s*walk*3;
   line(ink,14,23,-8,x-3,y+8);
   line('#8753b4',9,23,-8,x-3,y+8);
   g.translate(x,y);g.rotate(.1+.33*lift-.72*hit-.55*surge+.16*s*walk);
   g.scale(1.53,1.7);claw(true);
   oval(0,8,7,2,gold,1.4);
   g.restore();
  }
  if(dizzy)for(let i=0;i<detail+1;i++){
   const a=i*2*Math.PI/(detail+1)+daze/260;
   const x=detail?Math.cos(a)*28:0,y=detail?-73+Math.sin(a)*5:-77;
   star(x,y,6.5,ink);
   star(x,y,4.6,gold);
  }
 }
 g.save();g.lineJoin='round';g.lineCap='round';
 g.globalAlpha*=fade;
 oval(0,feet-1,king?39:20,king?7:5,'#0c284459');
 g.translate(dx*motion,feet+dy*motion-bob);g.rotate(lean);
 g.scale(1+squash*.34,1-squash);g.translate(0,-feet);
 if(kind===0)hermit();
 else if(kind===1)turtle();
 else if(kind===2)ray();
 else kingCrab();
 if(age>=0&&detail&&impact<.58){
  const r=king?31:16;
  star(-Math.cos(angle)*r,-r-Math.sin(angle)*r,(1-ease(impact/.58))*(heavy?12:7));
 }
 g.restore();
 // The short flash follows the attack direction, independent of incoming recoil.
 if(at&&detail&&t>-36&&t<120){
  g.save();g.translate(0,king?-17:-6);g.rotate(aim);
  g.globalAlpha*=ease(1+t/36)*(1-ease(t/120));
  const r=(king?51:33)+Math.max(0,-Math.sin(aim))*14;
  if(kind===2)line(gold,2.6,r-5,-10,r+4,-3,r-3,-1,r+7,8);
  else{
   g.beginPath();g.moveTo(r,-11);g.quadraticCurveTo(r+9,0,r,11);
   g.lineWidth=3;g.strokeStyle=white;g.stroke();
  }
  if(detail===2)star(r+7,0,4,gold);
  g.restore();
 }
 if(dead&&detail&&age>345){
  g.save();
  const u=(age-345)/455;
  g.globalAlpha*=Math.sin(Math.PI*u);
  for(let i=0;i<(detail===1?3:king?9:6);i++){
   const x=Math.cos(i*2.4)*(king?36:19)*(.6+u);
   const y=5+Math.sin(i*2.4)*8-u*(35+11*(i%3));
   const r=1+2*Math.sin(Math.PI*u);
   if(i%2)star(x,y,r,gold);
   else{
    oval(x,y,r,r,'#86eafd');
    oval(x-r*.3,y-r*.3,r*.5,r*.5,white);
   }
  }
  g.restore();
 }
}
