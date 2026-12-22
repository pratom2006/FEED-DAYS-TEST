import {randomUUID} from 'node:crypto';
import {gearStats} from './gear.mjs';
import {firstUnit,putItem,takeItem} from './commerce.mjs';

const idle=15000, limit=8;
const blank=()=>({items:[],gold:0,ready:false});
export function trading(players,notice,savePair,selling=()=>false){
  const sessions=new Map();
  function close(p,now,message='ยกเลิกการแลกเปลี่ยนแล้ว'){
    const t=sessions.get(p);
    if(!t)return;
    for(const member of t.members){
      sessions.delete(member);
      notice(member,now,message);
    }
  }
  function check(p,now){
    const t=sessions.get(p);
    if(!t)return;
    if(now>=t.until||t.members.some(q=>q.map!=='town'||now-q.lastSeen>idle)){
      close(p,now,'หมดเวลาหรือขาดการเชื่อมต่อ ยกเลิกการแลกเปลี่ยนแล้ว');
      return;
    }
    return t;
  }
  function view(p,now){
    const t=check(p,now);
    if(!t)return null;
    const i=t.members.indexOf(p),peer=t.members[1-i];
    return {id:t.id,revision:t.revision,peer:peer.id,name:peer.name,
      phase:t.open?'open':i?'incoming':'waiting',limit,
      mine:structuredClone(t.offers[i]),theirs:structuredClone(t.offers[1-i])};
  }
  function settle(t,now){
    const drafts=t.members.map((p,i)=>{
      const give=t.offers[i],take=t.offers[1-i];
      const gold=p.info.gold-give.gold+take.gold;
      if(p.info.gold<give.gold||!Number.isSafeInteger(gold))return null;
      const slots=p.bag.slots.slice();
      for(const {from,item} of give.items){
        if(slots[from]?.id!==item.id)return null;
        takeItem(slots,from);
      }
      for(const {from,item} of take.items){
        const original=t.members[1-i].bag.slots[from];
        if(original?.id!==item.id||putItem(slots,firstUnit(original))<0)return null;
      }
      return {...p,operation:'trade',info:{...p.info,gold},bag:{...p.bag,slots}};
    });
    const first=t.members[0];
    if(drafts.some(x=>!x))return close(first,now,'กระเป๋าเต็มหรือข้อเสนอเปลี่ยน ยกเลิกแล้ว');
    try{savePair(...drafts)}catch{
      return close(first,now,'บันทึกไม่ได้ ยกเลิกการแลกเปลี่ยนแล้ว');
    }
    t.members.forEach((p,i)=>{
      p.info=drafts[i].info;p.bag=drafts[i].bag;p.bagVersion++;
    });
    close(first,now,'แลกเปลี่ยนสำเร็จ');
  }
  function action(p,cmd,now){
    if(p.map!=='town')return;
    const t=check(p,now);
    if(cmd.type==='invite'&&!t){
      const peer=[...players.values()].find(q=>q.id===cmd.peer);
      if(selling(p)||selling(peer))return notice(p,now,'ปิดร้านก่อนแลกเปลี่ยนโดยตรง');
      if(!peer||peer===p||peer.map!=='town'||now-peer.lastSeen>idle||check(peer,now))
        return notice(p,now,'ผู้เล่นไม่พร้อมแลกเปลี่ยน');
      const next={id:randomUUID(),members:[p,peer],offers:[blank(),blank()],
        revision:0,open:false,until:now+30000};
      sessions.set(p,next);sessions.set(peer,next);
      notice(peer,now,p.name+' ขอแลกเปลี่ยน');
      return;
    }
    if(!t||cmd.id!==t.id)return;
    if(cmd.type==='cancel')return close(p,now);
    if(cmd.revision!==t.revision)return notice(p,now,'ข้อเสนอเปลี่ยนแล้ว กรุณาตรวจอีกครั้ง');
    const i=t.members.indexOf(p),offer=t.offers[i];
    if(!t.open){
      if(i===1&&cmd.type==='accept'){
        t.open=true;t.revision++;t.until=now+120000;
      }
      return;
    }
    if(cmd.type==='confirm'){
      if(!t.offers.some(o=>o.gold||o.items.length))return;
      offer.ready=true;
      if(t.offers.every(o=>o.ready))settle(t,now);
      return;
    }
    if(cmd.type==='gold'){
      if(!Number.isSafeInteger(cmd.gold)||cmd.gold<0||cmd.gold>p.info.gold)
        return notice(p,now,'จำนวน Gold ไม่ถูกต้อง');
      offer.gold=cmd.gold;
    }else if(cmd.type==='toggle'){
      const {from,itemId}=cmd;
      if(cmd.version!==p.bagVersion||!Number.isInteger(from)||from<0)return;
      const item=p.bag.slots[from];
      if(!item||item.id!==itemId)return;
      if(item.egg||item.skill||item.petSlot)return notice(p,now,'ยังแลกของประเภทนี้ไม่ได้');
      const at=offer.items.findIndex(x=>x.item.id===item.id);
      if(at>=0)offer.items.splice(at,1);
      else if(offer.items.length>=limit)return notice(p,now,'เสนอได้สูงสุด '+limit+' ชิ้น');
      else offer.items.push({from,item:item.slot?{...item,total:gearStats(item)}:firstUnit(item)});
    }else return;
    t.revision++;
    for(const side of t.offers)side.ready=false;
  }
  return {check,close,action,view};
}
