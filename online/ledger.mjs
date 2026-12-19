import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

export function possessions(bag,team){
 const items=new Map();
 function add(item,where){
   if(!item)return;
   if(typeof item.id!=='string'||!item.id||items.has(item.id))throw Error('Invalid or duplicate item');
   items.set(item.id,{where,name:item.name,plus:item.plus,stars:item.stars,affixes:item.affixes});
 }
 if(!Array.isArray(bag.slots)||bag.slots.length!==80)throw Error('Invalid bag');
 bag.slots.forEach((item,i)=>add(item,'bag/'+i));
 bag.vault?.forEach((item,i)=>add(item,'vault/'+i));
 for(const [slot,item] of Object.entries(bag.equipped??{}))add(item,'gear/'+slot);
 for(const pet of team)for(const [slot,item] of Object.entries(pet.gear??{}))add(item,'pet/'+pet.id+'/'+slot);
 add(bag.job,'incubator');
 return items;
}
export function ledger(db){
 db.exec(`CREATE TABLE IF NOT EXISTS economy_log(
   id INTEGER PRIMARY KEY, tx TEXT NOT NULL, at INTEGER NOT NULL, hero TEXT NOT NULL,
   action TEXT NOT NULL, prior INTEGER NOT NULL, balance INTEGER NOT NULL,
   changes TEXT NOT NULL, listing TEXT);
   CREATE INDEX IF NOT EXISTS economy_hero ON economy_log(hero,id);
   CREATE INDEX IF NOT EXISTS economy_tx ON economy_log(tx);
   CREATE TABLE IF NOT EXISTS guard_log(id INTEGER PRIMARY KEY, at INTEGER,hero TEXT,reason TEXT);`);
 const read=db.prepare('SELECT bag,team,progress FROM heroes WHERE id=?');
 const append=db.prepare('INSERT INTO economy_log(tx,at,hero,action,prior,balance,changes,listing) VALUES(?,?,?,?,?,?,?,?)');
 const flag=db.prepare('INSERT INTO guard_log(at,hero,reason) VALUES(?,?,?)');
 function record(p,tx,packed){
   const balance=p.info.gold;
   if(!Number.isSafeInteger(balance)||balance<0)throw Error('Invalid Gold');
   const row=read.get(p.id);
   if(!row)throw Error('Missing hero');
   const prior=JSON.parse(row.progress)?.gold??0,changes=[];
   if(row.bag!==packed||p.operation==='petEquip'||p.operation==='petRemove'){
     const before=possessions(JSON.parse(row.bag)??{slots:Array(80)},JSON.parse(row.team));
     const after=possessions(p.bag,p.team);
     for(const id of new Set([...before.keys(),...after.keys()])){
       const from=before.get(id),to=after.get(id);
       if(JSON.stringify(from)!==JSON.stringify(to))changes.push({id,from,to});
     }
   }
   if(changes.length||prior!==balance||p.listingId)
     append.run(tx,Date.now(),p.id,p.operation??'save',prior,balance,JSON.stringify(changes),p.listingId??null);
 }
 return {record,flag:(hero,reason,now)=>flag.run(now,hero,reason)};
}
export function recent(path,hero){
 const db=new DatabaseSync(path,{readOnly:true});
 try{
   const rows=table=>db.prepare('SELECT * FROM '+table+(hero?' WHERE hero=?':'')+' ORDER BY id DESC LIMIT 100').all(...(hero?[hero]:[]));
   return {economy:rows('economy_log').map(r=>({...r,changes:JSON.parse(r.changes)})),alerts:rows('guard_log')};
 }finally{db.close()}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))
 console.log(JSON.stringify(recent(process.env.DB_PATH||'feed-days.sqlite',process.argv[2]),null,2));
