/* FEED DAYS v1.8.0 — new owner-approved four-frame west attack.
   Legacy hook names retained; actual movement drives the visual only. */
(function(){
'use strict';
const atlas=new Image(),idle=new Image(),ne=new Image(),idleSix=new Image(),combatEast=new Image(),combatSE=new Image(),combatSouth=new Image(),combatNorth=new Image(),combatNE=new Image(),attackEast=new Image(),attackSE=new Image(),attackSouth=new Image(),attackNE=new Image(),attackNW=new Image(),attackNorth=new Image(),attackSW=new Image(),attackWest=new Image();
attackWest.src='./assets/characters/starter-male-attack-west-v180.webp?v=180';
attackSW.src='./assets/characters/starter-male-attack-sw.webp?v=173';
attackNorth.src='./assets/characters/starter-male-attack-north.webp?v=172';
attackNW.src='./assets/characters/starter-male-attack-nw.webp?v=171';
attackNE.src='./assets/characters/starter-male-attack-ne.webp?v=169';
attackSouth.src='./assets/characters/starter-male-attack-south.webp?v=165';
attackSE.src='./assets/characters/starter-male-attack-se.webp?v=164';
attackEast.src='./assets/characters/starter-male-attack-east.webp?v=159';
combatNE.src='./assets/characters/starter-male-combat-ne.webp?v=157';
combatNorth.src='./assets/characters/starter-male-combat-north.webp?v=156';
combatSouth.src='./assets/characters/starter-male-combat-south.webp?v=154';
combatSE.src='./assets/characters/starter-male-combat-se.webp?v=153';
combatEast.src='./assets/characters/starter-male-combat-east.webp?v=151';
idleSix.src='./assets/characters/starter-male-idle-six.webp?v=145';
const idleCols=[-1,0,1,2,-1,3,4,5]; // E, SE, S, SW, W, NW, N, NE
ne.src='./assets/characters/starter-male-ne.webp?v=143';
atlas.src='./assets/characters/starter-male-six.webp?v=142';
idle.src='./assets/characters/starter-male-east.webp?v=141';
const rows=[0,1,2,3,4,-1,5,-1]; // E, SE, S, SW, W, NW, N, NE
const ready=(img,w,h)=>img.complete&&img.naturalWidth===w&&img.naturalHeight===h;
let owner=null,map=null,dir=0,moving=false,elapsed=0,attackPose=null;
function sideFacing(dx,dy,previous){return Math.abs(dx)<=Math.hypot(dx,dy)*0.12?(previous===4?4:0):dx<0?4:0;}
function motion(ch,dx,dy,dt){
 if(owner!==ch||map!==ch.map){owner=ch;map=ch.map;dir=0;moving=false;elapsed=0;attackPose=null}
 if(Math.hypot(dx,dy)<=.001){moving=false;elapsed=0;return}
 const next=sideFacing(dx,dy,dir);
 if(!moving||next!==dir)elapsed=0;
 else elapsed=(elapsed+Math.max(0,Math.min(dt,100)))%600;
 dir=next;moving=true;
}

// Each entry: right hand x,y then left hand x,y, in the final displayed 96px cell.
// Measured from the actual approved atlases. Mirrored directions swap anatomical hands.
const mirrorHands=p=>[95-p[2],p[3],95-p[0],p[1]];
const eastHands=[[36,60,67,53],[44,61,60,56],[65,54,38,61],[51,62,59,59]];
const seHands=[[36,55,62,57],[36,60,59,56],[34,55,60,58],[46,59,59,52]];
const neHands=[[33,56,62,46],[59,53,35,50],[64,44,34,57],[60,53,35,49]];
const runHands=[
 eastHands,seHands,
 [[42,56,61,58],[37,61,57,55],[39,57,57,56],[43,55,61,61]],
 seHands.map(mirrorHands),
 [[31,52,61,58],[36,56,53,61],[59,61,34,54],[38,58,47,60]],
 neHands.map(mirrorHands),
 [[60,47,37,60],[61,61,39,49],[61,59,39,48],[59,50,37,62]],
 neHands
];
const idleHands=[[47,65,54,64],[39,64,61,62],[36,64,60,64],[34,62,56,64],[41,64,48,65],[58,61,39,64],[61,64,36,64],[57,65,36,62]];
// Far-side weapons render behind the sprite; near-side weapons above it.
// In front/back views both hands are visible.
const farSide=[1,1,-1,0,0,0,-1,1];
// Absolute angle from vertically downward, per running frame.
// 135° is diagonally upward; 150° is closer to vertical.
const rightRunLift=[
 [135,125,150,140], // E
 [140,125,150,135], // SE
 [135,125,130,150], // S
 [130,140,125,150], // SW
 [150,140,125,135], // W
 [150,140,125,140], // NW
 [150,125,135,140], // N
 [135,140,150,140]  // NE
];
// Keep blade on a consistent screen side throughout each four-frame cycle.
// Select side to favor clearance from body/face; no sign flip when a fist crosses center.
const rightRunSide=[1,-1,-1,-1,-1,1,1,1];
// Independent per-hand motion profiles. Opposite phase gives a counter-swing;
// opposite screen side separates the two blade tips without flipping within a cycle.
// This is for two independent one-handed weapons, not one two-handed weapon.
const leftRunLift=rightRunLift.map(frames=>frames.map((_,i)=>frames[(i+2)%4]));
const leftRunSide=rightRunSide.map(side=>-side);
const runWeaponProfiles=[
 {lift:rightRunLift,side:rightRunSide},
 {lift:leftRunLift,side:leftRunSide}
];
// Experimental Combat Front: both fists are forward in all four east frames.
// Coordinates measured on the actual 96px cells, right (near), left (far).
const combatEastHands=[[54,55,62,54],[53,55,59,54],[53,55,62,54],[52,55,60,54]];
// Keep the approved nominal angles. A smooth 600ms counter-sway replaces
// the old frame-stepped +/-2 degree wobble, rotating about the fist only.
const combatEastMotion=[135,140];
// Reuse the approved east atlas, mirror coordinates and swap anatomical hands.
const combatWestHands=combatEastHands.map(mirrorHands);
// Fist centers from the approved southeast sprite, in 96px cells.
const combatSEHands=[[52,53,63,52],[51,53,62,52],[51,53,63,52],[51,53,64,52]];
const combatSWHands=combatSEHands.map(mirrorHands);
// Front-facing character: anatomical right is screen-left.
const combatSouthHands=[[39.8,55,59.4,54.8],[39.8,54.7,58.5,54.4],[39.6,55,59,55],[39.7,54.9,59,54.3]];
// Owner-approved near-vertical blades; face overlap is intentional.
const combatSouthMotion=[170,170];
const combatSwayDegrees=5;
function combatBladeLift(hand){
 const base=(dir===2||dir>=5?combatSouthMotion:combatEastMotion)[hand];
 return base+(hand===0?1:-1)*combatSwayDegrees*Math.sin(elapsed*Math.PI/300);
}
// Back view: anatomical right is screen-right. Both weapons behind the body.
const combatNorthHands=[[58,44,36,44],[59,44,36,44],[58,44,36,44],[59,44,36,44]];
// NE right fist visible; left grip is estimated behind the head/body.
const combatNEHands=[[68,47,59,43],[63,48,55,44],[67,50,58,45],[60,48,53,44]];
const combatNWHands=combatNEHands.map(mirrorHands);
function isOneHandBlade(item){
 if(!item||item.twoHanded||item.hands===2||item.grip==='twoHanded')return false;
 const name=String(item.name||'');
 return /ดาบ|มีด|sword|dagger/i.test(name)&&!/ดาบใหญ่|ดาบสองมือ|สองมือ|greatsword|two.hand/i.test(name);
}
function drawHeldSword(x,top,size,hx,hy,liftDeg=0,bladeSide=1,projectedLength=1){
 const k=size/96;
 ctx.save();
 ctx.translate(x+(hx-48)*k,top+hy*k);
 ctx.scale(k,k);
 // Rotate around the existing fist socket, not the blade tip.
 // Idle rendering keeps the old base angle for either hand.
 const baseAngle=-Math.atan2(hx-48,13);
 const angle=liftDeg===0?baseAngle:-bladeSide*liftDeg*Math.PI/180;
 ctx.rotate(angle);
 // Foreshorten only the projected weapon, preserving the grip position.
 if(projectedLength!==1)ctx.scale(1,projectedLength);
 ctx.lineJoin='round';
 ctx.lineWidth=1.4;ctx.strokeStyle='#51464b';
 ctx.fillStyle='#d5e9ee';
 ctx.beginPath();ctx.moveTo(-3.1,7);ctx.lineTo(3.1,7);ctx.lineTo(2.8,29);ctx.lineTo(0,34);ctx.lineTo(-2.8,29);ctx.closePath();ctx.fill();ctx.stroke();
 ctx.fillStyle='#fff6cf';ctx.beginPath();ctx.moveTo(-1.7,8);ctx.lineTo(-.2,8);ctx.lineTo(-.2,30);ctx.lineTo(-1.7,27);ctx.closePath();ctx.fill();
 // Leave the center of the grip uncovered so the hand remains visible.
 ctx.fillStyle='#493b39';ctx.fillRect(-2.3,-7,4.6,4);ctx.fillRect(-2.3,3,4.6,3);
 ctx.fillStyle='#b98b5b';ctx.fillRect(-3.5,-8,7,2.5);ctx.fillRect(-7,5,14,3);
 ctx.restore();
}
function drawPose(img,col,row,flip,x,top,size,hands,right,left,runFrame=-1,combatFront=false){
 const far=farSide[dir];
 const held=[right,left];
 function pass(behind){
  for(let hand=0;hand<2;hand++){
   const behindBody=(combatFront&&dir===6)||hand===far;
   if(!held[hand]||behindBody!==behind)continue;
   const profile=runWeaponProfiles[hand];
   const lift=combatFront?combatBladeLift(hand):runFrame<0?0:profile.lift[dir][runFrame];
   drawHeldSword(x,top,size,hands[hand*2],hands[hand*2+1],lift,combatFront?(dir===6?(hand===0?1:-1):dir===2?(hand===0?-1:1):dir===3||dir===4||dir===5?-1:1):profile.side[dir]);
  }
 }
 pass(true);
 ctx.save();ctx.imageSmoothingEnabled=true;
 if(flip){ctx.translate(x,0);ctx.scale(-1,1);ctx.drawImage(img,col*96,row*96,96,96,-size/2,top,size,size)}
 else ctx.drawImage(img,col*96,row*96,96,96,x-size/2,top,size,size);
 ctx.restore();
 // Idle only: layer armor before near-side held weapons; never reuse idle art for run.
 if(runFrame<0&&window.fdWoodArmorPreview)window.fdWoodArmorPreview.draw(ctx,dir,x,top,size,owner);
 pass(false);
}

// Visual attack clock follows the duration snapshot supplied by the gameplay scheduler.
const attackHands=[[37.2,58.9],[32.3,22.2],[83.5,54.3],[41.9,60.2]];
const attackAngles=[45,70,90,45],attackSides=[1,-1,1,1];
const attackSEHands=[[30.46,52.88],[31.52,37.05],[68.31,61.32],[32.7,59.34]];
const attackSEAngles=[45,145,55,27],attackSESides=[-1,-1,1,1];
const attackSouthHands=[[33,57],[32,33],[47,62],[46,62]];
const attackSouthAngles=[30,155,5,3],attackSouthSides=[-1,-1,-1,-1];
const attackNEHands=[[63.1,54.64],[64.95,26.91],[73.52,56.35],[66.6,67.29]];
const attackNEAngles=[140,180,125,65],attackNESides=[1,1,1,1];
const attackNWHands=[[64.72,54.09],[62.92,23.03],[28.35,59.05],[33.15,64.39]];
const attackNWAngles=[125,145,65,65],attackNWSides=[1,1,-1,-1];
const attackNorthHands=[[63.14,44.4],[65.18,31.09],[54.31,42.77],[63.68,60.42]];
const attackNorthAngles=[150,180,175,45],attackNorthLength=[1,1,.3,1];
const attackSWHands=[[25.04,55.24],[22.16,37.4],[27.43,67.84],[31.88,67.96]];
const attackSWAngles=[55,180,55,60];
const attackWestHands=[[64.83,28.25],[21.58,36.43],[23.88,62.46],[33.15,63.03]];
// Frames 3 and 4 deliberately share the approved impact blade angle.
const attackWestAngles=[118.9,157.6,68.6,68.6],attackWestLength=[1.664,1.141,1.086,1.052];
function attackAtlas(facing){return facing===4?attackWest:facing===3?attackSW:facing===6?attackNorth:facing===5?attackNW:facing===7?attackNE:facing===2?attackSouth:facing===1?attackSE:attackEast}
const attackColors={normal:'#dce6ef',fire:'#ff651c',ice:'#39caff',lightning:'#f8dd39',thunder:'#f8dd39',dark:'#ae42ef',divine:'#ffbc42',poison:'#60d832',blood:'#ed2549'};
function attackColor(w){
 const raw=w.slashColor;
 if(typeof raw==='string'&&/^#[0-9a-f]{6}$/i.test(raw))return raw;
 const element=String(w.element||'').toLowerCase();
 return Object.prototype.hasOwnProperty.call(attackColors,element)?attackColors[element]:'#39caff';
}
function isAttackSword(w){
 return isOneHandBlade(w)&&/ดาบ|sword/i.test(String(w.name||''));
}
function startAttack(ch,tx,ty,right,left,now,duration=380){
 attackPose=null;
 if(!ch||ch.gender!=='male'||ch.riding||!isAttackSword(right)||left||!Number.isFinite(now)||!Number.isFinite(duration)||duration<=0)return false;
 const dx=tx-ch.x,dy=ty-ch.y;
 if(!Number.isFinite(dx)||!Number.isFinite(dy)||Math.hypot(dx,dy)<.001)return false;
 const facing=sideFacing(dx,dy,dir);
 if(![0,1,2,3,4,5,6,7].includes(facing)||!ready(attackAtlas(facing),384,96))return false;
 attackPose={ch,map:ch.map,weapon:right,uid:right.uid,start:now,duration,color:attackColor(right),facing};
 // Visual side follows the target's horizontal component; targeting coordinates remain unchanged.
 if(owner===ch&&map===ch.map)dir=facing;
 return true;
}
function attackSlash(x,top,size,t,color,diagonal=false){
 // Separate, recolorable procedural crescent. No effect pixels in the character sprite.
 if(t<110||t>=330)return;
 const opacity=t<165?(t-110)/55:t<230?1:1-(t-230)/100;
 if(opacity<=0)return;
 const k=size/96;
 ctx.save();ctx.translate(x,top+(diagonal?57:49)*k);ctx.scale(k,k);
 if(diagonal)ctx.rotate(Math.PI/6);
 ctx.globalAlpha*=opacity;ctx.shadowColor=color;ctx.shadowBlur=9;
 ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(18,-36);
 ctx.bezierCurveTo(67,-39,86,-5,62,14);
 ctx.bezierCurveTo(43,29,17,28,0,22);
 ctx.bezierCurveTo(42,20,65,2,49,-16);
 ctx.bezierCurveTo(42,-25,30,-32,18,-36);
 ctx.closePath();ctx.fill();
 ctx.shadowBlur=0;ctx.strokeStyle='#f5ffff';ctx.lineWidth=2;
 ctx.beginPath();ctx.moveTo(35,-31);ctx.bezierCurveTo(76,-17,78,10,32,24);ctx.stroke();
 ctx.restore();
}
// South-facing slash is a separate low arc, with the blade passing toward the viewer.
function attackSouthSlash(x,top,size,t,color){
 if(t<110||t>=330)return;
 const opacity=t<165?(t-110)/55:t<230?1:1-(t-230)/100;
 if(opacity<=0)return;
 const k=size/96;
 ctx.save();ctx.translate(x,top+66*k);ctx.scale(k,k);
 ctx.globalAlpha*=opacity;ctx.shadowColor=color;ctx.shadowBlur=9;ctx.fillStyle=color;
 ctx.beginPath();ctx.moveTo(-28,-29);
 ctx.bezierCurveTo(-48,-4,-35,31,-4,36);
 ctx.bezierCurveTo(18,40,35,25,39,9);
 ctx.bezierCurveTo(22,23,4,27,-13,15);
 ctx.bezierCurveTo(-29,4,-34,-12,-28,-29);
 ctx.closePath();ctx.fill();ctx.shadowBlur=0;ctx.strokeStyle='#f5ffff';ctx.lineWidth=2;
 ctx.beginPath();ctx.moveTo(-32,-17);ctx.bezierCurveTo(-44,20,-3,48,29,22);ctx.stroke();ctx.restore();
}
// NE overhead slash: high-to-low crescent, behind the body, independent of sword.
function attackNESlash(x,top,size,t,color){
 if(t<165||t>=350)return;
 const opacity=t<230?1:1-(t-230)/120;
 const k=size/96;
 // Follow the impact/recovery fist along its downward path.
 const u=Math.max(0,Math.min(1,(t-165)/165));
 ctx.save();ctx.translate(x+(24-5*u)*k,top+(40+24*u)*k);ctx.scale(k,k);
 ctx.globalAlpha*=opacity;ctx.shadowColor=color;ctx.shadowBlur=9;ctx.fillStyle=color;
 ctx.beginPath();ctx.moveTo(-8,-49);
 ctx.bezierCurveTo(36,-54,62,-25,53,7);
 ctx.bezierCurveTo(46,28,22,40,-7,37);
 ctx.bezierCurveTo(23,26,40,7,35,-14);
 ctx.bezierCurveTo(31,-31,14,-43,-8,-49);
 ctx.closePath();ctx.fill();ctx.shadowBlur=0;ctx.strokeStyle='#f5ffff';ctx.lineWidth=2;
 ctx.beginPath();ctx.moveTo(9,-46);ctx.bezierCurveTo(56,-38,66,11,19,32);ctx.stroke();ctx.restore();
}
// North: projected frontal strike, behind the head/body in screen space.
function attackNorthSlash(x,top,size,t,color){
 if(t<165||t>=350)return;
 const k=size/96;
 ctx.save();ctx.translate(x,top);ctx.scale(k,k);
 ctx.globalAlpha*=t<230?1:(350-t)/120;
 ctx.shadowColor=color;ctx.shadowBlur=9;ctx.fillStyle=color;
 if(t<230){
  // Arc endpoints near the neck; center hidden behind the hair.
  ctx.beginPath();ctx.moveTo(-37,43);
  ctx.bezierCurveTo(-37,17,-17,12,0,12);
  ctx.bezierCurveTo(18,12,39,22,39,43);
  ctx.bezierCurveTo(30,28,16,22,0,22);
  ctx.bezierCurveTo(-16,22,-28,29,-37,43);
  ctx.closePath();ctx.fill();ctx.shadowBlur=0;ctx.strokeStyle='#f5ffff';ctx.lineWidth=2;
  ctx.beginPath();ctx.moveTo(-32,32);ctx.bezierCurveTo(-14,9,19,13,34,34);ctx.stroke();
 }else{
  // Separate short recovery trail, matching the lowered right-hand sword.
  ctx.beginPath();ctx.moveTo(14,77);
  ctx.bezierCurveTo(25,86,43,87,49,65);
  ctx.bezierCurveTo(48,91,25,93,14,77);
  ctx.closePath();ctx.fill();ctx.shadowBlur=0;ctx.strokeStyle='#f5ffff';ctx.lineWidth=1.4;
  ctx.beginPath();ctx.moveTo(23,83);ctx.bezierCurveTo(37,91,46,80,48,72);ctx.stroke();
 }
 ctx.restore();
}
function drawAttack(ch,x,top,size,right,left){
 const a=attackPose;if(!a)return false;
 const age=Date.now()-a.start;
 const t=age*380/a.duration;
 if(a.ch!==ch||a.map!==ch.map||ch.riding||!isAttackSword(right)||left||(a.uid?a.uid!==right.uid:a.weapon!==right)||gamePaused||ui||age<0||age>=a.duration||!ready(attackAtlas(a.facing),384,96)){attackPose=null;return false}
 const frame=t<110?0:t<165?1:t<230?2:3;
 // West uses its own right-hand body art, never a mirrored body.
 if(a.facing===4){
  if(frame>=2){
   ctx.save();ctx.translate(x,0);ctx.scale(-1,1);attackSlash(0,top,size,t,a.color,false);ctx.restore();
  }
  const h=attackWestHands[frame];
  if(frame===0)drawHeldSword(x,top,size,h[0],h[1],attackWestAngles[frame],-1,attackWestLength[frame]);
  ctx.save();ctx.imageSmoothingEnabled=true;
  ctx.drawImage(attackWest,frame*96,0,96,96,x-size/2,top,size,size);ctx.restore();
  if(frame!==0)drawHeldSword(x,top,size,h[0],h[1],attackWestAngles[frame],-1,attackWestLength[frame]);
  return true;
 }
 // Mirror the entire visual coordinate system around the player for west.
 // Sprite, grip, weapon rotation, and crescent reflect together; no extra atlas.
 const west=a.facing===4,diagonal=a.facing===1,south=a.facing===2,northeast=a.facing===7,northwest=a.facing===5;
 if(west){ctx.save();ctx.translate(x,0);ctx.scale(-1,1)}
 const anchor=west?0:x;
 // SW has its own anatomical right-hand pose atlas. Reflect only the VFX.
 if(a.facing===3){
  if(frame>=2){
   ctx.save();ctx.translate(x,0);ctx.scale(-1,1);attackSlash(0,top,size,t,a.color,true);ctx.restore();
  }
  const h=attackSWHands[frame];
  // Allow the hair to mask the raised weapon naturally at wind-up.
  if(frame===1)drawHeldSword(x,top,size,h[0],h[1],attackSWAngles[frame],-1);
  ctx.save();ctx.imageSmoothingEnabled=true;
  ctx.drawImage(attackSW,frame*96,0,96,96,x-size/2,top,size,size);ctx.restore();
  if(frame!==1)drawHeldSword(x,top,size,h[0],h[1],attackSWAngles[frame],-1);
  return true;
 }
 if(a.facing===6){
  attackNorthSlash(x,top,size,t,a.color);
  const h=attackNorthHands[frame];
  drawHeldSword(x,top,size,h[0],h[1],attackNorthAngles[frame],1,attackNorthLength[frame]);
  ctx.save();ctx.imageSmoothingEnabled=true;
  ctx.drawImage(attackNorth,frame*96,0,96,96,x-size/2,top,size,size);
  ctx.restore();return true;
 }
 if(northeast)attackNESlash(anchor,top,size,t,a.color);
 // NW has its own body art. Only the independent crescent is reflected.
 if(northwest){
  ctx.save();ctx.translate(x,0);ctx.scale(-1,1);attackNESlash(0,top,size,t,a.color);ctx.restore();
  if(frame<2){const h=attackNWHands[frame];drawHeldSword(x,top,size,h[0],h[1],attackNWAngles[frame],attackNWSides[frame]);}
 }
 ctx.save();ctx.imageSmoothingEnabled=true;
 ctx.drawImage(attackAtlas(a.facing),frame*96,0,96,96,anchor-size/2,top,size,size);
 ctx.restore();
 if(northwest){
  if(frame>=2){const h=attackNWHands[frame];drawHeldSword(x,top,size,h[0],h[1],attackNWAngles[frame],attackNWSides[frame]);}
  return true;
 }
 const hand=(northeast?attackNEHands:south?attackSouthHands:diagonal?attackSEHands:attackHands)[frame];
 drawHeldSword(anchor,top,size,hand[0],hand[1],(northeast?attackNEAngles:south?attackSouthAngles:diagonal?attackSEAngles:attackAngles)[frame],(northeast?attackNESides:south?attackSouthSides:diagonal?attackSESides:attackSides)[frame]);
 if(south)attackSouthSlash(anchor,top,size,t,a.color);
 else if(!northeast)attackSlash(anchor,top,size,t,a.color,diagonal);
 if(west)ctx.restore();
 return true;
}

// R44 shared head: approved E R02, SE R02, S R44, N R01, NE R02, NW R01, W R02, SW R02. Native legacy pixels
// are retained below the exact reviewed cut. Cache body-only cells once.
// Head atlas references and clocks belong to the existing idle modules.
const sharedRunCuts=[[[[0,46],[44,45],[48,44],[49,45],[53,46],[57,47]],[[0,45],[45,44],[49,43],[50,44],[54,45],[58,46]],[[0,46],[44,45],[48,44],[49,45],[53,46],[57,47]],[[0,46],[44,45],[48,44],[49,45],[53,46],[57,47]]],[[[0,45],[40,44],[45,45],[49,46],[54,47],[58,48],[60,49],[61,50]],[[0,45],[40,44],[41,45],[46,46],[51,47],[56,48]],[[0,46],[40,45],[45,46],[50,47],[55,48],[61,49]],[[0,45],[40,44],[45,45],[49,46],[54,47],[60,48]]],[[[0,0],[26,32],[27,33],[28,34],[29,37],[31,39],[32,40],[34,42],[37,44],[42,45],[44,46],[55,45],[58,44],[62,43],[63,42],[64,40],[66,39],[68,37],[70,33],[72,0]],[[0,0],[27,35],[28,34],[29,39],[31,41],[32,42],[34,44],[37,45],[38,46],[41,47],[44,48],[55,47],[58,46],[62,45],[63,44],[64,42],[66,41],[68,39],[70,35],[72,0]],[[0,0],[27,33],[28,34],[29,37],[31,39],[32,40],[34,42],[37,43],[38,44],[42,45],[44,46],[55,45],[58,44],[62,43],[63,42],[64,40],[66,39],[68,36],[69,37],[70,33],[72,0]],[[0,0],[27,35],[28,34],[29,39],[31,41],[32,42],[34,44],[37,45],[38,46],[42,47],[44,48],[55,47],[58,46],[62,45],[63,44],[64,42],[65,39],[66,41],[68,39],[70,35],[72,0]]],[[[0,48],[40,47],[45,46],[48,45],[52,44],[56,43],[60,42]],[[0,48],[42,48],[46,47],[49,46],[52,44],[56,44],[60,43]],[[0,48],[41,48],[45,47],[49,46],[52,44],[56,43],[60,42]],[[0,47],[41,47],[45,46],[49,45],[53,44],[57,43],[61,42]]],[[[0,46],[39,45],[43,44],[47,45],[51,46],[55,45]],[[0,45],[40,44],[44,43],[48,44],[52,45],[56,45]],[[0,46],[39,45],[43,44],[47,45],[51,46],[55,45]],[[0,46],[40,45],[44,44],[48,45],[52,46],[56,45]]],null,[[[0,44],[36,45],[40,44],[43,44],[46,44],[53,44],[57,43],[61,43],[65,44]],[[0,45],[36,46],[40,45],[44,45],[47,45],[54,45],[58,44],[62,44],[66,45]],[[0,44],[36,45],[40,44],[44,44],[47,44],[54,44],[58,43],[62,44],[66,44]],[[0,46],[36,47],[40,46],[44,46],[47,46],[54,46],[58,45],[62,45],[66,46]]],[[[0,43],[39,43],[43,44],[49,44],[52,43],[56,44],[59,42],[61,40],[67,40]],[[0,42],[37,42],[40,43],[44,44],[50,44],[53,43],[57,45],[60,44]],[[0,43],[38,43],[42,44],[49,44],[52,43],[56,44],[59,42],[61,40],[67,40]],[[0,43],[37,43],[40,44],[45,44],[51,44],[54,43],[58,45],[61,44]]]];
const sharedRunShift=[[[16,-2],[16,-6],[16,-2],[16,-2]],[[12,-2],[12,2],[12,2],[12,-2]],[[8,8],[8,16],[8,8],[12,16]],[[-18,2],[-18,6],[-18,6],[-18,2]],[[-22,-2],[-22,-6],[-22,-2],[-22,-2]],[[-16,-12],[-16,-12],[-16,-12],[-16,-12]],[[4,-8],[4,-4],[4,-8],[4,0]],[[16,-12],[16,-12],[16,-12],[16,-12]]];
const sharedRunCache=Array(8).fill(null);
function sharedRunBody(d){
 if(!sharedRunCuts[d])return null;
 const src=d===7?ne:atlas;
 const sourceRow=d===7?0:rows[d];
 if(sourceRow<0||!ready(src,384,d===7?96:576))return null;
 if(sharedRunCache[d])return sharedRunCache[d];
 const c=document.createElement('canvas');c.width=384;c.height=96;
 const g=c.getContext('2d');if(!g)return null;
 g.imageSmoothingEnabled=false;
 g.drawImage(src,0,sourceRow*96,384,96,0,0,384,96);
 for(let f=0;f<4;f++){
  const cut=sharedRunCuts[d][f];
  for(let j=0;j<cut.length;j++){
   const [x,y]=cut[j],end=j+1<cut.length?cut[j+1][0]:96;
   if(y>0)g.clearRect(f*96+x,0,end-x,y);
  }
 }
 sharedRunCache[d]=c;return c;
}
function drawSharedRun(d,head,x,top,size){
 if(!sharedRunShift[d]||!head||!head.runReady||typeof head.drawRunHead!=='function')return false;
 const body=sharedRunBody(d===5?7:d);if(!body)return false;
 const frame=Math.floor(elapsed/150),[dx,dy]=sharedRunShift[d][frame];
 ctx.save();try{ctx.imageSmoothingEnabled=true;
  if('imageSmoothingQuality' in ctx)ctx.imageSmoothingQuality='high';
  // NW reuses the approved NE cut cell, mirrored around the cell center.
  // The separately approved NW master head is never mirrored here.
  if(d===5){ctx.save();try{ctx.translate(x,0);ctx.scale(-1,1);ctx.drawImage(body,frame*96,0,96,96,-size/2,top,size,size);}finally{ctx.restore();}}
  else ctx.drawImage(body,frame*96,0,96,96,x-size/2,top,size,size);
  head.drawRunHead(ctx,x,top,size,dx,dy);
 }finally{ctx.restore();}
 return true;
}
// R45: reviewed directional idle bodies. Cut only native legacy pixels; reuse master head clock.
const sharedIdleConfig=[{cuts:[[0,46],[44,46],[47,45],[50,45],[53,46],[56,47],[59,46]],shift:[16,4]},{cuts:[[0,47],[39,47],[43,48],[47,49],[50,49],[54,49],[57,48],[60,47],[63,46]],shift:[12,12]},{cuts:[[0,46],[33,46],[36,47],[40,48],[44,48],[52,48],[56,47],[60,46],[64,46]],shift:[0,12]},{cuts:[[0,47],[35,47],[39,48],[43,49],[47,49],[51,48],[54,47],[58,46],[62,46]],shift:[-12,12]},{cuts:[[0,46],[37,47],[40,46],[43,45],[46,45],[49,46],[52,46]],shift:[-16,4]},{cuts:[[0,47],[39,48],[43,48],[54,47],[56,46],[60,46]],shift:[-16,8]},{cuts:[[0,48]],shift:[0,12]},{cuts:[[0,47],[38,47],[40,48],[44,48],[50,48],[53,47],[55,46],[58,46],[61,46]],shift:[16,4]}];
const sharedIdleCache=Array(8).fill(null);
function sharedIdleBody(d){
 const cfg=sharedIdleConfig[d];if(!cfg)return null;
 const side=d===0||d===4,src=side?idle:idleSix,col=side?0:idleCols[d];
 if(col<0||!ready(src,576,96))return null;
 if(sharedIdleCache[d])return sharedIdleCache[d];
 const c=document.createElement('canvas');c.width=96;c.height=96;
 const g=c.getContext('2d');if(!g)return null;
 g.imageSmoothingEnabled=false;
 if(d===4){g.translate(96,0);g.scale(-1,1);}
 g.drawImage(src,col*96,0,96,96,0,0,96,96);
 if(d===4)g.setTransform(1,0,0,1,0,0);
 for(let j=0;j<cfg.cuts.length;j++){
  const [x,y]=cfg.cuts[j],end=j+1<cfg.cuts.length?cfg.cuts[j+1][0]:96;
  if(y>0)g.clearRect(x,0,end-x,y);
 }
 sharedIdleCache[d]=c;return c;
}
function drawSharedIdle(d,head,x,top,size){
 const cfg=sharedIdleConfig[d];
 if(!cfg||!head||!head.runReady||typeof head.drawRunHead!=='function')return false;
 const body=sharedIdleBody(d);if(!body)return false;
 const [dx,dy]=cfg.shift;
 ctx.save();try{
  ctx.imageSmoothingEnabled=true;
  if('imageSmoothingQuality' in ctx)ctx.imageSmoothingQuality='high';
  ctx.drawImage(body,0,0,96,96,x-size/2,top,size,size);
  if(window.fdWoodArmorPreview)window.fdWoodArmorPreview.draw(ctx,d,x,top,size,owner);
  head.drawRunHead(ctx,x,top,size,dx,dy);
 }finally{ctx.restore();}
 return true;
}
let seDrawResult='not called',idleDiagnostic=null;
const fdR45Debug=new URLSearchParams(location.search).get('fddebug')==='1';
window.fdEastDebugState=()=>({version:'modularstarterr07-scale100shadow',idleDiagnostic,direction:['E','SE','S','SW','W','NW','N','NE'][dir],moving,paused:!!gamePaused,ui:!!ui,ownerReady:!!owner,render:seDrawResult});
function draw(ch,x,y,right,left){
 window.fdStarterModularEActive=false;
 seDrawResult=ch.gender!=='male'?'not male':ch!==owner||ch.map!==map?'motion not initialized':ch.riding?'mounted':dir!==0&&dir!==1&&dir!==7&&dir!==6&&dir!==5&&dir!==4&&dir!==3?'direction not E/SE/NE/N/NW/W/SW':moving?'moving':gamePaused?'paused':ui?'UI open':right||left?'weapon equipped':ch.equip&&ch.equip.head?'head item equipped':!(dir===3?window.fdHeadSWIdle:dir===4?window.fdHeadWIdle:dir===5?window.fdHeadNWIdle:dir===6?window.fdHeadNIdle:dir===7?window.fdHeadNEIdle:dir===0?window.fdHeadEIdle:window.fdHeadSEIdle)?'idle script missing':!(dir===3?window.fdHeadSWIdle:dir===4?window.fdHeadWIdle:dir===5?window.fdHeadNWIdle:dir===6?window.fdHeadNIdle:dir===7?window.fdHeadNEIdle:dir===0?window.fdHeadEIdle:window.fdHeadSEIdle).ready?'idle image not ready':'eligible';
 if(ch.gender!=='male'||ch!==owner||ch.map!==map||ch.riding)return false;
 const active=moving&&!gamePaused&&(!ui||ui==='📜 สกิล');
 const row=rows[dir],size=80,top=y+35-size*92/96;
 const headIdle=window.fdHeadR4BIdle,seIdle=window.fdHeadSEIdle,eIdle=window.fdHeadEIdle,neIdle=window.fdHeadNEIdle,nIdle=window.fdHeadNIdle,nwIdle=window.fdHeadNWIdle,wIdle=window.fdHeadWIdle,swIdle=window.fdHeadSWIdle;
 if(fdR45Debug||window.fdR45DebugOpen===true){
  const h=[eIdle,seIdle,headIdle,swIdle,wIdle,nwIdle,nIdle,neIdle][dir],cfg=sharedIdleConfig[dir];
  const src=(dir===0||dir===4)?idle:idleSix;
  const headReady=!!(h&&h.runReady&&typeof h.drawRunHead==='function');
  const bodyReady=ready(src,576,96);
  idleDiagnostic={approved:!!cfg,headReady,bodyReady,bodySize:src.naturalWidth+'x'+src.naturalHeight,weaponRight:!!right,weaponLeft:!!left,headEquipped:!!(ch.equip&&ch.equip.head),shift:cfg?cfg.shift:null,
   reason:!cfg?'direction not imported':moving?'moving':gamePaused?'paused':ui?'UI open':right||left?'weapon equipped':ch.equip&&ch.equip.head?'head item equipped':!headReady?'head not ready':!bodyReady?'body not ready':'eligible'};
 }
 if(drawAttack(ch,x,top,size,right,left)){seDrawResult='attacking';if(headIdle)headIdle.reset();if(seIdle)seIdle.reset();if(eIdle)eIdle.reset();if(neIdle)neIdle.reset();if(nIdle)nIdle.reset();if(nwIdle)nwIdle.reset();if(wIdle)wIdle.reset();if(swIdle)swIdle.reset();return true;}
 // Approved modular E starter, visual only; legacy attacks, mounts, unsupported gear and directions stay intact.
 if((dir===0||dir===4)&&!gamePaused&&(!ui||ui==='📜 สกิล')&&window.fdStarterModularE?.draw(ctx,ch,x,y+35,size,active,elapsed,right,left,eIdle,dir===4)){
  window.fdStarterModularEActive=true;seDrawResult=(dir===4?'W':'E')+' MODULAR STARTER R07';
  for(const h of [headIdle,seIdle,neIdle,nIdle,nwIdle,wIdle,swIdle])if(h)h.reset();return true;
 }
 // Only reviewed unarmed running poses; preserve armed/helmet/attack paths and all other directions.
 if(active&&!right&&!left&&!(ch.equip&&ch.equip.head)&&sharedRunShift[dir]){
  const selected=[eIdle,seIdle,headIdle,swIdle,wIdle,nwIdle,nIdle,neIdle][dir];
  if(drawSharedRun(dir,selected,x,top,size)){
   for(const h of [headIdle,seIdle,eIdle,neIdle,nIdle,nwIdle,wIdle,swIdle])if(h&&h!==selected)h.reset();
   seDrawResult=['E','SE','S','SW','W','NW','N','NE'][dir]+' SHARED RUN';return true;
  }
 }
 // Approved unarmed idle bodies; keep temporary previews and armed fallbacks unchanged.
 if(!moving&&!gamePaused&&!ui&&!right&&!left&&!(ch.equip&&ch.equip.head)&&sharedIdleConfig[dir]){
  const selected=[eIdle,seIdle,headIdle,swIdle,wIdle,nwIdle,nIdle,neIdle][dir];
  if(drawSharedIdle(dir,selected,x,top,size)){
   for(const h of [headIdle,seIdle,eIdle,neIdle,nIdle,nwIdle,wIdle,swIdle])if(h&&h!==selected)h.reset();
   seDrawResult=['E','SE','S','SW','W','NW','N','NE'][dir]+' SHARED IDLE';return true;
  }
 }
 // Temporary SW head preview on the unchanged S reference body.
 if(swIdle){
  if(dir===3&&!moving&&!gamePaused&&!ui&&!right&&!left&&!(ch.equip&&ch.equip.head)&&swIdle.draw(ctx,x,top,size)){seDrawResult='SW DRAWN';if(headIdle)headIdle.reset();if(seIdle)seIdle.reset();if(eIdle)eIdle.reset();if(neIdle)neIdle.reset();if(nIdle)nIdle.reset();if(nwIdle)nwIdle.reset();if(wIdle)wIdle.reset();return true;}
  swIdle.reset();
 }
 // Temporary W head preview on the unchanged S reference body.
 if(wIdle){
  if(dir===4&&!moving&&!gamePaused&&!ui&&!right&&!left&&!(ch.equip&&ch.equip.head)&&wIdle.draw(ctx,x,top,size)){seDrawResult='W DRAWN';if(headIdle)headIdle.reset();if(seIdle)seIdle.reset();if(eIdle)eIdle.reset();if(neIdle)neIdle.reset();if(nIdle)nIdle.reset();if(nwIdle)nwIdle.reset();return true;}
  wIdle.reset();
 }
 // Temporary NW head preview on the unchanged S reference body.
 if(nwIdle){
  if(dir===5&&!moving&&!gamePaused&&!ui&&!right&&!left&&!(ch.equip&&ch.equip.head)&&nwIdle.draw(ctx,x,top,size)){seDrawResult='NW DRAWN';if(headIdle)headIdle.reset();if(seIdle)seIdle.reset();if(eIdle)eIdle.reset();if(neIdle)neIdle.reset();if(nIdle)nIdle.reset();return true;}
  nwIdle.reset();
 }
 // Temporary N head preview on the unchanged S reference body.
 if(nIdle){
  if(dir===6&&!moving&&!gamePaused&&!ui&&!right&&!left&&!(ch.equip&&ch.equip.head)&&nIdle.draw(ctx,x,top,size)){seDrawResult='N DRAWN';if(headIdle)headIdle.reset();if(seIdle)seIdle.reset();if(eIdle)eIdle.reset();if(neIdle)neIdle.reset();return true;}
  nIdle.reset();
 }
 // Temporary NE head preview on the unchanged S reference body.
 if(neIdle){
  if(dir===7&&!moving&&!gamePaused&&!ui&&!right&&!left&&!(ch.equip&&ch.equip.head)&&neIdle.draw(ctx,x,top,size)){seDrawResult='NE DRAWN';if(headIdle)headIdle.reset();if(seIdle)seIdle.reset();if(eIdle)eIdle.reset();return true;}
  neIdle.reset();
 }
 // Temporary E head preview on the unchanged S reference body.
 if(eIdle){
  if(dir===0&&!moving&&!gamePaused&&!ui&&!right&&!left&&!(ch.equip&&ch.equip.head)&&eIdle.draw(ctx,x,top,size)){seDrawResult='E DRAWN';if(headIdle)headIdle.reset();if(seIdle)seIdle.reset();return true;}
  eIdle.reset();
 }
 // Temporary SE head preview on the unchanged S reference body.
 if(seIdle){
  if(dir===1&&!moving&&!gamePaused&&!ui&&!right&&!left&&!(ch.equip&&ch.equip.head)&&seIdle.draw(ctx,x,top,size)){seDrawResult='SE DRAWN';if(headIdle)headIdle.reset();return true;}
  seIdle.reset();
 }
 // R4-B uses the matching reference body only for the approved south idle; all other poses fall back.
 if(headIdle){
  if(dir===2&&!moving&&!gamePaused&&!ui&&!right&&!left&&!(ch.equip&&ch.equip.head)&&headIdle.draw(ctx,x,top,size))return true;
  headIdle.reset();
 }
 if(active){
  const frame=Math.floor(elapsed/150);
  const diagonal=dir===1||dir===3;
  const upper=dir===5||dir===7;
  const combat=upper?combatNE:dir===6?combatNorth:dir===2?combatSouth:diagonal?combatSE:combatEast;
  if(isOneHandBlade(right)&&isOneHandBlade(left)&&right!==left&&(!right.uid||!left.uid||right.uid!==left.uid)&&ready(combat,384,96)){
   const west=dir===3||dir===4||dir===5;
   const hands=upper?(west?combatNWHands:combatNEHands):dir===6?combatNorthHands:dir===2?combatSouthHands:diagonal?(west?combatSWHands:combatSEHands):(west?combatWestHands:combatEastHands);
   drawPose(combat,frame,0,west,x,top,size,hands[frame],right,left,frame,true);
   return true;
  }
  const isNW=dir===5,isUpperDiagonal=isNW||dir===7;
  const img=isUpperDiagonal?ne:atlas;
  if((!isUpperDiagonal&&row<0)||!ready(img,384,isUpperDiagonal?96:576))return false;
  drawPose(img,frame,isUpperDiagonal?0:row,isNW,x,top,size,runHands[dir][frame],right,left,frame);
  return true;
 }
 // Standing pose uses the most recent movement direction. Preserve the original E/W idle.
 const col=idleCols[dir],side=dir===0||dir===4;
 const still=side?idle:idleSix;
 if(!ready(still,576,96))return false;
 drawPose(still,side?0:col,0,dir===4,x,top,size,idleHands[dir],right,left);
 return true;
}
window.fdEastMotion=motion;window.fdEastDraw=draw;window.fdStartSwordAttack=startAttack;window.fdCancelSwordAttack=()=>{attackPose=null};
})();