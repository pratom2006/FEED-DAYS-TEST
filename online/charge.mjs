// A single fixed capsule is shared by the warning and the swept hit test.
// The player's coordinates and the moving boss are sampled on the same tick.
const radius=32,duration=400;
function touches(ax,ay,bx,by,r){
 const dx=bx-ax,dy=by-ay,len2=dx*dx+dy*dy;
 const t=len2?Math.max(0,Math.min(1,-(ax*dx+ay*dy)/len2)):0;
 return (ax+t*dx)**2+(ay+t*dy)**2<=r*r;
}
export function inLane(p,lane){
 return touches(lane.x-p.x,lane.y-p.y,lane.tx-p.x,lane.ty-p.y,lane.radius);
}
export function aimCharge(boss,target,id,at){
 const x=Math.round(boss.x),y=Math.round(boss.y);
 const dx=target.x-x,dy=target.y-y,d=Math.hypot(dx,dy);
 if(d<90||d>240)return;
 const ux=dx/d,uy=dy/d,hx=x-boss.home.x,hy=y-boss.home.y;
 // Clip the far endpoint to the same 320-unit territory as the pursuit.
 const dot=hx*ux+hy*uy;
 const wall=Math.sqrt(Math.max(0,320**2-hx*hx-hy*hy+dot*dot))-dot;
 const length=Math.min(wall,240,Math.max(180,d+50));
 if(length<=0)return;
 return {kind:'charge',id,x,y,tx:x+ux*length,ty:y+uy*length,radius,at};
}
export function startCharge(lane){
 return {...lane,duration,age:0,hit:new Set(),last:new Map()};
}
export function advanceCharge(run,boss,local,now,strike){
 const {x,y,tx,ty,radius,at,hit,last}=run;
 const fromX=boss.x,fromY=boss.y;
 run.age=Math.max(run.age,Math.min(duration,now-at));
 const t=run.age/duration;
 boss.x=x+(tx-x)*t;boss.y=y+(ty-y)*t;
 const pending=[],positions=new Map();
 for(const p of local.values()){
   if(p.map!==(boss.map??'meadow')||hit.has(p.id))continue;
   // Distance to the relative-motion segment catches a fast crossing even
   // when neither endpoint on its own would have connected.
   const prev=last.get(p)??p;
   if(touches(fromX-prev.x,fromY-prev.y,boss.x-p.x,boss.y-p.y,radius)){
     hit.add(p.id);
     strike(p,boss,pending,'charge');
   }else positions.set(p,{x:p.x,y:p.y});
 }
 run.last=positions;
 for(const apply of pending)apply();
 return t===1;
}
