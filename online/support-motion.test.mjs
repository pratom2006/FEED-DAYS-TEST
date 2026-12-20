import test from 'node:test';
import assert from 'node:assert/strict';
import {supportMotion} from './public/support-motion.js';

function surface(){
 const marks=[],stack=[];
 let first;
 return new Proxy({marks,globalAlpha:1,
  translate(x,y){if(first)marks.push([x,y]);first=false},
  save(){first=!stack.length;stack.push(this.globalAlpha)},restore(){this.globalAlpha=stack.pop()}
 },{get:(o,k)=>o[k]??(()=>{})});
}
const me={id:'A'},ally={id:'B'};
function paint(r,p,x,y,mode='full'){
 const g=surface();
 r.paint(g,p,x,y,mode,'ground');
 r.paint(g,p,x+3,y-14,mode,'aura');
 return g.marks;
}
test('support codes cannot collide with an attack, pet, damage, or wrong resource type',()=>{
 const r=supportMotion();
 for(const kind of ['crit','skill','pet','hit','hurt','horseGuard','absorb','mana','shield'])
  assert.equal(r.receive(kind,0,'A'),undefined);
 for(const code of [undefined,null,NaN,-1,11,1.2,'0'])
  assert.equal(r.receive('heal',code,'A'),undefined);
 assert.equal(r.receive('heal',0,'A').key,'leaf');
 assert.equal(r.receive('heal',2,undefined),undefined);
});
test('support follows the correct rider when overlapping heroes separate and preserves the first clock',()=>{
 const r=supportMotion(),f={start:null,support:r.receive('heal',2,'B')};
 r.frame([f],2000,'A','auto');
 assert.deepEqual(paint(r,me,250,250),[]);
 assert.deepEqual(paint(r,ally,250,250),[[250,250],[253,236]]);
 r.frame([f],2679,'A','auto');
 assert.deepEqual(paint(r,ally,320,270),[[320,270],[323,256]]);
 assert.equal(f.start,2000);
 r.frame([f],2680,'A','auto');
 assert.deepEqual(paint(r,ally,330,270),[]);
 assert.equal(f.support.x,333); // The label finishes independently of the emblem.
 r.clear();assert.deepEqual(paint(r,ally,340,270),[]);
});
test('one emblem per person preserves all credits and respects light and off modes',()=>{
 const r=supportMotion();
 const rows=[['heal',3,'A'],['heal',3,'B'],['mana',4,'B'],['shield',9,'B']].map(
   ([kind,code,id])=>({start:null,support:r.receive(kind,code,id)}));
 for(const mode of ['full','light','off']){
  r.frame(rows,100,'A',mode);
  assert.equal(paint(r,me,230,150,mode).length,mode==='off'?0:2);
  assert.equal(paint(r,ally,300,260,mode).length,mode==='full'?2:0);
  for(const f of rows)assert.equal(f.support.x,f.support.recipient==='A'?233:303);
 }
});
