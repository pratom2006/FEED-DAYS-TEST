import {rules,derived,threshold} from './public/stats.js';
export {rules,derived};
export function fresh(){
  return {level:1,xp:0,gold:0,points:0,hp:100,mp:40,firstHunt:0,
    stats:{STR:0,VIT:0,AGI:0,DEX:0,INT:0,LUX:0}};
}
export function spend(info,key){
  if(typeof key!=='string'||!Object.hasOwn(info.stats,key)||info.points<1)return false;
  info.points--;
  info.stats[key]++;
  if(key==='VIT')info.hp+=5;
  if(key==='INT')info.mp+=3;
  return true;
}
export function reward(info,xp=rules.xp,gold=rules.gold){
  info.xp+=xp;
  info.gold+=gold;
  const {goal,maxHP,maxMP}=derived(info);
  if(info.xp<goal)return false;
  while(info.xp>=threshold(info.level)){
    info.xp-=threshold(info.level);
    info.level++;
    info.points+=rules.points;
  }
  info.hp=maxHP;
  info.mp=maxMP;
  return true;
}

// Check every entry before changing the hero. The base also guards against
// applying an old plan twice after reconnecting with a new sequence number.
export function spendPlan(info,plan){
  const {base,add}=plan??{};
  if(!base||!add||typeof base!=='object'||typeof add!=='object'||Array.isArray(base)||Array.isArray(add))return false;
  const keys=Object.keys(info.stats);
  if(keys.some(k=>base[k]!==info.stats[k])||Object.keys(base).length!==keys.length)return false;
  let used=0;
  for(const [k,n] of Object.entries(add)){
    if(!Object.hasOwn(info.stats,k)||!Number.isSafeInteger(n)||n<0)return false;
    used+=n;
    if(used>info.points)return false;
  }
  if(!used)return false;
  for(const k of keys)info.stats[k]+=add[k]??0;
  info.points-=used;
  info.hp+=5*(add.VIT??0);
  info.mp+=3*(add.INT??0);
  return true;
}
