// Read-only consistency checks on a single SQLite snapshot. No accounts or chat in the report.
import {DatabaseSync} from 'node:sqlite';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {possessions} from './ledger.mjs';

export function verifyEconomy(path){
 const db=new DatabaseSync(path,{readOnly:true});
 try{
  db.exec('BEGIN');
  const balances=new Map(),ids=new Set();
  let heroes=0,records=0,listings=0,unclaimed=0,withoutHistory=0;
  function track(id){
   if(typeof id!=='string'||!id||ids.has(id))throw Error('Duplicate or invalid live item ID');
   ids.add(id);
  }
  function gold(n){
   if(!Number.isSafeInteger(n)||n<0)throw Error('Invalid Gold');
  }
  if(db.prepare('PRAGMA foreign_key_check').get())throw Error('Missing reference');
  for(const row of db.prepare('SELECT hero,prior,balance FROM economy_log ORDER BY id').iterate()){
   gold(row.prior);gold(row.balance);
   if(balances.has(row.hero)&&balances.get(row.hero)!==row.prior)throw Error('Gold log discontinuity');
   balances.set(row.hero,row.balance);records++;
  }
  const broken=db.prepare(`SELECT 1 FROM economy_log WHERE action IN ('trade','stall')
    GROUP BY tx,action HAVING count(*)<>2 OR count(DISTINCT hero)<>2 OR sum(balance-prior)<>0 LIMIT 1`).get();
  if(broken)throw Error('Unbalanced transfer');
  for(const row of db.prepare('SELECT id,team,progress,bag FROM heroes').iterate()){
   const info=JSON.parse(row.progress),amount=info===null?0:info.gold;
   gold(amount);
   if(!balances.has(row.id))withoutHistory++;
   else if(amount!==balances.get(row.id))throw Error('Gold does not match ledger');
   balances.delete(row.id);
   const bag=JSON.parse(row.bag)??{slots:Array(80)};
   for(const id of possessions(bag,JSON.parse(row.team)).keys())track(id);
   heroes++;
  }
  if(balances.size)throw Error('Missing ledger owner');
  for(const r of db.prepare('SELECT itemId,item,sold,price FROM exchange_items').iterate()){
   gold(r.price);
   if(!r.price||![0,1].includes(r.sold)||JSON.parse(r.item).id!==r.itemId)throw Error('Invalid exchange listing');
   // A sold listing is a receipt. The actual item may already have a new owner.
   if(r.sold)unclaimed++;else track(r.itemId);
   listings++;
  }
  return {heroes,records,items:ids.size,listings,unclaimed,withoutHistory};
 }finally{db.close()}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))
 console.log(JSON.stringify(verifyEconomy(process.env.DB_PATH||'feed-days.sqlite')));
