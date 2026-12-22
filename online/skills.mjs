import {wildMap} from './meadow.mjs';
import {combat} from './gear.mjs';
import {supportRange} from './public/stats.js';

// Training values. Each entry owns its own weapon, reach, mana and cooldown rules.
const catalog={
  spark:['ประกายไฟ','เวท',6,3000,180,16],
  rush:['หมัดสายลม','กายภาพ',4,1800,90,12],
  leaf:['ใบไม้ฟื้นใจ','รักษา',8,6000,0,24],
  wave:['คลื่นดาบ','กายภาพ',7,3200,145,22,'sword'],
  star:['ดาวตก','เวท',12,6500,235,34,'staff'],
  frost:['เกล็ดน้ำแข็ง','เวท',5,2400,155,13],
  quake:['ทุบพื้น','กายภาพ',9,4200,80,27],
  dew:['หยดน้ำค้าง','รักษา',4,2900,0,10],
  ray:['ลำแสง','เวท',10,5100,205,25],
  mend:['แสงเยียวยา','สนับสนุน',6,4000,supportRange,26],
  bloom:['สวนฟื้นใจ','สนับสนุน',10,8000,supportRange,18],
  rally:['ใจนักสู้','สนับสนุน',8,20000,supportRange,5],
  ward:['ม่านพิทักษ์','สนับสนุน',8,20000,supportRange,4],
  flow:['ส่งพลังเวท','สนับสนุน',10,8000,supportRange,10],
  renew:['สายลมเยียวยา','สนับสนุน',12,20000,supportRange,5],
  spring:['ธารพลังเวท','สนับสนุน',12,20000,supportRange,2],
  shield:['โล่แสงดาว','สนับสนุน',10,20000,supportRange,18],
  cleanse:['ชำระล้าง','สนับสนุน',8,12000,supportRange,0]
};
// Only ordinary scrolls belong in catalog. The unique spell can enter a book
// solely through the server's award or inheritance transaction.
const lunar=['จันทราถล่ม','เวท',14,8000,230,40];
const standardKit=Object.freeze(['mend','bloom','rally','ward','flow','renew','spring','shield']);
const cleanseKit=Object.freeze(standardKit.map(key=>key==='flow'?'cleanse':key));
export const teamKeys=Object.freeze([...standardKit,'cleanse']);
export function practiceBar(p){
  return p.practiceCleanse?cleanseKit:standardKit;
}
const durations={rally:15000,ward:15000,renew:10000,spring:10000,shield:12000};
export function scroll(random,withTeam=true){
  const keys=Object.keys(catalog).filter(key=>withTeam||!teamKeys.includes(key));
  const skill=keys[Math.floor(random()*keys.length)];
  return ordinaryScroll(skill);
}
export function ordinaryScroll(skill){
  if(!Object.hasOwn(catalog,skill))return;
  const [name,category]=catalog[skill];
  return {name:'ตำรา'+name,category,skill,tier:1,icon:'📜'};
}
const valid=i=>Number.isInteger(i)&&i>=0&&i<8;
const goal=l=>10+5*(l-1);
export function advance(record,amount){
  record.xp+=amount;
  while(record.xp>=goal(record.level)){
    record.xp-=goal(record.level);
    record.level++;
  }
}
function copyBook(info){
  return structuredClone(info.book??{known:{},bar:Array(8).fill(null)});
}
function learn(book,key,origin){
  book.known[key]={level:1,xp:0,ready:0,...origin};
  const free=book.bar.indexOf(null);
  if(free>=0)book.bar[free]=key;
}
function validOrigin(role,master){
  return role==='original'?master===undefined:
    role==='heir'&&typeof master==='string'&&master.trim().length>0;
}
function validLunar(record){
  return !!record&&validOrigin(record.role,record.master)&&
    Number.isSafeInteger(record.level)&&record.level>=1&&
    Number.isSafeInteger(record.xp)&&record.xp>=0&&record.xp<goal(record.level)&&
    Number.isFinite(record.ready)&&record.ready>=0;
}
export function learnLunar(info,role,master){
  if(!info?.stats||!validOrigin(role,master))return;
  const book=copyBook(info);
  if(!Array.isArray(book.bar)||book.bar.length!==8||!book.known||typeof book.known!=='object'||
     Array.isArray(book.known)||Object.hasOwn(book.known,'lunar')||book.bar.includes('lunar'))return;
  learn(book,'lunar',role==='heir'?{role,master}:{role});
  return {...info,book};
}
export function study(info,key){
  if(typeof key!=='string'||!Object.hasOwn(catalog,key))return;
  const book=copyBook(info);
  const duplicate=!!book.known[key];
  if(duplicate)advance(book.known[key],5);
  else learn(book,key);
  return {info:{...info,book},message:catalog[key][0]+(duplicate?' · +5 EXP สกิล':' · เรียนแล้ว')};
}
// The personal scroll lives in saved progress, outside the tradeable bag.
// 0..9 eligible ordinary kills, 10 available, 11 finished (also on relog).
// Never count a temporary practice bar or the four offline starter skills.
const starterSkills=new Set(['spark','quake','leaf','wave']);
export const firstSpell=solo=>solo?'frost':'spark';
export function firstHunt(info,equipped,solo,kills=0){
  let count=info.firstHunt;
  // Older saves do not record their kill history. Enrol level-one heroes
  // from this point forward, without changing established characters.
  if(count===undefined&&info.level===1)count=0;
  if(!Number.isInteger(count)||count<0||count>10)return count;
  const known=info.book?.known;
  if(known?.[firstSpell(solo)])return 11;
  // Once earned, keep the scroll until the player learns that spell.
  if(count===10)return count;
  for(const key of Object.keys(known??{})){
    if(!Object.hasOwn(catalog,key)||teamKeys.includes(key)||(solo&&starterSkills.has(key)))continue;
    const weapon=catalog[key][6];
    if(!weapon||weapon===equipped?.weapon?.weapon)return 11;
  }
  return Math.min(10,count+kills);
}
export function learnFirst(info,key,solo){
  if(info.firstHunt!==10||key!==firstSpell(solo)||info.book?.known?.[key])return;
  const next=study(info,key).info;
  next.firstHunt=11;
  const index=next.book.bar.indexOf(key);
  return {info:next,message:'เรียน'+catalog[key][0]+'แล้ว · '+(index<0?'เลือกช่องในคลังสกิล':'ช่อง '+(index+1))};
}
export function bind(info,{slot,key}){
  const book=info.book;
  if(!book||!valid(slot))return false;
  if(key!==null&&(typeof key!=='string'||!Object.hasOwn(book.known,key)))return false;
  if(key==='lunar'&&!validLunar(book.known.lunar))return false;
  const old=key===null?-1:book.bar.indexOf(key);
  if(old>=0)book.bar[old]=book.bar[slot];
  book.bar[slot]=key;
  return true;
}
function spec(key,record){
  const [name,category,mp,ms,range,base,weapon]=key==='lunar'?lunar:catalog[key];
  const n=record.level-1;
  const support=teamKeys.includes(key),duration=durations[key]??0;
  const periodic=key==='renew'||key==='spring';
  // Mana and cleanse improve by cooldown only. Healing scales per pulse.
  const bonus=key==='flow'||key==='spring'||key==='cleanse'?0:duration?Math.floor(n/3):Math.floor(4*Math.log2(1+n));
  return {key,name,category,mp,range,weapon,
    ...(key==='lunar'?{role:record.role}:{}),
    ...(support?{target:key==='mend'||key==='flow'?'ally':'party',duration}:{}),
    ...(periodic?{interval:2000}:{}),
    radius:key==='quake'?155:key==='star'||key==='lunar'?135:0,level:record.level,xp:record.xp,goal:goal(record.level),
    cooldown:Math.round(ms*(1-.4*n/(n+10))),power:base+bonus};
}
function potency(skill,info,attr){
  if(skill.key==='renew')return skill.power+Math.floor(info.stats.INT/5);
  if(skill.duration||skill.key==='flow'||skill.key==='cleanse')return skill.power;
  const amount=skill.power+(skill.category==='กายภาพ'?Math.floor(attr.power/2):info.stats.INT);
  return skill.role==='heir'?Math.max(1,Math.floor(amount*7/10)):amount;
}
export function teamCard(p,key,now){
  if(!teamKeys.includes(key))return null;
  const learned=p.info.book?.known[key];
  const record=p.practice?{level:1,xp:0}:learned;
  if(!record)return null;
  const skill=spec(key,record);
  const ready=Math.max(learned?.ready??0,p.practiceReady?.[key]??0);
  return {...skill,amount:potency(skill,p.info),wait:Math.max(0,Math.ceil((ready-now)/100)/10)};
}
export function skillView(info,now,attr=combat({info,bag:{}}),p){
  if(p?.practice){
    const bar=[...practiceBar(p)];
    return {practice:true,bar,known:bar.map(k=>teamCard(p,k,now))};
  }
  if(!info.book)return {bar:Array(8).fill(null),known:[]};
  const {known,bar}=info.book;
  const usable=key=>key!=='lunar'||validLunar(known.lunar);
  return {bar:bar.map(key=>usable(key)?key:null),known:Object.keys(known).filter(usable).map(key=>{
    if(teamKeys.includes(key))return teamCard(p??{info},key,now);
    const record=known[key],skill=spec(key,record);
    return {...skill,amount:potency(skill,info,attr),wait:Math.max(0,Math.ceil((record.ready-now)/100)/10)};
  })};
}
export function cast(p,monster,cmd,now){
  const {book}=p.info;
  const key=book?.bar[cmd.slot];
  if(!valid(cmd.slot)||!key||teamKeys.includes(key)||cmd.key!==key||
     key==='lunar'&&!validLunar(book.known.lunar))return {error:'ตรวจสอบช่องสกิล'};
  const record=book.known[key],s=spec(key,record);
  if(now<record.ready)return {error:'สกิลกำลังฟื้น'};
  if(s.weapon&&s.weapon!==p.bag.equipped?.weapon?.weapon)return {error:s.weapon==='staff'?'ต้องถือไม้เท้า':'ต้องถือดาบ'};
  if(p.info.mp<s.mp)return {error:'MP ไม่พอ · กลับเมืองเพื่อพัก'};
  const attr=combat(p,now);
  let amount,power;
  if(s.category==='รักษา'){
    amount=Math.min(attr.maxHP-p.info.hp,potency(s,p.info,attr));
    if(amount<=0)return {error:'HP เต็มแล้ว'};
    p.info.hp+=amount;
  }else{
    if((p.map!=='field'&&!wildMap(p.map))||!monster?.hp)return {error:'ไม่มีเป้าหมาย'};
    if(Math.hypot(p.x-monster.x,p.y-monster.y)>s.range)return {error:'เข้าใกล้เป้าหมายอีกนิด'};
    power=potency(s,p.info,attr);
    amount=Math.min(monster.hp,power);
    monster.hp-=amount;
    p.swingUntil=now+300;
  }
  p.info.mp-=s.mp;
  record.ready=now+s.cooldown;
  advance(record,1);
  return {amount,power,radius:s.radius,kill:s.category!=='รักษา'&&!monster.hp,message:s.name+' · '+(s.category==='รักษา'?'+':'−')+amount+' HP'+(record.level>s.level?' · สกิล Lv.'+record.level:'')};
}
