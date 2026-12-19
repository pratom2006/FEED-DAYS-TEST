import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {createServer} from './server.mjs';
import {receiver} from './public/wire.js';

async function clients(t, names) {
  const origin = 'https://party.example.test', invite = randomUUID();
  const server = createServer(':memory:', undefined, {origin, invite});
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server[Symbol.asyncDispose]());
  const base = 'http://127.0.0.1:' + server.address().port + '/api/';
  async function post(path, body) {
    const response = await fetch(base + path, {
      method: 'POST', headers: {origin, 'Content-Type': 'application/json'},
      body: JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(5000)
    });
    assert.equal(response.status, 200, path);
    return response.json();
  }
  const result = [];
  for (const name of names) {
    const login = 'player_' + result.length;
    const {session} = await post('register', {login, password: randomUUID(), invite});
    await post('create', {session, name, slot: 0, gender: 'หญิง'});
    const {id, token} = await post('enter', {session, slot: 0});
    const wire = receiver();
    let seq = 0, social, packet;
    result.push({
      id,
      get social() {return social},
      get packet() {return packet},
      async sync(command = {}, drop = false) {
        const path = 'sync?frame=' + wire.ack + '&social=' + (social?.rev ?? -1);
        const response = await post(path, {token, seq: ++seq, ...command});
        if (drop) return; // No acknowledgement of this frame or its social revision.
        packet = response;
        const state = wire.read(packet);
        assert.equal(state.self, id);
        if (state.social) social = state.social;
        return state;
      }
    });
  }
  return result;
}

async function inviteFromTown(a, b) {
  assert.equal((await a.sync()).world.map, 'town');
  assert.equal((await b.sync()).world.map, 'town');
  await a.sync({social: {type: 'meetInvite', peer: b.id, group: null}});
  const party = a.social.party;
  assert.equal(party?.leader, a.id);
  assert.deepEqual(party.pending, [b.id]);
  assert.deepEqual(party.members.map(m => m.id), [a.id]);
  const guest = await b.sync();
  assert.equal(guest.social.party, null);
  assert.equal(guest.compass, null);
  const {from, key, remainingMs} = guest.social.invite;
  assert.equal(from.id, a.id);
  assert.ok(key && remainingMs > 0 && remainingMs <= 30000);
  return {key, group: party.id};
}

test('HTTP town invite requires acceptance, survives a lost response and keeps the party compass private', async t => {
  const [a, b, outsider] = await clients(t, ['ดาว', 'เมฆ', 'ฟ้า']);
  const {key, group} = await inviteFromTown(a, b);
  const publicView = await outsider.sync();
  assert.equal(publicView.social.invite, null);
  assert.equal(publicView.social.party, null);
  assert.equal(publicView.compass, null);
  assert.ok(!JSON.stringify(outsider.packet).includes(key));

  await b.sync({social: {type: 'join', key}}, true);
  const recovered = await b.sync();
  assert.equal(b.packet.base, 0);
  assert.equal(recovered.social.invite, null);
  assert.equal(recovered.social.party.id, group);
  assert.ok(!Object.hasOwn(recovered.social.party, 'pending'));
  assert.deepEqual(recovered.social.party.members.map(m => m.id), [a.id, b.id]);
  assert.deepEqual(recovered.compass, [0, -1]);
  const leader = await a.sync();
  assert.deepEqual(leader.social.party.pending, []);
  assert.deepEqual(leader.compass, [-1, 0]);
  assert.equal((await b.sync()).social, undefined);
  assert.ok(!Object.hasOwn(b.packet.set, 'compass'));

  const text = 'เจอกันที่ทุ่งแสงจันทร์';
  await a.sync({social: {type: 'party', group, text}});
  await a.sync({travel: 'meadow'});
  const waiting = await b.sync();
  assert.equal(waiting.world.map, 'town');
  assert.equal(waiting.social.chat.at(-1).text, text);
  assert.deepEqual(waiting.compass, [-1, -1]);
  assert.equal(waiting.partyVitals.find(v => v.id === a.id).map, 'meadow');
  const travel = {group, leader: a.id, map: 'meadow'};
  const denied = await outsider.sync({travel});
  assert.equal(denied.world.map, 'town');
  assert.equal(denied.partyVitals, null);
  assert.equal(denied.compass, null);
  assert.equal(outsider.social.party, null);
  assert.deepEqual(outsider.social.chat, []);
  assert.ok(!JSON.stringify(outsider.packet).includes(group));

  const reunited = await b.sync({travel});
  assert.equal(reunited.world.map, 'meadow');
  assert.equal(b.packet.base, 0);
  assert.deepEqual(reunited.compass, [0, -1]);
  assert.deepEqual((await a.sync()).compass, [-1, 0]);
  const alone = await outsider.sync();
  assert.deepEqual(alone.roster.map(p => p.id), [outsider.id]);
  assert.equal(alone.partyVitals, null);
  assert.equal(alone.compass, null);
});

test('HTTP rally stays in place when the displayed destination, party or leader is stale', async t => {
  const [a, b] = await clients(t, ['ดิน', 'น้ำ']);
  const {key, group} = await inviteFromTown(a, b);
  await b.sync({social: {type: 'join', key}});
  await a.sync({travel: 'meadow'});
  const original = {group, leader: a.id, map: 'meadow'};
  assert.equal((await b.sync()).partyVitals[0].map, original.map);
  await a.sync({travel: 'field'});
  const current = {...original, map: 'field'};
  for (const travel of [original, {...current, group: randomUUID()}, {...current, leader: b.id}]) {
    const view = await b.sync({travel});
    assert.equal(view.world.map, 'town');
    assert.deepEqual(view.compass, [-1, -1]);
  }
  await a.sync({social: {type: 'leave'}});
  const after = await b.sync({travel: current});
  assert.equal(after.world.map, 'town');
  assert.equal(b.social.party.leader, b.id);
  const left = await b.sync({social: {type: 'leave'}});
  assert.equal(left.social.party, null);
  assert.equal(left.compass, null);
  assert.equal(left.partyVitals, null);
  assert.equal((await b.sync({travel: current})).world.map, 'town');
});
