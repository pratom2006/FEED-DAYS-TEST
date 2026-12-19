// FEED DAYS • meadow outside the windmill, drawn once for each canvas.
import {paintHero} from '../online/public/hero.js';
import {paintCreature} from '../online/public/creatures.js';
const gardenLayers=new WeakMap();
const tau=Math.PI*2;
function landscape(g){
 let seed=1087;
 const rand=()=>(seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296;
 const pick=a=>a[Math.floor(rand()*a.length)];
 function oval(x,y,w,h,c,r=0){
  g.fillStyle=c;g.beginPath();g.ellipse(x,y,w,h,r,0,tau);g.fill();
 }
 function path(c,x,y,...points){
  g.fillStyle=c;g.beginPath();g.moveTo(x,y);
  for(const a of points)if(a.length===2)g.lineTo(...a);else if(a.length===4)g.quadraticCurveTo(...a);else g.bezierCurveTo(...a);
  g.fill();
 }
 function line(c,w,x,y,u,v){
  g.strokeStyle=c;g.lineWidth=w;g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.stroke();
 }
 function blend(top,bottom,...colors){
  const gradient=g.createLinearGradient(0,top,0,bottom);
  colors.forEach((color,i)=>gradient.addColorStop(i/(colors.length-1),color));
  return gradient;
 }
 function bunch(x,y,w,h,c,n=20){
  oval(x,y,w,h,c);
  for(let i=0;i<n;i++){
   const a=rand()*tau,d=.1+rand()*.32;
   oval(x+w*.92*Math.cos(a),y+h*.86*Math.sin(a),w*d,h*d,c);
  }
 }
 g.lineCap='round';
 g.fillStyle=blend(0,315,'#85d4dc','#d5f0db','#fff2bd');g.fillRect(0,0,1000,760);
 for(const [x,y,w,h] of [[349,128,126,21],[295,112,49,35],[675,93,115,16],[713,71,46,29],[511,59,53,7],[558,169,181,16]]){
  bunch(x,y,w,h,'#fffbe0',23);
  oval(x+w*.4,y+h-3,w,3.5,'#ffffe3');
 }
 path('#a3d4c3',0,205,[260,155],[363,194],[427,140,446,155],[494,187],[570,129,591,148],[750,202],[1010,125],[1010,385],[0,385]);
 path('#7ebfac',0,182,[175,160,408,257],[548,204,680,217],[850,121,1000,131],[1000,385],[0,385]);
 function fir(x,y,h,c){
  const w=h*(.14+rand()*.095);
  line(c,h*.035,x,y,x,y-h*.95);
  for(let j=0;j<5;j++){
   const a=y-h+j*.142*h,b=w*(j+2)/6;
   path(c,x,a,[x+b*.54,a+h*.21,x+b,a+h*.27],[x,a+h*.3],[x-b,a+h*.27],[x-b*.44,a+h*.19,x,a]);
  }
 }
 for(let i=0;i<110;i++){
  const x=rand()*1000;
  fir(x,303-Math.abs(x-500)*.13,28+rand()*51,'#6eaf98');
 }
 path('#92c685',0,242,[285,206,593,291],[1000,159],[1000,480],[0,480]);
 path('#cedf82',1000,253,[658,177,342,350],[1000,436]);
 for(let i=0;i<170;i++){
  const x=605+rand()*385;
  oval(x,258+rand()*58,4+rand()*8,1+rand()*2,pick(['#fff1a879','#97bd6488']));
 }
 // Windmill and far trees.
 g.save();g.translate(717,239);
 oval(0,1,66,7,'#829d6477');
 path('#fff1c9',-24,0,[-14,-62],[14,-62],[24,0]);
 path('#d4a478',10,-62,[15,-62],[24,0],[13,0]);
 path('#bc6241',-22,-52,[0,-81],[24,-52]);path('#e5844e',-22,-52,[0,-81],[6,-52]);
 path('#6f6147',-5,0,[-5,-14],[-5,-22,5,-22,5,-14],[5,0]);
 oval(0,-36,3.8,6,'#7f664a');
 g.translate(0,-54);g.rotate(.49);
 for(let i=0;i<4;i++){
  g.rotate(tau/4);
  path('#fff8d8',0,-12,[0,-57],[11,-56],[7,-13]);
  for(let j=0;j<5;j++)line('#d6ab74',1,0,-19-8*j,7+j,-19-8*j);
  line('#99643c',2,0,0,0,-58);
 }
 oval(0,0,5,5,'#945a38');oval(-1,-1,3,3,'#ffc76c');g.restore();
 for(let i=0;i<30;i++)fir(rand()*119+844,263,50+rand()*130,'#407b67');
 for(let i=0;i<13;i++)fir(50+rand()*205,297,80+rand()*90,'#478a70');
 for(let i=0;i<12;i++){
  const x=955-i*29,y=297-i*2.3;
  if(i<11)for(const z of [10,18])line('#aa7646',4,x,y-z,x-29,y-z-2);
  line('#8a6541',6,x,y,x,y-23);line('#f7c274',2,x-2,y-7,x-2,y-23);
 }
 for(let row=0;row<3;row++)for(let i=0;i<19;i++){
  const x=i*60+rand()*21,y=289+row*33-Math.abs(x-510)*.05;
  if(x>501&&x<781)continue;
  const c=pick([['#7cb876','#aad465'],['#4e9d6d','#75ba64'],['#348563','#5bb575']][row]);
  bunch(x,y,55,18+rand()*30,c);
 }
 path(blend(305,780,'#bbde7d','#bede77','#8bc76b','#418e62'),0,313,[320,292,466,323],[781,280,1000,315],[1000,770],[0,770]);
 path(blend(285,772,'#fff0af','#f5d68b','#efc67f','#fce0a0'),706,268,
  [618,318,710,332,556,374],[261,466,830,566,62,760],[675,760],
  [1070,575,441,493,609,397],[817,278,590,326,706,268]);
 for(let i=0;i<2100;i++){
  const x=rand()*1000,y=320+rand()*460,k=(y-280)/490;
  oval(x,y,rand()*(1+k*10)+1,1+k*2,pick(['#d0964121','#fffab946','#fffae644','#719a5421']),rand()*.4-.2);
 }
 // Tall trunks at the border with strips of reflected light.
 for(const side of [-1,1]){
  g.save();if(side<0){g.translate(1000,0);g.scale(-1,1);g.translate(-55,20)}
  path('#594735',-10,0,[105,0],[60,239,100,356,173,402],[58,394],[1,431],[-10,436]);
  path('#765036',23,0,[99,0],[63,150,47,311,123,389],[59,359],[48,204,23,144],[28,252],[0,386]);
  path('#a16c41',93,83,[72,278,120,354],[72,316,63,287],[76,92]);
  path('#694631',48,225,[82,184,188,131,216,15],[238,11],[218,146,66,248]);
  path('#ab7540',84,216,[176,153,193,113],[172,186,84,231]);
  for(let j=0;j<35;j++){
   const x=7+rand()*65,y=rand()*334;
   line('#3e343132',1+rand()*3,x,y,x+4*rand(),y+rand()*60);
  }
  for(let j=0;j<15;j++){
   const x=rand()*261,y=321-rand()*40+22*Math.sin(x/22);
   bunch(x,y+64,46,45,'#337159');
   bunch(x,y+45,42,33,'#56a45d');
   bunch(x+5,y+20,33,15,'#92c955');
  }
  for(let j=0;j<25;j++){
   const x=rand()*354,y=65-x*.29+rand()*72;
   bunch(x,y,77,42,pick(['#2d8760','#76b64f','#488f4a']));
   bunch(x,y-16,66,32,'#88c750');
   bunch(x-9,y-32,46,24,'#b9d954');
  }
  for(let j=0;j<17;j++){
   const x=rand()*255;
   bunch(x,54-x*.28,85,49,pick(['#285e46','#377d4b','#488d40']));
  }
  g.restore();
 }
 // Luminous opening in the forest.
 const light=g.createRadialGradient(432,121,0,432,121,454);
 light.addColorStop(0,'#fffac871');light.addColorStop(1,'#fffad500');
 g.fillStyle=light;g.fillRect(0,0,1000,620);
 for(let i=0;i<9;i++){
  const x=220+rand()*500;
  path('#ffffc616',x,0,[x+rand()*49,0],[x+293,581],[x+198,581]);
 }
 for(const [x,y,r] of [[461,111,9],[484,107,6],[502,123,9],[451,135,5]]){
  g.beginPath();g.moveTo(x-r,y-2);g.quadraticCurveTo(x-3,y-1,x,y+4);g.quadraticCurveTo(x+4,y-3,x+r,y-4);
  g.strokeStyle='#548579';g.lineWidth=2.7;g.stroke();
 }
 function leaf(x,y,w,h,c,b){
  path(c,x,y,[x-w+b*.16,y-h*.58,x+b,y-h],[x+w+b*.68,y-h*.51,x,y]);
 }
 function daisy(x,y,r){
  const c=pick(['#fffcef','#fff9d9','#ffcb77','#ffaea0']);
  line('#538856',r*.35,x,y,x+2,y+r*2.6);
  for(let j=0;j<5;j++){
   const a=j*tau/5;
   oval(x+Math.cos(a)*r*.76,y+Math.sin(a)*r*.67,r*.73,r*.49,c,a);
  }
  oval(x,y,r*.5,r*.43,'#ee9736');
 }
 for(let i=0;i<350;i++){
  const x=rand()*1000,y=319+rand()*460,k=.25+(y-280)/490;
  if(Math.abs(x-517)<170+Math.cos(y/121)*68)continue;
  for(let j=-1;j<=1;j++){
   leaf(x,y,k*4,k*(4+rand()*20),pick(['#639f4c','#fff68a','#94be4d','#569752']),j*k*11);
  }
  if(rand()<.23)daisy(x,y-k*17,k*(4+rand()*6));
 }
 for(const side of [-1,1]){
  const left=side<0;
  for(let i=0;i<8;i++){
   const x=left?32*i:1000-22*i;
   bunch(x,645+21*i,105,68,'#428e5c');
  }
  for(let i=0;i<115;i++){
   const x=rand()*344,y=598+x*.57+rand()*161;
   const cx=left?x:1000-x,r=7+rand()*24;
   leaf(cx,y,r,r*2.34,pick(['#28745a','#51a552','#2d7452','#92bd4c','#63a458']),rand()*75-39);
  }
  for(let i=0;i<14;i++){
   const x=rand()*277,y=590+x*.58+rand()*120;
   daisy(left?x:1000-x,y,7+rand()*9);
  }
 }
}
function gardenCache(g){
 const make=(w,h)=>{
  const canvas=typeof document!=='undefined'?document.createElement('canvas'):new g.canvas.constructor(w,h);
  canvas.width=w;canvas.height=h;return canvas;
 };
 const meadow=make(1000,760);
 landscape(meadow.getContext('2d'));
 const hero=make(490,465),h=hero.getContext('2d');
 h.translate(245,317);h.scale(6.5,6.5);
 paintHero(h,1+4+8+32+64+256,'staff',2,0,0);
 return {meadow,hero};
}
export function paintGarden(g,time,still=false){
 if(!gardenLayers.has(g))gardenLayers.set(g,gardenCache(g));
 const {meadow,hero}=gardenLayers.get(g);
 const t=still?0:time;
 g.save();
 g.drawImage(meadow,0,0);
 g.fillStyle='#44613e54';g.beginPath();g.ellipse(458,536,99,23,0,0,tau);g.fill();
 const rise=3*Math.sin(t*2);
 g.drawImage(hero,213,115+rise,490,465-rise);
 function friend(k,x,y,r,delay){
  const breath=(still?0:Math.sin(t*2.4+delay*2))*(k===0?.033:.015);
  g.save();g.translate(x,y+14*r);g.scale(r*(1-breath*.42),r*(1+breath));g.translate(0,-14);
  paintCreature(g,k);g.restore();
 }
 friend(1,700,456,4.1,2.2);
 friend(0,269,555,4.4,1);
 for(let i=0;i<32;i++){
  const x=(i*461.43+13)%982+Math.sin(t*.8+2.3*i)*13;
  const y=221+(i*83.03)%506+Math.cos(t*.6+i)*16;
  if((x>303&&x<560&&y<495)||(x>604&&x<796&&y>300&&y<515)||(x>166&&x<376&&y>395&&y<620))continue;
  const pulse=.5+.5*Math.sin(t*2+i*1.7);
  g.globalAlpha=.33+.65*pulse;
  g.beginPath();g.ellipse(x,y,2+pulse*2,2+pulse*2,0,0,tau);g.fillStyle='#ffffbb';g.fill();
 }
 g.restore();
}
