import {isWildMap,ailmentLabels} from './stats.js?v=4.98.0';
import {paintAilmentIcon} from './ailment-art.js?v=4.98.0';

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
 if(!isWildMap(s.world.map))return [];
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

// Sample on press, resize or changes in party rows, never during a canvas frame.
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
function cleanseRows(g,statuses){
 // At most five effects. Keep each icon and its name together, with the
 // shortest three names on the lower row when the full set is active.
 const split=statuses.length<=2?statuses.length:Math.floor(statuses.length/2);
 const rows=[statuses.slice(0,split)];
 if(split<statuses.length)rows.push(statuses.slice(split));
 return rows.map((row,i)=>{
   const items=[];
   let width=0;
   for(const key of i?row:[null,...row]){
     const text=key?ailmentLabels[key]:'ล้าง';
     if(width)width+=8;
     items.push({x:width,text,key});
     width+=(key?19:0)+(g.measureText?.(text).width??text.length*10);
   }
   return {width,items};
 });
}
function paintCleanse(g,rows){
 g.textAlign='left';
 for(const [i,row] of rows.entries()){
   const y=rows.length===1?0:i?10:-10;
   for(const item of row.items){
     const x=item.x-row.width/2;
     if(item.key)paintAilmentIcon(g,item.key,x+8,y);
     g.fillStyle=item.key?purify.ink:purify.rim;
     g.fillText(item.text,x+(item.key?19:0),y);
   }
 }
}
function gainLabel(g,key,value){
 if(value.statuses)return {rows:cleanseRows(g,value.statuses),color:purify};
 if(value.active!==undefined){
   const stat=key==='rally'?'โจมตี':'ป้องกัน';
   return {label:stat+' +'+value.amount,color:value.active?empty:partyColors(key),
     time:(value.active?'เหลือ ':'นาน ')+value.seconds+' วิ'};
 }
 if(value.remaining)return {label:'มีโล่ '+value.remaining,color:empty};
 if(value.shield)return {label:'+'+value.shield+' โล่',color:blessing};
 const prefix=key==='renew'||key==='spring'?'รวม +':'+';
 return value.mp?{label:prefix+value.mp+' MP',color:energy}:{label:prefix+value.hp+' HP',color:healing};
}
// The condition renderer checks 23 units each side of a line. Sample
// through tall, scaled warnings so a timer can't slip between checks.
function clearsTimers(avoidCounter,x,y,top,dx,dy){
 if(!avoidCounter)return true;
 const high=y+6-(dy-10),low=y+6+(dy-10);
 if(avoidCounter(x,high,top,dx)!==high||avoidCounter(x,low,top,dx)!==low)return false;
 if(dy<33)return true;
 const mid=y+6;
 if(avoidCounter(x,mid,top,dx)!==mid)return false;
 if(dy<56)return true;
 const a=(high+mid)/2,b=(mid+low)/2;
 return avoidCounter(x,a,top,dx)===a&&avoidCounter(x,b,top,dx)===b;
}
// Keep the solid edge at the ally's real HP. A thin striped sliver can
// represent the last point of healing without rounding the bar up to full.
function paintBloomBar(g,bar,half,y){
 const left=8-half,width=-2*left,height=9;
 const start=left+width*bar.current/bar.maxHP;
 const gain=width*bar.hp/bar.maxHP;
 g.fillStyle='#021e25';g.fillRect(left-1,y-1,width+2,height+2);
 g.fillStyle='#255354';g.fillRect(left,y,width,height);
 g.fillStyle='#29ca92';g.fillRect(left,y,start-left,height);
 g.fillStyle='#c0ffe1';g.fillRect(start,y,gain,height);
 g.save();g.beginPath();g.rect(start,y,gain,height);g.clip();
 g.beginPath();
 for(let x=start-4;x<start+gain;x+=7){
   g.moveTo(x,y+height);g.lineTo(x+5,y);
 }
 g.lineWidth=3;g.strokeStyle='#37b48c';g.stroke();g.restore();
}

// Snapshot gains are immutable for the lifetime of a preview. Keep one
// small canvas per party member and one count for this hold only. Moving
// characters still get new collision checks, positions and leader lines.
function badgeContext(g,layout,id){
 const doc=g.canvas?.ownerDocument;
 if(!doc||!layout)return;
 const tiles=layout.tiles??=new Map();
 let entry=tiles.get(id);
 if(entry===undefined){
   const tile=doc.createElement('canvas');
   // A tablet can refuse another backing store. Paint directly until
   // the next hold instead of retrying the allocation on every frame.
   const ctx=tile.getContext('2d');
   entry=ctx?{tile,ctx}:null;
   tiles.set(id,entry);
 }
 return entry;
}
function badgeFont(ctx){
 ctx.font='bold 17px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
}
function drawBadge(g,entry,x,y,scale,half,height,paint,data){
 if(!entry){
   g.save();g.translate(x,y);g.scale(scale,scale);badgeFont(g);
   paint(g,data);g.restore();return;
 }
 const {tile,ctx}=entry;
 if(!entry.ready||entry.half!==half||entry.height!==height||entry.scale!==scale){
   const w=2*Math.ceil(half*scale+3),h=2*Math.ceil(height*scale+3);
   if(tile.width!==w)tile.width=w;
   if(tile.height!==h)tile.height=h;
   ctx.clearRect(0,0,w,h);
   ctx.save();ctx.translate(w/2,h/2);ctx.scale(scale,scale);badgeFont(ctx);
   paint(ctx,data);ctx.restore();
   entry.half=half;entry.height=height;entry.scale=scale;entry.ready=true;
 }
 g.drawImage(tile,Math.round(x)-tile.width/2,Math.round(y)-tile.height/2);
}
function describeGain(g,key,value,entry){
 if(entry?.value===value&&entry.key===key)return entry.info;
 const ctx=entry?.ctx??g;
 badgeFont(ctx);
 const {label,time,color,rows}=gainLabel(ctx,key,value);
 const bar=key==='bloom'&&value.maxHP?value:null;
 const warning=bar?.warning?'ยังวิกฤต '+bar.warning:'';
 const measure=text=>ctx.measureText?.(text).width??text.length*10;
 const length=rows?Math.max(...rows.map(row=>row.width)):measure(label);
 // Reserve both lines and a two-digit timer so 10 -> 9 cannot shift the label.
 let half=Math.max(length,time?measure('เหลือ 00 วิ'):bar?82:0)/2+10;
 if(warning)half=Math.max(half,measure(warning)/2+12);
 const info={label,time,color:warning?urgentHeal:color,rows,bar,warning,half};
 if(entry){entry.value=value;entry.key=key;entry.info=info;entry.ready=false}
 return info;
}
function paintGains(g,note,layout,avoidCounter){
 const {left,top,width,height,avoid,gains,obstacles,key}=note;
 const boxes=layout?.boxes.slice()??[],scale=layout?.scale??1,labels=[];
 g.save();
 // Reserve the clearest positions for allies who will still need help.
 // Keep the party order and server data unchanged.
 const ordered=key==='bloom'&&gains.some(v=>v.warning)?
   [...gains.filter(v=>v.warning),...gains.filter(v=>!v.warning)]:gains;
 for(const value of ordered){
   const {id}=value;
   const actor=avoid.find(p=>p.id===id);
   if(!actor)continue;
   const entry=badgeContext(g,layout,id);
   const {label,time,color,rows,bar,warning,half:full}=describeGain(g,key,value,entry);
   const x=actor.x-left,y=actor.y-top;
   if(bar&&(x<0||x>width||y<0||y>height))continue;
   let half=full,halfHeight=warning?35:bar?22:time||rows?.length===2?24:14;
   let dx=half*scale+4,dy=halfHeight*scale+4;
   const mid=Math.max(dx,Math.min(width-dx,x)),above=y-60-dy;
   const gap=dx+54;
   // Negative timers normally occupy the row 72 units above the feet.
   // Leave that row intact without jumping a whole two-line badge higher.
   const places=[[mid,above]];
   if(rows||bar)places.push([mid,above-29]);
   places.push([mid,above-2*dy]);
   // When crossing a creature, let a label slide along the same side
   // until there is headroom again, instead of jumping left and right.
   const side=layout?.sides?.get(id)??(mid>=width/2?1:-1);
   for(const sign of [side,-side]){
     for(const shift of [gap/3,2*gap/3,gap,gap+24])places.push([mid+sign*shift,above]);
   }
   for(const sign of [side,-side])places.push([x+sign*gap,y-26],[x+sign*gap,above-2*dy]);
   places.push([mid,above-4*dy],[mid,y+52+dy]);
   for(const sign of [side,-side])places.push([x+sign*gap,y+30],[x+sign*gap,y+52+dy]);
   const fits=([u,v])=>{
     if(u<dx||u>width-dx||v<dy||v>height-dy)return false;
     if(boxes.some(b=>u+dx>b.left&&u-dx<b.right&&v+dy>b.top&&v-dy<b.bottom))return false;
     const wx=u+left,wy=v+top;
     if(avoid.some(p=>Math.abs(wx-p.x)<dx+48&&wy+dy>p.y-59&&wy-dy<p.y+46))return false;
     if(obstacles.some(p=>Math.abs(wx-p.x)<dx+p.half&&wy+dy>p.top&&wy-dy<p.bottom))return false;
     return clearsTimers(avoidCounter,wx,wy,top,dx,dy);
   };
   let spot=places.find(fits);
   // A small screen can fit a bar in a gap too short for the number.
   // Keep the amount in the roster and avoid covering combat warnings.
   let compact=false;
   if(bar&&!spot){
     compact=true;half=40;halfHeight=11;dx=half*scale+4;dy=halfHeight*scale+4;
     const center=Math.max(dx,Math.min(width-dx,x));
     for(const rise of [60,89,118]){
       for(const shift of [0,side*dx,-side*dx,side*2*dx,-side*2*dx]){
         const candidate=[center+shift,y-rise-dy];
         if(fits(candidate)){spot=candidate;break}
       }
       if(spot)break;
     }
     spot??=places.find(fits);
     // Try the edges of the nearest gap when a control covers the hero.
     if(!spot){
       const across=dx+50;
       for(const offset of [-60-dy,-90-dy,-120-dy,-150-dy,-30,0,30,48+dy]){
         for(const shift of [0,side*across,-side*across,side*1.5*across,-side*1.5*across]){
           const candidate=[Math.max(dx,Math.min(width-dx,x+shift)),y+offset];
           if(fits(candidate)){spot=candidate;break}
         }
         if(spot)break;
       }
     }
   }
   if(!spot)continue;
   const [u,v]=spot;
   if(layout&&u!==mid)(layout.sides??=new Map()).set(id,Math.sign(u-mid));
   boxes.push({left:u-dx,right:u+dx,top:v-dy,bottom:v+dy});
   // Draw all leaders before their labels so lines never cover digits.
   labels.push({entry,u,v,label,half,halfHeight,color,time,rows,bar,compact,warning});
   const tx=x-u,ty=y-v;
   if(Math.abs(tx)>25||ty<0||ty>(rows?dy+94:92)){
     g.beginPath();g.moveTo(left+u,top+v);
     g.lineTo(actor.x-Math.sign(tx)*Math.min(24,Math.abs(tx)),actor.y+(ty<0?44:Math.abs(tx)>dx?-19:-60));
     g.strokeStyle=color.edge;g.lineWidth=3.5;g.stroke();
     g.strokeStyle=color.rim;g.lineWidth=1.6;g.stroke();
   }
 }
 for(const item of labels){
   drawBadge(g,item.entry,left+item.u,top+item.v,scale,item.half,item.halfHeight,paintGain,item);
 }
 g.restore();
 return boxes;
}

function paintGain(g,{label,half,halfHeight,color:{edge,rim,ink},time,rows,bar,compact,warning}){
 badgePath(g,half,halfHeight);
 g.fillStyle=edge;g.fill();g.lineWidth=2;g.strokeStyle=rim;g.stroke();
 if(warning){
   g.fillStyle=ink;
   if(compact){
     g.fillText('!',10-half,0);
     g.translate(7,0);paintBloomBar(g,bar,half-7,-4.5);
   }else{
     g.fillText(warning,0,-18);
     g.fillStyle=healing.ink;g.fillText(label,0,5);
     paintBloomBar(g,bar,half,18);
   }
 }else if(rows)paintCleanse(g,rows);
 else if(!compact){g.fillStyle=ink;g.fillText(label,0,bar?-7:time?-9:0)}
 if(bar&&!warning)paintBloomBar(g,bar,half,compact?-4.5:5);
 if(time){g.font='600 15px system-ui';g.fillStyle=rim;g.fillText(time,0,11)}
}

// Point from the caster, even when the friend is beyond the camera.
// Search along and across that bearing so two allies can share a sector.
function paintBearings(g,note,boxes,scale,avoidCounter){
 const {left,top,width,height,r,avoid,obstacles}=note;
 g.save();g.font='bold 16px system-ui';g.textBaseline='middle';
 const measure=text=>g.measureText?.(text).width??text.length*9;
 for(const {code,gap,name,percent} of note.outside){
   const angle=(code-9)*Math.PI/4,ux=Math.cos(angle),uy=Math.sin(angle);
   const hp=percent!=null?percent+'%':'';
   const edge=hp?'#551d32':'#432b13',rim=hp?'#ff9485':'#ffcb63';
   const distance='อีก '+gap+' หน่วย';
   // Keep both lines steady as HP and distance change. Reserve separate
   // space for the percentage so long names never squeeze the digits.
   const reserve=hp?measure('88%')+8:0;
   const body=Math.min(hp?136:116,Math.max(measure(name)+reserve,measure('อีก 888 หน่วย'),measure(distance)));
   const half=(body+52)/2,dx=half*scale+5,dy=24*scale+5;
   const stride=2*(Math.abs(uy)*dx+Math.abs(ux)*dy);
   const free=(x,y)=>{
     const u=x-left,v=y-top;
     return u>=dx&&u<=width-dx&&v>=dy&&v<=height-dy&&
       !boxes.some(b=>u+dx>b.left&&u-dx<b.right&&v+dy>b.top&&v-dy<b.bottom)&&
       !avoid.some(p=>Math.abs(x-p.x)<dx+52&&Math.abs(y-p.y+8)<dy+56)&&
       !obstacles.some(p=>Math.abs(x-p.x)<dx+p.half&&y+dy>p.top&&y-dy<p.bottom)&&
       clearsTimers(avoidCounter,x,y,top,dx,dy);
   };
   let spot;
   search:for(const offset of [0,-1,1,-2,2]){
     for(const radius of [r,r-65,r+65,r-130]){
       const x=note.x+radius*ux-offset*stride*uy,y=note.y+radius*uy+offset*stride*ux;
       if(!free(x,y))continue;
       spot={x,y};break search;
     }
   }
   // In a crowd, fit between actors on the same side of the caster.
   if(!spot){
     const tx=note.x+r*ux,ty=note.y+r*uy;
     let best=Infinity;
     for(let i=-4;i<=4;i++)for(let j=-5;j<=5;j++){
       const x=Math.max(left+dx,Math.min(left+width-dx,tx+i*dx/2));
       const y=Math.max(top+dy,Math.min(top+height-dy,ty+j*dy));
       const d=(x-tx)**2+(y-ty)**2;
       if(d>=best||(x-note.x)*ux+(y-note.y)*uy<50||!free(x,y))continue;
       best=d;spot={x,y};
     }
   }
   // The roster always carries the same arrow and number when space runs out.
   if(!spot)continue;
   const u=spot.x-left,v=spot.y-top;
   boxes.push({left:u-dx,right:u+dx,top:v-dy,bottom:v+dy});
   g.save();g.translate(spot.x,spot.y);g.scale(scale,scale);
   badgePath(g,half,24);
   g.fillStyle=edge;g.fill();g.lineWidth=2;g.strokeStyle=rim;g.stroke();
   g.save();g.translate(21-half,0);g.rotate(angle);
   g.beginPath();g.ellipse(0,0,14,14,0,0,Math.PI*2);
   g.fillStyle=rim;g.fill();
   g.beginPath();g.moveTo(-8,0);g.lineTo(8,0);g.moveTo(1,-7);g.lineTo(8,0);g.lineTo(1,7);
   g.lineWidth=3.5;g.lineCap=g.lineJoin='round';g.strokeStyle=edge;g.stroke();g.restore();
   g.textAlign='center';g.fillStyle=hp?'#fff6f1':'#ffedce';
   const nameWidth=Math.min(measure(name),body-reserve);
   g.fillText(name,16-reserve/2,-10,body-reserve);
   if(hp){
     g.fillStyle='#ffb9ad';g.fillText(hp,20+nameWidth/2,-10,reserve-8);
   }
   g.fillStyle=hp?'#ffe1d7':'#ffda85';g.fillText(distance,16,10,body);
   g.restore();
 }
 g.restore();
}

// Paint the count above roaming creatures. Prefer the lower edge of the
// circle, then the upper edge, then either side if the hotbar is in the way.
export function paintAreaBadge(g,note,layout,avoidCounter){
 const boxes=note.gains?paintGains(g,note,layout,avoidCounter):layout?.boxes??[];
 const scale=layout?.scale??1;
 if(note.outside)paintBearings(g,note,boxes,scale,avoidCounter);
 if(!note.label)return;
 const entry=note.gains&&badgeContext(g,layout,null);
 g.save();
 if(!entry)badgeFont(g);
 // The skill panel keeps the warning visible. If both lines won't fit,
 // try the original recipient count without painting the gains twice.
 const summary=note.bloomSummary&&paintCount(g,note,boxes,scale,avoidCounter,entry,note.bloomSummary);
 const bounds=summary||paintCount(g,note,boxes,scale,avoidCounter,entry);
 g.restore();
 return bounds;
}
function paintCount(g,note,boxes,scale,avoidCounter,entry,summary){
 const {x:cx,y:cy,r,label,ink,edge,left,top,width,height}=note;
 let w=entry?.width;
 if(!entry||entry.label!==label||entry.summary!==summary||entry.ink!==ink||entry.edge!==edge){
   const ctx=entry?.ctx??g;
   if(entry)badgeFont(ctx);
   const lineWidth=text=>ctx.measureText?.(text).width??text.length*10;
   w=Math.max(lineWidth(label),summary?lineWidth(summary):0)/2+14;
   if(entry)Object.assign(entry,{width:w,label,summary,ink,edge,ready:false});
 }
 const h=summary?31:16;
 const dx=w*scale+6,dy=h*scale+6;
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
 const available=pos=>clear(pos)&&!note.avoid?.some(p=>
   Math.abs(pos[0]+left-p.x)<dx+52&&Math.abs(pos[1]+top-p.y+8)<dy+56)&&
   clearsTimers(avoidCounter,pos[0]+left,pos[1]+top,top,dx,dy);
 let spot=offsets.find(available);
 // With several two-line labels the rim may be completely occupied.
 // Try the free edges of the HUD before obscuring a name or tap target.
 if(!spot&&note.gains){
   const xs=new Set([mid,dx,width-dx]),ys=new Set([height-dy,dy]);
   for(const b of boxes){
     if(b.left>2*dx)xs.add(b.left-dx-1);
     if(b.right<width-2*dx)xs.add(b.right+dx+1);
     if(b.top>2*dy)ys.add(b.top-dy-1);
     if(b.bottom<height-2*dy)ys.add(b.bottom+dy+1);
   }
   search:for(const y of ys)for(const x of xs){
     if(available([x,y])){spot=[x,y];break search}
   }
   // When the screen is full, individual amounts take priority.
   if(!spot)return false;
 }
 const [bx,by]=spot??offsets.find(clear)??[mid,Math.max(120,Math.min(height-150,y0+r+dy))];
 drawBadge(g,entry,left+bx,top+by,scale,w,h,paintTotal,{w,h,ink,edge,label,summary});
 return {x:left+bx,half:dx,top:top+by-dy,bottom:top+by+dy};
}
function paintTotal(g,{w,h,ink,edge,label,summary}){
 badgePath(g,w,h);
 g.fillStyle=edge;g.fill();g.lineWidth=1.8;g.strokeStyle=ink;g.stroke();
 g.fillStyle=ink;g.fillText(label,0,summary?-14:1);
 if(summary){
   g.translate(0,14);badgePath(g,w-4,13);
   g.fillStyle=urgentHeal.edge;g.fill();g.lineWidth=1.4;g.strokeStyle=urgentHeal.rim;g.stroke();
   g.fillStyle=urgentHeal.ink;g.fillText(summary,0,0);
 }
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
const urgentHeal={edge:'#791633',rim:'#ff99a9',ink:'#fff7ee'};
const blessing={edge:'#553009',rim:'#ffcc41',ink:'#fff7ce',wash:'#ffca3c29'};
const attackBuff={edge:'#61270e',rim:'#ffba70',ink:'#fff4de',wash:'#ff93302a'};
const defenseBuff={edge:'#173565',rim:'#94caff',ink:'#f2f8ff',wash:'#619fff2a'};
const energy={edge:'#123d60',rim:'#52cbff',ink:'#defaff',wash:'#26cffa29'};
const purify={edge:'#073644',rim:'#79fff1',ink:'#f4ffff',wash:'#35eede25'};
const empty={edge:'#253847',rim:'#a8c1cc',ink:'#eff8ff',wash:'#b3d6e014'};
function partyColors(key){
 if(key==='rally')return attackBuff;
 if(key==='ward')return defenseBuff;
 if(key==='bloom'||key==='renew')return healing;
 if(key==='cleanse')return purify;
 if(key==='spring')return energy;
 return blessing;
}

// The party compass is measured from the caster, even for skills that
// exclude them. Never move the circle to the first eligible teammate.
export function paintPartyGuide(g,guide,me,left,top,width,height){
 const {key,ids,radius:r,reason}=guide,{x,y}=me;
 const gains=guide.heals??guide.mana??guide.shields??guide.buffs??guide.cleanses??(guide.outside?[]:undefined);
 const note={x,y,r,left,top,width,height,avoid:[],key,gains,outside:guide.outside,obstacles:gains?[]:undefined};
 if(key==='mend'||key==='flow')return note;
 const {edge,rim,ink,wash}=ids.length?partyColors(key):empty;
 circle(g,x,y,r,edge,rim,ink,wash,!ids.length);
 const own=ids.includes(me.id),friends=ids.length-Number(own);
 const label=reason||(friends?'เพื่อน '+friends+' คน'+(own?' + เรา':''):'เฉพาะเรา');
 return {...note,ink,edge,label,bloomSummary:key==='bloom'?guide.bloomSummary:undefined};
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
 // Leave the bottom of the ring clear for the other buff's live timer.
 if(guide.key==='rally'||guide.key==='ward'||guide.key==='cleanse')g.translate(35,0);
 else g.translate(0,17);
 g.beginPath();g.ellipse(0,0,12,12,0,0,2*Math.PI);
 g.fillStyle=edge;g.fill();g.strokeStyle=rim;g.lineWidth=2.5;g.stroke();
 if(guide.key==='shield'||guide.key==='ward'){
   g.beginPath();g.moveTo(0,-8);g.lineTo(7,-5);
   g.quadraticCurveTo(7,5,0,9);g.quadraticCurveTo(-7,5,-7,-5);g.closePath();
   g.fillStyle=rim;g.fill();g.strokeStyle=ink;g.lineWidth=1.5;g.stroke();
   star(g,0,-1,4,ink,edge);
 }else if(guide.key==='rally'){
   g.beginPath();g.moveTo(0,-9);g.lineTo(3,-5);g.lineTo(3,2);
   g.lineTo(-3,2);g.lineTo(-3,-5);g.closePath();g.fillStyle=ink;g.fill();
   g.beginPath();g.moveTo(-6,3);g.lineTo(6,3);g.moveTo(0,3);g.lineTo(0,8);
   g.strokeStyle=rim;g.lineWidth=3;g.stroke();
 }else if(color===energy||color===purify)star(g,0,0,8,ink,edge);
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
