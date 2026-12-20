// Save just the points. These bonuses are totals, so loading, switching or
// equipping a companion never applies the same milestone a second time.
const ranks=[
  {points:0,name:'เริ่มรู้จัก',maxHP:0,attack:0},
  {points:5,name:'คุ้นเคย',maxHP:2,attack:0},
  {points:20,name:'ไว้ใจ',maxHP:2,attack:1},
  {points:50,name:'สนิทสนม',maxHP:5,attack:1},
  {points:100,name:'คู่ใจ',maxHP:5,attack:2}
].map(Object.freeze);
export const bondCap=ranks.at(-1).points;
export const validBond=n=>Number.isInteger(n)&&n>=0&&n<=bondCap;
export const bondPoints=pet=>validBond(pet.bond)?pet.bond:0;
function indexOfRank(points){
  let i=0;
  while(i+1<ranks.length&&points>=ranks[i+1].points)i++;
  return i;
}

export const bondBonus=pet=>ranks[indexOfRank(bondPoints(pet))];

export function bondView(pet){
  const points=bondPoints(pet),i=indexOfRank(points);
  return {...ranks[i],points,rank:i+1,next:ranks[i+1]??null};
}

const abilities=new Map([
  ['หมาป่า',{key:'wolf',name:'เขี้ยวคู่',cooldown:8,description:n=>'กัดเป้าหมายเดียวแรง 2 เท่าของพลังโจมตีสัตว์'+extra(n)}],
  ['จิ้งจอก',{key:'fox',name:'แสงหิ่งห้อย',cooldown:10,description:n=>'เมื่อเจ้าของบาดเจ็บ ฟื้น HP ให้ '+(10+n)+' บวกพลังโจมตีสัตว์'}],
  ['ม้า',{key:'horse',name:'เกราะอาชา',cooldown:14,description:n=>'สร้างเกราะรับดาเมจให้ผู้ขี่ '+(12+n)+' หน่วย นาน 8 วิ เกราะหายเมื่อลงจากม้าหรือย้ายแผนที่'}],
  ['มังกร',{key:'dragon',name:'ลมหายใจเพลิง',cooldown:12,description:(n,mode)=>'โจมตีเป้าหมายหลัก 150%'+extra(n)+
    (mode==='auto'?' และศัตรูใกล้เคียงอีกสูงสุด 2 ตัวในรัศมี 120 หน่วย ตัวละ 100%':' เฉพาะตัวเดียว')}]
].map(([species,skill])=>[species,Object.freeze(skill)]));
const extra=n=>n?' บวกอีก '+n+' หน่วย':'';
export const abilityOf=pet=>abilities.get(pet?.name);

// Only the lifetime count is saved. Levels require 3, 5, 7, ... successful
// casts, so the first cast count for level L is L² - 1.
export const skillUsesOf=pet=>Number.isSafeInteger(pet.skillUses)&&pet.skillUses>0?pet.skillUses:0;
export function mastery(pet){
  const uses=skillUsesOf(pet);
  let level=Math.floor(Math.sqrt(uses+1));
  if(level*level>uses+1)level--; // Rounding near a large perfect square.
  return {uses,level,xp:uses+1-level*level,goal:2*level+1};
}

// A comparison needs only species and the two saved counters. Cooldowns
// here are base durations, independent of the owner's current combat state.
export function comparisonFor(pet){
  const bond=bondView(pet),ability=abilityOf(pet);
  if(!ability)return {bond,skill:null};
  const {key,name,cooldown}=ability;
  const {level,xp,goal}=mastery(pet);
  return {bond,skill:{key,name,cooldown,level,xp,goal}};
}
