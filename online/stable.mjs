import {lineageStore} from './lineage-store.mjs';
import {ledger} from './ledger.mjs';
import {contacts} from './social.mjs';
import {exchange} from './exchange.mjs';
import {attributes} from './pets.mjs';
import {emptyBag} from './loot.mjs';
import {fresh} from './progress.mjs';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID, randomBytes, scrypt, timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
const hash = promisify(scrypt);
export const RECOVERY = 600000;
export function demoTeam(){
  return ['หมาป่า','จิ้งจอก','ม้า'].map((name,index)=>({
    id:randomUUID(),name,mount:index===2,hp:30,readyAt:0
  }));
}
export function selectPet(p,id,now){
  if(id===null){p.active=null;return true}
  const pet=p.team.find(c=>c.id===id);
  if(!pet || pet.readyAt>now)return false;
  if(!pet.hp){pet.hp=attributes(pet).maxHP;pet.readyAt=0}
  p.active=pet;
  return true;
}
export function canFight(p,m,now){
  return !!p.active && m.hp>0 && now-p.inputAt<=450 && !(now<p.nextHit) &&
     Math.hypot(m.x-p.x,m.y-p.y)<=95;
}
export function fight(p,m,now,bonus=0){
  if(!canFight(p,m,now))return false;
  const a=attributes(p.active);
  p.nextHit=now+a.interval;
  m.hp=Math.max(0,m.hp-a.attack-bonus);
  if(m.hp){
    p.active.hp=Math.max(0,p.active.hp-Math.max(1,5-a.defense));
    if(!p.active.hp){
      p.active.readyAt=now+RECOVERY;
      p.active=null;
    }
  }
  return true;
}
export function storage(path){
  const db=new DatabaseSync(path);
  db.exec(`CREATE TABLE IF NOT EXISTS users(login TEXT PRIMARY KEY,salt TEXT,digest BLOB);
    CREATE TABLE IF NOT EXISTS heroes(id TEXT PRIMARY KEY,login TEXT REFERENCES users(login),
    slot INTEGER CHECK(slot BETWEEN 0 AND 5),name TEXT,gender TEXT,team TEXT,
    UNIQUE(login,slot));`);
  const sql=q=>db.prepare(q);
  if(!sql('PRAGMA table_info(heroes)').all().some(c=>c.name==='progress')){
    db.exec('ALTER TABLE heroes ADD COLUMN progress TEXT');
  }
  if(!sql('PRAGMA table_info(heroes)').all().some(c=>c.name==='bag')){
    db.exec('ALTER TABLE heroes ADD COLUMN bag TEXT');
  }
  const save=sql('UPDATE heroes SET team=?,progress=?,bag=? WHERE id=?');
  const log=ledger(db);
  function write(p,tx=randomUUID()){
    const own=!db.isTransaction;
    if(own)db.exec('BEGIN IMMEDIATE');
    try{
      const bag=JSON.stringify(p.bag);
      log.record(p,tx,bag);
      const result=save.run(JSON.stringify(p.team),JSON.stringify(p.info),bag,p.id);
      if(result.changes!==1)throw Error('Missing hero');
      if(own)db.exec('COMMIT');
      return result;
    }catch(error){
      if(own&&db.isTransaction)db.exec('ROLLBACK');
      throw error;
    }
  }
  function atomic(change){
    db.exec('BEGIN IMMEDIATE');
    try{
      const result=change();
      db.exec('COMMIT');
      return result;
    }catch(error){
      if(db.isTransaction)db.exec('ROLLBACK');
      throw error;
    }
  }
  function writeGroup(members){
    if(new Set(members.map(p=>p.id)).size!==members.length)throw Error('Duplicate hero');
    const tx=randomUUID();
    for(const hero of members)write(hero,tx);
  }
  function saveGroup(...members){atomic(()=>writeGroup(members))}
  return {
    ...lineageStore(db,atomic,writeGroup),
    contacts:contacts(db),saveGroup,flag:log.flag,
    async auth({login,password},register,limit=null){
      if(typeof login!=='string'||!/^[a-zA-Z0-9_]{3,24}$/.test(login)||
        typeof password!=='string'||password.length<8||password.length>128)return null;
      login=login.toLowerCase();
      const user=sql('SELECT * FROM users WHERE login=?').get(login);
      const salt=user?.salt??randomBytes(16).toString('hex');
      const digest=await hash(password,salt,64);
      if(register){
        // Enforce capacity in the INSERT itself, even with concurrent signups.
        const insert=sql('INSERT OR IGNORE INTO users SELECT ?,?,? WHERE ? IS NULL OR (SELECT COUNT(*) FROM users) < ?');
        if(insert.run(login,salt,digest,limit,limit).changes)return login;
        if(limit!=null&&sql('SELECT COUNT(*) AS n FROM users').get().n>=limit)throw Error('TEST_FULL');
        return null;
      }
      return user&&timingSafeEqual(user.digest,digest)?login:null;
    },
    list:login=>sql('SELECT slot,name,gender FROM heroes WHERE login=? ORDER BY slot').all(login),
    create(login,{slot,name,gender}){
      if(!Number.isInteger(slot)||slot<0||slot>5||typeof name!=='string'||
        !/^[\p{L}\p{M}\p{N}_]{1,18}$/u.test(name)||!['หญิง','ชาย'].includes(gender))return false;
      return sql('INSERT OR IGNORE INTO heroes(id,login,slot,name,gender,team) VALUES(?,?,?,?,?,?)')
        .run(randomUUID(),login,slot,name,gender,JSON.stringify(demoTeam())).changes===1;
    },
    load(login,slot){
      if(!Number.isInteger(slot))return;
      const row=sql('SELECT * FROM heroes WHERE login=? AND slot=?').get(login,slot);
      if(row)return {...row,team:JSON.parse(row.team),bag:row.bag?JSON.parse(row.bag):emptyBag(),info:row.progress?JSON.parse(row.progress):fresh()};
    },
    exchange:exchange(db,write),
    save:write,
    savePair:saveGroup,
    close:()=>db.close()
  };
}
