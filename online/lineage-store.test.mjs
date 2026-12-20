import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {storage} from './stable.mjs';
import {createWorld} from './server.mjs';
import {backup} from './backup.mjs';

function setup(t){
  const dir=mkdtempSync(join(tmpdir(),'fd-registry-')),path=join(dir,'world.sqlite');
  const db=storage(path),sql=new DatabaseSync(path);
  t.after(()=>{sql.close();db.close();rmSync(dir,{recursive:true,force:true})});
  for(const login of ['alpha','beta','gamma']){
    sql.prepare('INSERT INTO users(login) VALUES(?)').run(login);
    assert.ok(db.create(login,{slot:0,name:login,gender:'ชาย'}));
  }
  return {db,path,sql};
}

function session(db,now,student='beta'){
  const world=createWorld(db.save,Math.random,db.savePair,db.exchange,db);
  const enter=login=>world.join(login,db.load(login,0),'town');
  const a=enter('alpha'),b=enter(student);
  let seq=0;
  const read=p=>world.state(p.token,now);
  function send(p,cmd){world.input(p.token,{seq:++seq,...cmd},now);return read(p)}
  send(a,{social:{type:'meetInvite',peer:b.id,group:null}});
  const group=send(b,{social:{type:'join',key:read(b).social.invite.key}}).social.party.id;
  const act=(p,action,params)=>send(p,{skill:{type:'lineage',action,...params}});
  return {read,a,b,learn:()=>act(a,'learn'),offer:()=>act(a,'offer',{group,peer:b.id}).lineage.outgoing?.id,
          accept:id=>act(b,'accept',{id})};
}

test('an aborted learning or acceptance saves neither half, leaving a safe retry and a restorable backup',t=>{
  const {db,path,sql}=setup(t);
  const now=Date.now(),hero=db.load('alpha',0);
  db.saveRewards([hero],hero.id,now);
  const {read,a,b,learn,offer,accept}=session(db,now);
  const block=()=>sql.exec("CREATE TRIGGER full BEFORE UPDATE ON heroes BEGIN SELECT RAISE(ABORT,'full'); END;");
  block();
  assert.equal(learn().lineage.scroll,true);
  assert.equal(sql.prepare('SELECT learned FROM unique_originals').get().learned,null);
  assert.equal(db.load('alpha',0).info.book.lunarScroll,true);
  sql.exec('DROP TRIGGER full');
  assert.equal(learn().lineage.role,'original');
  const id=offer();
  assert.ok(id);
  block();
  assert.equal(accept(id).lineage.incoming.id,id);
  assert.equal(read(a).lineage.used,undefined);
  assert.equal(read(b).skills.known.length,0);
  assert.equal(db.load('beta',0).info.book,undefined);
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM unique_lessons').get().n,0);
  sql.exec('DROP TRIGGER full');
  assert.equal(accept(id).lineage.role,'heir');
  const copy=storage(backup(path).target);
  try{
    const restored=session(copy,now);
    assert.equal(restored.read(restored.a).lineage.used,true);
    assert.equal(restored.read(restored.b).lineage.role,'heir');
    assert.equal(restored.offer(),undefined);
    const alt=copy.load('gamma',0);
    assert.equal(copy.saveRewards([alt],alt.id,now),false);
  }finally{copy.close()}
});

test('SQLite settles competing original rolls and same-day transmissions from stale connections',t=>{
  const {db,path,sql}=setup(t);
  const now=Date.now(),other=storage(path);
  try{
    const first=db.load('alpha',0),second=other.load('beta',0);
    assert.equal(db.saveRewards([first],first.id,now),true);
    second.info.gold+=50;
    assert.equal(other.saveRewards([second],second.id,now),false);
    assert.equal(db.load('beta',0).info.gold,50);
    assert.equal(db.load('beta',0).info.book,undefined);
    const teacher=session(db,now);
    teacher.learn();
    const third=storage(path);
    try{
      const rival=session(third,now,'gamma');
      const x=teacher.offer(),y=rival.offer();
      assert.ok(x&&y);
      assert.equal(teacher.accept(x).lineage.role,'heir');
      assert.equal(rival.accept(y).lineage.role,undefined);
      assert.equal(db.load('gamma',0).info.book,undefined);
      assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM unique_lessons').get().n,1);
      assert.equal(rival.read(rival.a).lineage.used,true);
    }finally{third.close()}
  }finally{other.close()}
});
