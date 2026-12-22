import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,chmodSync,mkdirSync,rmSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {verifyEconomy} from './verify-economy.mjs';

// Only run on a private, detached copy. The source can keep accepting writes.
export function verifySnapshot(path){
 const db=new DatabaseSync(path,{readOnly:true});
 try{
   if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('Invalid backup');
   db.prepare('SELECT login,salt,digest FROM users LIMIT 0').all();
   if(db.prepare(`SELECT id,login,slot,name,gender FROM heroes WHERE id IS NULL OR login IS NULL
      OR typeof(slot)<>'integer' OR slot NOT BETWEEN 0 AND 5 LIMIT 1`).get())
     throw Error('Could not reload a saved hero');
   // Never let opening a save create an empty ledger in place of a missing one.
   if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='economy_log'").get())
     throw Error('Unsupported snapshot or missing economy ledger');
 }finally{db.close()}
 // Includes foreign keys and the contents of every hero, not just SQLite structure.
 try{return verifyEconomy(path)}
 catch(error){
   // JSON parser messages can contain private fragments of saves.
   if(error instanceof SyntaxError)throw Error('Invalid backup JSON');
   throw error;
 }
}

export function backup(path,folder=join(dirname(path),'backups')){
 let temporary;
 const source=new DatabaseSync(path,{readOnly:true});
 try{
   // Refuse unrelated SQLite files and never overwrite an earlier snapshot.
   source.prepare('SELECT login FROM users LIMIT 0').all();
   source.prepare('SELECT team,progress,bag FROM heroes LIMIT 0').all();
   mkdirSync(folder,{recursive:true,mode:0o700});
   temporary=mkdtempSync(join(folder,new Date().toISOString().replaceAll(':','-')+'-'));
   const target=join(temporary,'feed-days.sqlite');
   source.prepare('VACUUM INTO ?').run(target);
   chmodSync(target,0o600);
   const {heroes,items,unclaimed,unclaimedGold}=verifySnapshot(target);
   return {target,heroes,items,unclaimed,unclaimedGold};
 }catch(error){
   // Only this invocation's private staging directory can be removed.
   if(temporary)rmSync(temporary,{recursive:true,force:true});
   throw error;
 }finally{source.close()}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 console.log(backup(resolve(process.env.DB_PATH||'feed-days.sqlite'),process.env.BACKUP_DIR));
}
