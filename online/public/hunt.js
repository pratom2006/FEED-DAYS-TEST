import {isWildMap,placeName} from './stats.js?v=4.95.0';
// One optional online control. The server owns marks, range, movement,
// confirmed damage and rewards. UI actions only send intent.
const arrows=['→','↘','↓','↙','←','↖','↑','↗'];
export function huntView(s,party){
 if(!party||!isWildMap(s?.world?.map))return null;
 const h=s.hunt,me=s.players.find(p=>p.id===s.self);
 if(!me)return null;
 const active=h?.status==='active',finished=h&&!active;
 const [bx,by,bhp,wait]=s.bossState;
 const kind=h?.kind??3,spec=s.world.species[kind];
 const dx=(h?.x??bx)-me.x,dy=(h?.y??by)-me.y;
 const distance=Math.round(Math.hypot(dx,dy));
 const bearing=arrows[(Math.round(Math.atan2(dy,dx)*4/Math.PI)+8)%8];
 const selected=s.herd.find(row=>row[0]===s.target);
 const visible=active&&distance<=649&&s.herd.some(row=>row[0]===h.id);
 const locked=!!active&&s.target===h.id;
 return {active,finished,leader:party.leader===s.self,name:spec.name,
   hp:h?.hp??bhp,maxHP:h?.maxHP??spec.hp,selected,visible,locked,wait,bhp,
   near:distance<s.progress.attackRange-2,ready:locked&&s.targetInRange,direction:bearing+' '+distance+' หน่วย'};
}

export function installHunt({state,team,onOpen,send,walk,stop,walking,awardLabel}){
 const el=id=>document.getElementById(id);
 const set=(id,value)=>{const e=el(id);if(e.textContent!==value)e.textContent=value};
 const hide=(id,value)=>{const e=el(id);if(e.hidden!==value)e.hidden=value};
 const box=el('huntBox'),quick=el('huntQuick');
 if(typeof box.showModal!=='function')return null;
 let lastScore='',rendered=null;
 function close(){
   if(box.open)box.close();
   lastScore='';rendered=null;
   el('huntScores').replaceChildren();
   for(const id of ['huntStatus','huntReward','huntTotal'])set(id,'');
 }
 function off(){
   if(box.open||rendered)close();
   hide('huntDock',true);hide('huntQuick',true);
   set('huntKey','ล่าบอส');
 }
 function scores(h,party,s){
   const members=h.roster??party.members,leader=h.leader??party.leader;
   const values=h.damage,total=values.reduce((n,v)=>n+v,0);
   const key=JSON.stringify([h.serial,values,h.support,leader,members.map(m=>m.id)]);
   if(key===lastScore)return;
   lastScore=key;
   set('huntTotal',String(total));
   hide('huntSupportNote',!h.support);
   el('huntScores').replaceChildren(...members.map((member,i)=>{
     const li=document.createElement('li'),label=document.createElement('span');
     const amount=document.createElement('b'),bar=document.createElement('progress');
     label.textContent=(member.id===leader?'★ ':'')+member.name+(member.id===s.self?' (คุณ)':'');
     amount.textContent=String(values[i]??0);
     bar.max=Math.max(1,total);bar.value=values[i]??0;
     bar.setAttribute('aria-hidden','true');
     li.append(label,bar,amount);
     const [hp,mp,buffs,blocked,cleansed]=h.support?.[i]??[];
     if(hp||mp||buffs||blocked||cleansed){
       const line=document.createElement('small');
       line.className='huntAid';
       line.textContent=[hp&&'ฟื้น '+hp+' HP',mp&&'ส่ง '+mp+' MP',buffs&&'บัฟ '+buffs+' ครั้ง',
         blocked&&'โล่รับแทนเพื่อน '+blocked+' หน่วย',cleansed&&'ล้าง '+cleansed+' สถานะ'].filter(Boolean).join(' · ');
       li.append(line);
     }
     return li;
   }));
 }
 function update(s){
   const party=team(),v=huntView(s,party);
   if(!v){off();return}
   const h=s.hunt,going=walking(),active=v.active;
   const done=v.finished,won=h?.status==='won';
   hide('huntDock',false);
   const headline=!h?'ล่าบอส':done?(won?'ชนะ · ดูผลงาน':'จบการล่า · ดูผลงาน'):
      'เป้าทีม · '+v.name+' · '+h.near+'/'+party.members.length;
   set('huntKey',h?.guard?'เกราะทีม −25% · '+h.near+'/'+party.members.length:headline);
   const tone=h?.guard?'guard':won?'won':'';
   if(el('huntKey').className!==tone)el('huntKey').className=tone;
   hide('huntQuick',!active||!!v.ready&&!going);
   const action=going?'หยุดเดิน':v.visible&&!v.locked&&v.near?'ล็อกเป้าทีม':'เดินไปล็อกเป้า';
   if(active)set('huntQuick',action);
   if(!box.open)return;
   rendered={group:party.id,serial:h?.serial,selected:v.selected?.[0]};
   set('huntHeading',done?(won?'ทีมพิชิตเป้าหมายแล้ว':'สิ้นสุดการล่า'):active?'เป้าหมายร่วม':'ล่าบอส');
   set('huntTeam',placeName(s.world.map)+' · '+(done?'ทีมเมื่อจบศึก ':'ปาร์ตี้ ')+(h?.roster??party.members).length+' คน');
   set('huntName',v.name);
   set('huntHP',v.hp+' / '+v.maxHP+' HP');
   const meter=el('huntBar');
   if(meter.max!==v.maxHP)meter.max=v.maxHP;
   if(meter.value!==v.hp)meter.value=v.hp;
   set('huntRange',done?(won?'ผู้รับ EXP '+h.near+' คน':'ผู้เล่นนอกทีมปิดท้าย'):
     active?v.direction+' · ในระยะ EXP '+h.near+'/'+party.members.length+' คน':
     v.bhp?v.direction:'บอสเกิดใหม่ใน '+v.wait+' วินาที');
   set('huntHint',done?(won?'แสดงเฉพาะผลงานที่ทำกับเป้านี้':'ทีมไม่ได้รับรางวัลจากเป้านี้'):
     active?(v.ready?'ล็อกเป้าแล้ว ปิดหน้าต่างเพื่อโจมตีหรือใช้สกิล':
       'เดินไปล็อกเป้าแล้วกดโจมตีเอง ขยับจอยเพื่อหยุดเดิน'):
       v.leader?'เลือกบอส หรือแตะมอนสเตอร์บนแผนที่แล้วกลับมาตั้งเป็นเป้าทีม':
       'รอหัวหน้าตั้งเป้าทีม คุณยังเลือกเป้าส่วนตัวได้ตามปกติ');
   hide('huntGuard',!!done||!!h&&h.kind!==3);
   set('huntGuard',h?.guard?'เกราะทีมทำงาน · ลดพลังโจมตีของบอส 25%':
     'ให้สมาชิกอย่างน้อย 2 คนโจมตีบอสที่ตั้งเป็นเป้าทีมภายใน 3 วินาที เพื่อเปิดเกราะทีม');
   hide('huntBoss',!v.leader||!!(active&&h.kind===3));
   el('huntBoss').disabled=!v.bhp;
   set('huntBoss',v.bhp?'ตั้งบอสเป็นเป้าทีม':'บอสเกิดใหม่ใน '+v.wait+' วินาที');
   hide('huntPick',!v.leader||!v.selected||v.selected[1]===3||v.locked);
   if(v.selected)set('huntPick','ตั้งเป้าทีม · '+s.world.species[v.selected[1]].name);
   hide('huntMove',!active||!!v.ready);set('huntMove',action);
   hide('huntLock',!v.visible||v.locked||action==='ล็อกเป้าทีม');
   hide('huntClear',!v.leader||!active);
   hide('huntStats',!h);
   if(h){
     scores(h,party,s);
     const item=h.award?[h.award,h.bonusAward].filter(Boolean).map(awardLabel).join('\n'):
       [h.drop,h.bonusDrop].filter(Boolean).map(name=>name+' · เก็บที่พื้น').join('\n');
     const result=h.inRange?'คุณได้รับ '+h.xp+' EXP · '+h.gold+' Gold'+(item?'\n'+item:''):'คุณอยู่นอกระยะตอนเป้าหมายล้ม';
     set('huntReward',done?(won?result:''):
       h.inRange?'คุณอยู่ในระยะแบ่ง EXP':'คุณอยู่นอกระยะแบ่ง EXP');
   }else{lastScore='';el('huntScores').replaceChildren();set('huntReward','')}
   set('huntStatus',s.notice||'');
 }
 function request(type,target){
   const s=state(),p=team();
   if(!box.open||!rendered||p?.id!==rendered.group||s.hunt?.serial!==rendered.serial)return;
   if(type==='mark'&&target!=='boss'&&(!target||target!==s.target))return;
   if(send({type,group:p.id,target,serial:rendered.serial})&&type==='lock')close();
 }
 function approach(){
   const s=state(),p=team(),h=s?.hunt;
   if(!p||!isWildMap(s.world.map)||h?.status!=='active')return;
   if(walking()){stop();update(s);return}
   const view=huntView(s,p);
   if(!view)return;
   if(view.near&&view.visible&&!view.locked){
     if(send({type:'lock',group:p.id,serial:h.serial}))close();
   }else if(walk(h,p))close();
 }
 el('huntKey').onclick=()=>{
   const s=state();
   if(!huntView(s,team())||box.open)return;
   onOpen();box.showModal();update(s);
 };
 el('huntBoss').onclick=()=>request('mark','boss');
 el('huntPick').onclick=()=>request('mark',rendered?.selected);
 el('huntClear').onclick=()=>request('clear');
 el('huntLock').onclick=()=>request('lock');
 quick.onclick=el('huntMove').onclick=approach;
 el('huntClose').onclick=close;
 box.oncancel=close;
 box.onkeydown=box.onkeyup=e=>e.stopPropagation();
 return {off,update};
}
