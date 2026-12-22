import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads';
import {createHash} from 'node:crypto';
import {dirname,join,resolve} from 'node:path';
import {readdirSync,renameSync,rmdirSync,lstatSync} from 'node:fs';
import {backup} from './backup.mjs';

// Publish only a verified snapshot. Never rotate manual copies.
export function rotate(path,folder){
 const id=createHash('sha256').update(resolve(path)).digest('hex').slice(0,16);
 const root=join(folder||join(dirname(path),'backups'),'auto-'+id);
 const {target,...summary}=backup(path,root);
 const slots=readdirSync(root).filter(n=>/^slot-(0[1-9]|1[0-2])\.sqlite$/.test(n));
 let name;
 if(slots.length<12){
   for(let i=1;i<=12;i++){
     const n='slot-'+String(i).padStart(2,'0')+'.sqlite';
     if(!slots.includes(n)){name=n;break}
   }
 }else{
   name=slots.sort((a,b)=>lstatSync(join(root,a)).mtimeMs-lstatSync(join(root,b)).mtimeMs)[0];
   if(!lstatSync(join(root,name)).isFile())throw Error('Invalid backup slot');
 }
 const dest=join(root,name);
 renameSync(target,dest);
 rmdirSync(dirname(target));
 return {target:dest,...summary};
}
if(!isMainThread&&workerData?.feedBackup){
 parentPort.postMessage(rotate(workerData.path,workerData.folder));
}
export function runBackup(path,folder){
 return new Promise((ok,fail)=>{
   const worker=new Worker(new URL(import.meta.url),{workerData:{feedBackup:true,path,folder}});
   let result;
   worker.once('message',value=>result=value);
   worker.once('error',fail);
   worker.once('exit',code=>code===0&&result?ok(result):fail(Error('Backup worker failed')));
 });
}
export function schedule(path,{minutes=30,folder,run=runBackup,report=console.log}={}){
 if(!Number.isInteger(minutes)||minutes<1||minutes>1440)throw Error('BACKUP_MINUTES must be 1..1440');
 let busy=false,closed=false;
 async function attempt(){
   if(busy||closed)return;
   busy=true;
   try{
     const {heroes,items,unclaimed,unclaimedGold}=await run(path,folder)??{};
     // Private operator logs contain aggregate counts, never identities, item details or paths.
     report('Backup verified',JSON.stringify({heroes,items,unclaimed,unclaimedGold}));
   }catch(e){report('Backup failed',e.message)}
   finally{busy=false}
 }
 const timer=setInterval(attempt,minutes*60000);
 timer.unref();
 void attempt();
 return {attempt,stop(){closed=true;clearInterval(timer)}};
}
