// A marker belongs to the party, not to a character or a monster slot.
// No automatic attacks or extra drops are created by marking a target.
export function partyHunts(social,zone){
  const marks=new WeakMap();
  let serial=0;
  const live=(g,now,map)=>{
    const h=marks.get(g);
    if(!h||map!==h.mob.map)return null;
    const m=h.mob;
    if((!h.roster&&g.leader!==h.leader)||h.life!==m.life||
       (!m.hp&&m.reviveAt>0&&now>=m.reviveAt-m.spec.delay+12000)){
      marks.delete(g);
      return null;
    }
    return h;
  };
  function action(p,cmd,now){
    const g=social.partyOf(p);
    if(!g||g.id!==cmd?.group||!zone(p))return 'ตรวจสอบปาร์ตี้และแผนที่อีกครั้ง';
    const old=live(g,now,p.map);
    if(cmd.type==='lock'){
      if(!old||old.serial!==cmd.serial||!old.mob.hp)return 'เป้าทีมเปลี่ยนแล้ว';
      if(!zone(p).inView(p,old.mob)||!zone(p).select(p,old.mob.id))return 'เดินเข้าใกล้เป้าทีมอีกนิด';
      return 'ล็อกเป้าทีมแล้ว';
    }
    if(g.leader!==p.id)return 'หัวหน้าปาร์ตี้เป็นผู้กำหนดเป้า';
    if(cmd.type==='clear'){
      if(!old||old.serial!==cmd.serial)return 'เป้าทีมเปลี่ยนแล้ว';
      marks.delete(g);
      return 'ยกเลิกเป้าทีมแล้ว';
    }
    if(cmd.type!=='mark')return;
    const m=zone(p).markable(p,cmd.target);
    if(!m)return cmd.target==='boss'?'บอสยังไม่เกิด':'แตะเลือกมอนสเตอร์ที่มองเห็นก่อน';
    if(m!==old?.mob){
      marks.set(g,{serial:++serial,leader:p.id,mob:m,life:m.life,damage:new Map(),direct:new WeakMap()});
    }
    return 'ตั้งเป้าทีม · '+m.spec.name;
  }
  // Use the normal per-tick walking budget. The client supplies a mark
  // and a walk id only. Never use any coordinates sent alongside a mark.
  function approach(p,goal,now,reach){
    const g=social.partyOf(p),h=live(g,now,p.map);
    const stop=()=>{p.route=null;p.vx=p.vy=0};
    if(!h||!zone(p)||goal.map!==p.map||goal.group!==g.id||goal.mark!==h.serial||
       !h.mob.hp||!Number.isSafeInteger(goal.id)||goal.id<1){
      stop();return;
    }
    if(goal.id===p.lastGoal&&p.route?.mark!==goal.mark){stop();return}
    const m=h.mob,d=Math.hypot(m.x-p.x,m.y-p.y);
    p.lastGoal=goal.id;
    if(d<=300)zone(p).select(p,m.id);
    else p.target=null;
    if(d<=reach-6){stop();return}
    if(!p.route?.mark||p.route.id!==goal.id){
      p.route={id:goal.id,map:p.map,mark:h.serial,group:g.id,index:0,steps:[{}]};
    }
    zone(p).approachStep(p,m,d,reach,p.route.steps[0]);
  }
  function match(p,m,now){
    if(!m?.spec)return null;
    const h=live(social.partyOf(p),now,p.map);
    return h?.mob===m?h:null;
  }
  // Call only after persistence succeeds. The caller supplies actual HP lost,
  // including the final capped hit, independently of the client's animations.
  function hit(p,m,amount,now,manual=true){
    const h=match(p,m,now);
    if(!h||amount<=0)return;
    h.damage.set(p.id,(h.damage.get(p.id)??0)+amount);
    // The damage happened, but a guard hit belongs to one uninterrupted
    // membership. A fresh invitation gives the same character a new seat.
    if(manual&&m.boss&&m.hp>0)h.direct.set(social.partyOf(p).seats.get(p.id),now);
  }
  function addSupport(h,seat,hp,mp,buff,blocked=0,cleansed=0){
    const totals=h.support??=new WeakMap();
    const row=totals.get(seat)??[0,0,0];
    row[0]+=hp;row[1]+=mp;row[2]+=buff;
    if(blocked||cleansed)row[3]=(row[3]??0)+blocked;
    if(cleansed)row[4]=(row[4]??0)+cleansed;
    totals.set(seat,row);
  }
  // A lethal blow can move the protected ally to town. Check membership and
  // range at impact, then credit only once the combat save succeeds.
  function protection(q,source,amount,now){
    if(!source||source.id===q.id||!zone(q))return;
    const g=social.partyOf(q),h=live(g,now,q.map);
    if(!h?.mob.hp||h.roster||g.seats.get(source.id)!==source)return;
    const {members}=social.huntRange(g,h.mob,now);
    if(!members.includes(source.id)||!members.includes(q.id))return;
    return ()=>addSupport(h,source,0,0,0,amount);
  }
  // Only committed assistance to other members fighting near the mark counts.
  // Use the current membership object so rejoining cannot reclaim an old seat.
  function assist(p,applied,now){
    const g=social.partyOf(p),h=live(g,now,p.map);
    if(!h||!h.mob.hp||h.roster)return;
    const {members}=social.huntRange(g,h.mob,now);
    if(!members.includes(p.id))return;
    let hp=0,mp=0,buff=0,cleansed=0;
    for(const {q,amount,kind} of applied){
      if(q===p||!members.includes(q.id))continue;
      if(kind==='heal')hp+=amount;
      else if(kind==='mana')mp+=amount;
      else if(kind==='cleanse')cleansed+=amount;
      else if(kind==='rally'||kind==='ward')buff=1;
    }
    if(!(hp||mp||buff||cleansed))return;
    addSupport(h,g.seats.get(p.id),hp,mp,buff,0,cleansed);
  }
  // The same authoritative predicate drives the HUD and the attack.
  function guard(p,m,now,h=match(p,m,now),ready){
    if(!h||!m.boss||!m.hp)return false;
    const g=social.partyOf(p);
    const {members}=ready??social.huntRange(g,m,now);
    if(!members.includes(p.id))return false;
    let n=0;
    for(const id of members)if(now-h.direct.get(g.seats.get(id))<3000&&++n===2)return true;
    return false;
  }
  // Run on the committed kill, before any viewer can leave or join. The
  // final capped blow is recorded by hit() in this same synchronous attack.
  // Capture every party marking this creature, including non-winning teams.
  function conclude(p,m,now){
    const g=social.partyOf(p);
    if(!g||p.id!==g.leader)return;
    const h=live(g,now,m.map);
    if(h?.mob===m&&!h.roster)h.roster=[...g.seats.values()];
  }
  function view(p,now){
    if(!zone(p))return null;
    const g=social.partyOf(p),h=live(g,now,p.map);
    if(!h)return null;
    if(h.roster&&!h.roster.includes(g.seats.get(p.id)))return null;
    const m=h.mob,win=h.win;
    const ready=m.hp?social.huntRange(g,m,now):{near:0,members:[]};
    const row={serial:h.serial,id:m.id,kind:m.kind,x:Math.round(m.x),y:Math.round(m.y),
      hp:m.hp,maxHP:m.maxHP,guard:guard(p,m,now,h,ready),near:win?win.shares.size:ready.near,
      inRange:win?win.shares.has(p.id):ready.members.includes(p.id),
      damage:(h.roster?h.roster.map(member=>member.id):g.ids).map(id=>h.damage.get(id)??0),status:m.hp?'active':win?'won':'ended'};
    if(h.support){
      const roster=h.roster??[...g.seats.values()];
      if(roster.some(seat=>h.support.has(seat)))
        row.support=roster.map(seat=>[...(h.support.get(seat)??[0,0,0])]);
    }
    if(!m.hp){
      row.roster=h.roster.map(member=>({...member}));
      row.leader=h.leader;
      const share=win?.shares.get(p.id);
      row.xp=share?.xp??0;row.gold=share?.gold??0;
      if(share?.award)row.award={...share.award};
      if(share?.bonusAward)row.bonusAward={...share.bonusAward};
      if(win?.owner===p.id&&win.drop)row.drop=win.drop;
      if(win?.bonusOwner===p.id&&win.bonusDrop)row.bonusDrop=win.bonusDrop;
    }
    return row;
  }
  return {action,view,hit,match,approach,guard,conclude,assist,protection};
}
