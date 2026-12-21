import {isWildMap} from './stats.js?v=4.95.0';
// Display coordinates only. Never edit the six-column herd used as the
// next delta baseline. Every segment ends at a position the server supplied.
const stride=[19,23,34,52];
const maxGap=900, maxTravel=80, maxDuration=320;

export function herdMotion(){
 const tracks=new Map();
 let last,owner,interval,moving=false,revision=0;
 function reset(){
   tracks.clear();
   last=owner=interval=undefined;
   moving=false;
 }
 function frame(now){
   moving=false;
   for(const t of tracks.values()){
     if(!t.moving)continue;
     const fraction=Math.max(0,Math.min(1,(now-t.start)/t.duration));
     const x=fraction===1?t.toX:t.fromX+(t.toX-t.fromX)*fraction;
     const y=fraction===1?t.toY:t.fromY+(t.toY-t.fromY)*fraction;
     t.step=(t.step+Math.hypot(x-t.x,y-t.y)*2*Math.PI/stride[t.kind])%(2*Math.PI);
     t.x=x;t.y=y;
     if(fraction===1)t.moving=false;
     else moving=true;
   }
 }
 function sync(s,now,fresh=false,dash=null){
   if(!isWildMap(s.world.map)||!s.herd?.length){reset();return}
   if(fresh||owner!==s.self||now<last||now-last>maxGap)reset();
   if(last!==undefined){
     frame(now);
     // Damp jitter without making the last stride last a full slow round trip.
     const gap=Math.min(maxDuration,Math.max(50,now-last));
     interval=interval===undefined?gap:interval*.55+gap*.45;
   }
   last=now;owner=s.self;revision++;moving=false;
   for(const [id,kind,x,y,hp] of s.herd){
     if(!hp)continue;
     const life=s.lives?.[id]??1;
     let t=tracks.get(id);
     if(kind===3&&dash){
       // The complete segment comes from the server. Use the exact same
       // clock as the gold trail, even on a late full baseline.
       if(!t||t.life!==life||t.dash!==dash.id){
         t={x,y,kind,life,step:0,dash:dash.id,fromX:dash.x,fromY:dash.y,
           toX:dash.tx,toY:dash.ty,duration:dash.duration};
         tracks.set(id,t);
       }
       t.start=dash.at;t.moving=true;
     }else if(!t||t.dash||t.kind!==kind||t.life!==life||Math.hypot(t.toX-x,t.toY-y)>maxTravel){
       t={x,y,toX:x,toY:y,kind,life,moving:false,step:id*2.4%(2*Math.PI)};
       tracks.set(id,t);
     }else if(x!==t.toX||y!==t.toY){
       t.fromX=t.x;t.fromY=t.y;t.toX=x;t.toY=y;
       t.start=now;t.duration=interval;
       t.moving=t.x!==x||t.y!==y;
     }
     t.seen=revision;
     if(t.moving)moving=true;
   }
   for(const [id,t] of tracks)if(t.seen!==revision)tracks.delete(id);
 }
 // A confirmed melee contact should not leave the attacker running behind it.
 function arriveBy(id,now,ms){
   const t=tracks.get(id);
   if(!t?.moving||t.dash||t.start+t.duration<=now+ms)return;
   t.fromX=t.x;t.fromY=t.y;t.start=now;t.duration=Math.max(1,ms);
 }
 return {sync,frame,reset,arriveBy,active:()=>moving,point:id=>tracks.get(id)};
}
