// Positive effects share a teal backing. The shield's remaining points
// are an amount, separate from the clock that follows the divider.
const colors={shield:'#70eeff',rally:'#ffac60',ward:'#b9b2ff',renew:'#75f7ac',spring:'#77caff'};
const warning='#ffb268';
function stroke(g,c,w){
 g.lineWidth=w;g.strokeStyle=c;g.stroke();
}
function fill(g,c){g.fillStyle=c;g.fill()}
function chip(g,half,c){
 const w=half-.8,h=10.2;
 g.beginPath();g.moveTo(6-w,-h);g.lineTo(w-6,-h);
 g.quadraticCurveTo(w,-h,w,-4);g.lineTo(w,4);
 g.quadraticCurveTo(w,h,w-6,h);g.lineTo(6-w,h);
 g.quadraticCurveTo(-w,h,-w,4);g.lineTo(-w,-4);
 g.quadraticCurveTo(-w,-h,6-w,-h);g.closePath();
 fill(g,'#092c38f7');stroke(g,c,1.5);
}
function glyph(g,key,c){
 if(key==='shield'){
  g.beginPath();g.moveTo(0,-7);g.lineTo(7,-5);
  g.quadraticCurveTo(7,4,0,7.5);g.quadraticCurveTo(-7,4,-7,-5);
  g.closePath();fill(g,'#1486bf');stroke(g,c,1.25);
  g.beginPath();g.moveTo(0,-5);
  for(let i=1;i<10;i++){
   const a=Math.PI*i/5,r=i%2?2.1:4.5;
   g.lineTo(r*Math.sin(a),-.5-r*Math.cos(a));
  }
  g.closePath();fill(g,'#fff7c4');
 }else if(key==='rally'){
  for(let s=-1;s<=1;s+=2){
   g.save();g.rotate(s*.76);
   g.beginPath();g.moveTo(0,-9.6);g.lineTo(1.55,-6);
   g.lineTo(1.55,4);g.lineTo(-1.55,4);g.lineTo(-1.55,-6);
   g.closePath();fill(g,c);stroke(g,'#8b4020',.8);
   g.beginPath();g.moveTo(-3,4);g.lineTo(3,4);
   g.moveTo(0,4);g.lineTo(0,8);stroke(g,'#fff0a6',2);
   g.restore();
  }
 }else if(key==='ward'){
  g.beginPath();g.moveTo(-6.5,6);g.lineTo(-6.5,-6);
  for(let i=-6.5;i<=3.5;i+=5){
   g.lineTo(i+3,-6);
   if(i<3){g.lineTo(i+3,-2);g.lineTo(i+5,-2);g.lineTo(i+5,-6)}
  }
  g.lineTo(6.5,6);g.closePath();fill(g,c);
  g.beginPath();g.moveTo(-2,6);g.lineTo(-2,2);
  g.quadraticCurveTo(0,-1,2,2);g.lineTo(2,6);fill(g,'#243469');
 }else{
  g.beginPath();
  if(key==='renew'){
   g.moveTo(0,7);g.quadraticCurveTo(-12,-2,-5.5,-6);
   g.quadraticCurveTo(-2,-8,0,-4);g.quadraticCurveTo(2,-8,5.5,-6);
   g.quadraticCurveTo(12,-2,0,7);
  }else{
   g.moveTo(0,-8);g.quadraticCurveTo(12,6,0,7);
   g.quadraticCurveTo(-12,6,0,-8);
  }
  fill(g,c);
  const y=key==='renew'?-1:1;
  g.beginPath();g.moveTo(-2.6,y);g.lineTo(2.6,y);
  g.moveTo(0,y-2.6);g.lineTo(0,y+2.6);stroke(g,'#083c48',1.8);
 }
}
export function paintBuff(g,key,x,y,amount,seconds){
 if(!Object.hasOwn(colors,key)||!Number.isInteger(seconds)||seconds<1||
    key==='shield'&&!(Number.isFinite(amount)&&amount>0))return;
 const shield=key==='shield',half=shield?39:20,c=colors[key];
 const clock=seconds<=3?warning:'#fff';
 g.save();g.translate(x,y);g.lineJoin=g.lineCap='round';
 chip(g,half,seconds<=3?warning:c);
 g.save();g.translate(11-half,0);glyph(g,key,c);g.restore();
 g.textAlign='center';g.font='bold 15px system-ui';
 if(shield){
  g.fillStyle=c;g.fillText(String(amount),-9,5,22);
  g.beginPath();g.moveTo(4,-6);g.lineTo(4,6);stroke(g,'#63929d',1);
  g.beginPath();g.ellipse(12,0,4.5,4.5,0,0,2*Math.PI);
  g.moveTo(12,-2.5);g.lineTo(12,0);g.lineTo(14,1);stroke(g,clock,1.25);
 }
 g.fillStyle=clock;g.fillText(String(seconds),shield?27:8,5,17);
 g.restore();
}
