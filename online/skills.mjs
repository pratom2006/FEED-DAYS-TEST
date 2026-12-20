import {combat} from './gear.mjs';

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
  mend:['แสงเยียวยา','สนับสนุน',6,4000,250,26],
  bloom:['สวนฟื้นใจ','สนับสนุน',10,8000,250,18],
  rally:['ใจนักสู้','สนับสนุน',8,20000,250,5],
  ward:['ม่านพิทักษ์','สนับสนุน',8,20000,250,4],
  flow:['ส่งพลังเวท','สนับสนุน',10,8000,250,10],
  renew:['สายลมเยียวยา','สนับสนุน',12,20000,250,5],
  spring:['ธารพลังเวท','สนับสนุน',12,20000,250,2],
  shield:['โล่แสงดาว','สนับสนุน',10,20000,250,18],
  cleanse:['ชำระล้าง','สนับสนุน',8,12000,250,0]
};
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
export function study(info,key){
  if(typeof key!=='string'||!Object.hasOwn(catalog,key))return;
  const book=structuredClone(info.book??{known:{},bar:Array(8).fill(null)});
  const duplicate=!!book.known[key];
  if(duplicate)advance(book.known[key],5);
  else{
    book.known[key]={level:1,xp:0,ready:0};
    const free=book.bar.indexOf(null);
    if(free>=0)book.bar[free]=key;
  }
  return {info:{...info,book},message:catalog[key][0]+(duplicate?' · +5 EXP สกิล':' · เรียนแล้ว')};
}
export function bind(info,{slot,key}){
  const book=info.book;
  if(!book||!valid(slot))return false;
  if(key!==null&&(typeof key!=='string'||!Object.hasOwn(book.known,key)))return false;
  const old=key===null?-1:book.bar.indexOf(key);
  if(old>=0)book.bar[old]=book.bar[slot];
  book.bar[slot]=key;
  return true;
}
function spec(key,record){
  const [name,category,mp,ms,range,base,weapon]=catalog[key];
  const n=record.level-1;
  const support=teamKeys.includes(key),duration=durations[key]??0;
  const periodic=key==='renew'||key==='spring';
  // Mana and cleanse improve by cooldown only. Healing scales per pulse.
  const bonus=key==='flow'||key==='spring'||key==='cleanse'?0:duration?Math.floor(n/3):Math.floor(4*Math.log2(1+n));
  return {key,name,category,mp,range,weapon,
    ...(support?{target:key==='mend'||key==='flow'?'ally':'party',duration}:{}),
    ...(periodic?{interval:2000}:{}),
    radius:key==='quake'?155:key==='star'?135:0,level:record.level,xp:record.xp,goal:goal(record.level),
    cooldown:Math.round(ms*(1-.4*n/(n+10))),power:base+bonus};
}
function potency(skill,info,attr){
  if(skill.key==='renew')return skill.power+Math.floor(info.stats.INT/5);
  if(skill.duration||skill.key==='flow'||skill.key==='cleanse')return skill.power;
  return skill.power+(skill.category==='กายภาพ'?Math.floor(attr.power/2):info.stats.INT);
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
  return {bar:[...info.book.bar],known:Object.entries(info.book.known).map(([key,r])=>{
    if(teamKeys.includes(key))return teamCard(p??{info},key,now);
    const skill=spec(key,r);
    return {...skill,amount:potency(skill,info,attr),wait:Math.max(0,Math.ceil((r.ready-now)/100)/10)};
  })};
}
export function cast(p,monster,cmd,now){
  const {book}=p.info;
  const key=book?.bar[cmd.slot];
  if(!valid(cmd.slot)||!key||teamKeys.includes(key)||cmd.key!==key)return {error:'ตรวจสอบช่องสกิล'};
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
    if(!['field','meadow'].includes(p.map)||!monster?.hp)return {error:'ไม่มีเป้าหมาย'};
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
