import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {setTimeout as sleep} from 'node:timers/promises';
import {createServer} from './server.mjs';

// Minimal DOM harness, using the unmodified client and real HTTP handlers.
function client(base){
  function element(){
    return {style:{},children:[],append(b){this.children.push(b)},
      appendChild(b){this.append(b);return b},replaceChildren(){this.children=[]},
      setAttribute(k,v){this[k]=v},focus(){},getContext(){return {}}};
  }
  const html=readFileSync('public/index.html','utf8');
  const els=Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],element()]));
  els.stick.firstElementChild=element();
  const document={getElementById:id=>els[id],createElement:element,
    querySelector:element,addEventListener(){}};
  const context={document,window:{addEventListener(){}},setTimeout,clearTimeout,
    requestAnimationFrame(){},fetch:(url,opts)=>fetch(base+url,opts)};
  vm.runInNewContext(readFileSync('public/game.js','utf8'),context);
  return els;
}
async function waitFor(fn){
  for(let i=0;i<100;i++){if(fn())return;await sleep(20)}
  assert.fail('Timed out waiting for client state');
}
test('two simulated touch clients: register, create, enter, swap, exit and sign in again',async t=>{
  const s=createServer();
  await new Promise(r=>s.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+s.address().port;
  const a=client(base),b=client(base);
  t.after(()=>{a.exit.onclick();b.exit.onclick();s.close()});
  const event=value=>({preventDefault(){},submitter:{value}});
  for(const [index,c] of [a,b].entries()){
    c.login.value='user'+index;c.pass.value='demo-only';
    await c.join.onsubmit(event('register'));
    assert.equal(c.grid.children.length,6);
    await c.grid.children[0].onclick();
    c.hero.value='ผู้เล่น'+index;c.gender.value='หญิง';
    await c.make.onsubmit(event());
    await c.grid.children[0].onclick();
    await waitFor(()=>c.team.children.length===3);
    for(const i of [0,2]){
      c.team.children[i].onclick();
      await waitFor(()=>c.team.children[i]['aria-pressed']==='true');
      assert.equal(c.team.children.filter(x=>x['aria-pressed']==='true').length,1);
    }
  }
  await waitFor(()=>a.count.textContent==='ผู้เล่น 2');
  assert.equal(a.area.textContent,'เมือง');
  const map=await fetch(base+'/town.webp');
  assert.equal(map.headers.get('content-type'),'image/webp');
  assert.deepEqual(Buffer.from(await map.arrayBuffer()),readFileSync('../assets/maps/town-v200.webp'));
  b.travel.onclick();
  await waitFor(()=>b.area.textContent==='ลานฝึก'&&a.count.textContent==='ผู้เล่น 1');
  b.travel.onclick();
  await waitFor(()=>b.area.textContent==='เมือง'&&a.count.textContent==='ผู้เล่น 2');
  b.exit.onclick();
  b.pass.value='demo-only';
  await b.join.onsubmit(event('login'));
  assert.match(b.grid.children[0].textContent,/ผู้เล่น1/);
  await waitFor(()=>a.count.textContent==='ผู้เล่น 1');
});
