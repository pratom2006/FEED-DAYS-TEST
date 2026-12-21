// The king's split pincers and crown jewel are shared by both equipment icons.
const ink='#1d254b',navy='#203284',blue='#2668dd',ice='#65ecff';
const gold='#ffd34b',amber='#d87529',light='#fffcd9';

export function paintCrabGear(g,slot,x,y,size){
 if(slot!=='ring'&&slot!=='armor')return;
 g.save();
 g.translate(x,y);g.scale(size/64,size/64);
 g.lineCap=g.lineJoin='round';

 function shape(color,width,x,y,...points){
  g.beginPath();g.moveTo(x,y);
  for(let i=0;i<points.length;i+=2)g.lineTo(points[i],points[i+1]);
  g.closePath();g.fillStyle=color;g.fill();
  if(width){g.strokeStyle=ink;g.lineWidth=width;g.stroke()}
 }
 function glint(x,y,r){
  const d=r*.24;
  shape(light,0,x,y-r,x+d,y-d,x+r,y,x+d,y+d,x,y+r,x-d,y+d,x-r,y,x-d,y-d);
 }
 function jewel(y,scale){
  g.save();g.translate(0,y);g.scale(scale,scale);
  shape(gold,2.4,0,-15,13,-2,0,15,-13,-2);
  shape(amber,0,-11,-1,0,6,11,-1,0,13);
  shape(blue,1.3,0,-11,9,-2,0,10,-9,-2);
  shape(ice,0,0,-10,-1,-3,-8,-2);
  shape('#08b4ff',0,-8,-2,-1,-3,0,9);
  shape('#343dc0',0,8,-2,-1,-3,0,9);
  glint(-3,-5,4.5);
  g.restore();
 }

 if(slot==='ring'){
  g.rotate(.28);
  function band(color,width,y,r){
   g.strokeStyle=color;g.lineWidth=width;
   g.beginPath();g.arc(0,y,r,0,Math.PI*2);g.stroke();
  }
  band(ink,13,6,18);
  band(amber,8,6,18);
  band(gold,6,5,18);
  band(light,2.5,4,18);
  for(const side of [-1,1]){
   g.save();g.scale(side,1);
   shape(gold,2.6,3,-5,10,-8,13,-15,16,-10,19,-14,17,-22,24,-16,25,-9,19,-2,10,0);
   shape(amber,0,5,-6,16,-5,23,-13,23,-9,18,-3,10,-1);
   shape(light,0,19,-19,23,-15,20,-13);
   g.restore();
  }
  jewel(-14,1);
  glint(-18,10,7);
 }else{
  shape(navy,3,-16,5,16,5,15,13,20,22,0,29,-20,22,-15,13);
  shape(blue,0,-13,14,0,18,13,14,15,20,0,25,-15,20);
  shape(gold,0,-16,17,0,22,16,17,18,21,0,27,-18,21);
  shape(blue,3,-18,-18,-10,-25,0,-18,10,-25,18,-18,20,3,15,11,0,17,-15,11,-20,3);
  shape(ink,0,-10,-23,0,-18,10,-23,0,-7);
  shape(ice,0,-10,-21,0,-16,10,-21,0,-12);
  for(const side of [-1,1]){
   g.save();g.scale(side,1);
   shape(navy,0,0,8,14,4,18,-7,18,4,14,10,0,16);
   shape(gold,0,0,-6,11,-24,14,-19,7,-6,16,-10,6,3,0,7);
   shape(ice,0,7,6,15,1,14,5);
   shape(gold,2.8,11,-17,11,-27,24,-21,30,-5,19,-1,12,-9);
   shape(blue,1.8,12,-23,24,-18,29,-23,27,-11,18,-6,12,-12);
   shape(ice,0,13,-21,23,-17,27,-20,24,-14,18,-17,15,-14);
   shape(navy,0,15,-12,26,-14,26,-12,18,-7);
   g.restore();
  }
  jewel(0,.84);
  glint(-18,-18,5);
 }
 g.restore();
}
