// Optional local touch check. No live URLs, credentials or pre-existing saves.
// CHROMIUM_BIN=/path/to/chromium node online/cove-party-check.mjs
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {once} from 'node:events';
import {setTimeout as sleep} from 'node:timers/promises';
import {createServer} from './server.mjs';
import {study} from './skills.mjs';

const {chromium}=createRequire(import.meta.url)('playwright');
const names=['ดาว','ฟ้า','ฝน','เมฆ','ใบชา'];
const sizes=[[1024,768],[810,1080],[844,390],[390,844],[1024,768]];
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_BIN,headless:true,
  args:['--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding','--disable-background-timer-throttling']});
let db;
const server=createServer(':memory:',(_,store)=>{db=store});
const pages=[],touch=[],errors=[];
const all=fn=>Promise.all(pages.map(fn));
const tap=(p,selector)=>p.locator(selector).tap();
const check=(p,id,word,timeout=10000)=>p.waitForFunction(
  ([id,word])=>document.getElementById(id)?.textContent.includes(word),[id,word],{timeout});
async function hold(i,selector){
  const {x,y,width,height}=await pages[i].locator(selector).boundingBox();
  await touch[i].send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x+width/2,y:y+height/2}]});
}
const release=i=>touch[i].send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});

try{
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const root='http://127.0.0.1:'+server.address().port+'/';
  for(const [width,height] of sizes){
    const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true});
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(12000);
    pages.push(page);
    touch.push(await page.context().newCDPSession(page));
  }
  await all(async(p,i)=>{
    await p.goto(root);
    const login='demo'+i;
    await tap(p,'#authToggle');
    await p.fill('#login',login);
    await p.fill('#pass',randomUUID());
    await tap(p,'#authSubmit');
    await tap(p,'#grid button:first-child');
    await p.fill('#hero',names[i]);
    await tap(p,'#make button');
    await check(p,'grid',names[i]);
    // Only setup uses storage. The level 3 team spends its 20 points in VIT.
    const hero=db.load(login,0);
    hero.info.level=3;
    hero.info.stats.VIT=20;
    hero.info.hp=200;
    if(i===4)for(const skill of ['mend','bloom'])hero.info=study(hero.info,skill).info;
    db.save(hero);
    await tap(p,'#grid button:first-child');
    await check(p,'area','เมือง');
    await tap(p,'#meetKey');
  });
  const lead=pages[0],healer=pages[4];
  for(let i=1;i<5;i++){
    await lead.locator('#meetList li').filter({hasText:names[i]}).locator('button').tap();
    await tap(pages[i],'#meetYes');
    await check(lead,'meetTeam',(i+1)+'/5');
    await sleep(820); // Respect the invitation cooldown.
  }
  await tap(lead,'#meetClose');
  await tap(lead,'#menuJump');
  await tap(lead,'#coveMenu');
  await check(lead,'area','อ่าวแก้วคราม');
  await Promise.all(pages.slice(1).map(async p=>{
    await check(p,'meetRally','อ่าวแก้วคราม');
    await tap(p,'#meetRally');
    await check(p,'area','อ่าวแก้วคราม');
  }));
  await tap(lead,'#huntKey');
  await tap(lead,'#huntBoss');
  await check(lead,'huntName','ราชันปูไพลิน');
  await tap(lead,'#huntClose');
  await all(p=>tap(p,'#huntQuick'));
  await all(p=>check(p,'focusName','ราชันปูไพลิน',23000));
  await all(p=>p.locator('#huntQuick').waitFor({state:'hidden',timeout:17000}));
  const fighters=[0,1,2,3];
  await Promise.all(fighters.map(i=>hold(i,'#attack')));
  await check(healer,'huntKey','25%');
  await check(healer,'bossInfo','วง');
  await sleep(1550); // Let the telegraphed stomp land before healing.
  await hold(4,'#hotbar [data-skill=bloom]');
  await sleep(360);
  await release(4);
  await check(healer,'mana','30/40');
  await all(p=>check(p,'huntKey','ชนะ',40000));
  await Promise.all(fighters.map(release));
  await all(p=>tap(p,'#huntKey'));
  await all(p=>check(p,'huntReward','72 EXP'));
  const results=await all(async(p,i)=>{
    const {info}=db.load('demo'+i,0);
    const reward=await p.locator('#huntReward').innerText();
    assert.match(reward,/15 Gold/);
    assert.equal(await p.locator('#huntTotal').innerText(),'900');
    assert.equal(await p.locator('#huntScores li').count(),5);
    assert.ok(info.hp>0);
    assert.deepEqual([info.xp,info.gold],[72,15]);
    return {name:names[i],viewport:sizes[i],hp:info.hp,mp:info.mp,xp:info.xp,gold:info.gold};
  });
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({chromium:browser.version(),results},null,2));
}finally{
  await browser.close();
  await server[Symbol.asyncDispose]();
}
