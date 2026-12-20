import {bondView,bondBonus,bondPoints,bondCap,validBond} from './public/petprofile.js';
export {validBond,bondBonus,bondView};

// Prepare one detached team per eligible owner after training and potion use.
// Increasing maximum HP preserves the wound, including on a simultaneous
// level-up. No other party member needs a rollback if the group write fails.
export function bondReward(owner,gain){
  const pet=owner.active;
  if(!pet?.hp||!Number.isSafeInteger(gain)||gain<=0)return;
  const prior=bondPoints(pet);
  if(prior===bondCap)return;
  const bond=Math.min(bondCap,prior+gain);
  const from=bondBonus(pet),to=bondBonus({bond});
  const active={...pet,bond,hp:pet.hp+(to.maxHP-from.maxHP)};
  const team=owner.team.map(c=>c===pet?active:c);
  const promotion=from!==to?(pet.nickname??pet.name)+' · ความผูกพันระดับ'+to.name:'';
  return {changes:{active,team},promotion};
}
