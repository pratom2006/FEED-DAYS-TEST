// Standard town walk targets, in the open square just south of the spawn.
export const point={x:753,y:716};
const spots=[-36,36].flatMap(dy=>[-52,52,-134,134,-216,216].map(dx=>({x:point.x+dx,y:point.y+dy})));
export function meetingSpot(s){
 const peers=s.players.filter(p=>p.id!==s.self);
 const free=spots.filter(a=>peers.every(p=>Math.hypot(a.x-p.x,a.y-p.y)>=45));
 // Use the same ordering even when two devices receive their rosters in a different order.
 const ready=(s.roster??s.players).map(p=>p.id).sort();
 const start=Math.max(0,ready.indexOf(s.self));
 for(let i=0;i<spots.length;i++){
   const spot=spots[(start+i)%spots.length];
   if(free.includes(spot))return spot;
 }
 return spots[start%spots.length];
}

// A manual round trip measures this browser's connection, not server tick time.
export async function checkConnection(request=fetch,clock=()=>performance.now(),timeout=8500){
 const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),timeout);
 const times=[];
 let version;
 try{
   for(let i=0;i<3;i++){
     const start=clock();
     const res=await request('/health',{credentials:'omit',mode:'same-origin',cache:'no-store',redirect:'error',signal:abort.signal});
     if(!res.ok)throw Error('Unavailable');
     const data=await res.json();
     if(data?.ok!==true||!['test','local'].includes(data.mode)||typeof data.version!=='string'||!/^\d+\.\d+\.\d+$/.test(data.version))throw Error('Invalid response');
     version=data.version;
     times.push(clock()-start);
   }
   return {version,ms:Math.round(times.sort((a,b)=>a-b)[1])};
 }finally{clearTimeout(timer)}
}

export function installMeet({getState,canMove,onOpen,walk,goTown,friends,placeName}){
 const el=id=>document.getElementById(id);
 const check=el('networkCheck'),result=el('networkResult');
 check.onclick=async()=>{
   if(check.disabled)return;
   check.disabled=true;
   result.textContent='กำลังเชื่อมต่อ…';
   try{
     const {version,ms}=await checkConnection();
     result.textContent='เชื่อมต่อได้ · รุ่น '+version+' · '+ms+' มิลลิวินาที';
   }catch{
     result.textContent='ยังเชื่อมต่อไม่ได้ ลองตรวจอินเทอร์เน็ตแล้วแตะอีกครั้ง';
   }finally{check.disabled=false}
 };
 el('networkTools').hidden=false;
 const box=el('meetBox'),button=el('meetKey'),move=el('meetWalk');
 if(typeof box.showModal!=='function')return null;
 let last='';
 function close(){
   if(box.open)box.close();
   last='';el('meetList').replaceChildren();
 }
 function update(s){
   if(!box.open)return;
   if(!s?.population){close();return}
   const map=s.world.map,roster=s.roster??s.players;
   move.disabled=!canMove();
   const stamp=JSON.stringify([map,s.self,s.population,roster.map(p=>[p.id,p.name])]);
   if(stamp===last)return;
   last=stamp;
   for(const id of ['town','field','meadow']){
     const tile=el('meet-'+id);
     tile.textContent=s.population[id]+' คน';
     tile.parentElement.classList.toggle('current',id===map);
   }
   el('meetMap').textContent='รายชื่อใน'+placeName(map);
   el('meetList').replaceChildren(...roster.map(p=>{
     const li=document.createElement('li');
     li.textContent=p.name+(p.id===s.self?' (คุณ)':'');
     return li;
   }));
   move.textContent=map==='town'?'เดินไปจุดนัดพบ':'กลับเมือง';
   el('meetHint').textContent=map==='town'?'ชวนเพื่อนกด “เดินไปจุดนัดพบ” ด้วยกัน':'กลับเมืองแล้วแตะ “นัดพบ” อีกครั้งเพื่อเดินไปหาเพื่อน';
 }
 button.onclick=()=>{
   const s=getState();
   if(!s?.population||box.open)return;
   onOpen();box.showModal();last='';update(s);
 };
 box.onkeydown=box.onkeyup=e=>e.stopPropagation();
 box.oncancel=()=>{last=''};
 el('meetClose').onclick=close;
 move.onclick=()=>{
   const s=getState();
   if(!s||!canMove())return;
   close();
   if(s.world.map==='town')walk(meetingSpot(s));
   else goTown();
 };
 el('meetFriends').onclick=()=>{close();friends()};
 button.hidden=false;
 return {update,close,point};
}
