// Use the same server compass for the party warning, ally picker and spell cues.
// Code 0 (very close) is valid. A missing direction must never imply reach.
export function teamReach(code){
 if(!Number.isInteger(code)||code<0||code>16)return 'unknown';
 return code<=8?'near':'far';
}

export function castBlock(s){
 const active=s?.progress?.ailments;
 return active?.stun?'สตัน':active?.silence?'ใบ้':'';
}

const names=new Map([['mend','ฮีล'],['bloom','ฮีลหมู่'],['renew','ฮีลต่อเนื่อง'],['shield','โล่']]);

// Reads one confirmed snapshot. A cooldown tick is measured in seconds by the
// server, including in practice mode. No local timer or cast is scheduled here.
export function supportStatus(s,skill){
 if(!names.has(skill?.key))return '';
 if(s.world.map!=='field'&&s.world.map!=='meadow')return 'อยู่ในเมือง';
 if(!s.partyVitals||s.partyVitals.length<2)return 'ต้องมีปาร์ตี้';
 const lock=castBlock(s);
 const lack=skill.mp-s.progress.mp;
 const reasons=[];
 if(lock)reasons.push(lock);
 if(skill.wait>0)reasons.push(skill.wait.toFixed(1)+' วิ');
 if(lack>0)reasons.push('ขาด '+lack+' MP');
 if(reasons.length)return reasons.join(' · ');

 // Team spells need a nearby living ally, even when only the caster benefits.
 // Mend excludes the caster. A shield or timed heal skips existing recipients.
 let near=false,far=false,unknown=false,ally=false,own=false,wounded=false;
 let outside='';
 for(const [i,v] of s.partyVitals.entries()){
   if(v.map!==s.world.map||v.hp<=0)continue;
   const self=v.id===s.self,hurt=v.hp<v.maxHP;
   const tagged=skill.key==='shield'?v.shield:skill.key==='renew'?v.renew:null;
   if(!self){
     const reach=teamReach(s.compass?.[i]);
     if(reach!=='near'){
       if(reach==='far')far=true;
       else unknown=true;
       // A full-health teammate nearby must not hide an injured one further out.
       if(!tagged&&(hurt||skill.key==='shield')&&(!outside||reach==='far')){
         outside=reach==='far'?'ไกลเกิน':'ไม่ทราบระยะ';
       }
       continue;
     }
     near=true;
   }else if(skill.key==='mend')continue;
   if(tagged)continue;
   if(!hurt&&(skill.key==='mend'||skill.key==='bloom'))continue;
   if(self)own=true;
   else ally=true;
   if(hurt)wounded=true;
 }
 if(outside&&(!(own||ally)||skill.key==='renew'&&!wounded))return outside;
 if(!near)return far?'ไกลเกิน':unknown?'ไม่ทราบระยะ':'ไม่มีเพื่อนใกล้';
 if(!ally&&!own){
   if(skill.key==='shield')return 'มีโล่แล้ว';
   if(skill.key==='renew')return 'ฟื้นอยู่';
   return 'HP เต็ม';
 }
 if(skill.key==='renew'&&!wounded)return 'HP เต็ม';
 return ally?'พร้อม':'พร้อมเฉพาะเรา';
}

// Reuse a row per visible slot. Only update the strings that changed, even
// when the only delta is an ally moving or a cooldown advancing one tenth.
export function supportReadout(box,create){
 const rows=[];
 function clear(){
   if(!box.hidden)box.hidden=true;
   if(rows.length){box.replaceChildren();rows.length=0}
 }
 function sync(s,party){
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
     const status=supportStatus(s,card);
     if(row.info.textContent!==status){
       row.info.textContent=status;
       row.el.setAttribute('data-state',status==='พร้อม'?'ready':status==='พร้อมเฉพาะเรา'?'self':'wait');
     }
     if(row.el.hidden)row.el.hidden=false;
   }
   if(!count)return clear();
   for(let i=count;i<rows.length;i++)if(!rows[i].el.hidden)rows[i].el.hidden=true;
   if(box.hidden!==false)box.hidden=false;
 }
 return {sync,clear};
}
