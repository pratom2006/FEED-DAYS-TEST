import {derived,supportRange,partyNames} from './public/stats.js';
import {activeAilments} from './ailments.mjs';
import {randomUUID} from 'node:crypto';

export function contacts(db){
  db.exec(`CREATE TABLE IF NOT EXISTS friends(
    a TEXT REFERENCES heroes(id), b TEXT REFERENCES heroes(id),
    PRIMARY KEY(a,b), CHECK(a<b))`);
  const list=db.prepare(`SELECT h.id,h.name FROM friends f JOIN heroes h
    ON h.id=CASE WHEN f.a=? THEN f.b ELSE f.a END WHERE f.a=? OR f.b=?`);
  const add=db.prepare('INSERT INTO friends VALUES(?,?)');
  const remove=db.prepare('DELETE FROM friends WHERE a=? AND b=?');
  return {list:id=>list.all(id,id,id),change:(a,b,on)=>(on?add:remove).run(...[a,b].sort())};
}

const idle=15000,limit=5;
const label=p=>({id:p.id,name:p.name});
export function community(notice,store){
  const online=new Map(),groups=new Map(),cache=new Map();
  const touch=p=>{if(p)p.s.rev++};
  function join(p){
    const friends=store?new Map(store.list(p.id).map(x=>[x.id,x])):cache.get(p.id)??new Map();
    if(!store)cache.set(p.id,friends);
    p.s={friends,rewards:[],rev:0,chat:[],requests:new Map(),invite:null,nextChat:0,nextInvite:0,away:false};
    online.set(p.id,p);
    for(const id of friends.keys())touch(online.get(id));
  }
  const activeNow=(p,now)=>!!p&&online.get(p.id)===p&&!p.s.away&&now-p.lastSeen<=idle;
  // Resolve duplicates against the recipient's map and friend list only.
  // Invites from another map must not reveal who else is there.
  function invitationName(viewer,peer,now){
    const roster=[peer];
    for(const p of online.values())if(p.map===viewer.map&&activeNow(p,now))roster.push(p);
    return partyNames(roster,{friends:viewer.s.friends.values()})(peer);
  }
  function createGroup(p){
    // The label object also identifies a single uninterrupted membership.
    const group={id:randomUUID(),leader:p.id,ids:[p.id],seats:new Map([[p.id,label(p)]]),pending:new Set()};
    groups.set(p.id,group);
    touch(p);
    return group;
  }
  // An invitation belongs to both users. Invalidate both views in the same action.
  function clearInvite(p){
    const inv=p.s.invite;
    if(!inv)return;
    p.s.invite=null;
    inv.group.pending.delete(p.id);
    touch(p);touch(online.get(inv.from.id));
  }
  function cancelInvites(group){
    for(const id of group.pending)clearInvite(online.get(id));
  }
  function endPractice(p){
    if(p.map==='field')p.ailments=null;
    p.practice=p.practiceCleanse=false;
  }
  function leaveGroup(p){
    const group=groups.get(p.id);
    if(!group)return;
    if(group.leader===p.id){
      cancelInvites(group);
      group.leader=group.ids.find(id=>id!==p.id);
    }
    group.ids=group.ids.filter(id=>id!==p.id);
    group.seats.delete(p.id);
    // A returning member joins the back, even with no intervening drops.
    for(const key of Object.keys(group.turns??{})){
      group.turns[key]=group.turns[key].filter(id=>id!==p.id);
    }
    p.buffs=null;endPractice(p);
    if(group.ids.length===1)endPractice(online.get(group.ids[0]));
    p.s.rewards=[];
    groups.delete(p.id);touch(p);
    for(const id of group.ids)touch(online.get(id));
  }
  function presence(p,away){
    if(p.s.away===away)return;
    p.s.away=away;
    for(const id of p.s.friends.keys())touch(online.get(id));
    if(away){
      leaveGroup(p);
      clearInvite(p);p.s.requests.clear();touch(p);
      for(const q of online.values())if(q.s.requests.delete(p.id))touch(q);
    }
  }
  function leave(p){
    if(!p)return;
    presence(p,true);online.delete(p.id);
  }
  function check(p,now,active=false){
    if(now-p.lastSeen>idle)presence(p,true);
    if(active)presence(p,false);
    const inv=p.s.invite;
    if(inv&&(inv.until<=now||!activeNow(online.get(inv.from.id),now)))clearInvite(p);
    // Also expire the leader's pending list between simulation ticks.
    const group=groups.get(p.id);
    if(group?.leader===p.id)for(const id of group.pending){
      const q=online.get(id);
      if(q.s.invite.until<=now||!activeNow(q,now))clearInvite(q);
    }
    for(const [id,r] of p.s.requests)if(r.until<=now){p.s.requests.delete(id);touch(p)}
  }
  function deliver(p,message){
    p.s.chat.push(message);
    if(p.s.chat.length>30)p.s.chat.shift();
    touch(p);
  }
  function action(p,cmd,now){
    const s=p.s,group=groups.get(p.id),q=online.get(cmd.peer);
    if(q)check(q,now);
    const available=q&&q!==p&&!q.s.away;
    if(cmd.type==='map'||cmd.type==='whisper'||cmd.type==='party'){
      if(typeof cmd.text!=='string')return;
      const text=cmd.text.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,' ').trim();
      if(!text||text.length>160)return 'ส่งได้ 1–160 ตัวอักษร';
      if(now<s.nextChat)return 'กรุณาเว้นระยะส่งข้อความ';
      const message={from:label(p),text,at:now};
      if(cmd.type==='party'){
        if(!group||cmd.group!==group.id)return 'ปาร์ตี้เปลี่ยนแล้ว · เลือกช่องแชตใหม่';
        message.party=group.id;
        for(const id of group.ids){
          const member=online.get(id);
          if(member&&!member.s.away&&now-member.lastSeen<=idle)deliver(member,message);
        }
      }else if(cmd.type==='whisper'){
        if(!available)return 'ผู้รับออฟไลน์';
        message.to=label(q);deliver(p,message);deliver(q,message);
      }else{
        message.map=p.map;
        for(const target of online.values())if(target.map===p.map&&now-target.lastSeen<=idle)deliver(target,message);
      }
      s.nextChat=now+800;return;
    }
    if(cmd.type==='unfriend'&&s.friends.has(cmd.peer)){
      store?.change(p.id,cmd.peer,false);
      s.friends.delete(cmd.peer);(q?.s.friends??cache.get(cmd.peer))?.delete(p.id);
      touch(p);touch(q);return 'ลบเพื่อนแล้ว';
    }
    if(cmd.type==='create'&&!group){
      clearInvite(p);createGroup(p);return 'สร้างปาร์ตี้แล้ว';
    }
    if(cmd.type==='leave'){leaveGroup(p);return}
    if(cmd.type==='join'||cmd.type==='decline'){
      const inv=s.invite;
      if(!inv||cmd.key!==inv.key)return 'คำเชิญหมดอายุ';
      clearInvite(p);
      if(cmd.type==='decline')return;
      const g=inv.group;
      if(group||inv.until<=now||!activeNow(online.get(inv.from.id),now)||
         g.leader!==inv.from.id||groups.get(g.leader)!==g||g.ids.length>=limit)return 'เข้าปาร์ตี้ไม่ได้';
      g.ids.push(p.id);g.seats.set(p.id,label(p));groups.set(p.id,g);
      if(g.ids.length>=limit)cancelInvites(g);
      for(const id of g.ids)touch(online.get(id));
      return 'เข้าปาร์ตี้แล้ว';
    }
    if(!available)return 'ผู้เล่นไม่พร้อม';
    if(cmd.type==='accept'||cmd.type==='reject'){
      const req=s.requests.get(q.id);
      if(!req||cmd.key!==req.key)return 'คำขอไม่ถูกต้อง';
      if(cmd.type==='accept'){
        store?.change(p.id,q.id,true);
        s.friends.set(q.id,label(q));q.s.friends.set(p.id,label(p));
        q.s.requests.delete(p.id);touch(q);
      }
      s.requests.delete(q.id);touch(p);return;
    }
    if(now<s.nextInvite)return 'รอสักครู่ก่อนส่งคำเชิญ';
    if(cmd.type==='friend'){
      if(s.friends.has(q.id)||s.requests.has(q.id)||q.s.requests.has(p.id))return 'ตรวจสอบรายชื่อและคำขอเพื่อน';
      q.s.requests.set(p.id,{from:label(p),key:randomUUID(),until:now+120000});
      notice(q,now,invitationName(q,p,now)+' ขอเป็นเพื่อน');
    }else if(cmd.type==='invite'||cmd.type==='meetInvite'){
      if(cmd.type==='meetInvite'){
        if(cmd.group!==(group?.id??null))return 'ปาร์ตี้เปลี่ยนแล้ว · ตรวจสอบสมาชิกอีกครั้ง';
        if(q.map!==p.map&&!s.friends.has(q.id))return 'ผู้เล่นย้ายแผนที่แล้ว';
      }else if(!group)return 'เชิญสมาชิกไม่ได้';
      if(!activeNow(p,now)||s.invite||groups.has(q.id)||q.s.invite||
         (group&&(group.leader!==p.id||group.ids.length>=limit)))return 'เชิญสมาชิกไม่ได้';
      // A rejected first invitation must never create an empty party.
      const g=group??createGroup(p);
      q.s.invite={from:label(p),key:randomUUID(),until:now+30000,group:g};
      g.pending.add(q.id);touch(p);
      notice(q,now,invitationName(q,p,now)+' เชิญเข้าปาร์ตี้');
    }else return;
    s.nextInvite=now+800;touch(q);
    const target=invitationName(p,q,now);
    return target===q.name?'ส่งคำเชิญแล้ว':'ส่งคำเชิญให้ '+target+' แล้ว';
  }
  function canRally(p,goal,now=Date.now()){
    const group=groups.get(p.id);
    if(!group||!activeNow(p,now)||goal?.group!==group.id||
       goal.leader!==group.leader||group.leader===p.id)return false;
    const leader=online.get(group.leader);
    return groups.get(group.leader)===group&&activeNow(leader,now)&&leader.map===goal.map;
  }
  function view(p,known,now=Date.now()){
    const s=p.s,g=groups.get(p.id);
    if(String(s.rev)===known)return;
    return structuredClone({rev:s.rev,chat:s.chat,requests:[...s.requests.values()],
      friends:[...s.friends.values()].map(x=>({...x,online:online.get(x.id)?.s.away===false})),
      invite:s.invite?{from:s.invite.from,key:s.invite.key,remainingMs:Math.max(0,s.invite.until-now)}:null,
      party:g?{id:g.id,leader:g.leader,members:[...g.seats.values()],limit,
        ...(g.leader===p.id?{pending:[...g.pending]}:{})}:null});
  }
  const partyOf=p=>groups.get(p.id);
  function teammate(p,id,now){
    if(id!==p.id&&!partyOf(p)?.seats.has(id))return;
    const q=online.get(id);
    if(activeNow(q,now)&&q.map===p.map&&q.info.hp>0)return q;
  }
  function eligible(q,monster,now){
    return q.info.hp>0&&now-q.lastSeen<=idle&&Math.hypot(q.x-monster.x,q.y-monster.y)<=250;
  }
  function huntRange(g,m,now){
    const members=g.ids.filter(id=>{
      const q=online.get(id);
      return q&&q.map===m.map&&eligible(q,m,now);
    });
    return {members,near:members.length};
  }
  function recipients(p,monster,now){
    const ids=groups.get(p.id)?.ids??[];
    return [p,...ids.map(id=>online.get(id)).filter(q=>q!==p&&q.map===p.map&&eligible(q,monster,now))];
  }
  function supportTeam(p,now,range){
    const g=groups.get(p.id);
    if(!g)return [];
    return g.ids.map(id=>online.get(id)).filter(q=>activeNow(q,now)&&
      q.map===p.map&&q.info.hp>0&&Math.hypot(q.x-p.x,q.y-p.y)<=range);
  }
  function vitals(p,now){
    const group=groups.get(p.id);
    if(!group)return null;
    return group.ids.map(id=>{
      const q=online.get(id),attr=derived(q.info);
      const row={id,hp:q.info.hp,maxHP:attr.maxHP,level:q.info.level,map:q.map};
      if(q.map===p.map&&p.map!=='town'){
        row.mp=q.info.mp;row.maxMP=attr.maxMP;
        const ailments=activeAilments(q,now);
        if(ailments)row.ailments=ailments;
        for(const key of ['rally','ward','renew','spring','shield']){
          const b=q.buffs?.[key];
          if(b?.until>now)row[key]=[b.amount,Math.ceil((b.until-now)/1000)];
          // Periodic spells still block a new cast until the world tick settles the last pulse.
          else if((key==='renew'||key==='spring')&&b)row[key]=[b.amount,0];
        }
      }
      return row;
    });
  }
  // Indexed like partyVitals. Quantize to eight directions so movement
  // outside the viewport never needs precise positions or per-tick updates.
  function compass(p,now){
    const group=groups.get(p.id);
    if(!group)return null;
    return group.ids.map(id=>{
      const q=online.get(id);
      if(q===p||!activeNow(q,now)||p.map!==q.map)return -1;
      const x=q.x-p.x,y=q.y-p.y,d=Math.hypot(x,y);
      if(d<=75)return 0;
      return (d<=supportRange?1:9)+(Math.round(Math.atan2(y,x)*4/Math.PI)+8)%8;
    });
  }
  return {join,leave,check,action,view,recipients,vitals,canRally,compass,partyOf,teammate,huntRange,supportTeam};
}
