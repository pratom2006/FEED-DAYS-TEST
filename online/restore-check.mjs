// Rehearse only from a detached SQLite backup. Never start a server or write the source.
import {chmodSync,constants,copyFileSync,existsSync,lstatSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,relative,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual,parseArgs} from 'node:util';
import {verifySnapshot} from './backup.mjs';
import {storage} from './stable.mjs';

function standalone(path){
 const stat=lstatSync(path,{bigint:true});
 if(!stat.isFile()||!stat.size||['-wal','-shm','-journal'].some(suffix=>existsSync(path+suffix)))
   throw Error('Expected a standalone SQLite backup');
 return [stat.dev,stat.ino,stat.size,stat.ctimeNs,stat.mtimeNs];
}

function reopen(path){
 const game=storage(path);
 try{
   const db=new DatabaseSync(path,{readOnly:true});
   try{
     for(const row of db.prepare('SELECT id,login,slot FROM heroes').iterate()){
       if(game.load(row.login,row.slot)?.id!==row.id)throw Error('Could not reload a saved hero');
     }
   }finally{db.close()}
 }finally{game.close()}
}

export function restoreCheck(source,folder){
 if(!source||!folder)throw Error('Both source and destination are required');
 const started=performance.now(),stamp=standalone(source);
 mkdirSync(folder,{recursive:true,mode:0o700});
 const staging=mkdtempSync(join(resolve(folder),'restore-'));
 const target=join(staging,'feed-days.sqlite');
 try{
   copyFileSync(source,target,constants.COPYFILE_EXCL);
   chmodSync(target,0o600);
   if(!isDeepStrictEqual(stamp,standalone(source))||lstatSync(target,{bigint:true}).size!==stamp[2])
     throw Error('Backup changed during restore');
   // Check before storage() can create any missing tables, then simulate a restart.
   const before=verifySnapshot(target);
   reopen(target);
   const economy=verifySnapshot(target);
   if(!isDeepStrictEqual(before,economy))throw Error('Economy changed after restart');
   return {target,heroes:economy.heroes,economy,elapsedMs:Math.round(performance.now()-started)};
 }catch(error){
   rmSync(staging,{recursive:true,force:true});
   throw error;
 }
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
   const {values}=parseArgs({options:{source:{type:'string'},dest:{type:'string'}}});
   const result=restoreCheck(values.source,values.dest);
   console.log(JSON.stringify({...result,target:relative(values.dest,result.target)}));
 }catch{
   console.error('ซ้อมกู้เซฟไม่สำเร็จ ตรวจไฟล์สำรองและพื้นที่ปลายทาง (--source FILE --dest DIR)');
   process.exitCode=1;
 }
}
