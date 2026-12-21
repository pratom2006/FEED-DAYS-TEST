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

// Sample on press, resize or changes in shield rows, never during a canvas frame.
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

function badgePath(g,w,h){
 g.beginPath();g.moveTo(10-w,-h);g.lineTo(w-10,-h);
 g.quadraticCurveTo(w,-h,w,10-h);g.lineTo(w,h-10);
 g.quadraticCurveTo(w,h,w-10,h);g.lineTo(10-w,h);
 g.quadraticCurveTo(-w,h,-w,h-10);g.lineTo(-w,10-h);
 g.quadraticCurveTo(-w,-h,10-w,-h);g.closePath();
}

// Lay out previews in canvas coordinates, never in the server snapshot.
// Keep the party list as a second readout when a hero is under a control.
function paintGains(g,note,layout,avoidCounter){
 const {left,top,width,height,avoid,gains,obstacles,key}=note;
 const mana=key==='flow'||key==='spring',prefix=key==='renew'||key==='spring'?'รวม +':'+';
 const boxes=layout?.boxes.slice()??[],scale=layout?.scale??1,labels=[];
 g.save();g.font='bold 17px system-ui';g.textAlign='center';g.textBaseline='middle';
 for(const {id,hp,mp,shield,remaining} of gains){
   const actor=avoid.find(p=>p.id===id);
   if(!actor)continue;
   const color=remaining?empty:shield?blessing:mana?energy:healing;
   const label=remaining?'มีโล่ '+remaining:shield?'+'+shield+' โล่':prefix+(mana?mp+' MP':hp+' HP');
   const half=(g.measureText?.(label).width??label.length*10)/2+10;
   const dx=half*scale+4,dy=14*scale+4;
   const x=actor.x-left,y=actor.y-top;
   const mid=Math.max(dx,Math.min(width-dx,x)),above=y-60-dy;
   const gap=dx+54;
   const places=[[mid,above],[mid,above-2*dy]];
   // When crossing a creature, let a label slide along the same side
   // until there is headroom again, instead of jumping left and right.
   const side=layout?.sides?.get(id)??(mid>=width/2?1:-1);
   for(const sign of [side,-side]){
     for(const shift of [gap/3,2*gap/3,gap,gap+24])places.push([mid+sign*shift,above]);
   }
   for(const sign of [side,-side])places.push([x+sign*gap,y-26],[x+sign*gap,above-2*dy]);
   places.push([mid,above-4*dy],[mid,y+52+dy]);
   for(const sign of [side,-side])places.push([x+sign*gap,y+30],[x+sign*gap,y+52+dy]);
   const spot=places.find(([u,v])=>{
     if(u<dx||u>width-dx||v<dy||v>height-dy)return false;
     if(boxes.some(b=>u+dx>b.left&&u-dx<b.right&&v+dy>b.top&&v-dy<b.bottom))return false;
     const wx=u+left,wy=v+top;
     if(avoid.some(p=>Math.abs(wx-p.x)<dx+48&&wy+dy>p.y-59&&wy-dy<p.y+46))return false;
     if(obstacles.some(p=>Math.abs(wx-p.x)<dx+p.half&&wy+dy>p.top&&wy-dy<p.bottom))return false;
     // The condition renderer reserves a single line of text. Check the
     // upper and lower halves of the scaled estimate against that line.
     if(!avoidCounter)return true;
     const high=wy+6-(dy-10),low=wy+6+(dy-10);
     return avoidCounter(wx,high,top,dx)===high&&avoidCounter(wx,low,top,dx)===low;
   });
   if(!spot)continue;
   const [u,v]=spot;
   if(layout&&u!==mid)(layout.sides??=new Map()).set(id,Math.sign(u-mid));
   boxes.push({left:u-dx,right:u+dx,top:v-dy,bottom:v+dy});
   // Draw all leaders before their labels so lines never cover digits.
   labels.push({u,v,label,half,color});
   const tx=x-u,ty=y-v;
   if(Math.abs(tx)>25||ty<0||ty>92){
     g.beginPath();g.moveTo(left+u,top+v);
     g.lineTo(actor.x-Math.sign(tx)*Math.min(24,Math.abs(tx)),actor.y+(ty<0?44:Math.abs(tx)>dx?-19:-60));
     g.strokeStyle=color.edge;g.lineWidth=3.5;g.stroke();
     g.strokeStyle=color.rim;g.lineWidth=1.6;g.stroke();
   }
 }
 for(const {u,v,label,half,color:{edge,rim,ink}} of labels){
   g.save();g.translate(left+u,top+v);g.scale(scale,scale);
   badgePath(g,half,14);
   g.fillStyle=edge;g.fill();g.lineWidth=2;g.strokeStyle=rim;g.stroke();
   g.fillStyle=ink;g.fillText(label,0,0);g.restore();
 }
 g.restore();
 return boxes;
}

// Paint the count above roaming creatures. Prefer the lower edge of the
// circle, then the upper edge, then either side if the hotbar is in the way.
export function paintAreaBadge(g,note,layout,avoidCounter){
 const {x:cx,y:cy,r,label,ink,edge,left,top,width,height}=note;
 const boxes=note.gains?paintGains(g,note,layout,avoidCounter):layout?.boxes??[];
 if(!label)return;
 const scale=layout?.scale??1;
 g.save();g.font='bold 17px system-ui';g.textAlign='center';g.textBaseline='middle';
 const w=(g.measureText?.(label).width??label.length*10)/2+14;
 const dx=w*scale+6,dy=16*scale+6;
 const x0=cx-left,y0=cy-top;
 const mid=Math.max(dx,Math.min(width-dx,x0));
 const offsets=[[mid,y0+r+dy+1],[mid,y0-r-dy-1],[x0-r-dx,y0],[x0+r+dx,y0]];
 // A teammate crossing the edge should not disappear behind the count.
 // Try positions just inside the rim as well on smaller screens.
 if(note.avoid){
   for(const sign of [1,-1]){
     const y=y0+sign*(r-dy-14);
     offsets.push([mid-dx-54,y],[mid+dx+54,y],[mid,y]);
   }
   for(const sign of [-1,1]){
     offsets.push([mid,y0+sign*(dy+90)],[mid+sign*(dx+58),y0]);
   }
 }
 const clear=([a,b])=>a>=dx&&a<=width-dx&&b>=dy&&b<=height-dy&&
   !boxes.some(box=>a+dx>box.left&&a-dx<box.right&&b+dy>box.top&&b-dy<box.bottom);
 const [bx,by]=offsets.find(pos=>clear(pos)&&!note.avoid?.some(p=>
   Math.abs(pos[0]+left-p.x)<dx+52&&Math.abs(pos[1]+top-p.y+8)<dy+56))
   ??offsets.find(clear)
   ??[mid,Math.max(120,Math.min(height-150,y0+r+dy))];
 g.translate(left+bx,top+by);g.scale(scale,scale);
 badgePath(g,w,16);
 g.fillStyle=edge;g.fill();g.lineWidth=1.8;g.strokeStyle=ink;g.stroke();
 g.fillStyle=ink;g.fillText(label,0,1);g.restore();
}

function circle(g,x,y,r,edge,rim,ink,wash,dashed){
 g.save();g.lineJoin='round';g.lineCap='round';
 g.beginPath();g.ellipse(x,y,r,r,0,0,2*Math.PI);
 g.fillStyle=wash;g.fill();
 if(dashed)g.setLineDash?.([13,9]);
 g.strokeStyle=edge;g.lineWidth=7;g.stroke();
 g.strokeStyle=rim;g.lineWidth=4;g.stroke();
 g.strokeStyle=ink;g.lineWidth=1.5;g.stroke();
 if(dashed)g.setLineDash?.([]);
 else{
   g.beginPath();g.ellipse(x,y,r-9,r-9,0,0,2*Math.PI);
   g.strokeStyle=ink+'ad';g.lineWidth=1.6;g.stroke();
 }
 for(let i=0;i<8;i++){
   const a=i*Math.PI/4;
   star(g,x+Math.cos(a)*r,y+Math.sin(a)*r,i%2?5:8,ink,edge);
 }
 g.restore();
}

// Called after interpolation, below spell impacts, boss warnings and actors.
export function paintAreaGuide(g,guide,point,left,top,width,height){
 const {radius:r,gap,ids}=guide,primary=point(ids[0]);
 if(!primary)return;
 const {x,y}=primary;
 const edge=gap?'#4b2a15':'#2f2059',rim=gap?'#ffc269':'#c39aff',ink=gap?'#ffe2a0':'#fbf0ff';
 circle(g,x,y,r,edge,rim,ink,gap?'#ff9d2b22':'#8953f744',gap);
 g.save();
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

const healing={edge:'#073f3c',rim:'#45ffb5',ink:'#d4ffec',wash:'#1eed982a'};
const blessing={edge:'#553009',rim:'#ffcc41',ink:'#fff7ce',wash:'#ffca3c29'};
const energy={edge:'#123d60',rim:'#52cbff',ink:'#defaff',wash:'#26cffa29'};
const empty={edge:'#253847',rim:'#a8c1cc',ink:'#eff8ff',wash:'#b3d6e014'};
function partyColors(key){
 if(key==='bloom'||key==='renew')return healing;
 if(key==='spring'||key==='cleanse')return energy;
 return blessing;
}

// The party compass is measured from the caster, even for skills that
// exclude them. Never move the circle to the first eligible teammate.
export function paintPartyGuide(g,guide,me,left,top,width,height){
 const {key,ids,radius:r,reason}=guide,{x,y}=me;
 const gains=guide.heals??guide.mana??guide.shields;
 const note={x,y,r,left,top,width,height,avoid:[],key,gains,obstacles:gains?[]:undefined};
 if(key==='mend'||key==='flow')return note;
 const {edge,rim,ink,wash}=ids.length?partyColors(key):empty;
 circle(g,x,y,r,edge,rim,ink,wash,!ids.length);
 const own=ids.includes(me.id),friends=ids.length-Number(own);
 const label=reason||(friends?'เพื่อน '+friends+' คน'+(own?' + เรา':''):'เฉพาะเรา');
 return {...note,ink,edge,label};
}

// The symbol is attached to the same interpolated foot position as the
// hero. Its shape distinguishes a heal, a buff and a cleanse/MP effect.
export function paintPartyMarker(g,guide,p){
 const color=partyColors(guide.key),{edge,rim,ink}=color;
 g.save();g.translate(p.x,p.y+14);g.lineCap='round';g.lineJoin='round';
 g.beginPath();g.ellipse(0,0,36,16,0,0,2*Math.PI);
 g.fillStyle=edge+'88';g.fill();
 g.strokeStyle=edge;g.lineWidth=8;g.stroke();
 g.strokeStyle=rim;g.lineWidth=5;g.stroke();
 g.strokeStyle=ink;g.lineWidth=1.8;g.stroke();
 g.translate(0,17);
 g.beginPath();g.ellipse(0,0,12,12,0,0,2*Math.PI);
 g.fillStyle=edge;g.fill();g.strokeStyle=rim;g.lineWidth=2.5;g.stroke();
 if(guide.key==='shield'){
   g.beginPath();g.moveTo(0,-8);g.lineTo(7,-5);
   g.quadraticCurveTo(7,5,0,9);g.quadraticCurveTo(-7,5,-7,-5);g.closePath();
   g.fillStyle=rim;g.fill();g.strokeStyle=ink;g.lineWidth=1.5;g.stroke();
   star(g,0,-1,4,ink,edge);
 }else if(color===energy)star(g,0,0,8,ink,edge);
 else{
   g.beginPath();
   if(color===healing){
     g.moveTo(-6,0);g.lineTo(6,0);g.moveTo(0,-6);g.lineTo(0,6);
   }else{
     g.moveTo(-6,1);g.lineTo(0,-5);g.lineTo(6,1);g.moveTo(0,-4);g.lineTo(0,6);
   }
   g.strokeStyle=ink;g.lineWidth=4;g.stroke();
 }
 g.restore();
}
