import {partyNames} from './stats.js?v=5.2.0';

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

export function installMeet({getState,canMove,onOpen,walk,goTown,friends,placeName,
 getSocial=()=>null,send,inviteSeconds,rallyGoal,rally,bearingLabel,travelBlock,manage}){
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
 let last='',sentAt=0,offerKey=null,names;
 const set=(id,value)=>{if(el(id).textContent!==value)el(id).textContent=value};
 function clear(){
   last='';sentAt=0;names=null;el('meetList').replaceChildren();offerKey=null;
   for(const id of ['meetYes','meetNo','meetRally'])el(id).onclick=null;
   for(const id of ['meetMessage','meetLeader','meetFrom','meetTime','meetTeam'])set(id,'');
   el('meetOffer').hidden=el('meetParty').hidden=el('meetRally').hidden=true;
 }
 function close(){
   if(box.open)box.close();
   clear();
 }
 function submit(type,args){
   if(!box.open)return;
   if(Date.now()<sentAt||!send(type,args)){
     set('meetMessage','รอสักครู่แล้วลองอีกครั้ง');
     return;
   }
   sentAt=Date.now()+(type==='meetInvite'?800:250);
   set('meetMessage','กำลังส่ง…');
 }
 function update(s){
   if(!box.open)return;
   if(!s?.population){close();return}
   const map=s.world.map,roster=s.roster??s.players;
   const info=getSocial(),invite=info?.invite,party=info?.party;
   // Leave the roster in place during countdown ticks, chat and movement.
   const stamp=JSON.stringify([map,s.self,s.population,roster.map(p=>[p.id,p.name]),
     invite?.from.id,party?.id,party?.leader,party?.pending,party?.members.map(p=>p.id),
     info?.friends?.map(p=>p.id),info?.requests?.map(r=>r.from.id)]);
   if(stamp!==last)names=partyNames(roster,info);
   const blocked=travelBlock?.()||'';
   move.disabled=!canMove();
   if(Date.now()>=sentAt||s.social)set('meetMessage',blocked||s.notice||'');
   el('meetOffer').hidden=!invite;
   if(invite){
     const left=inviteSeconds();
     set('meetFrom',names(invite.from)+' ชวนคุณเข้าปาร์ตี้');
     set('meetTime',left>0?'เหลือ '+left+' วินาที':'หมดเวลา');
     el('meetYes').disabled=el('meetNo').disabled=left<=0;
     if(offerKey!==invite.key){
       offerKey=invite.key;
       el('meetYes').onclick=()=>submit('join',{key:invite.key});
       el('meetNo').onclick=()=>submit('decline',{key:invite.key});
     }
   }
   if(!invite&&offerKey){
     offerKey=null;
     el('meetYes').onclick=el('meetNo').onclick=null;
     set('meetFrom','');set('meetTime','');
   }
   el('meetParty').hidden=!party;
   const jump=el('meetRally');
   if(party){
     const index=party.members.findIndex(p=>p.id===party.leader);
     const captain=party.members[index],own=party.leader===s.self;
     const target=rallyGoal(s,party),direction=bearingLabel(s.compass?.[index]);
     set('meetTeam','ปาร์ตี้ '+party.members.length+'/'+party.limit);
     set('meetLeader',own?'★ คุณเป็นหัวหน้า'+(party.pending?.length?' · รอตอบรับ '+party.pending.length+' คน':''):
       '★ '+names(captain)+' · '+(target?placeName(target.map):direction||'แผนที่เดียวกัน'));
     jump.hidden=!target;
     if(target){
       jump.disabled=!!blocked;
       set('meetRally',blocked||'ตามหัวหน้าไป'+placeName(target.map));
       jump.onclick=()=>{if(rally(target))close()};
     }else jump.onclick=null;
   }else{jump.hidden=true;jump.onclick=null}
   if(stamp===last)return;
   last=stamp;
   for(const id of ['town','field','meadow','cove']){
     const tile=el('meet-'+id);
     tile.textContent=(s.population[id]??0)+' คน';
     tile.parentElement.classList.toggle('current',id===map);
   }
   el('meetMap').textContent='รายชื่อใน'+placeName(map);
   el('meetList').replaceChildren(...roster.map(p=>{
     const li=document.createElement('li'),member=party?.members.some(q=>q.id===p.id);
     const label=names(p);
     li.textContent=(party?.leader===p.id?'★ ':'')+label+(p.id===s.self?' (คุณ)':'');
     if(member)li.className='inParty';
     if(info&&p.id!==s.self&&!member&&!invite&&(!party||party.leader===s.self&&party.members.length<party.limit)){
       const add=document.createElement('button');
       const waiting=party?.pending?.includes(p.id);
       add.type='button';
       add.textContent=waiting?'รอตอบรับ':'ชวนเข้าปาร์ตี้';
       add.setAttribute('aria-label',waiting?'รอ '+label+' ตอบรับ':'ชวน '+label+' เข้าปาร์ตี้');
       add.disabled=!!waiting;
       add.onclick=()=>submit('meetInvite',{peer:p.id,group:party?.id??null});
       li.append(add);
     }
     return li;
   }));
   move.textContent=map==='town'?'เดินไปจุดนัดพบ':'กลับเมือง';
   el('meetHint').textContent=map==='town'?'กด “เดินไปจุดนัดพบ” เพื่อรวมตัวกันที่ลานในเมือง':'กลับเมืองแล้วแตะ “นัดพบ” อีกครั้งเพื่อเดินไปหาเพื่อน';
 }
 button.onclick=()=>{
   const s=getState();
   if(!s?.population||box.open)return;
   onOpen();box.showModal();last='';update(s);
 };
 box.onkeydown=box.onkeyup=e=>e.stopPropagation();
 box.oncancel=clear;
 el('meetManage').onclick=()=>{close();manage()};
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
