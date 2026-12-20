import {attributes} from './pets.mjs';
import {derived} from './progress.mjs';
import {fight} from './stable.mjs';

// This is a separate auto-attack ability, never a player spell or scroll.
// The preference and absolute ready time live on the individual pet. A
// temporary guard belongs to the current ride and must not survive a trip.
const abilities=new Map([
  ['หมาป่า',{key:'wolf',name:'เขี้ยวคู่',cooldown:8,description:n=>'กัดเป้าหมายเดียวแรง 2 เท่าของพลังโจมตีสัตว์'+extra(n)}],
  ['จิ้งจอก',{key:'fox',name:'แสงหิ่งห้อย',cooldown:10,description:n=>'เมื่อเจ้าของบาดเจ็บ ฟื้น HP ให้ '+(10+n)+' บวกพลังโจมตีสัตว์'}],
  ['ม้า',{key:'horse',name:'เกราะอาชา',cooldown:14,description:n=>'สร้างเกราะรับดาเมจให้ผู้ขี่ '+(12+n)+' หน่วย นาน 8 วิ เกราะหายเมื่อลงจากม้าหรือย้ายแผนที่'}],
  ['มังกร',{key:'dragon',name:'ลมหายใจเพลิง',cooldown:12,description:n=>'โจมตีเป้าหมายหลัก 150%'+extra(n)+' และศัตรูใกล้เคียงอีกสูงสุด 2 ตัวในรัศมี 120 หน่วย ตัวละ 100%'}]
]);
const extra=n=>n?' บวกอีก '+n+' หน่วย':'';
const seconds=ms=>Math.max(0,Math.ceil(ms/1000));

// Only the lifetime count is saved. Levels require 3, 5, 7, ... successful
// casts, so the first cast count for level L is L² - 1.
function mastery(pet){
  const uses=Number.isSafeInteger(pet.skillUses)&&pet.skillUses>0?pet.skillUses:0;
  let level=Math.floor(Math.sqrt(uses+1));
  if(level*level>uses+1)level--; // Rounding near a large perfect square.
  return {uses,level,xp:uses+1-level*level,goal:2*level+1};
}

export function companionView(p,now){
  const pet=p.active,skill=abilities.get(pet?.name);
  if(!skill)return null;
  const guard=p.mountGuard;
  const remaining=guard?.id===pet.id?seconds(guard.until-now):0;
  const {level,xp,goal}=mastery(pet);
  return {...skill,description:skill.description(level-1),level,xp,goal,petId:pet.id,enabled:pet.autoSkill===true,
    wait:seconds((pet.skillReady??0)-now),guard:remaining?guard.amount:0,guardSeconds:remaining};
}

export function setCompanionAuto(p,cmd,save){
  const pet=p.active;
  if(!pet||pet.id!==cmd.petId||!abilities.has(pet.name)||typeof cmd.enabled!=='boolean')
    return 'ตรวจสอบสัตว์ที่เรียกอยู่';
  if((pet.autoSkill===true)===cmd.enabled)return;
  const active={...pet,autoSkill:cmd.enabled};
  const team=p.team.map(c=>c===pet?active:c);
  try{save({...p,active,team,operation:'petAuto'})}
  catch{return 'บันทึกการตั้งค่าสัตว์ไม่ได้ ลองอีกครั้ง'}
  p.team=team;p.active=active;
  return (cmd.enabled?'เปิด':'ปิด')+'สกิลอัตโนมัติ · '+abilities.get(pet.name).name;
}

// Apply to the same draft as the basic hit. Only the caller can publish the
// damage, healing, protection and visuals, after all rewards are committed.
export function companionAttack(p,m,now,meadow,before){
  const pet=p.active;
  const skill=pet.autoSkill===true&&now>=(pet.skillReady??0)?abilities.get(pet.name):null;
  const power=skill?attributes(pet).attack:0;
  const progress=skill?mastery(pet):null;
  const trained=progress?progress.level-1:0;
  const bonus=skill?.key==='wolf'?power+trained:skill?.key==='dragon'?Math.floor(power/2)+trained:0;
  if(!fight(p,m,now,bonus))return;
  if(!p.active)p.mountGuard=null;
  const result={hits:[[m,before.enemy.hp-m.hp]],kind:'pet',radius:0};
  if(!skill)return result;
  switch(skill.key){
    case 'wolf':
      result.kind='fang';
      break;
    case 'fox':{
      const amount=Math.min(10+power+trained,derived(p.info).maxHP-p.info.hp);
      if(amount<=0)return result;
      p.info.hp+=amount;
      result.heal=amount;
      break;
    }
    case 'horse':
      if(!p.active)return result;
      result.guard=12+trained;
      p.mountGuard={id:pet.id,amount:result.guard,until:now+8000};
      break;
    case 'dragon':
      result.kind='breath';
      if(!m.spec)break;
      result.radius=120;
      before.extra=[];
      for(const other of meadow.nearby(m,result.radius).slice(0,2)){
        before.extra.push([other,other.hp]);
        const amount=Math.min(other.hp,power);
        other.hp-=amount;
        result.hits.push([other,amount]);
      }
      break;
  }
  pet.skillReady=now+skill.cooldown*1000;
  pet.skillUses=Math.min(Number.MAX_SAFE_INTEGER,progress.uses+1);
  if(progress.xp+1===progress.goal)result.levelUp=skill.name+' ขึ้นเป็น Lv. '+(progress.level+1);
  return result;
}
