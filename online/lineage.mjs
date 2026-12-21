import {randomUUID} from 'node:crypto';

export const thaiDay=ms=>Math.floor((ms+7*3600000)/86400000);
const learned=p=>p.info.book?.known.lunar;
const unavailable='คำเชิญหมดอายุหรือสมาชิกไม่พร้อม';
const retry='บันทึกวิชาไม่ได้ · ยังไม่เสียสิทธิ์ ลองอีกครั้ง';

// There is just one original and at most one open invitation. The parties
// consent in this world only. Never restore a pending invitation on reconnect.
export function lineageSession(social,notice,registry,learn){
  let offer=null,nextInvite=0;
  function roll(m,members,random){
    if(!m.boss||m.kind!==3||m.map!=='meadow'||registry().owner||random()>=.05)return;
    return members.length===1?members[0]:members[Math.floor(random()*members.length)];
  }
  const original=p=>registry().owner===p.id&&registry().learned&&learned(p)?.role==='original';
  const used=now=>registry().last!=null&&registry().last>=thaiDay(now);
  function candidates(p,now){
    if(!original(p)||used(now)||p.map!=='town'||p.info.hp<=0)return [];
    return social.supportTeam(p,now,250).filter(q=>q!==p&&p.login!==q.login&&!learned(q));
  }
  function check(now){
    if(!offer)return;
    const {from,to,group,teacher,student,until}=offer;
    if(now>=until||social.partyOf(from)!==group||social.partyOf(to)!==group||
        group.seats.get(from.id)!==teacher||group.seats.get(to.id)!==student||
        !social.supportTeam(from,now,250).includes(from)||!candidates(from,now).includes(to))offer=null;
  }
  function clear(p){
    if(offer&&(p===offer.from||p===offer.to))offer=null;
  }
  function action(p,cmd,now){
    check(now);
    if(cmd.action==='learn'){
      if(registry().owner!==p.id||!p.info.book?.lunarScroll||learned(p))return 'ไม่มีตำราต้นฉบับ';
      try{
        return learn(p,now)?'เรียนจันทราถล่ม · ต้นฉบับแล้ว':'ตรวจสอบตำราอีกครั้ง';
      }catch{return retry}
    }
    if(cmd.action==='offer'){
      if(!original(p))return 'เฉพาะเจ้าของต้นฉบับที่เรียนแล้ว';
      if(used(now))return 'ถ่ายทอดแล้ววันนี้ · ครั้งถัดไปหลังเที่ยงคืนไทย';
      if(offer)return 'มีคำเชิญอยู่แล้ว';
      if(now<nextInvite)return 'กรุณาเว้นระยะส่งคำเชิญ';
      const group=social.partyOf(p);
      const to=candidates(p,now).find(q=>q.id===cmd.peer);
      if(!group||cmd.group!==group.id||!to)return 'อยู่ในเมืองใกล้เพื่อนร่วมทีมที่ยังไม่ได้เรียน';
      offer={id:randomUUID(),from:p,to,group,until:now+30000,
        teacher:group.seats.get(p.id),student:group.seats.get(to.id)};
      nextInvite=now+1000;
      notice(to,now,p.name+' เชิญรับวิชา · เปิดคลังสกิล');
      return 'ส่งคำเชิญให้ '+to.name+' แล้ว';
    }
    if(!offer||cmd.id!==offer.id)return unavailable;
    const {from,to}=offer;
    if(cmd.action==='cancel'&&p===from){
      offer=null;
      notice(to,now,'อาจารย์ยกเลิกคำเชิญแล้ว');
      return 'ยกเลิกคำเชิญแล้ว';
    }
    if(p!==to)return unavailable;
    if(cmd.action==='decline'){
      offer=null;
      notice(from,now,p.name+' ปฏิเสธการถ่ายทอด');
      return 'ปฏิเสธการถ่ายทอดแล้ว';
    }
    if(cmd.action!=='accept')return unavailable;
    try{
      if(!learn(to,now,from)){
        offer=null;
        return unavailable;
      }
    }catch{return retry}
    offer=null;
    notice(from,now,'ถ่ายทอดจันทราถล่มให้ '+to.name+' สำเร็จ');
    return 'สืบทอดจันทราถล่มจาก '+from.name+' แล้ว';
  }
  function view(p,now){
    check(now);
    if(!registry().owner)return {};
    const out={claimed:true};
    if(p.id===registry().owner&&p.info.book?.lunarScroll)out.scroll=true;
    if(original(p)){
      out.role='original';
      if(used(now))out.used=true;
      else if(!offer)out.candidates=candidates(p,now).map(({id,name})=>({id,name}));
    }else if(learned(p)?.role==='heir'){
      out.role='heir';out.master=learned(p).master;
    }
    if(offer&&(offer.to===p||offer.from===p)){
      const incoming=offer.to===p;
      out[incoming?'incoming':'outgoing']={id:offer.id,name:(incoming?offer.from:offer.to).name,
        remainingMs:Math.ceil((offer.until-now)/1000)*1000};
    }
    return out;
  }
  return {roll,action,view,clear,check};
}
