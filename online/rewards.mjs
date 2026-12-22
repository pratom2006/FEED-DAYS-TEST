// One draft per attack, including every monster defeated by an area skill.
// Keep the independent queues local until the database has committed.
export function rewardBatch(group,loot,random){
  const turns={...group?.turns},grants=new Map(),ground=[];
  function next(key,eligible){
    const previous=turns[key]??[];
    const ids=previous.filter(id=>group.ids.includes(id));
    for(const id of group.ids)if(!ids.includes(id))ids.push(id);
    const pool=ids.filter(id=>eligible.has(id));
    const first=!previous.length&&key!=='coin';
    const winner=first?pool[Math.min(pool.length-1,Math.floor(random()*pool.length))]:pool[0];
    const cut=ids.indexOf(winner)+1;
    turns[key]=ids.slice(cut).concat(ids.slice(0,cut));
    return eligible.get(winner);
  }
  function add(killer,m,members,{xp,gold}){
    const count=members.length,shared=count>1;
    const eligible=new Map(members.map(p=>[p.id,p]));
    const extra=new Set();
    for(let i=0;i<gold%count;i++)extra.add(next('coin',eligible));
    const shares=new Map();
    const mob=m.spec?.name??(m.boss?'ราชาสไลม์':'สไลม์');
    for(const p of members){
      const row={mob,count,xp:Math.floor(xp/count)+(p===killer?xp%count:0),
        gold:Math.floor(gold/count)+Number(extra.has(p))};
      shares.set(p.id,row);
      const g=grants.get(p)??{xp:0,gold:0,bondGain:0,ordinary:0,rows:[],drops:[],bag:p.bag};
      if(!m.boss)g.ordinary++;
      g.xp+=row.xp;g.gold+=row.gold;
      // One encounter per eligible companion, independent of loot rotation.
      g.bondGain+=m.boss?5:1;
      if(shared)g.rows.push(row);
      grants.set(p,g);
    }
    // Only an actual drop consumes a turn. A lone recipient keeps normal pickup.
    const result={shares};
    for(const item of loot.rollDrops(m)){
      const queue=item.crabGear?'crab':m.boss?'boss':'normal';
      const owner=shared?next(queue,eligible):killer;
      const grant=grants.get(owner),slot=shared?grant.bag.slots.indexOf(null):-1;
      if(slot<0){
        ground.push({owner,m,item});
      }else{
        if(grant.bag===owner.bag)grant.bag={...owner.bag,slots:owner.bag.slots.slice()};
        grant.bag.slots[slot]=item;
      }
      if(item.crabGear)grant.crabTarget=m.id;
      grant.drops.push({name:item.name,shared,ground:slot<0});
      // Keep the original single-drop fields for existing clients and hunts.
      const bonus=!!result.drop;
      if(shared)for(const [id,row] of shares){
        row[bonus?'bonusAward':'award']={name:item.name,owner:owner.name,mine:id===owner.id,ground:slot<0};
      }
      if(bonus){result.bonusOwner=owner.id;result.bonusDrop=item.name}
      else{result.owner=owner.id;result.drop=item.name}
    }
    return result;
  }
  function publish(now){
    if(group)group.turns=turns;
    for(const {owner,m,item} of ground)loot.place(owner,m,now,item);
    for(const [p,g] of grants){
      p.info=g.info;
      if(g.bond)Object.assign(p,g.bond.changes);
      if(g.bag!==p.bag){p.bag=g.bag;p.bagVersion++}
      if(g.rows.length)p.s.rewards=g.rows.reverse().concat(p.s.rewards).slice(0,5);
    }
  }
  return {add,grants,publish};
}
