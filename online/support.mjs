import {wildMap} from './meadow.mjs';
import {advance,practiceBar,teamCard,teamKeys} from './skills.mjs';
import {activeAilments,ailmentLabels,inflict} from './ailments.mjs';
import {derived,supportRange} from './public/stats.js';

// Party spells never consult or change the current monster target. Resolve all
// targets, amounts and timers from the same server tick, then commit once.
export function partySupport(social,notice,effect,save,db,recordAssist){
  // A schedule belongs to this world only. Never store live player references
  // in a character save or run independent timers outside the world clock.
  const routines=new Set();
  function commit(changes){
    const drafts=Array.from(changes,([player,info])=>({...player,info,operation:'support'}));
    try{
      if(drafts.length>1&&db?.saveGroup)db.saveGroup(...drafts);
      else for(const draft of drafts)save(draft);
    }catch{return false}
    for(const [player,value] of changes)player.info=value;
    return true;
  }
  function remaining(q,mana){
    const stats=derived(q.info);
    return mana?stats.maxMP-q.info.mp:stats.maxHP-q.info.hp;
  }
  function publish(p,applied,now,key){
    if(wildMap(p.map))recordAssist?.(p,applied,now);
    for(const {q,kind,amount} of applied){
      if(q!==p)effect(q,q,now,amount,kind,key);
      effect(p,q,now,amount,kind,key);
    }
  }
  function begin(p,s,targets,now){
    const tag={amount:s.amount,until:now+s.duration};
    const origin=p.buffs??={};
    for(const q of targets){
      (q.buffs??={})[s.key]=tag;
      if(q!==p)notice(q,now,p.name+' ใช้ '+s.name+' · '+s.duration/1000+' วิ');
    }
    routines.add({p,s,targets:new Set(targets),origin,tag,next:now+s.interval});
  }
  function detach(r,q){
    if(q.buffs?.[r.s.key]===r.tag)delete q.buffs[r.s.key];
    r.targets.delete(q);
  }
  function stop(r){
    for(const q of r.targets)detach(r,q);
    routines.delete(r);
  }
  function tick(now){
    for(const r of routines){
      const {p,s,targets,origin,tag}=r;
      // Travel, death and leaving replace the buff object. Rejoining or
      // walking back cannot revive an interrupted spell.
      if(p.buffs!==origin){stop(r);continue}
      const nearby=social.supportTeam(p,now,s.range);
      if(nearby.length<2||!nearby.includes(p)){stop(r);continue}
      for(const q of targets){
        if(q.buffs?.[s.key]!==tag||!nearby.includes(q))detach(r,q);
      }
      if(!targets.size){stop(r);continue}
      if(now<r.next)continue;
      // If a tick arrives late, combine only due installments. Each deadline
      // can be spent once, even when multiple ticks have the same timestamp.
      const due=1+Math.floor((Math.min(now,tag.until)-r.next)/s.interval);
      const mana=s.key==='spring',resource=mana?'mp':'hp';
      const changes=new Map(),applied=[];
      for(const q of targets){
        const amount=Math.min(due*s.amount,remaining(q,mana));
        if(amount<=0)continue;
        changes.set(q,{...q.info,[resource]:q.info[resource]+amount});
        applied.push({q,amount,kind:mana?'mana':'heal'});
      }
      if(changes.size){
        if(!commit(changes)){
          stop(r);
          notice(p,now,'บันทึกการฟื้นพลังไม่ได้ · หยุด '+s.name);
          continue;
        }
        publish(p,applied,now,s.key);
      }
      r.next+=due*s.interval;
      if(r.next>tag.until)stop(r);
    }
  }
  function cast(p,cmd,now,reportCast){
    const g=social.partyOf(p),reject=msg=>{notice(p,now,msg);reportCast?.(msg)};
    if(!g||cmd.group!==g.id)return reject('ตรวจสอบปาร์ตี้อีกครั้ง');
    if(cmd.type==='practice'){
      if(p.map!=='field'||g.ids.length<2||typeof cmd.enabled!=='boolean'||
         (cmd.cleanse!==undefined&&typeof cmd.cleanse!=='boolean'))
        return reject('ทดลองกับเพื่อนในปาร์ตี้ที่ลานฝึก');
      if(p.practice&&!cmd.enabled)p.ailments=null;
      p.practice=cmd.enabled;
      p.practiceCleanse=p.practice&&cmd.cleanse===true;
      notice(p,now,p.practiceCleanse?'ชุดทดลอง · ช่อง 5 ชำระล้าง':
        p.practice?'ชุดทดลอง · สกิลทีมช่อง 1–8':'คืนชุดสกิลเดิมแล้ว');
      return;
    }
    if(cmd.type==='drill'){
      if(p.map!=='field'||!p.practice||g.ids.length<2)
        return reject('เปิดชุดทดลองกับเพื่อนที่ลานฝึกก่อน');
      const nearby=social.supportTeam(p,now,supportRange);
      if(nearby.length<2||!nearby.includes(p))return reject('เข้าใกล้เพื่อนในทีมอีกนิด · ระยะ '+supportRange);
      // A drill is voluntary. Never use a client-supplied target, power or duration.
      if(!inflict(p,cmd.status,now))return reject('สถานะนี้ยังทำงานอยู่หรือใช้ฝึกไม่ได้');
      notice(p,now,'ทดลองรับสถานะ · '+ailmentLabels[cmd.status]);
      return;
    }
    const {slot,key}=cmd;
    const practice=!!p.practice;
    const bar=practice?practiceBar(p):p.info.book?.bar;
    if(cmd.type!=='cast'||practice!==(cmd.practice??false)||!Number.isInteger(slot)||slot<0||slot>=8||!bar||
       bar[slot]!==key||!teamKeys.includes(key))return reject('ตรวจสอบชุดและช่องสกิล');
    if((p.map!=='field'&&!wildMap(p.map))||p.info.hp<=0||practice&&p.map!=='field')
      return reject('ใช้สกิลทีมที่ลานฝึก ทุ่งแสงจันทร์ หรืออ่าวแก้วคราม');
    const s=teamCard(p,key,now);
    if(!s)return reject('ยังไม่ได้เรียนสกิลนี้');
    if(s.wait)return reject('สกิลกำลังฟื้น');
    if(p.info.mp<s.mp)return reject('MP ไม่พอ · กลับเมืองเพื่อพัก');
    const nearby=social.supportTeam(p,now,s.range);
    if(nearby.length<2||!nearby.includes(p))return reject('เข้าใกล้เพื่อนในทีมอีกนิด · ระยะ '+s.range);
    const single=s.target==='ally';
    const targets=single?nearby.filter(q=>q!==p&&q.id===cmd.ally):nearby;
    if(!targets.length)return reject('เลือกเพื่อนในทีมที่อยู่ในระยะ');
    const mana=key==='flow'||key==='spring',resource=mana?'mp':'hp';
    const cleanse=key==='cleanse';
    const applied=[];
    for(const q of targets){
      if(s.interval&&mana&&q===p)continue;
      if(cleanse){
        const statuses=Object.keys(activeAilments(q,now)??{});
        if(statuses.length)applied.push({q,amount:statuses.length,kind:key,statuses});
      }else if(s.duration){
        // The final installment may still be pending between the deadline
        // and the next world tick. Only detach() releases a periodic tag.
        const active=q.buffs?.[key];
        if(s.interval?active:active?.until>now)continue;
        applied.push({q,amount:s.amount,kind:key});
      }else{
        const amount=Math.min(s.amount,remaining(q,mana));
        if(amount>0)applied.push({q,amount,kind:mana?'mana':'heal'});
      }
    }
    if(!applied.length)return reject(cleanse?'ไม่มีสถานะผิดปกติให้ชำระล้าง':
      s.duration?'บัฟนี้ยังทำงานอยู่':mana?'MP เพื่อนเต็มแล้ว':'HP เต็มแล้ว');

    if(s.interval&&!applied.some(({q})=>remaining(q,mana)>0))
      return reject(mana?'MP เพื่อนเต็มแล้ว':'HP เต็มแล้ว');
    const info={...p.info,mp:p.info.mp-s.mp};
    const changes=new Map([[p,info]]);
    const ready=now+s.cooldown;
    if(!practice){
      info.book=structuredClone(info.book);
      const record=info.book.known[key];
      record.ready=ready;
      // Field ailments are self-inflicted drills, even when the healer uses a learned spell.
      if(!cleanse||wildMap(p.map))advance(record,1);
    }
    if(!s.duration&&!cleanse)for(const {q,amount} of applied){
      const draft=changes.get(q)??{...q.info};
      draft[resource]+=amount;
      changes.set(q,draft);
    }
    if(!commit(changes))return reject('บันทึกสกิลทีมไม่ได้ · ลองใหม่อีกครั้ง');
    if(practice)(p.practiceReady??={})[key]=ready;
    if(s.interval){
      begin(p,s,applied.map(a=>a.q),now);
    }else{
      for(const {q,amount,statuses} of applied){
        if(cleanse){
          // Expired poison can still owe its final pulse on the next world tick.
          for(const status of statuses)delete q.ailments[status];
          if(!Object.keys(q.ailments).length)q.ailments=null;
          if(q!==p)notice(q,now,p.name+' ชำระล้างให้คุณ '+amount+' สถานะ');
          continue;
        }
        if(s.duration){
          const buff={amount,until:now+s.duration};
          // Keep only the casting membership, never the player or a shared pool.
          if(key==='shield')buff.source=g.seats.get(p.id);
          (q.buffs??={})[key]=buff;
        }
        if(q!==p)notice(q,now,p.name+' ใช้ '+s.name+' · +'+amount+(mana?' MP':s.duration?' · '+s.duration/1000+' วิ':' HP'));
      }
      publish(p,applied,now,s.key);
    }
    const who=single?applied[0].q.name+' +'+applied[0].amount+(mana?' MP':' HP'):applied.length+' คน';
    // Use the committed recipients and the same per-person counts as the
    // effects. A status can expire or move out of range after the HUD update.
    const cleared=cleanse?' · '+applied.reduce((sum,hit)=>sum+hit.amount,0)+' สถานะ':'';
    const level=practice?0:info.book.known[key].level;
    notice(p,now,s.name+' · '+who+cleared+(level>s.level?' · สกิล Lv.'+level:''));
    reportCast?.();
  }
  return {cast,tick};
}
