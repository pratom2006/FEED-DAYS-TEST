import {advance,teamCard,teamKeys} from './skills.mjs';
import {derived} from './public/stats.js';

// Party spells never consult or change the current monster target. Resolve all
// targets, amounts and timers from the same server tick, then commit once.
export function partySupport(social,notice,effect,save,db,recordAssist){
  return function support(p,cmd,now){
    const g=social.partyOf(p),reject=msg=>notice(p,now,msg);
    if(!g||cmd.group!==g.id)return reject('ตรวจสอบปาร์ตี้อีกครั้ง');
    if(cmd.type==='practice'){
      if(p.map!=='field'||g.ids.length<2||typeof cmd.enabled!=='boolean')
        return reject('ทดลองกับเพื่อนในปาร์ตี้ที่ลานฝึก');
      p.practice=cmd.enabled;
      notice(p,now,p.practice?'ชุดทดลอง · สกิลทีมช่อง 1–5':'คืนชุดสกิลเดิมแล้ว');
      return;
    }
    const {slot,key}=cmd;
    const practice=!!p.practice;
    const bar=practice?teamKeys:p.info.book?.bar;
    if(practice!==(cmd.practice??false)||!Number.isInteger(slot)||slot<0||slot>=8||!bar||
       bar[slot]!==key||!teamKeys.includes(key))return reject('ตรวจสอบชุดและช่องสกิล');
    if(!['field','meadow'].includes(p.map)||p.info.hp<=0||practice&&p.map!=='field')
      return reject('ใช้สกิลทีมที่ลานฝึกหรือทุ่งแสงจันทร์');
    const s=teamCard(p,key,now);
    if(!s)return reject('ยังไม่ได้เรียนสกิลนี้');
    if(s.wait)return reject('สกิลกำลังฟื้น');
    if(p.info.mp<s.mp)return reject('MP ไม่พอ · กลับเมืองเพื่อพัก');
    const nearby=social.supportTeam(p,now,s.range);
    if(nearby.length<2||!nearby.includes(p))return reject('เข้าใกล้เพื่อนในทีมอีกนิด · ระยะ '+s.range);
    const single=s.target==='ally';
    const targets=single?nearby.filter(q=>q!==p&&q.id===cmd.ally):nearby;
    if(!targets.length)return reject('เลือกเพื่อนในทีมที่อยู่ในระยะ');
    const mana=key==='flow',resource=mana?'mp':'hp';
    const applied=[];
    for(const q of targets){
      if(s.duration){
        if(q.buffs?.[key]?.until>now)continue;
        applied.push({q,amount:s.amount,kind:key});
      }else{
        const stats=derived(q.info),cap=mana?stats.maxMP:stats.maxHP;
        const amount=Math.min(s.amount,cap-q.info[resource]);
        if(amount>0)applied.push({q,amount,kind:mana?'mana':'heal'});
      }
    }
    if(!applied.length)return reject(s.duration?'บัฟนี้ยังทำงานอยู่':mana?'MP เพื่อนเต็มแล้ว':'HP เต็มแล้ว');

    const info={...p.info,mp:p.info.mp-s.mp};
    const changes=new Map([[p,info]]);
    const ready=now+s.cooldown;
    if(!practice){
      info.book=structuredClone(info.book);
      const record=info.book.known[key];
      record.ready=ready;
      advance(record,1);
    }
    if(!s.duration)for(const {q,amount} of applied){
      const draft=changes.get(q)??{...q.info};
      draft[resource]+=amount;
      changes.set(q,draft);
    }
    const drafts=Array.from(changes,([player,info])=>({...player,info,operation:'support'}));
    try{
      if(drafts.length>1&&db?.saveGroup)db.saveGroup(...drafts);
      else for(const draft of drafts)save(draft);
    }catch{
      return reject('บันทึกสกิลทีมไม่ได้ · ลองใหม่อีกครั้ง');
    }
    // The temporary kit never writes a learned skill, binding or mastery.
    if(practice)(p.practiceReady??={})[key]=ready;
    for(const [q,value] of changes)q.info=value;
    if(p.map==='meadow')recordAssist?.(p,applied,now);
    for(const {q,kind,amount} of applied){
      if(s.duration)(q.buffs??={})[key]={amount,until:now+s.duration};
      if(q!==p){
        notice(q,now,p.name+' ใช้ '+s.name+' · +'+amount+(mana?' MP':s.duration?' · 15 วิ':' HP'));
        effect(q,q,now,amount,kind);
      }
      effect(p,q,now,amount,kind);
    }
    const who=single?applied[0].q.name+' +'+applied[0].amount+(mana?' MP':' HP'):applied.length+' คน';
    const level=practice?0:info.book.known[key].level;
    notice(p,now,s.name+' · '+who+(level>s.level?' · สกิล Lv.'+level:''));
  };
}
