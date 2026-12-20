import {learnLunar} from './skills.mjs';
import {lineageSession,thaiDay} from './lineage.mjs';

// The registry and character saves use the same SQLite transaction. A failed
// party member write must release the claim and roll back every normal reward.
export function lineageStore(db,atomic,writeGroup){
  db.exec(`CREATE TABLE IF NOT EXISTS unique_originals(
    skill TEXT PRIMARY KEY, hero TEXT NOT NULL REFERENCES heroes(id),
    awarded INTEGER NOT NULL, learned INTEGER, UNIQUE(skill,hero));
    CREATE TABLE IF NOT EXISTS unique_lessons(
    skill TEXT NOT NULL, teacher TEXT NOT NULL, student TEXT NOT NULL REFERENCES heroes(id),
    day INTEGER NOT NULL, taught INTEGER NOT NULL, CHECK(teacher<>student),
    PRIMARY KEY(skill,student), UNIQUE(teacher,day),
    FOREIGN KEY(skill,teacher) REFERENCES unique_originals(skill,hero));`);
  const title=db.prepare("SELECT hero,learned FROM unique_originals WHERE skill='lunar'");
  const recent=db.prepare("SELECT MAX(day) AS day FROM unique_lessons WHERE teacher=?");
  const claim=db.prepare(`INSERT INTO unique_originals(skill,hero,awarded)
    VALUES('lunar',?,?) ON CONFLICT(skill) DO NOTHING`);
  const consume=db.prepare("UPDATE unique_originals SET learned=? WHERE skill='lunar' AND hero=? AND learned IS NULL");
  const transmit=db.prepare(`INSERT INTO unique_lessons(skill,teacher,student,day,taught)
    SELECT u.skill,u.hero,s.id,?,? FROM unique_originals u
    JOIN heroes t ON t.id=u.hero JOIN heroes s ON s.id=? AND t.login<>s.login
    WHERE u.skill='lunar' AND u.hero=? AND u.learned IS NOT NULL
      AND NOT EXISTS(SELECT 1 FROM unique_lessons WHERE teacher=u.hero AND day>=?)
    ON CONFLICT DO NOTHING`);
  // One world runs on this database. Cache summaries for polling only. The
  // conditional writes above decide ownership and quota even with a stale view.
  function summary(){
    const row=title.get();
    return row?{owner:row.hero,learned:row.learned!=null,last:recent.get(row.hero).day}:{};
  }
  let current=summary();
  function saveRewards(drafts,winner,now){
    const recipient=drafts.find(p=>p.id===winner);
    if(!recipient)throw Error('Missing recipient');
    const info=atomic(()=>{
      if(!claim.run(winner,now).changes){
        writeGroup(drafts);
        return null;
      }
      const book=recipient.info.book??{known:{},bar:Array(8).fill(null)};
      const next={...recipient.info,book:{...book,lunarScroll:true}};
      writeGroup(drafts.map(p=>p===recipient?{...p,info:next}:p));
      return next;
    });
    if(info)recipient.info=info;
    current=info?{owner:winner,learned:false,last:null}:summary();
    return !!info;
  }
  function learn(p,now,teacher){
    const day=thaiDay(now);
    const info=learnLunar(p.info,teacher?'heir':'original',teacher?.name);
    if(!info)return false;
    delete info.book.lunarScroll;
    const saved=atomic(()=>{
      const row=teacher?transmit.run(day,now,p.id,teacher.id,day):consume.run(now,p.id);
      if(!row.changes)return false;
      writeGroup([{...p,info,operation:teacher?'inherit':'learnOriginal'}]);
      return true;
    });
    if(saved){
      p.info=info;
      if(teacher)current.last=day;
      else current.learned=true;
    }else current=summary();
    return saved;
  }
  return {saveRewards,lineage:(social,notice)=>lineageSession(social,notice,()=>current,learn)};
}
