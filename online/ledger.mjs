import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {itemUnits} from './commerce.mjs';

// Before 5.1 only these five fields were journaled. Preserve their meaning
// and also capture all remaining attributes (tier, stats, egg timer, etc.).
export function itemState({id,name,plus,stars,affixes,...details},where){
 const entry={where,details};
 for(const [key,value] of Object.entries({name,plus,stars,affixes}))if(value!==undefined)entry[key]=value;
 return entry;
}
export function matchesItem(expected,current){
 if(!expected||!current)return expected===current;
 // A legacy entry can vouch only for what it actually recorded.
 const observed={...current};
 if(!Object.hasOwn(expected,'details'))delete observed.details;
 return isDeepStrictEqual(expected,observed);
}

// Removing a vault entry shifts later entries down by one. No other
// item, currency or upgrade may change in this transaction.
export function checkDiscard(changes,prior,balance){
 const removed=changes.filter(c=>!c.to);
 const lost=removed[0]?.from?.where;
 if(prior!==balance||removed.length!==1||!/^(bag|vault)\/([0-9]|[1-7][0-9])$/.test(lost))
   throw Error('Invalid discard');
 const start=Number(lost.split('/')[1]);
 for(const {from,to} of changes){
   if(!to)continue;
   const pos=Number(from?.where?.split('/')[1]);
   if(!lost.startsWith('vault/')||!(pos>start&&pos<80)||from.where!=='vault/'+pos||
      to.where!=='vault/'+(pos-1)||!matchesItem(from,{...to,where:from.where}))
     throw Error('Unexpected change while discarding');
 }
 return removed[0].id;
}

export function possessions(bag,team){
 const items=new Map();
 function add(item,where){
   for(const unit of itemUnits(item)){
     if(typeof unit.id!=='string'||!unit.id||items.has(unit.id))throw Error('Invalid or duplicate item');
     items.set(unit.id,itemState(unit,where));
   }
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
   CREATE INDEX IF NOT EXISTS economy_listing ON economy_log(listing,id) WHERE listing IS NOT NULL;
   CREATE INDEX IF NOT EXISTS economy_offers ON economy_log(hero,listing) WHERE action='exchange.list';
   CREATE TABLE IF NOT EXISTS guard_log(id INTEGER PRIMARY KEY, at INTEGER,hero TEXT,reason TEXT);`);
 const read=db.prepare('SELECT bag,team,progress FROM heroes WHERE id=?');
 const last=db.prepare('SELECT balance FROM economy_log WHERE hero=? ORDER BY id DESC LIMIT 1');
 const append=db.prepare('INSERT INTO economy_log(tx,at,hero,action,prior,balance,changes,listing) VALUES(?,?,?,?,?,?,?,?)');
 const flag=db.prepare('INSERT INTO guard_log(at,hero,reason) VALUES(?,?,?)');
 function record(p,tx,packed){
   const balance=p.info.gold;
   if(!Number.isSafeInteger(balance)||balance<0)throw Error('Invalid Gold');
   const row=read.get(p.id);
   if(!row)throw Error('Missing hero');
   const prior=JSON.parse(row.progress)?.gold??0,changes=[];
   const latest=last.get(p.id);
   if(!Number.isSafeInteger(prior)||prior<0||(latest&&latest.balance!==prior))throw Error('Gold does not match ledger');
   if(row.bag!==packed||p.operation==='petEquip'||p.operation==='petRemove'){
     const before=possessions(JSON.parse(row.bag)??{slots:Array(80)},JSON.parse(row.team));
     const after=possessions(p.bag,p.team);
     for(const id of new Set([...before.keys(),...after.keys()])){
       const from=before.get(id),to=after.get(id);
       if(JSON.stringify(from)!==JSON.stringify(to))changes.push({id,from,to});
     }
   }
   if(p.operation==='discard'&&checkDiscard(changes,prior,balance)!==p.discardId)
     throw Error('Discard target changed');
   if(p.operation==='exchange.list'){
     if(changes.length!==1||!Number.isSafeInteger(p.listingPrice)||p.listingPrice<1)throw Error('Invalid listing');
     changes[0].price=p.listingPrice;
   }
   if(changes.length||prior!==balance||p.listingId){
     const entry=append.run(tx,Date.now(),p.id,p.operation??'save',prior,balance,JSON.stringify(changes),p.listingId??null);
     if(entry.changes!==1)throw Error('Missing ledger entry');
   }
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
