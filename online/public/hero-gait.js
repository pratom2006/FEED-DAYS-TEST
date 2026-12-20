// Four poses per 60 world units keeps the original cadence at 135 units/s.
// Only the rendered position advances the stride. Facing can be locked by
// a strike, and the moving flag can stay true against a wall.
export function heroGait(){
 const tracks=new Map();
 let revision=0;
 function clear(){tracks.clear()}
 function sync(players,fresh=false){
  if(fresh)clear();
  revision++;
  for(const p of players){
   if(p.pet==='ม้า')continue;
   let t=tracks.get(p.id);
   if(!t){t={at:-Infinity,x:p.x,y:p.y};tracks.set(p.id,t)}
   t.seen=revision;t.goalX=p.x;t.goalY=p.y;
  }
  for(const [id,t] of tracks)if(t.seen!==revision)tracks.delete(id);
 }
 function pose(p,now){
  const t=tracks.get(p.id);
  if(!t)return 0;
  const elapsed=now-t.at,dx=p.x-t.x,dy=p.y-t.y,d2=dx*dx+dy*dy;
  t.at=now;
  // Finish the last interpolated step even if the packet says stopped.
  // Never count spawning, teleporting or resuming as distance walked.
  if((!p.moving&&p.x===t.goalX&&p.y===t.goalY)||
     elapsed<0||elapsed>=450||d2>=88*88){
   t.x=p.x;t.y=p.y;t.distance=0;t.lastStep=-Infinity;
   return 0;
  }
  // Measure from the last accepted point, so slow movement accumulates
  // while subpixel corrections around one position cannot start a run.
  if(d2>.25){
   t.distance=(t.distance+Math.sqrt(d2))%60;
   t.x=p.x;t.y=p.y;t.lastStep=now;
  }
  // Hold the current foot between solo ticks or delayed network samples.
  return now-t.lastStep<180?1+Math.floor((t.distance+1e-7)/15)%4:0;
 }
 return {sync,pose,clear};
}
