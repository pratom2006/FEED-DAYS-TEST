import test from 'node:test';
import assert from 'node:assert/strict';
import {ailmentMotion} from './public/ailment-motion.js';

const self={id:'A',x:270,y:230},friend={...self,id:'B'};
const scene=(own,peer,map='field')=>({self:self.id,world:{map},players:[self,friend],
 progress:{ailments:own},partyVitals:[{id:'A',map,ailments:{poison:9}},{id:'B',map,ailments:peer}]});
function paint(r,now,mode='full',players=[self,friend]){
 const digits=[],stack=[],marks=[];
 const g=new Proxy({globalAlpha:1,
   save(){stack.push(this.globalAlpha)},restore(){this.globalAlpha=stack.pop()},
   fillText(text,x,y){digits.push({text,x,y})},translate(x,y){marks.push([x,y])}
 },{get:(o,k)=>o[k]??(()=>{})});
 r.frame(now);
 for(const p of players)r.body(g,p,p.x,p.y,mode);
 const body=marks.length;
 r.counters(g,0,0,960,640);
 assert.equal(stack.length,0);
 return {digits,body};
}
test('the authoritative clock wins, never restarts on a smaller value or expires from elapsed browser time',()=>{
 const r=ailmentMotion(),s=scene({poison:6});
 assert.ok(r.sync(s));
 assert.deepEqual(paint(r,3200).digits.map(x=>x.text),['6']);
 assert.ok(r.active());
 assert.equal(r.sync(s),false);
 r.sync(scene({poison:5}));paint(r,3900);assert.ok(!r.active());
 assert.equal(paint(r,13000).digits[0].text,'5');
 r.sync(scene({poison:6}));paint(r,13100);assert.ok(r.active());
 assert.ok(r.sync(scene()));assert.deepEqual(paint(r,13200).digits,[]);
});
test('the party sees all five independent clocks in order and one body cue, even on a shared square',()=>{
 const r=ailmentMotion(),all={slow:3,poison:6,silence:4,root:1,stun:2};
 const s=scene(all,{poison:5}),before=structuredClone(s);
 r.sync(s);
 const {digits}=paint(r,100);
 assert.deepEqual(digits.map(x=>x.text),['2','1','4','3','6','5']);
 assert.ok(digits[5].y<=digits[0].y-25);
 assert.equal(new Set(digits.slice(0,5).map(x=>x.x)).size,5);
 assert.deepEqual(s,before);
 r.sync(scene({poison:4}));paint(r,250);assert.ok(!r.active());
 const {body}=paint(r,350,'off');
 assert.equal(body,0);
 assert.equal(paint(r,360,'off').digits.length,1);
});
test('hidden tabs, map changes, leaving vision and unrelated players cannot create countdowns',()=>{
 const r=ailmentMotion(),s=scene(undefined,{stun:2});
 r.sync(s,true);r.sync(s);
 assert.equal(paint(r,100,'light').body,0);assert.ok(!r.active());
 assert.equal(paint(r,110).digits.length,1);assert.ok(!r.active());
 assert.ok(r.sync({...s,players:[self]}));assert.equal(paint(r,120).digits.length,0);
 r.sync({...s,partyVitals:null});assert.equal(paint(r,130).digits.length,0);
 r.sync({...s,world:{map:'meadow'}});assert.equal(paint(r,140).digits.length,0);
 r.sync(scene({root:3},undefined,'town'));assert.equal(paint(r,150).digits.length,0);
 r.sync(scene({unknown:3,slow:0,stun:-1,silence:'5'}));assert.equal(paint(r,160).digits.length,0);
});
test('edge counters stay in view and leave room for the damage label',()=>{
 for(const x of [12,940])for(const y of [28,617]){
  const r=ailmentMotion();r.sync(scene({root:4,stun:2,poison:5}));
  const {digits}=paint(r,50,'full',[{...self,x,y}]);
  assert.equal(digits.length,3);
  for(const d of digits){
   assert.ok(d.x>=15&&d.x<=950&&d.y>=16&&d.y<636);
   assert.ok(Math.abs(r.avoid(d.x,d.y,0,26)-d.y)>=22);
  }
 }
});
