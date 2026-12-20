import {randomUUID} from 'node:crypto';
import {bondBonus,bondPoints,skillUsesOf} from './public/petprofile.js';
import {normalizePetName} from './public/petnames.js';

const species=['หมาป่า','จิ้งจอก','มังกร'];
const talents=['เขี้ยวคม','พลังชีวิต','ผิวแกร่ง'];
export function egg(roll){
 const kind=roll<.45?0:roll<.9?1:2;
 return {name:'ไข่'+species[kind],egg:species[kind],minutes:kind===2?30:10,tier:kind===2?3:1,icon:'🥚'};
}
export function petGear(roll){
 const index=roll<.02?0:roll<.035?1:2;
 return {name:['เขี้ยวสัตว์','เกราะสัตว์','เครื่องรางสัตว์'][index],icon:['🦷','🛡️','🧿'][index],
   petSlot:['weapon','armor','charm'][index],tier:2};
}
function hatch(name,random){
 const r=random(),tier=r<.55?1:r<.82?2:r<.95?3:r<.99?4:5;
 const pet={id:randomUUID(),name,mount:false,tier,talent:talents[Math.floor(random()*3)],
   baseHP:30+Math.floor(random()*9)+tier*2,baseAttack:5+Math.floor(random()*4)+tier,
   level:1,xp:0,points:0,str:0,vit:0,readyAt:0,gear:{}};
 pet.hp=attributes(pet).maxHP;
 return pet;
}
export function attributes(p){
 const level=p.level??1,bonus=bondBonus(p);
 return {level,goal:20+10*(level-1),
   maxHP:(p.baseHP??30)+(p.vit??0)*5+(p.talent==='พลังชีวิต'?10:0)+(level-1)*2+bonus.maxHP,
   attack:(p.baseAttack??6)+(p.str??0)+(p.talent==='เขี้ยวคม'?2:0)+(p.gear?.weapon?3:0)+Math.floor((level-1)/2)+bonus.attack,
   defense:(p.talent==='ผิวแกร่ง'?1:0)+(p.gear?.armor?2:0),
   interval:p.gear?.charm?1000:1200};
}
export function train(pet,boss){
 if(!pet)return;
 const {goal,level}=attributes(pet);
 pet.xp=(pet.xp??0)+(boss?20:10);
 if(pet.xp>=goal){
   pet.xp-=goal;pet.level=level+1;pet.points=(pet.points??0)+2;
   pet.hp=attributes(pet).maxHP;
 }
}
export function petView(p,now){
 return p.team.map(c=>{
   const a=attributes(c),bond=bondPoints(c),skillUses=skillUsesOf(c);
   const wait=Math.max(0,Math.ceil((c.readyAt-now)/1000));
   return {...a,id:c.id,name:c.name,...(c.nickname?{nickname:c.nickname}:{}),...(c.favorite===true?{favorite:true}:{}),
     ...(c.mount===true?{mount:true}:{}),...(bond?{bond}:{}),...(skillUses?{skillUses}:{}),
     active:c===p.active,wait,hp:wait?0:c.hp||a.maxHP,
     xp:c.xp??0,points:c.points??0,tier:c.tier??1,talent:c.talent??'สัตว์ทดสอบ',
     gear:Object.fromEntries(Object.entries(c.gear??{}).map(([k,v])=>[k,v.name]))};
 });
}
// Names and favorites belong to one owner's roster. Use a detached record
// and preserve the active reference without summoning or reviving the pet.
export function updatePetProfile(p,cmd,save){
 const pet=p.team.find(c=>c.id===cmd.petId);
 if(!pet)return 'กรุณาเลือกสัตว์อีกครั้ง';
 const updated={...pet};
 let message;
 if(cmd.type==='petFavorite'){
   // Set a desired state instead of toggling it again on a replay.
   if(typeof cmd.enabled!=='boolean')return 'ตรวจสอบการติดดาวอีกครั้ง';
   if((pet.favorite===true)===cmd.enabled)return;
   if(cmd.enabled)updated.favorite=true;
   else delete updated.favorite;
   message=(cmd.enabled?'ติดดาวให้':'เอาดาวออกจาก')+(pet.nickname??pet.name)+' แล้ว';
 }else if(cmd.type==='petName'){
   if(cmd.previous!==(pet.nickname??''))return 'ข้อมูลชื่อสัตว์เปลี่ยนแล้ว กรุณาเลือกอีกครั้ง';
   const nickname=cmd.nickname===null?null:normalizePetName(cmd.nickname);
   if(cmd.nickname!==null&&!nickname)return 'ใช้ชื่อ 1–16 ตัวอักษร ใส่ได้เฉพาะตัวอักษร ตัวเลข และเว้นวรรค';
   if(nickname===(pet.nickname??null))return;
   if(nickname)updated.nickname=nickname;
   else delete updated.nickname;
   message=nickname?'ตั้งชื่อ'+pet.name+'ว่า “'+nickname+'” แล้ว':'กลับไปใช้ชื่อสายพันธุ์ '+pet.name+' แล้ว';
 }else return;
 const team=p.team.map(c=>c===pet?updated:c);
 const active=p.active===pet?updated:p.active;
 try{save({...p,team,active,operation:cmd.type})}
 catch{return cmd.type==='petName'?'บันทึกชื่อสัตว์ไม่ได้ ลองอีกครั้ง':'บันทึกดาวไม่ได้ ลองอีกครั้ง'}
 p.team=team;p.active=active;
 return message;
}
export function petAction(p,cmd,now,save,random){
 if(cmd.version!==p.bagVersion)return 'ข้อมูลเปลี่ยนแล้ว ลองอีกครั้ง';
 const bag=structuredClone(p.bag),team=structuredClone(p.team);
 const pet=team.find(c=>c.id===cmd.petId);
 const item=Number.isInteger(cmd.from)&&cmd.from>=0&&cmd.from<80?bag.slots[cmd.from]:null;
 let message;
 switch(cmd.type){
   case 'incubate':
     if(bag.job)return 'มีไข่กำลังฟักอยู่';
     if(!item?.egg||item.id!==cmd.id)return;
     bag.job={id:item.id,name:item.egg,duration:item.minutes*60,ready:now+item.minutes*60000};
     bag.slots[cmd.from]=null;
     message='เริ่มฟัก '+item.name;
     break;
   case 'claim':
     if(!bag.job||bag.job.id!==cmd.id||now<bag.job.ready)return 'ไข่ยังไม่พร้อม';
     team.push(hatch(bag.job.name,random));
     message='ได้รับ '+bag.job.name;
     delete bag.job;
     break;
   case 'filter':
     if(!Number.isInteger(cmd.min)||cmd.min<0||cmd.min>5)return;
     bag.petMin=cmd.min;
     break;
   case 'petStat':
     if(!pet||!pet.points||!['str','vit'].includes(cmd.stat)||pet.readyAt>now)return;
     pet.points--;pet[cmd.stat]=(pet[cmd.stat]??0)+1;
     if(cmd.stat==='vit'&&pet.hp)pet.hp+=5;
     break;
   case 'petEquip':
     if(!pet||!item?.petSlot||item.id!==cmd.id||pet.readyAt>now)return;
     pet.gear??={};
     bag.slots[cmd.from]=pet.gear[item.petSlot]??null;
     pet.gear[item.petSlot]=item;
     message=(pet.nickname??pet.name)+' สวม '+item.name;
     break;
   case 'petRemove':{
     if(!pet||pet.readyAt>now||!['weapon','armor','charm'].includes(cmd.slot)||!pet.gear?.[cmd.slot])return;
     const free=bag.slots.indexOf(null);
     if(free<0)return 'กระเป๋าเต็ม ถอดไม่ได้';
     bag.slots[free]=pet.gear[cmd.slot];
     delete pet.gear[cmd.slot];
     break;
   }
   default:return;
 }
 try{save({...p,bag,team,operation:cmd.type})}catch{return 'บันทึกไม่ได้ ลองอีกครั้ง'}
 p.bag=bag;p.team=team;p.bagVersion++;
 p.active=team.find(c=>c.id===p.active?.id)??null;
 return message;
}
