import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createWorld} from './server.mjs';
import {storage} from './stable.mjs';

test('SQLite keeps nicknames separate from species and resets only the selected wolf after restart',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'fd-pet-name-')),path=join(dir,'world.sqlite');
 let db=storage(path);
 t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true})});
 await db.auth({login:'owner',password:'test-only'},true);
 db.create('owner',{name:'Owner',gender:'หญิง',slot:0});
 const now=Date.now(),hero=db.load('owner',0),[wolf,twin,horse]=hero.team;
 Object.assign(twin,{name:wolf.name,bond:50,hp:14,level:4,xp:10,skillUses:8,
   autoSkill:true,skillReady:now+6000,mode:'assist',autoPotion:40,potionReady:now+3000});
 Object.assign(horse,{hp:0,readyAt:now+600000});
 db.save(hero);
 function enter(){
  const w=createWorld(db.save),{token}=w.join(hero.name,db.load('owner',0),'town');
  let seq=0;
  return cmd=>{w.input(token,{seq:++seq,...cmd},now);return w.state(token,now)};
 }
 const rename=(petId,nickname,previous='')=>({skill:{type:'petName',petId,nickname,previous}});
 const send=enter();
 send(rename(wolf.id,'สายลม'));
 send(rename(twin.id,'  เมฆ   ขาว  '));
 send(rename(horse.id,'Cafe\u0301 7'));
 db.close();db=storage(path);
 const saved=db.load('owner',0);
 assert.deepEqual(saved.team,[{...wolf,nickname:'สายลม'},{...twin,nickname:'เมฆ ขาว'},{...horse,nickname:'Café 7'}]);
 assert.deepEqual(saved.info,hero.info);
 assert.deepEqual(saved.bag,hero.bag);
 const back=enter(),s=back({pet:twin.id});
 assert.deepEqual([s.companion.key,s.companion.wait,s.companion.potionWait,s.team[2].wait],['wolf',6,3,600]);
 back(rename(twin.id,null,'เมฆ ขาว'));
 db.close();db=storage(path);
 assert.deepEqual(db.load('owner',0).team,[saved.team[0],twin,saved.team[2]]);
});
