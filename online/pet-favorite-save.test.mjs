import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createWorld} from './server.mjs';
import {storage} from './stable.mjs';

test('SQLite binds favorites to one owner and pet through renames, rest and restart',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'fd-favorite-')),path=join(dir,'world.sqlite');
 let db=storage(path);
 t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true})});
 for(const login of ['owner','friend']){
   await db.auth({login,password:'test-only'},true);
   db.create(login,{name:login,gender:'หญิง',slot:0});
 }
 const now=Date.now(),friend=db.load('friend',0),hero=db.load('owner',0),[wolf,twin,horse]=hero.team;
 Object.assign(twin,{name:wolf.name,level:4,xp:10,bond:52,skillUses:9,skillReady:now+6000,
   autoSkill:true,mode:'assist',autoPotion:40,potionReady:now+3000});
 Object.assign(horse,{hp:0,readyAt:now+600000});
 db.save(hero);
 function enter(){
   const w=createWorld(db.save),{token}=w.join(hero.name,db.load('owner',0),'town');
   let seq=0;
   return cmd=>{w.input(token,{seq:++seq,...cmd},now);return w.state(token,now)};
 }
 const star=(pet,enabled)=>({skill:{type:'petFavorite',petId:pet.id,enabled}});
 const rename=(nickname,previous='')=>({skill:{type:'petName',petId:twin.id,nickname,previous}});
 const send=enter();
 send(rename('หิมะ'));
 send(star(twin,true));
 send(star(horse,true));
 send(rename('สายหมอก','หิมะ'));
 db.close();db=storage(path);
 const expected={...twin,nickname:'สายหมอก'},resting={...horse,favorite:true};
 assert.deepEqual(db.load('owner',0).team,[wolf,{...expected,favorite:true},resting]);
 assert.deepEqual(db.load('friend',0),friend);
 const back=enter(),s=back({pet:twin.id});
 assert.deepEqual(s.team.filter(c=>c.favorite).map(c=>c.id),[twin.id,horse.id]);
 assert.deepEqual([s.companion.bond.points,s.companion.wait,s.companion.potionWait,s.team[2].wait],[52,6,3,600]);
 back(star(twin,false));
 db.close();db=storage(path);
 const saved=db.load('owner',0);
 assert.deepEqual(saved.team,[wolf,expected,resting]);
 assert.deepEqual(saved.info,hero.info);
 assert.deepEqual(saved.bag,hero.bag);
});
