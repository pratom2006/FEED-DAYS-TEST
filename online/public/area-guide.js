// The first paint can precede a sync. Use visible positions until the server
// supplies the exact hit list for this press, including ties near the edge.
function estimatedIds(s,radius){
 const owner=s.players.find(p=>p.id===s.self);
 if(!owner)return [];
 const rows=s.herd.filter(m=>m[4]>0);
 const squared=(m,x,y)=>(m[2]-x)**2+(m[3]-y)**2;
 const center=s.target!=null?rows.find(m=>m[0]===s.target):
   rows.reduce((best,m)=>!best||squared(m,owner.x,owner.y)<squared(best,owner.x,owner.y)?m:best,null);
 if(!center)return [];
 const distance=m=>squared(m,center[2],center[3]);
 return [center[0],...rows.filter(m=>m!==center&&distance(m)<=radius**2)
   .sort((a,b)=>distance(a)-distance(b)||a[0]-b[0]).slice(0,4).map(m=>m[0])];
}

export function areaTargets(s,slot,radius,confirmed){
 if(s.world.map==='field')return s.monster?.hp>0?[0]:[];
 if(s.world.map!=='meadow')return [];
 if(!confirmed)return estimatedIds(s,radius);
 const hint=s.areaPreview;
 if(!Array.isArray(hint)||hint.length<2||hint.length>6||hint[0]!==slot||
    (s.target!=null&&hint[1]!==s.target))return [];
 const ids=hint.slice(1);
 if(new Set(ids).size!==ids.length||!ids.every(id=>s.herd.some(m=>m[0]===id&&m[4]>0)))return [];
 return ids;
}

function star(g,x,y,size,ink,edge){
 g.beginPath();
 for(let i=0;i<8;i++){
   const a=i*Math.PI/4,r=i%2?size*.4:size;
   const px=x+Math.cos(a)*r,py=y+Math.sin(a)*r;
   if(i)g.lineTo(px,py);else g.moveTo(px,py);
 }
 g.closePath();g.strokeStyle=edge;g.lineWidth=2.6;g.stroke();g.fillStyle=ink;g.fill();
}

// Sample the controls only on press or resize, never during a canvas frame.
export function areaLayout(canvas,controls){
 const map=canvas.getBoundingClientRect?.();
 if(!map?.width||!map.height)return;
 const sx=canvas.width/map.width,sy=canvas.height/map.height,boxes=[];
 for(const el of controls){
   const box=el?.getBoundingClientRect?.();
   if(!box?.width||!box.height)continue;
   boxes.push({left:(box.left-map.left)*sx,right:(box.right-map.left)*sx,
     top:(box.top-map.top)*sy,bottom:(box.bottom-map.top)*sy});
 }
 return {boxes,scale:Math.min(1.75,Math.max(1,sx*.78))};
}

// Paint the count above roaming creatures. Prefer the lower edge of the
// circle, then the upper edge, then either side if the hotbar is in the way.
export function paintAreaBadge(g,note,layout){
 const {x:cx,y:cy,r,label,ink,edge,left,top,width,height}=note;
 const {boxes=[],scale=1}=layout??{};
 g.save();g.font='bold 17px system-ui';g.textAlign='center';g.textBaseline='middle';
 const w=(g.measureText?.(label).width??label.length*10)/2+14;
 const dx=w*scale+6,dy=16*scale+6;
 const x0=cx-left,y0=cy-top;
 const mid=Math.max(dx,Math.min(width-dx,x0));
 const offsets=[[mid,y0+r+dy+1],[mid,y0-r-dy-1],[x0-r-dx,y0],[x0+r+dx,y0]];
 const [bx,by]=offsets.find(([a,b])=>a>=dx&&a<=width-dx&&b>=dy&&b<=height-dy&&
   !boxes.some(box=>a+dx>box.left&&a-dx<box.right&&b+dy>box.top&&b-dy<box.bottom))
   ??[mid,Math.max(120,Math.min(height-150,y0+r+dy))];
 g.translate(left+bx,top+by);g.scale(scale,scale);
 const x=0,y=0;
 g.beginPath();g.moveTo(x-w+10,y-16);g.lineTo(x+w-10,y-16);
 g.quadraticCurveTo(x+w,y-16,x+w,y-6);g.lineTo(x+w,y+6);
 g.quadraticCurveTo(x+w,y+16,x+w-10,y+16);g.lineTo(x-w+10,y+16);
 g.quadraticCurveTo(x-w,y+16,x-w,y+6);g.lineTo(x-w,y-6);
 g.quadraticCurveTo(x-w,y-16,x-w+10,y-16);g.closePath();
 g.fillStyle=edge;g.fill();g.lineWidth=1.8;g.strokeStyle=ink;g.stroke();
 g.fillStyle=ink;g.fillText(label,x,y+1);g.restore();
}

// Called after interpolation, below spell impacts, boss warnings and actors.
export function paintAreaGuide(g,guide,point,left,top,width,height){
 const {radius:r,gap,ids}=guide,primary=point(ids[0]);
 if(!primary)return;
 const {x,y}=primary;
 const edge=gap?'#4b2a15':'#2f2059',rim=gap?'#ffc269':'#c39aff',ink=gap?'#ffe2a0':'#fbf0ff';
 g.save();g.lineJoin='round';g.lineCap='round';
 g.beginPath();g.ellipse(x,y,r,r,0,0,2*Math.PI);
 g.fillStyle=gap?'#ff9d2b22':'#8953f744';g.fill();
 if(gap)g.setLineDash?.([13,9]);
 g.strokeStyle=edge;g.lineWidth=7;g.stroke();
 g.strokeStyle=rim;g.lineWidth=4;g.stroke();
 g.strokeStyle=ink;g.lineWidth=1.5;g.stroke();
 if(gap)g.setLineDash?.([]);
 else{
   g.beginPath();g.ellipse(x,y,r-9,r-9,0,0,2*Math.PI);
   g.strokeStyle='#f5deffad';g.lineWidth=1.6;g.stroke();
 }
 for(let i=0;i<8;i++){
   const a=i*Math.PI/4;
   star(g,x+Math.cos(a)*r,y+Math.sin(a)*r,i%2?5:8,ink,edge);
 }
 // Mark only selected victims, including the primary. A mob inside the
 // circle can be beyond the four-secondary cap.
 for(const id of ids){
   const p=point(id);
   if(!p)continue;
   const main=id===ids[0],boss=p.kind===3;
   const w=boss?53:37,h=boss?22:17,foot=p.y+(boss?17:11);
   g.beginPath();g.ellipse(p.x,foot,w,h,0,0,2*Math.PI);
   g.fillStyle=edge+'96';g.fill();
   g.strokeStyle=edge;g.lineWidth=6;g.stroke();
   g.strokeStyle=main?ink:rim;g.lineWidth=3.5;g.stroke();
   star(g,p.x,foot+h,main?9:6,main?'#ffe795':ink,edge);
 }
 g.restore();
 return {x,y,r,ink,edge,left,top,width,height,label:gap?'เข้าใกล้อีก '+gap+' หน่วย':ids.length+' เป้า'};
}
