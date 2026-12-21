import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {once} from 'node:events';
import {createServer} from './server.mjs';
import {clientVersion,releaseList} from './public/updates.js';
const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');

test('TEST and Pages use the same release manifest, build numbers and optional update controls',async t=>{
 const s=createServer();
 s.listen(0,'127.0.0.1');await once(s,'listening');
 t.after(()=>s.close());
 const root='http://127.0.0.1:'+s.address().port;
 for(const file of ['package.json','../package.json','../package-lock.json']){
   assert.equal(JSON.parse(read(file)).version,clientVersion);
 }
 assert.equal((await (await fetch(root+'/health')).json()).version,clientVersion);
 assert.match(read('../index.html'),/id="homeUpdates"/);
 assert.match(read('public/index.html'),/id="gameUpdates"/);
 assert.match(read('public/index.html'),/id="lobbyUpdates"/);
 for(const asset of ['releases.json','updates.js','updates.css','garden.js','cove-landscape.js','cove-creatures.js','crab-gear.js','sapphire-audio.js','meet.js','hunt.js','index.html','game.js','hero.js','hero-gait.js','hero-guard.js','guard-art.js','skill-art.js','area-guide.js','adaptive-effects.js','performance-monitor.js','cast-history.js','skill-motion.js','support-art.js','support-motion.js','support-ready.js','ailment-art.js','target-art.js','ailment-motion.js','buff-art.js','boss-art.js','charge-art.js','boss-motion.js','petnames.js','petprofile.js','town.js','portals.js','motion.js','herd-motion.js','buddy-motion.js','buddy-art.js','walk.js','ping.js','performance-timeline.js','wire.js']){
   const res=await fetch(root+(asset==='index.html'?'/':'/'+asset)+'?v='+clientVersion);
   assert.equal(res.status,200,asset);
   assert.equal(res.headers.get('cache-control'),'no-store');
   const body=await res.text();
   if(asset==='releases.json')assert.equal(releaseList(JSON.parse(body))[0].version,clientVersion);
   if(asset!=='index.html')assert.equal(body,read('public/'+asset));
 }
});
