import {FD_TOWN_W,FD_TOWN_H,fdTownBlocked,fdTownLineClear,fdTownSlide} from './town.mjs';

// Town geometry is static. Reuse the tested edges across all players.
const cell=24,cols=Math.ceil(FD_TOWN_W/cell),rows=Math.ceil(FD_TOWN_H/cell);
const grid=new Map();
function node(x,y){
 if(x<0||y<0||x>=cols||y>=rows)return null;
 const id=y*cols+x;
 if(!grid.has(id)){
   const p={x:x*cell,y:y*cell,id};
   grid.set(id,fdTownBlocked(p.x,p.y)?null:p);
 }
 return grid.get(id);
}
function neighbors(p){
 const near=[],cx=Math.round(p.x/cell),cy=Math.round(p.y/cell);
 for(let x=cx-1;x<=cx+1;x++)for(let y=cy-1;y<=cy+1;y++){
   const q=node(x,y);
   if(q&&q!==p&&fdTownLineClear(p,q))near.push(q);
 }
 return near;
}
// Complete the collision checks before accepting connections on the game server.
export function prepareTown(){
 for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
   const q=node(x,y);
   if(q)q.edges??=neighbors(q);
 }
}
export function townRoute(start,goal){
 if(fdTownBlocked(goal.x,goal.y))return null;
 if(fdTownLineClear(start,goal))return [goal];
 const end=new Set(neighbors(goal)),queue=neighbors(start),parent=new Map();
 for(const n of queue)parent.set(n,null);
 for(let i=0;i<queue.length;i++){
   const q=queue[i];
   if(end.has(q)){
     const path=[goal];
     for(let k=q;k;k=parent.get(k))path.push(k);
     path.reverse();
     const result=[];
     for(let j=0;j<path.length;j++){
       const origin=result.at(-1)??start;
       while(j+1<path.length&&fdTownLineClear(origin,path[j+1]))j++;
       result.push(path[j]);
     }
     return result;
   }
   q.edges??=neighbors(q);
   for(const next of q.edges)if(!parent.has(next)){
     parent.set(next,q);queue.push(next);
   }
 }
 return null;
}
export function face(p,x,y){
 if(x||y){
   const a=Math.round(Math.atan2(y,x)/(Math.PI/4))*Math.PI/4;
   p.dx=Math.round(Math.cos(a)*1000)/1000;p.dy=Math.round(Math.sin(a)*1000)/1000;
 }
}
export function destination(p,goal,bounds,now){
 if(!goal||p.vx||p.vy||goal.map!==p.map){p.route=null;return}
 if(goal.id===p.lastGoal)return;
 p.route=null;
 if(!Number.isSafeInteger(goal.id)||goal.id<1||!Number.isFinite(goal.x)||!Number.isFinite(goal.y))return;
 p.lastGoal=goal.id;
 const town=p.map==='town';
 const x=Math.max(22,Math.min(bounds.width-22,goal.x)),y=Math.max(22,Math.min(bounds.height-22,goal.y));
 if(town&&now<p.nextRoute)return 'รอสักครู่แล้วแตะใหม่';
 if(town)p.nextRoute=now+120;
 const steps=town?townRoute(p,{x,y}):[{x,y}];
 if(!steps)return 'จุดนี้เดินไปไม่ได้ ลองแตะพื้นว่าง';
 p.route={id:goal.id,steps,index:0};
}
export function advance(p,step){
 const r=p.route,goal=r.steps[r.index];
 const dx=goal.x-p.x,dy=goal.y-p.y,d=Math.hypot(dx,dy);
 const scale=d>step?step/d:1;
 p.vx=dx*scale/step;p.vy=dy*scale/step;face(p,dx,dy);
 const oldX=p.x,oldY=p.y;
 if(p.map==='town')fdTownSlide(p,dx*scale,dy*scale);
 else{p.x+=dx*scale;p.y+=dy*scale}
 if(Math.hypot(goal.x-p.x,goal.y-p.y)<.01){
   if(++r.index<r.steps.length)return;
 }else if(Math.hypot(oldX-p.x,oldY-p.y)>.01)return;
 p.route=null;p.vx=p.vy=0;
}
