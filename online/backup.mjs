import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,chmodSync,mkdirSync,rmSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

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
   const copy=new DatabaseSync(target,{readOnly:true});
   try{
     if(copy.prepare('PRAGMA integrity_check').get().integrity_check!=='ok'||
        copy.prepare('PRAGMA foreign_key_check').get())throw Error('Invalid backup');
     let heroes=0;
     for(const row of copy.prepare('SELECT team,progress,bag FROM heroes').iterate()){
       for(const value of Object.values(row))if(value!==null)JSON.parse(value);
       heroes++;
     }
     return {target,heroes};
   }finally{copy.close()}
 }catch(error){
   // Only this invocation's private staging directory can be removed.
   if(temporary)rmSync(temporary,{recursive:true,force:true});
   throw error;
 }finally{source.close()}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 console.log(backup(resolve(process.env.DB_PATH||'feed-days.sqlite'),process.env.BACKUP_DIR));
}
