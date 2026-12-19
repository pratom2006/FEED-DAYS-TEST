import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld} from './server.mjs';
import {fresh} from './progress.mjs';
import {study} from './skills.mjs';
import {emptyBag} from './loot.mjs';
import {makeGear} from './gear.mjs';
import {storage} from './stable.mjs';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const now=Date.now(),quake={seq:1,target:1,skill:{type:'cast',key:'quake',slot:0}};
function hero(key='quake',str=80){
 const info=study(fresh(),key).info;
 info.stats.STR=str;
 return {id:'hero',info,bag:emptyBag()};
}
const hp=s=>s.herd.filter(([id])=>id<=3).map(row=>row[4]);
test('quake kills three mobs in a single save, pays once and respects cooldown',()=>{
 let writes=0;
 const w=createWorld(()=>writes++,()=>0);
 const {token}=w.join('Caster',hero(),'meadow');
 w.input(token,quake,now);
 w.input(token,quake,now+1);
 w.input(token,{seq:2,skill:quake.skill},now+2);
 const s=w.state(token,now+3);
 assert.deepEqual(hp(s),[]);
 assert.equal(writes,1);assert.equal(s.progress.mp,31);
 assert.deepEqual([s.progress.xp,s.progress.gold,s.skills.known[0].xp],[75,15,1]);
 assert.equal(s.drops.length,3);
 assert.deepEqual(s.fx.map(f=>f[4]),[60,60,60]);
 assert.equal(s.fx.filter(f=>f[6]===155).length,1);
 assert.equal(w.state(token,now+900).fx.length,0);
});
test('star requires staff, ignores client radius and hits adjacent targets at full base damage',()=>{
 const w=createWorld(),a=hero('star');
 const {token}=w.join('Caster',a,'meadow');
 const cmd={seq:1,target:1,skill:{type:'cast',slot:0,key:'star',radius:1e6}};
 w.input(token,cmd,now);
 assert.deepEqual(hp(w.state(token)),[60,60,60]);
 a.bag.equipped.weapon={...makeGear(1,1),id:'staff'};
 w.input(token,{...cmd,seq:2},now+1);
 const s=w.state(token,now+1);
 assert.deepEqual(hp(s),[26,26,26]);assert.equal(s.progress.mp,28);
 assert.equal(s.fx.length,3);assert.equal(s.fx[0][6],135);
 assert.equal(s.herd.find(m=>m[0]===4)[4],80);
});
test('non-lethal area rollback restores skill resources and all enemy HP',()=>{
 const w=createWorld(()=>{throw Error('save')});
 const {token}=w.join('Caster',hero('quake',0),'meadow');
 w.input(token,quake,now);
 const s=w.state(token,now);
 assert.deepEqual(hp(s),[60,60,60]);assert.equal(s.progress.mp,40);
 assert.equal(s.skills.known[0].wait,0);assert.deepEqual(s.fx,[]);
});
test('real SQLite party rollback across three kills, then single retry with a new sequence',t=>{
 const dir=mkdtempSync(join(tmpdir(),'fd21-')),path=join(dir,'test.sqlite');
 const db=storage(path),sql=new DatabaseSync(path);
 t.after(()=>{sql.close();db.close();rmSync(dir,{recursive:true,force:true})});
 sql.exec("INSERT INTO users(login) VALUES('demo')");
 const w=createWorld(db.save,()=>0,db.savePair,db.exchange,db);
 const [a,b]=[0,1].map(slot=>{
   db.create('demo',{name:'Hero'+slot,slot,gender:'หญิง'});
   const player=db.load('demo',slot);
   if(!slot)player.info=hero().info;
   db.save(player);return w.join(player.name,player,'meadow');
 });
 w.input(a.token,{seq:0,social:{type:'create'}},now);
 w.input(a.token,{seq:1,social:{type:'invite',peer:b.id}},now+1);
 const key=w.state(b.token,now+2).social.invite.key;
 w.input(b.token,{seq:0,social:{type:'join',key}},now+3);
 sql.exec("CREATE TRIGGER fail BEFORE UPDATE ON heroes WHEN OLD.slot=1 BEGIN SELECT RAISE(ABORT,'disk'); END");
 w.input(a.token,{...quake,seq:2},now+4);
 const s=w.state(a.token,now+5);
 assert.deepEqual(hp(s),[60,60,60]);assert.equal(s.progress.mp,40);
 assert.equal(s.drops.length+s.fx.length,0);
 assert.equal(db.load('demo',0).info.gold,0);
 assert.equal(db.load('demo',1).info.xp,0);
 sql.exec('DROP TRIGGER fail');
 w.input(a.token,{...quake,seq:3},now+6);
 const x=db.load('demo',0).info,y=db.load('demo',1).info;
 assert.equal(x.xp+y.xp,75);assert.ok(y.xp>0);
 assert.equal(x.gold,15);assert.equal(y.gold,0);assert.equal(x.mp,31);
 assert.equal(w.state(a.token,now+7).drops.length,3);
});
test('boss hunt, egg, two levels at once, map-wide status and independent respawn',()=>{
 const w=createWorld(()=>{},()=>0);
 const a=w.join('Hunter',hero('quake',600),'meadow'),b=w.join('B',null,'meadow');
 const read=(time)=>w.state(a.token,time);
 let time=now,seq=0;
 for(let i=0;i<140;i++){
   const s=read(time),me=s.players.find(p=>p.id===a.id);
   const [x,y]=s.bossState,dx=x-me.x,dy=y-me.y,d=Math.hypot(dx,dy);
   if(d<78)break;
   w.input(a.token,{seq:seq++,x:dx/d,y:dy/d},time);
   time+=50;w.tick(time);
 }
 w.input(a.token,{seq:seq++,target:37,attack:true},time);
 const s=read(time);
 assert.equal(s.bossState[3],60);
 assert.equal(w.state(b.token,time).bossState[2],0);
 assert.deepEqual([s.progress.level,s.progress.xp,s.progress.points,s.progress.gold],[3,15,20,50]);
 assert.equal(s.drops[0].icon,'🥚');
 w.tick(time+59999);assert.equal(read(time+59999).bossState[3],1);
 w.tick(time+60000);assert.equal(read(time+60000).bossState[2],600);
});
test('critical hit is doubled by server, visible only to attacker and cleared on travel',()=>{
 const w=createWorld(()=>{},()=>0),h=hero('quake',0);h.info.stats.LUX=10;
 const a=w.join('A',h,'meadow'),b=w.join('B',null,'meadow');
 w.input(a.token,{seq:1,attack:true},now);
 const s=w.state(a.token,now);
 assert.equal(hp(s)[0],40);assert.equal(s.fx[0][5],'crit');assert.equal(s.fx[0][4],20);
 assert.equal(s.fx[1][5],'hurt');assert.deepEqual(w.state(b.token,now).fx,[]);
 w.input(a.token,{seq:2,travel:'field'},now+1);
 assert.deepEqual(w.state(a.token,now+1).fx,[]);
});
