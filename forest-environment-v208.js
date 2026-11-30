/* FEED DAYS v2.0.8: animated environment, original forest art preserved.
   No simulation, collision or gameplay changes; one bounded reusable canvas per visible region. */
const FD_ENV_FPS={eco:8,balanced:15,high:15};
const FD_ENV_WATERFALLS=[
 {id:'upper-fall',box:[325,14,98,111],mask:[[346,17],[364,19],[383,25],[397,37],[403,53],[402,86],[411,98],[412,105],[400,112],[382,117],[350,113],[337,106],[345,96],[348,77]],face:[350,35,48,60],foam:[375,102,34,10]},
 {id:'lower-fall',box:[1096,737,131,116],mask:[[1106,742],[1140,739],[1172,748],[1191,763],[1194,810],[1210,823],[1211,832],[1197,842],[1156,848],[1115,842],[1099,833],[1107,821],[1123,815],[1125,775]],face:[1129,765,62,56],foam:[1158,831,48,12]}
];
const FD_ENV_RIVERS=[
 {id:'stream-upper',box:[312,110,277,168],mask:[[316,113],[340,112],[332,130],[348,148],[378,151],[404,166],[437,181],[467,181],[496,190],[526,204],[543,222],[549,239],[578,257],[584,266],[566,269],[541,256],[520,237],[508,218],[482,207],[457,202],[431,195],[403,188],[376,180],[352,165],[332,153],[317,139]],path:[[325,119],[338,146],[385,171],[438,190],[493,202],[528,223],[546,250],[570,263]],count:10},
 {id:'stream-center-a',box:[601,320,124,108],mask:[[603,333],[621,320],[645,322],[657,335],[652,349],[663,368],[680,379],[704,386],[725,400],[717,420],[698,419],[679,407],[654,402],[633,391],[622,374],[616,352]],path:[[627,334],[640,357],[654,386],[683,397],[718,413]],count:6},
 {id:'stream-center-b',box:[842,445,87,125],mask:[[842,447],[856,447],[879,461],[897,477],[909,497],[920,523],[924,550],[912,562],[895,569],[882,557],[888,539],[881,517],[868,492],[850,475]],path:[[853,451],[879,474],[897,500],[905,534],[900,563]],count:6},
 {id:'stream-lower',box:[956,611,176,139],mask:[[958,620],[981,611],[1003,619],[1016,636],[1044,649],[1070,666],[1094,688],[1097,708],[1112,720],[1131,737],[1125,746],[1107,745],[1086,733],[1070,718],[1049,698],[1028,679],[1006,664],[980,650],[963,638]],path:[[971,625],[996,645],[1031,666],[1069,690],[1081,717],[1115,740]],count:9},
 {id:'stream-basin',box:[1079,842,180,65],mask:[[1081,846],[1111,850],[1148,849],[1191,847],[1222,850],[1247,868],[1255,879],[1236,892],[1208,896],[1187,903],[1155,906],[1125,896],[1096,884],[1080,869]],path:[[1094,853],[1135,860],[1162,868],[1190,888],[1239,877]],count:5}
];
const FD_ENV_POOLS=[
 {id:'north-slime-pool',box:[1179,176,140,78],x:1249,y:214,rx:65,ry:34,seed:1},
 {id:'south-slime-pool',box:[314,721,163,90],x:395,y:765,rx:74,ry:38,seed:4}
];
const FD_ENV_LAMPS=[{id:'left-lantern',box:[23,110,38,90],sx:0,pivot:[41,114],phase:.3},{id:'right-lantern',box:[165,103,40,74],sx:48,pivot:[183,105],phase:2.1}];
const fdEnvLanternImage=new Image();
fdEnvLanternImage.onload=()=>{perfForceRender=true};
fdEnvLanternImage.src='./assets/maps/slime-lantern-v208.webp?v=208';
const fdEnvCache=new Map();
function fdEnvVisible(box,pad=0){
 const [x,y,w,h]=box,s=view.scale||1;
 return (x+w+pad)*s+view.x>=0&&(x-pad)*s+view.x<=view.cw&&(y+h+pad)*s+view.y>=0&&(y-pad)*s+view.y<=view.ch;
}
function fdEnvReady(){
 return fdForestImage.complete&&fdForestImage.naturalWidth>0;
}
function fdEnvLanternReady(){return fdEnvLanternImage.complete&&fdEnvLanternImage.naturalWidth===96&&fdEnvLanternImage.naturalHeight===200}
function fdEnvClip(g,points){g.beginPath();points.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();g.clip()}
function fdEnvEllipse(g,x,y,rx,ry){g.beginPath();g.ellipse(x,y,rx,ry,0,0,Math.PI*2)}
function fdEnvDot(g,x,y,r,color){g.fillStyle=color;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill()}
function fdEnvPathPoint(path,t){
 const lengths=[];let total=0;
 for(let i=1;i<path.length;i++){const d=Math.hypot(path[i][0]-path[i-1][0],path[i][1]-path[i-1][1]);lengths.push(d);total+=d}
 let v=Math.max(0,Math.min(.999999,t))*total;
 for(let i=0;i<lengths.length;i++){if(v<=lengths[i]||i===lengths.length-1){const a=path[i],b=path[i+1],k=v/(lengths[i]||1);return {x:a[0]+(b[0]-a[0])*k,y:a[1]+(b[1]-a[1])*k,angle:Math.atan2(b[1]-a[1],b[0]-a[0])}}v-=lengths[i]}
}
function fdEnvFall(g,e,t,eco){
 g.save();fdEnvClip(g,e.mask);
 const [x,y,w,h]=e.face;
 // Loop eight phases of the original water texture, keeping the rock edge fixed.
 const frame=Math.floor(t*15)%8,shift=frame*h/8,sx=fdForestImage.naturalWidth/FD_FOREST_W,sy=fdForestImage.naturalHeight/FD_FOREST_H;
 g.save();g.beginPath();g.rect(x,y,w,h);g.clip();g.globalAlpha=.42;
 g.drawImage(fdForestImage,x*sx,y*sy,w*sx,h*sy,x,y+shift,w,h);
 g.drawImage(fdForestImage,x*sx,y*sy,w*sx,h*sy,x,y+shift-h,w,h);g.restore();
 const count=eco?7:12;
 for(let i=0;i<count;i++){
  const xx=x+3+(i+.5)*(w-6)/count,yy=y+(t*(75+i%3*13)+i*19)%h;
  g.strokeStyle=i%3?'rgba(156,237,255,.52)':'rgba(244,255,255,.68)';g.lineWidth=i%3?1.1:2;
  g.beginPath();g.moveTo(xx,yy);g.lineTo(xx+Math.sin(i+t*2)*1.1,Math.min(y+h,yy+12+i%4*4));g.stroke();
 }
 const [fx,fy,rx,ry]=e.foam;
 for(let i=0;i<(eco?7:13);i++){const q=(t*.85+i*.137)%1,angle=i*2.399;
  fdEnvDot(g,fx+Math.cos(angle)*rx*q,fy+Math.sin(angle)*ry*q-4*Math.sin(q*Math.PI),1+1.6*(1-q),'rgba(225,250,255,'+(.72*(1-q)).toFixed(3)+')');
 }
 for(let i=0;i<2;i++){const q=(t*.55+i*.5)%1;g.strokeStyle='rgba(205,247,255,'+(.5*(1-q)).toFixed(3)+')';g.lineWidth=1.2;fdEnvEllipse(g,fx,fy+2,3+rx*q,2+ry*q);g.stroke()}
 g.restore();
}
function fdEnvRiver(g,e,t,eco){
 g.save();fdEnvClip(g,e.mask);
 for(let i=0;i<(eco?Math.ceil(e.count/2):e.count);i++){
  const phase=(t*.13+i*.173)%1,q=fdEnvPathPoint(e.path,phase),side=Math.sin(i*2.41)*8,dx=Math.cos(q.angle),dy=Math.sin(q.angle);
  const x=q.x-dy*side,y=q.y+dx*side,a=.12+.46*Math.sin(Math.PI*phase);
  g.strokeStyle='rgba(199,246,255,'+a.toFixed(3)+')';g.lineWidth=i%3===0?1.8:1;
  g.beginPath();g.moveTo(x-dx*5,y-dy*5);g.quadraticCurveTo(x-dy*2,y+dx*2,x+dx*(5+i%4),y+dy*(5+i%4));g.stroke();
 }
 g.restore();
}
function fdEnvPool(g,e,t,eco){
 g.save();fdEnvEllipse(g,e.x,e.y,e.rx,e.ry);g.clip();
 // Subtle reflected light rather than a solid green repaint.
 const light=.07+.035*Math.sin(t*1.7+e.seed);
 g.fillStyle='rgba(202,255,90,'+light.toFixed(3)+')';fdEnvEllipse(g,e.x,e.y,e.rx,e.ry);g.fill();
 for(let i=0;i<(eco?3:5);i++){
  const phase=(t*.42+i*.227+e.seed*.13)%1,x=e.x+Math.sin(i*3.2+e.seed)*e.rx*.65,y=e.y+Math.cos(i*2.3)*e.ry*.57;
  if(phase<.72){
   const r=2+phase*10;
   fdEnvDot(g,x,y-phase*5,r,'rgba(148,248,70,.38)');g.strokeStyle='rgba(224,255,157,.78)';g.lineWidth=1;g.stroke();
   fdEnvDot(g,x-r*.28,y-phase*5-r*.35,Math.max(.8,r*.21),'rgba(246,255,211,.84)');
  }else{
   const q=(phase-.72)/.28;g.strokeStyle='rgba(216,255,139,'+(.72*(1-q)).toFixed(3)+')';g.lineWidth=1.3;fdEnvEllipse(g,x,y,9+q*16,3+q*5);g.stroke();
  }
 }
 g.restore();
}
function fdEnvCached(region,draw,t,fps,eco){
 if(!fdEnvVisible(region.box))return;
 const [x,y,w,h]=region.box;let entry=fdEnvCache.get(region.id);
 if(!entry){const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;entry={canvas,g:canvas.getContext('2d'),key:''};fdEnvCache.set(region.id,entry)}
 if(!entry.g)return;
 const frame=Math.floor(t*fps),key=fps+':'+frame;
 if(key!==entry.key){const g=entry.g;g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,w,h);g.save();g.translate(-x,-y);draw(g,region,frame/fps,eco);g.restore();entry.key=key}
 ctx.drawImage(entry.canvas,x,y);
}
function fdEnvLampAngle(l,t){return Math.sin(t*1.43+l.phase)*Math.PI/45}
function fdEnvLamp(g,l,t,eco){
 const [x,y,w,h]=l.box,[px,py]=l.pivot;
 g.drawImage(fdEnvLanternImage,l.sx,0,w,h,x,y,w,h);
 g.save();g.translate(px,py);g.rotate(fdEnvLampAngle(l,t));
 const gx=x+w/2-px,gy=y+h-22-py,alpha=.18+.045*Math.sin(t*5.1+l.phase)+.022*Math.sin(t*9.7+l.phase);
 const glow=g.createRadialGradient(gx,gy,2,gx,gy,eco?24:32);glow.addColorStop(0,'rgba(255,209,91,'+alpha.toFixed(3)+')');glow.addColorStop(1,'rgba(255,185,55,0)');g.fillStyle=glow;g.fillRect(gx-33,gy-33,66,66);
 g.drawImage(fdEnvLanternImage,l.sx,100,w,h,x-px,y-py,w,h);g.restore();
}
function fdEnvFireflies(t,eco){
 const groups=[[133,253],[183,222],[57,753],[225,119],[812,442]];
 for(const [i,[x,y]] of groups.entries()){
  if(!fdEnvVisible([x-28,y-24,56,48]))continue;
  for(let j=0;j<(eco?2:3);j++){
   const xx=x+Math.sin(t*.47+i*2+j*2.3)*(10+j*6),yy=y+Math.cos(t*.61+j*2.2+i)*(8+j*5),a=.18+.58*(.5+.5*Math.sin(t*1.8+i+j*2));
   fdEnvDot(ctx,xx,yy,3,'rgba(91,229,255,'+(a*.22).toFixed(3)+')');fdEnvDot(ctx,xx,yy,1.3,'rgba(194,253,255,'+a.toFixed(3)+')');
  }
 }
}
function fdForestEnvironmentDraw(){
 if(p?.map!=='left'||!fdEnvReady())return;
 const mode=typeof perfMode==='string'?perfMode:'balanced',fps=FD_ENV_FPS[mode]||15,eco=mode==='eco',t=Date.now()/1000;
 for(const e of FD_ENV_WATERFALLS)fdEnvCached(e,fdEnvFall,t,fps,eco);
 for(const e of FD_ENV_RIVERS)fdEnvCached(e,fdEnvRiver,t,fps,eco);
 for(const e of FD_ENV_POOLS)fdEnvCached(e,fdEnvPool,t,eco?8:10,eco);
 if(fdEnvLanternReady())for(const e of FD_ENV_LAMPS)if(fdEnvVisible(e.box,35))fdEnvLamp(ctx,e,Math.floor(t*fps)/fps,eco);
 fdEnvFireflies(Math.floor(t*fps)/fps,eco);
}
