import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as flush} from 'node:timers/promises';
import {compareVersions,releaseList,checkReleases,installUpdates,clientVersion} from './public/updates.js';

const release=(version=clientVersion)=>({
 version,date:'2026-12-19',title:'อัปเดตเกม',
 sections:[{title:'ปรับปรุง',items:['อ่านข่าวได้จากเมนูเกม']}]
});

test('version checks compare major, minor and patch numerically',()=>{
 assert.ok(compareVersions('4.10.0','4.9.12')>0);
 assert.ok(compareVersions('4.1.0','4.1.1')<0);
 assert.equal(compareVersions(clientVersion,clientVersion),0);
 assert.deepEqual(releaseList({releases:['4.10.1','4.9.9','4.10.3','5.0.0'].map(release)}).map(r=>r.version),
  ['5.0.0','4.10.3','4.10.1','4.9.9']);
});

test('malformed notes cannot trigger a reload prompt or replace valid notes',()=>{
 for(const item of [null,release('4.1.2a'),release('4.1'),release('4.02.1'),
  {...release(),date:'2026-02-30'},{...release(),sections:[{title:'a',items:[{}]}]}])
  assert.throws(()=>releaseList({releases:[item]}));
 assert.throws(()=>releaseList({releases:[release(),release()]}));
 assert.throws(()=>releaseList({releases:[]}));
});

test('check uses relative uncached release data, with bounded failure time',async()=>{
 const result=await checkReleases(async(url,options)=>{
  assert.equal(url.href,new URL('./public/releases.json',import.meta.url).href);
  assert.equal(options.cache,'no-store');
  assert.equal(options.mode,'same-origin');
  return {ok:true,json:async()=>({releases:[release()]})};
 });
 assert.equal(result[0].version,clientVersion);
 await assert.rejects(checkReleases(async()=>({ok:false})),/unavailable/);
 await assert.rejects(checkReleases((url,{signal})=>new Promise((_,reject)=>{
  signal.addEventListener('abort',()=>reject(new Error('timeout')));
 }),5),/timeout/);
});

// A tiny DOM model to check the interaction contract without a network or game.
class Tag extends EventTarget{
 constructor(tag){super();this.tag=tag;this.children=[];this.attrs=new Map()}
 setAttribute(key,value){this.attrs.set(key,value)}
 removeAttribute(key){this.attrs.delete(key)}
 toggleAttribute(key,show){if(show)this.attrs.set(key,'');else this.removeAttribute(key)}
 append(...children){this.children.push(...children)}
 replaceChildren(...children){this.children=children}
 showModal(){this.open=true}
 close(){this.open=false;this.dispatchEvent(new Event('close'))}
 get(cls){return this.className==='fdn-'+cls?this:this.children.map(el=>el.get(cls)).find(Boolean)}
}
test('notes open once on home, stay optional in game, and require explicit reload',async t=>{
 const original=new Map(),storage=new Map();
 function fake(name,value){
  original.set(name,Object.getOwnPropertyDescriptor(globalThis,name));
  Object.defineProperty(globalThis,name,{value,configurable:true});
 }
 t.after(()=>{
  for(const [name,descriptor] of original){
   if(descriptor)Object.defineProperty(globalThis,name,descriptor);
   else delete globalThis[name];
  }
 });
 let version=clientVersion,reloads=0,opens=0,closes=0;
 fake('window',new EventTarget());
 fake('document',Object.assign(new EventTarget(),{body:new Tag('body'),createElement:tag=>new Tag(tag)}));
 fake('localStorage',{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)});
 fake('location',{reload(){reloads++}});
 fake('fetch',async()=>({ok:!!version,json:async()=>({releases:[release(version)]})}));
 async function install(autoOpen){
  const btn=new Tag('button');
  installUpdates({buttons:[btn],autoOpen,onOpen(){opens++},onClose(){closes++}});
  await flush();
  return {btn,d:document.body.children.at(-1)};
 }
 const home=await install(true);
 assert.equal(home.d.open,true);
 assert.equal(home.d.get('refresh').hidden,true);
 assert.equal(home.btn.attrs.has('data-fd-unread'),false);
 home.d.get('close').onclick();
 assert.deepEqual([opens,closes],[1,1]);
 const next=await install(true);
 assert.ok(!next.d.open);
 version='99.0.1';
 const game=await install(false);
 assert.ok(!game.d.open);
 assert.ok(game.btn.attrs.has('data-fd-unread'));
 game.btn.dispatchEvent(new Event('click'));
 assert.equal(game.d.open,true);
 assert.equal(game.d.get('refresh').hidden,false);
 assert.equal(game.btn.attrs.has('data-fd-unread'),false);
 version=null;
 await game.d.get('check').onclick();
 assert.ok(game.d.get('history').children.length);
 assert.match(game.d.get('status').textContent,/ครั้งก่อน/);
 assert.equal(reloads,0);
 game.d.get('refresh').onclick();
 assert.equal(reloads,1);
});
