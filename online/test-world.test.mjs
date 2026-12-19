import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {createServer, CONFIG} from './server.mjs';
import {receiver} from './public/wire.js';

async function withServer(path, run) {
  const server = createServer(path);
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port + '/api/';
    const post = async (route, body) => {
      const response = await fetch(base + route, {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(5000)
      });
      assert.equal(response.status, 200, route);
      return response.json();
    };
    return await run(post);
  } finally {
    await server[Symbol.asyncDispose]();
  }
}

async function enter(post, {login, hero}, register) {
  const account = await post(register ? 'register' : 'login', {login, password: 'local-test'});
  const {session} = account;
  const profile = register ? await post('create', {session, ...hero}) : account;
  assert.deepEqual(profile.heroes, [hero]);
  const {id, token} = await post('enter', {session, slot: hero.slot});
  const stream = receiver();
  let seq = 0;
  return {
    id,
    async sync(command = {}) {
      const frame = await post('sync?frame=' + stream.ack, {token, seq: ++seq, ...command});
      const state = stream.read(frame);
      assert.equal(state.self, id);
      return state;
    },
    async leave() {
      assert.equal((await post('leave', {token})).ok, true);
    }
  };
}

test('two HTTP clients share town, chat and movement, then restore separate heroes after restart', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'feed-days-world-'));
  t.after(() => rm(dir, {recursive: true, force: true}));
  const path = join(dir, 'world.sqlite');
  const first = {login: 'player_a', hero: {slot: 0, name: 'ดาว', gender: 'หญิง'}};
  const second = {login: 'player_b', hero: {slot: 4, name: 'เมฆ', gender: 'ชาย'}};

  const ids = await withServer(path, async post => {
    const a = await enter(post, first, true);
    const b = await enter(post, second, true);
    const town = await a.sync();
    assert.equal(town.world.map, 'town');
    assert.equal(town.players.find(p => p.id === b.id)?.name, second.hero.name);
    await a.sync({social: {type: 'map', text: 'ไปทุ่งหญ้ากัน'}});
    const reply = await b.sync();
    assert.equal(reply.world.map, 'town');
    assert.equal(reply.players.find(p => p.id === a.id)?.name, first.hero.name);
    assert.equal(reply.social.chat.at(-1).from.id, a.id);
    assert.equal(reply.social.chat.at(-1).text, 'ไปทุ่งหญ้ากัน');

    // Change one hero's saved settings entirely through the public protocol.
    assert.equal(town.bag.auto, false);
    const updated = await a.sync({inventory: {type: 'auto', version: town.bagVersion, enabled: true}});
    assert.equal(updated.bag.auto, true);
    assert.equal((await a.sync({travel: 'meadow'})).world.map, 'meadow');
    assert.deepEqual((await b.sync()).roster.map(p => p.id), [b.id]);
    const meadow = await b.sync({travel: 'meadow'});
    assert.equal(meadow.world.map, 'meadow');
    const observedX = state => state.players.find(p => p.id === a.id).x;
    const initialX = observedX(meadow);
    let x = initialX;
    for (let i = 0; i < 20 && x === initialX; i++) {
      await a.sync({x: 1});
      await wait(CONFIG.tickMs);
      x = observedX(await b.sync());
    }
    assert.ok(x > initialX, 'second client should see the first move east');
    await a.leave();
    assert.deepEqual((await b.sync()).roster.map(p => p.id), [b.id]);
    await b.leave();
    return [a.id, b.id];
  });

  await withServer(path, async post => {
    const a = await enter(post, first, false);
    const b = await enter(post, second, false);
    assert.deepEqual([a.id, b.id], ids);
    const restored = await a.sync();
    assert.equal(restored.world.map, 'town');
    assert.equal(restored.bag.auto, true);
    assert.equal((await b.sync()).bag.auto, false);
    await a.leave();
    await b.leave();
  });
});
