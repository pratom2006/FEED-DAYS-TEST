// Save just the points. These bonuses are totals, so loading, switching or
// equipping a companion never applies the same milestone a second time.
const ranks=[
  {points:0,name:'เริ่มรู้จัก',maxHP:0,attack:0},
  {points:5,name:'คุ้นเคย',maxHP:2,attack:0},
  {points:20,name:'ไว้ใจ',maxHP:2,attack:1},
  {points:50,name:'สนิทสนม',maxHP:5,attack:1},
  {points:100,name:'คู่ใจ',maxHP:5,attack:2}
].map(Object.freeze);
const cap=ranks.at(-1).points;
export const validBond=n=>Number.isInteger(n)&&n>=0&&n<=cap;
const pointsOf=pet=>validBond(pet.bond)?pet.bond:0;
function indexOfRank(points){
  let i=0;
  while(i+1<ranks.length&&points>=ranks[i+1].points)i++;
  return i;
}

export const bondBonus=pet=>ranks[indexOfRank(pointsOf(pet))];

export function bondView(pet){
  const points=pointsOf(pet),i=indexOfRank(points);
  return {...ranks[i],points,rank:i+1,next:ranks[i+1]??null};
}

// Prepare one detached team per eligible owner after training and potion use.
// Increasing maximum HP preserves the wound, including on a simultaneous
// level-up. No other party member needs a rollback if the group write fails.
export function bondReward(owner,gain){
  const pet=owner.active;
  if(!pet?.hp||!Number.isSafeInteger(gain)||gain<=0)return;
  const prior=pointsOf(pet);
  if(prior===cap)return;
  const bond=Math.min(cap,prior+gain);
  const from=ranks[indexOfRank(prior)],to=ranks[indexOfRank(bond)];
  const active={...pet,bond,hp:pet.hp+(to.maxHP-from.maxHP)};
  const team=owner.team.map(c=>c===pet?active:c);
  const promotion=from!==to?(pet.nickname??pet.name)+' · ความผูกพันระดับ'+to.name:'';
  return {changes:{active,team},promotion};
}
