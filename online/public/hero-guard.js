// A strike may consume both barriers and still remove HP. One monster
// contact drives one reaction, regardless of the number of private labels.
function protection(s,seq,a){
 if(a.first===undefined){
  const target=s.guardTargets?.find(row=>row[0]===seq);
  if(target&&target[1]!==s.self)return target;
  return;
 }
 let mask=0;
 for(const [id,,,,,kind] of s.fx??[]){
  if(id<a.first||id>a.last)continue;
  if(kind==='hurt')mask|=1;
  if(kind==='absorb')mask|=2;
  if(kind==='horseBlock')mask|=4;
 }
 if(mask)return [seq,s.self,mask];
}

// Stored only for visible heroes under attack. We borrow the creature's
// contact clock so missed paints and duplicate snapshots cannot drift.
export function guardMotion(){
 const tracks=new Map();
 let self;
 function clear(){tracks.clear()}
 function sync(s){
  self=s.self;
  if(!tracks.size)return;
  for(const [id,t] of tracks){
   const p=s.players?.find(p=>p.id===id);
   if(!p||t.mounted!==(p.pet==='ม้า'))tracks.delete(id);
  }
 }
 function queue(s,seq,attack){
  const target=protection(s,seq,attack);
  if(!target)return;
  const [,id,mask]=target;
  const p=s.players?.find(actor=>actor.id===id);
  if(!p)return;
  const mounted=p.pet==='ม้า';
  if(mask&4&&!mounted&&!(mask&3))return;
  let t=tracks.get(id);
  if(!t){t={mounted,events:[]};tracks.set(id,t)}
  t.events.push({attack,dir:attack.dir,hurt:!!(mask&1),shield:!!(mask&2),horse:mounted&&!!(mask&4)});
 }
 function frame(now){
  for(const [id,t] of tracks){
   let count=0,shown=null;
   for(const e of t.events){
    const start=e.attack.contact;
    // Null here means the lunge disappeared before it was ever drawn.
    if(start===null||now-start>=320)continue;
    t.events[count++]=e;
    if(now<start)continue;
    // A cluster of blows must not add up to a huge displacement. Show
    // the newest contact, preferring a wound over a block on the same frame.
    if(!shown||start>shown.attack.contact||
      start===shown.attack.contact&&e.hurt&&!shown.hurt)shown=e;
   }
   if(!count){tracks.delete(id);continue}
   t.events.length=count;
   t.shown=shown;
   if(shown)shown.age=now-shown.attack.contact;
  }
 }
 function pose(p,mode){
  if(mode==='off')return;
  const t=tracks.get(p.id),e=t?.shown;
  if(!e)return;
  const local=p.id===self;
  if(!local&&mode==='light')return;
  e.detail=mode==='light'||!local&&mode==='auto'&&tracks.size>6?1:2;
  // Feet remain in the current stride. The shoulders recoil quickly,
  // rebound slightly, then settle. A successful block braces toward the hit.
  const age=e.age;
  const push=age<54?1-(1-age/54)**3:Math.max(0,1-(age-54)/150)**2;
  const rebound=age>135&&age<285?.13*Math.sin((age-135)*Math.PI/150):0;
  const weight=(t.mounted?.62:1)*(e.detail===1?.58:1);
  const amount=(push-rebound)*weight*(e.hurt?1:-.38);
  const angle=e.dir*Math.PI/4,side=Math.cos(angle),depth=Math.sin(angle);
  e.tilt=side*.18*amount;
  e.x=side*amount*2.4;
  e.y=depth*amount*2.7+push*weight*(e.hurt?1.1:2);
  e.nod=(push-rebound)*weight*(e.hurt?1.8:1);
  e.wince=e.hurt&&age<125;
  return e;
 }
 return {sync,queue,frame,pose,clear,active:()=>tracks.size>0};
}
