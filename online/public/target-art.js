// Point at the name from above, or from the side near the top edge.
// The reticle settles once on acquisition. Its resting pose is static.
export function paintBossTarget(g,x,y,angle,t,locked){
 g.save();g.translate(x,y);g.rotate(angle);
 g.lineJoin=g.lineCap='round';
 const ink='#431936',gold='#ffdb73',white='#fffbe4';
 function circle(r,fill,edge,w){
   g.beginPath();g.ellipse(0,0,r,r,0,0,Math.PI*2);
   if(fill){g.fillStyle=fill;g.fill()}
   if(edge){g.strokeStyle=edge;g.lineWidth=w;g.stroke()}
 }
 if(t<1){
   g.save();g.globalAlpha*=1-t;
   circle(12+7*t,null,gold,2);g.restore();
 }
 g.beginPath();g.moveTo(-8,5);g.lineTo(0,16);g.lineTo(8,5);g.closePath();
 g.strokeStyle=ink;g.lineWidth=4;g.stroke();g.fillStyle=gold;g.fill();
 circle(10.5,'#ff425c',ink,3);
 circle(8,'#ac163d',gold,1.6);
 const gap=locked?4:6;
 g.beginPath();
 for(let i=0;i<4;i++){
   g.moveTo(gap,0);g.lineTo(13,0);g.rotate(Math.PI/2);
 }
 g.strokeStyle=ink;g.lineWidth=4.5;g.stroke();
 g.strokeStyle=white;g.lineWidth=2;g.stroke();
 if(locked){
   g.beginPath();g.moveTo(0,-4);g.lineTo(3.5,0);g.lineTo(0,4);g.lineTo(-3.5,0);g.closePath();
   g.fillStyle=gold;g.fill();
 }else circle(3,white);
 g.restore();
}
