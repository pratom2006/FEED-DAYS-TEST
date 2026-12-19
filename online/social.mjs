import {derived} from './public/stats.js';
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
    p.s={friends,rev:0,chat:[],requests:new Map(),invite:null,nextChat:0,nextInvite:0,away:false};
    online.set(p.id,p);
    for(const id of friends.keys())touch(online.get(id));
  }
  function leaveGroup(p){
    const group=groups.get(p.id);
    if(!group)return;
    if(group.leader===p.id){
      for(const q of online.values())if(q.s.invite?.group===group){q.s.invite=null;touch(q)}
      group.leader=group.ids.find(id=>id!==p.id);
    }
    group.ids=group.ids.filter(id=>id!==p.id);
    groups.delete(p.id);touch(p);
    for(const id of group.ids)touch(online.get(id));
  }
  function presence(p,away){
    if(p.s.away===away)return;
    p.s.away=away;
    for(const id of p.s.friends.keys())touch(online.get(id));
    if(away){
      leaveGroup(p);
      p.s.invite=null;p.s.requests.clear();touch(p);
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
    if(p.s.invite?.until<=now){p.s.invite=null;touch(p)}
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
      groups.set(p.id,{id:randomUUID(),leader:p.id,ids:[p.id]});s.invite=null;touch(p);return 'สร้างปาร์ตี้แล้ว';
    }
    if(cmd.type==='leave'){leaveGroup(p);return}
    if(cmd.type==='join'||cmd.type==='decline'){
      const inv=s.invite;
      if(!inv||cmd.key!==inv.key)return 'คำเชิญหมดอายุ';
      s.invite=null;touch(p);
      if(cmd.type==='decline')return;
      const g=inv.group;
      if(group||g.leader!==inv.from.id||groups.get(g.leader)!==g||g.ids.length>=limit)return 'เข้าปาร์ตี้ไม่ได้';
      g.ids.push(p.id);groups.set(p.id,g);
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
      notice(q,now,p.name+' ขอเป็นเพื่อน');
    }else if(cmd.type==='invite'){
      if(!group||group.leader!==p.id||group.ids.length>=limit||groups.has(q.id)||q.s.invite)return 'เชิญสมาชิกไม่ได้';
      q.s.invite={from:label(p),key:randomUUID(),until:now+30000,group};
      notice(q,now,p.name+' เชิญเข้าปาร์ตี้');
    }else return;
    s.nextInvite=now+800;touch(q);return 'ส่งคำเชิญแล้ว';
  }
  function view(p,known){
    const s=p.s,g=groups.get(p.id);
    if(String(s.rev)===known)return;
    return structuredClone({rev:s.rev,chat:s.chat,requests:[...s.requests.values()],
      friends:[...s.friends.values()].map(x=>({...x,online:online.get(x.id)?.s.away===false})),
      invite:s.invite?{from:s.invite.from,key:s.invite.key}:null,
      party:g?{id:g.id,leader:g.leader,members:g.ids.map(id=>label(online.get(id))),limit}:null});
  }
  function recipients(p,monster,now){
    const ids=groups.get(p.id)?.ids??[];
    return [p,...ids.map(id=>online.get(id)).filter(q=>q!==p&&q.map===p.map&&q.info.hp>0&&
      now-q.lastSeen<=idle&&Math.hypot(q.x-monster.x,q.y-monster.y)<=250)];
  }
  function vitals(p){
    const group=groups.get(p.id);
    if(!group)return null;
    return group.ids.map(id=>{
      const q=online.get(id);
      return {id,hp:q.info.hp,maxHP:derived(q.info).maxHP,level:q.info.level,map:q.map};
    });
  }
  return {join,leave,check,action,view,recipients,vitals};
}
