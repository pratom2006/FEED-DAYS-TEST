'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const files = ['config', 'input', 'town', 'navigation', 'game'].map(n => `scripts/${n}.js`);
const context = vm.createContext({window:{}});
for (const p of [files[0], files[2], files[3]]) new vm.Script(read(p), {filename:p}).runInContext(context);
const q = context.window.FEED_DAYS_QA;
const spawn = {x:1024,y:1800};
test('legacy scripts parse; active game has no retired sprite loader', () => {
  for (const p of files) new vm.Script(read(p), {filename:p});
  const html = read('classic.html');
  assert.ok(!html.includes('starter-art.js'));
  assert.ok(html.includes('function drawPlayer()'));
});
test('retired player sprite assets are absent', () => {
  for (const p of ['assets/characters/male.png','assets/characters/female.png','assets/starter-male.png','assets/starter-female.png','assets/player_male_walk_hd.png','assets/FEED_DAYS_Male_Walk_4x4.png','starter-art.js']) {
    assert.ok(!fs.existsSync(path.join(root,p)),p);
  }
});
test('spawn and collision geometry', () => {
  assert.ok(q.walkable(spawn.x,spawn.y));
  for (const [x,y] of [[1024,1024],[100,100],[590,575],[-1,1024]]) assert.equal(q.walkable(x,y),false);
  assert.equal(q.route(spawn,{x:1024,y:1024}),null);
});
for (const [name,goal] of [['north',{x:1024,y:165}],['south',{x:1024,y:1880}],['east',{x:1895,y:1024}],['west',{x:155,y:1024}]]) {
  test('walkable route to '+name+' exit', () => {
    const route=q.route(spawn,goal);
    assert.ok(route && route.length);
    assert.equal(route.at(-1).x,goal.x); assert.equal(route.at(-1).y,goal.y);
    route.forEach((p,i)=>assert.ok(q.visible(i?route[i-1]:spawn,p)));
  });
}

test('launcher keeps the three routes under the Pages project path', () => {
  const home = read('index.html');
  const base = new URL('https://example.test/FEED-DAYS-TEST/');
  for (const [name,marker] of [['play/', './start.js'], ['classic.html','id="login"'], ['online/public/fitting.html','id="stage"']]) {
    assert.ok(home.includes('href="./' + name + '"'), name);
    assert.equal(new URL('./' + name, base).pathname, base.pathname + name);
    assert.ok(read(name.endsWith('/') ? name + 'index.html' : name).includes(marker), marker);
  }
  assert.equal(JSON.parse(read('manifest.webmanifest')).start_url, './');
});
test('Classic retains its save key and its combined scripts still parse in document order', () => {
  const page = read('classic.html');
  assert.ok(page.includes('feed_days_realm_v01'));
  const scripts = [...page.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  const source = scripts.map(([,attrs,inline]) => {
    const url = attrs.match(/\bsrc=["']([^"']+)/i)?.[1];
    return url ? read(url.split('?')[0]) : inline;
  });
  assert.ok(source.length >= 42);
  new vm.Script(source.join('\n;\n'));
});
