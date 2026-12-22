import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {existsSync,mkdtempSync,readdirSync,readFileSync,rmSync,statSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {rotate,runBackup} from './automatic.mjs';
import {backup,verifySnapshot} from './backup.mjs';
import {restoreCheck} from './restore-check.mjs';
import {storage} from './stable.mjs';

function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'fd-rehearsal-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const path=join(dir,'game.sqlite'),dest=join(dir,'separate'),game=storage(path);
 t.after(()=>game.close());
 function run(sql){
   const db=new DatabaseSync(path);
   try{db.exec(sql)}finally{db.close()}
 }
 return {dir,path,dest,game,run};
}

test('rehearsals use private, separate copies and restore login, pets, unique award and untouched hero slots',async t=>{
 const {game,path,dest}=fixture(t);
 const account={login:'sample',password:randomUUID()};
 assert.equal(await game.auth(account,true),account.login);
 for(const slot of [0,5])assert.ok(game.create(account.login,{name:'Hero'+slot,slot,gender:'ชาย'}));
 const first=game.load(account.login,0);
 first.info.gold=200;
 first.bag.slots[0]={id:'ring',name:'แหวน',tier:2,slot:'ring'};
 game.saveRewards([first],first.id,Date.now());
 const before=game.load(account.login,0),unused=game.load(account.login,5);
 const source=backup(path).target,bytes=readFileSync(source);
 first.info.gold=150;
 game.save(first);
 const live=readFileSync(path);
 const a=restoreCheck(source,dest),b=restoreCheck(source,dest);
 assert.notEqual(a.target,b.target);
 assert.equal(a.heroes,2);
 assert.deepEqual(a.economy,verifySnapshot(source));
 assert.equal(a.economy.items,1);
 assert.equal(a.economy.withoutHistory,1);
 assert.ok(a.elapsedMs>=0);
 if(process.platform!=='win32'){
   assert.equal(statSync(a.target).mode&0o777,0o600);
   assert.equal(statSync(dirname(a.target)).mode&0o077,0);
 }
 const restored=storage(a.target);
 try{
   assert.equal(await restored.auth(account,false),account.login);
   assert.deepEqual(restored.load(account.login,0),before);
   assert.deepEqual(restored.load(account.login,5),unused);
   assert.equal(restored.saveRewards([unused],unused.id,Date.now()),false);
 }finally{restored.close()}
 assert.deepEqual(readFileSync(source),bytes);
 assert.deepEqual(readFileSync(path),live);
 assert.equal(game.load(account.login,0).info.gold,150);
});

test('a structurally intact but inconsistent save cannot rotate out any of the 12 good backups',async t=>{
 const {game,path,dest,run}=fixture(t);
 run("INSERT INTO users(login) VALUES ('sample')");
 game.create('sample',{name:'Demo',slot:0,gender:'ชาย'});
 const p=game.load('sample',0);
 p.info.gold=75;
 game.save(p);
 const slots=Array.from({length:12},()=>rotate(path).target);
 const good=slots.map(file=>readFileSync(file));
 run("UPDATE heroes SET progress=json_set(progress,'$.gold',74)");
 assert.throws(()=>backup(path,dest),/match ledger/);
 assert.throws(()=>restoreCheck(path,dest),/match ledger/);
 assert.deepEqual(readdirSync(dest),[]);
 await assert.rejects(runBackup(path),/match ledger/);
 assert.equal(readdirSync(dirname(slots[0])).length,12);
 slots.forEach((file,i)=>assert.deepEqual(readFileSync(file),good[i]));
 const result=restoreCheck(slots[0],dest);
 assert.equal(result.heroes,1);
 run("UPDATE heroes SET progress=json_set(progress,'$.gold',75)");
 assert.equal((await runBackup(path)).heroes,1);
});

test('restore rejects missing history before schema initialization and detects a hero the server cannot load',t=>{
 const {path,dest,run}=fixture(t);
 run("INSERT INTO users(login) VALUES ('sample'); INSERT INTO heroes(id,login,slot,team) VALUES('h','sample',NULL,'[]')");
 assert.throws(()=>restoreCheck(path,dest),/reload/);
 assert.throws(()=>backup(path,dest),/reload/);
 run('UPDATE heroes SET slot=0; DROP TABLE economy_log');
 const before=readFileSync(path);
 assert.throws(()=>restoreCheck(path,dest),/missing economy ledger/);
 assert.deepEqual(readFileSync(path),before);
 assert.deepEqual(readdirSync(dest),[]);
});

test('restore CLI requires explicit flags, never uses DB_PATH and omits private data',t=>{
 const {path,dest,dir,run}=fixture(t);
 const live=join(dir,'not-the-backup.sqlite');
 const cli=(...args)=>spawnSync(process.execPath,[fileURLToPath(new URL('./restore-check.mjs',import.meta.url)),...args],
   {cwd:dir,encoding:'utf8',env:{...process.env,DB_PATH:live}});
 const args=['--source',path,'--dest',dest];
 run("INSERT INTO users(login) VALUES ('private_login')");
 assert.equal(cli('--dest',dest).status,1);
 assert.equal(cli('--source',path).status,1);
 const ok=cli(...args);
 assert.equal(ok.status,0);
 assert.ok(existsSync(join(dest,JSON.parse(ok.stdout).target)));
 assert.ok(!ok.stdout.includes('private_login')&&!ok.stdout.includes(dir));
 run("INSERT INTO heroes(id,login,slot,team) VALUES('h','private_login',0,'private_save')");
 const bad=cli(...args);
 assert.equal(bad.status,1);
 assert.ok(!bad.stderr.includes('private_save')&&!bad.stderr.includes(dir));
 assert.equal(readdirSync(dest).length,1);
 assert.equal(existsSync(live),false);
});

test('restore refuses absent backups and SQLite sidecars, leaving an existing destination untouched',t=>{
 const {path,dest,dir}=fixture(t);
 const absent=join(dir,'missing.sqlite');
 assert.throws(()=>restoreCheck(absent,dest));
 assert.equal(existsSync(absent),false);
 const source=backup(path).target;
 const prior=restoreCheck(source,dest),bytes=readFileSync(prior.target);
 for(const suffix of ['-wal','-shm','-journal']){
   writeFileSync(source+suffix,'pending');
   assert.throws(()=>restoreCheck(source,dest),/standalone/);
   rmSync(source+suffix);
 }
 assert.throws(()=>restoreCheck(source,prior.target));
 assert.deepEqual(readFileSync(prior.target),bytes);
 assert.equal(readdirSync(dest).length,1);
});
