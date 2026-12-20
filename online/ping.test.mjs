import test from 'node:test';
import assert from 'node:assert/strict';
import {installPing,pingHistory,pingText,serverTime} from './public/ping.js';

test('only a valid app duration within the observed round trip is usable',()=>{
 assert.equal(serverTime('edge;dur=5, APP ; dur = 1.25, cache;dur=2',10),1.25);
 assert.equal(serverTime('app;dur=0.00',0),0);
 assert.equal(serverTime('app;dur=10',10),10);
 for(const header of [undefined,null,'','edge;dur=1','myapp;dur=1','app;dur=','app;dur=-1',
   'app;dur=NaN','app;dur=1ms','app;dur=1.2.3','app;dur=10.01']){
   assert.equal(serverTime(header,10),null,header);
 }
});

test('the latest breakdown never borrows a server time from an earlier sync',()=>{
 const h=pingHistory();
 h.record(95,'app;dur=0.00',{});
 h.record(40,'app;dur=2.50',{});
 assert.equal(h.summary().other,37.5);
 h.record(80,undefined,{});
 for(const invalid of [-1,NaN,Infinity,'45'])h.record(invalid,'app;dur=2',{x:1});
 const s=h.summary();
 assert.deepEqual([s.samples,s.mid,s.last,s.server,s.other],[3,80,80,null,null]);
 assert.deepEqual([s.measured,s.serverMid],[2,1.25]);
 assert.equal(s.rows[0].count,0);
});

test('median, nearest-rank P95 and the five-sample badge use bounded, independent windows',()=>{
 const h=pingHistory();
 h.record(800,'app;dur=5',{attack:true,x:1});
 for(let ms=60;ms>=1;ms--)h.record(ms,null,{x:1});
 const s=h.summary();
 assert.deepEqual([s.samples,s.mid,s.p95,s.measured,h.recent()],[60,30.5,57,0,3]);
 assert.deepEqual(s.rows,[{count:60,mid:30.5},{count:1,mid:800},{count:0,mid:null}]);
 h.clear();
 assert.deepEqual(h.summary(),pingHistory().summary());
 assert.equal(h.recent(),null);
});

test('one sync can count toward several actions without exposing command data in the report',()=>{
 const h=pingHistory();
 h.record(30,'app;dur=1.25',{token:'private-token',y:-1,attack:true,inventory:{type:'take',id:'private-item'}});
 h.record(70,null,{destination:{x:50,y:10},skill:{type:'cast',key:'private-skill'}});
 h.record(10,null,{x:0,y:0,inventory:{type:'drop'},skill:{type:'bind'}});
 const s=h.summary(),report=pingText(s);
 assert.equal(s.samples,3);
 assert.deepEqual(s.rows,[{count:2,mid:50},{count:2,mid:50},{count:1,mid:30}]);
 assert.match(report,/P95 70/);
 assert.match(report,/1\.25.*1\/3/);
 assert.doesNotMatch(report+JSON.stringify(s),/private-|NaN|undefined/);
});

test('manual reset discards responses started before the reset, even if they arrive later',()=>{
 const nodes={},get=id=>nodes[id]??={setAttribute(){}};
 const ping=installPing(get,()=>{});
 get('pingKey').onclick();
 const stale=ping.begin();
 get('pingReset').onclick();
 assert.equal(get('pingCopy').disabled,true);
 ping.finish(ping.begin(),{},42,100);
 ping.finish(stale,{attack:true},900,1000);
 assert.equal(get('pingSamples').textContent,'1');
 assert.equal(get('pingValue').textContent,'42');
 assert.equal(get('pingAttackCount').textContent,'0');
});

test('copy uses a local text fallback without account data and clears the result on reset',async()=>{
 const nodes={},get=id=>nodes[id]??={setAttribute(){},select(){this.selected=true}};
 const ping=installPing(get,()=>{});
 get('pingKey').onclick();
 ping.finish({...ping.begin(),header:'app;dur=1.50'},{token:'private-token',x:1},115,1100);
 await get('pingCopy').onclick();
 const output=get('pingOutput');
 assert.equal(output.hidden,false);
 assert.equal(output.selected,true);
 assert.match(output.value,/115\.00.*1\.50.*113\.50/);
 assert.doesNotMatch(output.value,/private-token/);
 ping.reset();
 assert.equal(output.value,'');
 assert.equal(output.hidden,true);
 assert.equal(get('pingNote').textContent,'');
});
