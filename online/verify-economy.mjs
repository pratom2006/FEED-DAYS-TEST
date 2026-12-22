// Read-only consistency checks on a single SQLite snapshot. No accounts or chat in the report.
import {DatabaseSync} from 'node:sqlite';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {checkDiscard,matchesItem,possessions} from './ledger.mjs';
import {advanceListing,checkListing} from './exchange-audit.mjs';

function gold(n){
 if(!Number.isSafeInteger(n)||n<0)throw Error('Invalid Gold');
 return n;
}

// Keep per-hero state: a transfer may log its receiver before its giver.
// A missing 'to' is also evidence: the item must no longer be held here.
function applyChanges(items,changes){
 const touched=new Set();
 for(const {id,from,to} of changes){
   if(typeof id!=='string'||!id||(!from&&!to)||touched.has(id))throw Error('Invalid item change');
   if(items.has(id)&&!matchesItem(items.get(id),from))throw Error('Item log discontinuity');
   touched.add(id);
   items.set(id,to);
 }
}

export function verifyEconomy(path){
 const db=new DatabaseSync(path,{readOnly:true});
 try{
  db.exec('BEGIN');
  const balances=new Map(),inventories=new Map(),history=new Map(),ids=new Set();
  let heroes=0,records=0,listings=0,unclaimed=0,withoutHistory=0,unclaimedGold=0,walletGold=0;
  function track(id){
   if(typeof id!=='string'||!id||ids.has(id))throw Error('Duplicate or invalid live item ID');
   ids.add(id);
  }
  if(db.prepare('PRAGMA foreign_key_check').get())throw Error('Missing reference');
  for(const row of db.prepare('SELECT hero,prior,balance,action,changes,listing FROM economy_log ORDER BY id').iterate()){
   const {hero,action,listing}=row;
   gold(row.prior);gold(row.balance);
   if(balances.has(hero)&&balances.get(hero)!==row.prior)throw Error('Gold log discontinuity');
   balances.set(hero,row.balance);records++;
   const changes=JSON.parse(row.changes);
   if(!Array.isArray(changes))throw Error('Invalid ledger changes');
   if(action==='discard')checkDiscard(changes,row.prior,row.balance);
   if(changes.length){
     if(!inventories.has(hero))inventories.set(hero,new Map());
     applyChanges(inventories.get(hero),changes);
   }
   if(action.startsWith('exchange.')){
     history.set(listing,advanceListing(history.get(listing),row,changes));
   }else if(listing!==null&&action!=='stall')throw Error('Unexpected listing reference');
  }
  const broken=db.prepare(`SELECT 1 FROM economy_log WHERE action IN ('trade','stall')
    GROUP BY tx,action HAVING count(*)<>2 OR count(DISTINCT hero)<>2 OR sum(balance-prior)<>0 LIMIT 1`).get();
  if(broken)throw Error('Unbalanced transfer');
  for(const row of db.prepare('SELECT id,team,progress,bag FROM heroes').iterate()){
   const info=JSON.parse(row.progress),amount=info===null?0:info.gold;
   walletGold=gold(walletGold+gold(amount));
   if(!balances.has(row.id))withoutHistory++;
   else if(amount!==balances.get(row.id))throw Error('Gold does not match ledger');
   balances.delete(row.id);
   const bag=JSON.parse(row.bag)??{slots:Array(80)};
   const held=possessions(bag,JSON.parse(row.team));
   for(const id of held.keys())track(id);
   for(const [id,expected] of inventories.get(row.id)??[]){
     if(!matchesItem(expected,held.get(id)))throw Error('Item does not match ledger');
   }
   heroes++;
  }
  if(balances.size)throw Error('Missing ledger owner');
  for(const row of db.prepare('SELECT * FROM exchange_items').iterate()){
   checkListing(history.get(row.id),row);
   history.delete(row.id);
   if(row.sold){
     unclaimed++;
     unclaimedGold=gold(unclaimedGold+row.price);
   }else track(row.itemId);
   listings++;
  }
  for(const state of history.values())if(!state.closed)throw Error('Missing exchange item or payout');
  return {heroes,records,items:ids.size,listings,unclaimed,withoutHistory,walletGold,unclaimedGold};
 }finally{db.close()}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{console.log(JSON.stringify(verifyEconomy(process.env.DB_PATH||'feed-days.sqlite')))}
 catch(error){
   console.error('ตรวจเซฟไม่ผ่าน',error instanceof SyntaxError?'Invalid save JSON':error.message);
   process.exitCode=1;
 }
}
