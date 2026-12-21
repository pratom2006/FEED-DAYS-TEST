import {ailmentPriority,criticalHP,healPercent,isHPHeal,needsHealGuide} from './stats.js?v=4.83.0';

// Use the same server compass for the party warning, ally picker and spell cues.
// Code 0 (very close) is valid. A missing direction must never imply reach.
export function teamReach(code){
 if(!Number.isInteger(code)||code<0||code>16)return 'unknown';
 return code<=8?'near':'far';
}

export function activeControl(seconds){
 return Number.isInteger(seconds)&&seconds>0&&seconds<100;
}

// A missing snapshot must never look like an empty mana bar.
export function mpShortfall(s,skill){
 const mp=s?.progress?.mp,cost=skill?.mp;
 return Number.isSafeInteger(mp)&&mp>=0&&Number.isSafeInteger(cost)&&cost>mp?cost-mp:0;
}

// One priority order for spell input, the action buttons and support readout.
export function castBlockKey(s){
 if(s?.world?.map==='town'||s?.progress?.hp<=0)return '';
 const active=s?.progress?.ailments;
 return activeControl(active?.stun)?'stun':activeControl(active?.silence)?'silence':'';
}
export function castBlock(s){
 const key=castBlockKey(s);
 return key==='stun'?'สตัน':key==='silence'?'ใบ้':'';
}

const names=new Map([['mend','ฮีล'],['bloom','ฮีลหมู่'],['cleanse','ชำระล้าง'],['renew','ฮีลต่อเนื่อง'],['shield','โล่']]);

// The server cleanses all active effects in one cast. Each person counts
// once, including a caster who can act while poisoned, rooted or slowed.
function needsCleanse(ailments){
 if(!ailments)return false;
 for(const key of ailmentPriority)if(activeControl(ailments[key]))return true;
 return false;
}

// The readout and held skill use one confirmed snapshot. Collect candidates
// in vitals order, but only return them after the whole cast qualifies.
function supportReason(s,skill,ids,covered){
 if(s.world.map!=='field'&&s.world.map!=='meadow')return 'อยู่ในเมือง';
 if(!s.partyVitals||s.partyVitals.length<2)return 'ต้องมีปาร์ตี้';
 const lock=castBlock(s);
 const lack=mpShortfall(s,skill);
 if(lock||skill.wait>0||lack){
   const reasons=[];
   if(lock)reasons.push(lock);
   if(skill.wait>0)reasons.push(skill.wait.toFixed(1)+' วิ');
   if(lack>0)reasons.push('ขาด '+lack+' MP');
   return reasons.join(' · ');
 }

 // Team spells need a nearby living ally, even when only the caster benefits.
 // Renew and spring tag full bars too, if at least one new target needs a pulse.
 const {key}=skill;
 const cleanse=key==='cleanse',mana=key==='spring'||key==='flow',periodic=key==='renew'||key==='spring';
 const buff=periodic||key==='shield'||key==='rally'||key==='ward';
 let near=false,far=false,unknown=false,deficit=false;
 let outside='';
 for(const [i,v] of s.partyVitals.entries()){
   if(v.map!==s.world.map||!(v.hp>0))continue;
   const self=v.id===s.self,missing=mana?v.mp<v.maxMP:v.hp<v.maxHP;
   if(self&&(key==='mend'||mana))continue;
   const available=cleanse?needsCleanse(v.ailments):buff?!v[key]:missing;
   if(!self){
     const reach=teamReach(s.compass?.[i]);
     if(reach!=='near'){
       if(reach==='far')far=true;
       else unknown=true;
       // A full bar nearby must not hide an eligible teammate further out.
       if(available&&(!periodic||missing)&&(!outside||reach==='far')){
         outside=reach==='far'?'ไกลเกิน':'ไม่ทราบระยะ';
       }
       continue;
     }
     near=true;
   }
   if(!available){
     // Only the held effect matters. An existing buff may come from a
     // different caster, so use its own value and server countdown.
     const effect=covered&&v[key];
     if(Number.isSafeInteger(effect?.[0])&&effect[0]>0&&Number.isSafeInteger(effect[1])&&effect[1]>0){
       covered.push(key==='shield'?{id:v.id,remaining:effect[0]}:
         {id:v.id,amount:effect[0],seconds:effect[1],active:true});
     }
     continue;
   }
   ids.push(v.id);
   if(missing)deficit=true;
 }
 if(outside&&(!ids.length||periodic&&!deficit))return outside;
 if(!near)return far?'ไกลเกิน':unknown?'ไม่ทราบระยะ':'ไม่มีเพื่อนใกล้';
 if(!ids.length){
   if(cleanse)return 'ไม่มีสถานะ';
   if(key==='shield')return 'มีโล่แล้ว';
   if(periodic)return 'ฟื้นอยู่';
   if(buff)return 'มีบัฟแล้ว';
   return mana?'MP เต็ม':'HP เต็ม';
 }
 if(periodic&&!deficit)return mana?'MP เต็ม':'HP เต็ม';
 return '';
}

export function supportStatus(s,skill){
 if(!names.has(skill?.key))return '';
 const ids=[],reason=supportReason(s,skill,ids);
 if(reason)return reason;
 const own=ids.includes(s.self);
 if(own&&ids.length===1)return 'พร้อมเฉพาะเรา';
 if(skill.key==='cleanse')return 'พร้อม '+ids.length+' คน'+(own?' (รวมเรา)':'');
 return 'พร้อม';
}

const groupSkills=new Set(['bloom','rally','ward','renew','spring','shield','cleanse']);
// Use the caster's server-calculated amount, including skill level and INT.
// Assume all pulses land without other changes to HP or MP.
// A full bar can still get the tag, but never a +0 label.
function estimateRecovery(vitals,ids,card,mana,self){
 const {key,amount,duration,interval}=card;
 if(!Number.isSafeInteger(amount)||amount<=0)return;
 const ticks=key==='renew'||key==='spring'?Math.floor(duration/interval):1;
 const total=amount*ticks;
 if(!Number.isSafeInteger(total)||total<=0)return;
 const resource=mana?'mp':'hp',limit=mana?'maxMP':'maxHP',gains=[];
 for(const v of vitals){
   if(!ids.includes(v.id)||!Number.isSafeInteger(v[resource])||v[resource]<0||
      !Number.isSafeInteger(v[limit]))continue;
   const gain=Math.min(total,v[limit]-v[resource]);
   if(gain<=0)continue;
   // Bloom's striped segment needs both endpoints, even when two snapshots
   // award the same amount. Keep the numbers local to this hold.
   if(key==='bloom'){
     const after=v.hp+gain,entry={id:v.id,hp:gain,current:v.hp,maxHP:v.maxHP};
     if(v.id!==self&&criticalHP({hp:after,maxHP:v.maxHP}))entry.warning=healPercent(after,v.maxHP)+'%';
     gains.push(entry);
   }else gains.push({id:v.id,[resource]:gain});
 }
 return gains.length?gains:undefined;
}
function outsideSupport(s,card){
 const cleanse=card.key==='cleanse';
 const gaps=cleanse?s.cleanseGaps:s.healGaps;
 if(!Array.isArray(gaps)||gaps.length!==s.partyVitals.length+1||
    !Number.isInteger(gaps[0])||gaps[0]<0||gaps[0]>7||s.skills?.bar?.[gaps[0]]!==card.key)return;
 const outside=[];
 for(const [i,v] of s.partyVitals.entries()){
   const gap=gaps[i+1],code=s.compass?.[i];
   if(!Number.isSafeInteger(gap)||gap<=0||teamReach(code)!=='far'||v.id===s.self||
      v.map!==s.world.map||!(v.hp>0))continue;
   if(cleanse){
     if(needsCleanse(v.ailments))outside.push({id:v.id,code,gap});
   }else if(needsHealGuide(v,card.key)){
     outside.push({id:v.id,code,gap,ratio:100*v.hp/v.maxHP});
   }
 }
 if(!outside.length)return;
 if(cleanse)return outside;
 // Allocate scarce label space by actual HP fraction, without reordering
 // the roster. A living ally below half a percent must still read 1%.
 return outside.sort((a,b)=>a.ratio-b.ratio).map(({id,code,gap,ratio})=>
   ({id,code,gap,percent:Math.max(1,Math.round(ratio))}));
}
export function supportTargets(s,party,card,confirmed=true){
 const ids=[];
 const single=card?.target==='ally'&&(card.key==='mend'||card.key==='flow');
 if(!single&&(card?.target!=='party'||!groupSkills.has(card.key)))return {ids,reason:'ไม่ใช่สกิลหมู่'};
 if(!s?.world||!(s.progress?.hp>0)||!(s.progress.mp>=0)||
    s.skills?.practice&&s.world.map!=='field')return {ids,reason:'ใช้ไม่ได้'};
 if(!party?.id||!Array.isArray(party.members)||party.members.length<2)return {ids,reason:'ต้องมีปาร์ตี้'};
 // Party details are cached between social updates. Join by ID, never by
 // roster index. Direction codes, in contrast, always follow partyVitals.
 const members=new Set(party.members.map(m=>m.id));
 if(!members.has(s.self)||members.size!==party.members.length||
    s.partyVitals?.length!==members.size||s.partyVitals.some(v=>!members.delete(v?.id))){
   return {ids,reason:'รอข้อมูลทีม'};
 }
 const shield=card.key==='shield';
 const covered=shield||card.key==='rally'||card.key==='ward'?[]:null;
 const reason=supportReason(s,card,ids,covered);
 if(covered){
   // Reserve label space for new recipients first. Keep existing effects
   // visible even when everyone nearby is already covered.
   const recipients=reason?[]:ids;
   const gains=[],{amount,duration}=card;
   if(Number.isSafeInteger(amount)&&amount>0){
     if(shield)for(const id of recipients)gains.push({id,shield:amount});
     else if(Number.isSafeInteger(duration)&&duration>0){
       const seconds=Math.ceil(duration/1000);
       for(const id of recipients)gains.push({id,amount,seconds,active:false});
     }
   }
   if(!reason||covered.some(v=>v.id!==s.self))gains.push(...covered);
   const result={ids:recipients,reason};
   if(gains.length)result[shield?'shields':'buffs']=gains;
   return result;
 }
 const outside=confirmed&&(!reason||reason==='ไกลเกิน')&&
   (card.key==='cleanse'||isHPHeal(card.key))&&outsideSupport(s,card);
 const result={ids:reason||single?[]:ids,reason};
 if(outside)result.outside=outside;
 if(reason)return result;
 if(card.key==='cleanse'){
   // The compass, recipients and visible conditions must all come from
   // the same snapshot. Do not infer an effect from an old animation.
   result.cleanses=[];
   for(const v of s.partyVitals){
     if(!ids.includes(v.id))continue;
     const statuses=ailmentPriority.filter(key=>activeControl(v.ailments[key]));
     result.cleanses.push({id:v.id,statuses});
   }
   return result;
 }
 const mana=card.key==='flow'||card.key==='spring';
 // Single-target labels show alternatives until the picker selects one.
 result[mana?'mana':'heals']=estimateRecovery(s.partyVitals,ids,card,mana,s.self);
 // Count the same eligible friends as the warning badges, even if there
 // is no space for their overhead labels. Never count the caster.
 if(card.key==='bloom'&&result.heals){
   const count=result.heals.reduce((n,h)=>n+Number(!!h.warning),0);
   if(count)result.bloomSummary='ยังวิกฤต '+count+' คน';
 }
 return result;
}

// Reuse a row per visible slot. Only update the strings that changed, even
// when the only delta is an ally moving or a cooldown advancing one tenth.
export function supportReadout(box,create){
 const rows=[];
 let summary;
 function clear(){
   summary=undefined;
   if(!box.hidden)box.hidden=true;
   if(rows.length){box.replaceChildren();rows.length=0}
 }
 function updateStatus(row){
   const warning=summary&&row.key==='bloom'&&row.status==='พร้อม';
   const follow=row.follow&&row.status==='พร้อม';
   const text=warning?summary:follow?row.follow.name+row.follow.percent:row.status;
   if(row.text===text)return;
   row.text=text;
   // Let only the name shrink on small screens. The percent stays visible
   // and the full name remains available as text in the manual picker.
   if(follow){
     if(!row.name){
       row.name=create('i');row.percent=create('strong');
       row.info.textContent='แนะนำ ';
       row.info.appendChild(row.name);row.info.appendChild(row.percent);
     }
     row.name.textContent=row.follow.name;
     row.percent.textContent=row.follow.percent;
   }else{
     if(row.name){row.info.replaceChildren();row.name=row.percent=null}
     row.info.textContent=text;
   }
   row.el.setAttribute('data-state',warning?'warning':follow?'followup':
     text==='พร้อมเฉพาะเรา'?'self':text.startsWith('พร้อม')?'ready':'wait');
 }
 function previewBloom(value){
   if(value===summary)return;
   summary=value;
   for(const row of rows)if(row.key==='bloom')updateStatus(row);
 }
 function sync(s,party,nextMend){
   if(!party||party.members.length<2||!s.skills.bar||!(s.partyVitals?.length>1)||
      s.progress.hp<=0||!['field','meadow'].includes(s.world.map))return clear();
   let count=0;
   for(const [i,key] of s.skills.bar.entries()){
     if(!names.has(key))continue;
     const card=s.skills.known.find(k=>k.key===key);
     if(!card)continue;
     let row=rows[count];
     if(!row){
       const el=create('div'),label=create('b'),info=create('span');
       el.appendChild(label);el.appendChild(info);box.appendChild(el);
       rows[count]=row={el,label,info};
     }
     count++;
     const title=(i+1)+' '+names.get(key);
     if(row.label.textContent!==title){
       row.label.textContent=title;
       row.el.title=card.name;
     }
     row.key=key;
     row.status=supportStatus(s,card);
     row.follow=key==='mend'&&nextMend?
       {name:nextMend.name,percent:' · '+healPercent(nextMend.hp,nextMend.maxHP)+'%'}:null;
     updateStatus(row);
     if(row.el.hidden)row.el.hidden=false;
   }
   if(!count)return clear();
   for(let i=count;i<rows.length;i++)if(!rows[i].el.hidden)rows[i].el.hidden=true;
   if(box.hidden!==false)box.hidden=false;
 }
 return {sync,clear,previewBloom};
}
