import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {createServer, CONFIG} from './server.mjs';
import {study} from './skills.mjs';
import {supportTargets} from './public/support-ready.js';
import {receiver} from './public/wire.js';

async function clients(t, names, initialize, beforeEnter) {
  const origin = 'https://party.example.test', invite = randomUUID();
  const server = createServer(':memory:', initialize, {origin, invite});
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
    beforeEnter?.(login);
    const {id, token} = await post('enter', {session, slot: 0});
    const wire = receiver();
    let seq = 0, social, packet;
    result.push({
      id,
      get sequence() {return seq},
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

test('HTTP boss marks stay private, survive a lost frame and never force a member to lock', async t => {
  const [a, b, outsider] = await clients(t, ['ดาว', 'เมฆ', 'ฟ้า']);
  const {key, group} = await inviteFromTown(a, b);
  await b.sync({social: {type: 'join', key}});
  const mark = {type: 'mark', group, target: 'boss'};
  assert.equal((await a.sync({hunt: mark})).hunt, null, 'no hunting in town');
  await a.sync({travel: 'meadow'});
  await outsider.sync({travel: 'meadow'});
  assert.equal((await a.sync({hunt: {...mark, group: randomUUID()}})).hunt, null);
  await a.sync({hunt: mark}, true);
  const restored = await a.sync();
  assert.equal(a.packet.base, 0);
  const {hunt} = restored;
  assert.equal(hunt.status, 'active');
  assert.equal(hunt.kind, 3);
  assert.equal(hunt.hp, restored.bossState[2]);
  assert.equal(hunt.maxHP, restored.world.species[3].hp);
  assert.deepEqual(hunt.damage, [0, 0]);
  assert.equal((await b.sync()).hunt, null, 'the other map sees no mark');
  const lock = {type: 'lock', group, serial: hunt.serial};
  const stranger = await outsider.sync({hunt: lock});
  assert.equal(stranger.hunt, null);
  assert.equal(stranger.target, null);
  assert.ok(!JSON.stringify(outsider.packet).includes(group));
  const guest = await b.sync({travel: 'meadow'});
  assert.equal(guest.hunt.serial, hunt.serial);
  assert.equal(guest.target, null);
  assert.equal((await b.sync({hunt: lock})).target, null, 'boss is beyond ordinary selection range');
  const clear = {...lock, type: 'clear'};
  assert.equal((await b.sync({hunt: clear})).hunt.serial, hunt.serial);
  assert.equal((await a.sync({hunt: {...clear, group: randomUUID()}})).hunt.serial, hunt.serial);
  assert.equal((await a.sync({hunt: clear})).hunt, null);
  await b.sync({}, true);
  assert.equal((await b.sync()).hunt, null);
  assert.equal(b.packet.base, 0);
  assert.equal(b.packet.set.hunt, null, 'full baseline forgets the previous mark');
  await b.sync();
  assert.ok(!Object.hasOwn(b.packet.set, 'hunt'), 'no repeat transmission for unchanged null state');
});

test('HTTP hunt commands bind to the displayed mark and stop when leadership changes', async t => {
  const [a, b] = await clients(t, ['ดิน', 'น้ำ']);
  const {key, group} = await inviteFromTown(a, b);
  await b.sync({social: {type: 'join', key}});
  await a.sync({travel: 'meadow'});
  await b.sync({travel: 'meadow'});
  const mark = target => ({hunt: {type: 'mark', group, target}});
  await b.sync({target: 2});
  assert.equal((await b.sync(mark(2))).hunt, null, 'members cannot mark their own target');
  await a.sync({target: 1});
  assert.equal((await a.sync(mark(2))).hunt, null, 'leader must select this creature first');
  const first = (await a.sync(mark(1))).hunt;
  assert.equal(first.id, 1);
  assert.equal((await a.sync(mark(1))).hunt.serial, first.serial, 'a repeated mark keeps the hunt');
  const watcher = await b.sync();
  assert.equal(watcher.hunt.serial, first.serial);
  assert.equal(watcher.target, 2, 'marking a target preserves other selections');
  const clear = {type: 'clear', group, serial: first.serial};
  await a.sync({hunt: clear});
  await b.sync();
  assert.equal(b.packet.set.hunt, null, 'delta clears a previously visible hunt');
  await a.sync({target: 3});
  const next = (await a.sync(mark(3))).hunt;
  assert.equal(next.id, 3);
  assert.notEqual(next.serial, first.serial);
  assert.equal((await a.sync({hunt: clear})).hunt.serial, next.serial);
  const lock = {type: 'lock', group, serial: next.serial};
  for (const stale of [{...lock, serial: first.serial}, {...lock, group: randomUUID()}]) {
    assert.equal((await b.sync({hunt: stale})).target, 2);
  }
  assert.equal((await b.sync({hunt: lock})).target, 3);
  const former = await a.sync({social: {type: 'leave'}});
  assert.equal(former.hunt, null);
  const promoted = await b.sync();
  assert.equal(promoted.social.party.leader, b.id);
  assert.equal(promoted.hunt, null);
  assert.equal(b.packet.set.hunt, null);
  await b.sync({target: null});
  assert.equal((await b.sync({hunt: lock})).target, null);
});

async function trainingParty(t, initialize) {
  const [a, b, outsider] = await clients(t, ['ดาว', 'เมฆ', 'ฟ้า'], initialize);
  const {key, group} = await inviteFromTown(a, b);
  await b.sync({social: {type: 'join', key}});
  const before = await a.sync({travel: 'field'});
  await b.sync({travel: 'field'});
  await outsider.sync({travel: 'field'});
  const practice = {type: 'practice', enabled: true, group};
  const cast = (slot, key, ally) => ({type: 'cast', slot, key, practice: true, group, ally});
  return {a, b, outsider, before, practice, cast};
}

test('HTTP training shares support effects only with the party and a lost reply cannot double-spend MP', async t => {
  const {a, b, outsider, before, practice, cast} = await trainingParty(t);
  const {power, mp} = before.progress;
  const wrongGroup = randomUUID();
  const stale = await a.sync({skill: {...practice, group: wrongGroup}});
  assert.ok(!stale.skills.practice);
  assert.deepEqual(stale.skills.bar, before.skills.bar);
  for (const player of [a, b]) {
    const state = await player.sync({skill: practice});
    assert.equal(state.skills.practice, true);
    assert.deepEqual(state.skills.bar, ['mend', 'bloom', 'rally', 'ward', 'flow', 'renew', 'spring', 'shield']);
  }
  const rally = cast(2, 'rally');
  const denied = await a.sync({skill: {...rally, group: wrongGroup}});
  assert.equal(denied.progress.mp, mp);
  assert.equal((await b.sync()).progress.power, power);
  await a.sync({skill: rally}, true);
  const restored = await a.sync();
  assert.equal(a.packet.base, 0);
  assert.equal(restored.progress.mp, mp - 8);
  assert.equal(restored.progress.power, power + 5);
  assert.equal((await b.sync()).progress.power, power + 5);
  assert.equal((await a.sync({skill: rally})).progress.mp, mp - 8);

  const stranger = await outsider.sync({skill: practice});
  assert.ok(!stranger.skills.practice);
  assert.equal(stranger.partyVitals, null);
  assert.equal(stranger.progress.power, power);
  assert.ok(!JSON.stringify(outsider.packet).includes(practice.group));
  assert.equal((await b.sync({skill: cast(4, 'flow', outsider.id)})).progress.mp, mp);
  const giver = await b.sync({skill: cast(4, 'flow', a.id)});
  assert.equal(giver.progress.mp, mp - 10);
  const receiver = await a.sync();
  assert.equal(receiver.progress.mp, receiver.progress.maxMP);
  for (const state of [giver, receiver]) {
    assert.ok(state.skills.known.every(s => s.xp === 0), 'practice grants no mastery');
  }
  for (const player of [a, b]) {
    const off = await player.sync({skill: {...practice, enabled: false}});
    assert.ok(!off.skills.practice);
    assert.deepEqual(off.skills.bar, before.skills.bar);
    assert.deepEqual(off.skills.known, before.skills.known);
  }
});

test('HTTP practice spring pulses once per interval despite a lost response, replay and kit change', async t => {
  t.mock.timers.enable({apis: ['Date'], now: Date.now()});
  let tick;
  const {a, b, outsider, before, practice, cast} = await trainingParty(t, world => {tick = world.tick});
  const {mp} = before.progress;
  for (const player of [a, b]) await player.sync({skill: practice});
  const skill = cast(6, 'spring');
  const denied = await a.sync({skill});
  assert.equal(denied.progress.mp, mp, 'no ally needs mana');
  assert.equal(denied.skills.known.find(s => s.key === 'spring').wait, 0);
  assert.equal((await b.sync({skill: cast(2, 'rally')})).progress.mp, mp - 8);
  await a.sync({skill}, true);
  const replay = await a.sync({skill, seq: a.sequence});
  assert.equal(a.packet.base, 0);
  assert.equal(replay.progress.mp, mp - 12);
  assert.deepEqual(replay.partyVitals.find(v => v.id === b.id).spring, [2, 10]);
  assert.equal(replay.partyVitals.find(v => v.id === a.id).spring, undefined);
  assert.equal((await outsider.sync()).partyVitals, null);

  await a.sync({skill: {...practice, enabled: false}});
  await a.sync({skill: practice});
  const retry = await a.sync({skill});
  assert.equal(retry.progress.mp, mp - 12);
  assert.ok(retry.skills.known.find(s => s.key === 'spring').wait > 0);
  for (const deficit of [8, 6, 4, 2, 0]) {
    t.mock.timers.tick(1999);
    tick();
    assert.equal((await b.sync()).progress.mp, mp - deficit);
    t.mock.timers.tick(1);
    tick();
    const recipient = await b.sync();
    assert.equal(recipient.progress.mp, mp - Math.max(0, deficit - 2));
    assert.equal(recipient.partyVitals.find(v => v.id === b.id).mp, recipient.progress.mp);
  }
  const finished = await a.sync();
  assert.equal(finished.partyVitals.find(v => v.id === b.id).spring, undefined);
  assert.equal(finished.progress.mp, mp - 12);
  assert.ok(finished.skills.known.every(s => s.xp === 0));
  const off = await a.sync({skill: {...practice, enabled: false}});
  assert.deepEqual(off.skills, before.skills);
});

test('HTTP late practice casts cannot cross map boundaries or unlock skills in the meadow', async t => {
  const {a, b, before, practice, cast} = await trainingParty(t);
  for (const player of [a, b]) {
    assert.equal((await player.sync({skill: practice})).skills.practice, true);
  }
  const late = cast(3, 'ward');
  for (const player of [a, b]) {
    const state = await player.sync({travel: 'meadow'});
    assert.equal(state.world.map, 'meadow');
    assert.ok(!state.skills.practice);
    assert.deepEqual(state.skills.bar, before.skills.bar);
  }
  assert.ok(!(await a.sync({skill: practice})).skills.practice);
  const sender = await a.sync({skill: late});
  assert.equal(sender.progress.mp, before.progress.mp);
  for (const state of [sender, await b.sync()]) {
    assert.equal(state.progress.defense, before.progress.defense);
    assert.deepEqual(state.skills.known, before.skills.known);
  }
});

test('HTTP slot eight grants personal shields once and sends only the remaining pool to party members', async t => {
  t.mock.timers.enable({apis: ['Date'], now: Date.now()});
  let tick;
  const {a, b, outsider, before, practice, cast} = await trainingParty(t, world => {tick = world.tick});
  const {hp, mp} = before.progress;
  const skill = cast(7, 'shield');
  for (const player of [a, b]) await player.sync({skill: practice});
  const invalid = await a.sync({skill: {...skill, slot: 6}});
  assert.equal(invalid.progress.mp, mp);
  assert.ok(invalid.partyVitals.every(v => !v.shield));

  await a.sync({skill: {...skill, amount: 999, duration: 999999, ally: outsider.id}}, true);
  const replay = await a.sync({skill, seq: a.sequence});
  assert.equal(a.packet.base, 0);
  assert.equal(replay.progress.mp, mp - 10);
  assert.deepEqual(replay.partyVitals.map(v => v.shield), [[18, 12], [18, 12]]);
  const card = replay.skills.known[7];
  assert.deepEqual([card.key, card.wait, card.xp, card.target], ['shield', 20, 0, 'party']);
  assert.equal((await b.sync({skill})).progress.mp, mp);
  assert.equal((await outsider.sync()).partyVitals, null);
  assert.ok(!JSON.stringify(outsider.packet).includes('shield'));

  // The second player walks from x=373 into reach of the training monster.
  await b.sync({x: 1});
  for (let i = 0; i < 18; i++) tick();
  const hit = await b.sync({attack: true});
  assert.equal(hit.progress.hp, hp);
  assert.equal(hit.monster.hp, 50);
  assert.deepEqual(hit.partyVitals.map(v => v.shield), [[18, 12], [14, 12]]);
  assert.deepEqual((await a.sync()).partyVitals.map(v => v.shield), [[18, 12], [14, 12]]);
  assert.ok(a.packet.set.partyVitals);
  await a.sync({skill: {...practice, enabled: false}});
  t.mock.timers.tick(12000);
  const expired = await a.sync({skill: practice});
  assert.ok(expired.partyVitals.every(v => !v.shield));
  assert.equal(expired.skills.known[7].wait, 8);
  assert.equal((await a.sync({skill})).progress.mp, mp - 10);
});

test('HTTP training status updates are private and a lost cleanse reply spends MP only once', async t => {
  t.mock.timers.enable({apis: ['Date'], now: Date.now()});
  let tick;
  const {a, b, outsider, before, practice, cast} = await trainingParty(t, world => {tick = world.tick});
  const {group} = practice;
  const cleanse = cast(4, 'cleanse');
  await a.sync({skill: {...practice, cleanse: true}});
  await b.sync({skill: practice});
  const drill = {type: 'drill', group, status: 'poison'};
  const injected = await outsider.sync({skill: {...drill, ally: b.id}});
  assert.equal(injected.progress.ailments, undefined);
  assert.equal((await b.sync()).progress.ailments, undefined);
  const self = await b.sync({skill: {...drill, ally: a.id, duration: 99999}});
  assert.deepEqual(self.progress.ailments, {poison: 6});
  t.mock.timers.tick(2000);
  tick();
  const seen = await a.sync();
  assert.deepEqual(seen.partyVitals[1].ailments, {poison: 4});
  assert.equal(seen.progress.ailments, undefined);
  assert.equal(seen.partyVitals[1].hp, before.progress.hp - 3);
  assert.equal((await outsider.sync()).partyVitals, null);
  assert.ok(!JSON.stringify(outsider.packet).includes('ailments'));

  await a.sync({skill: cleanse}, true);
  const restored = await a.sync({skill: cleanse, seq: a.sequence});
  assert.equal(a.packet.base, 0);
  assert.equal(restored.progress.mp, before.progress.mp - 8);
  assert.equal(restored.skills.known[4].wait, 12);
  assert.equal(restored.partyVitals[1].ailments, undefined);
  assert.equal((await b.sync()).progress.ailments, undefined);
  assert.ok(b.packet.set.progress);
  t.mock.timers.tick(4000);
  tick();
  assert.equal((await b.sync()).progress.hp, before.progress.hp - 3);
  await a.sync({skill: practice});
  const stale = await a.sync({skill: cleanse});
  assert.equal(stale.skills.bar[4], 'flow');
  assert.equal(stale.progress.mp, before.progress.mp - 8);
});

test('HTTP Unique lesson survives a lost acceptance response and cannot be replayed', async t => {
  let db;
  const [teacher, student, observer] = await clients(t, ['ดาว', 'เมฆ', 'ฟ้า'],
    (_, store) => {db = store}, login => {
      if (login !== 'player_0') return;
      const hero = db.load(login, 0);
      assert.equal(db.saveRewards([hero], hero.id, Date.now()), true);
    });
  const lesson = (action, params = {}) => ({skill: {type: 'lineage', action, ...params}});
  const {key, group} = await inviteFromTown(teacher, student);
  await student.sync({social: {type: 'join', key}});
  assert.equal((await teacher.sync(lesson('learn'))).lineage.role, 'original');
  const sent = await teacher.sync(lesson('offer', {group, peer: student.id}));
  const {id} = sent.lineage.outgoing;
  assert.equal((await student.sync()).lineage.incoming.id, id);
  assert.deepEqual((await observer.sync(lesson('accept', {id}))).lineage, {claimed:true});
  assert.ok(!JSON.stringify(observer.packet).includes(id));
  await student.sync(lesson('accept', {id}), true);
  const recovered = await student.sync(lesson('accept', {id, role: 'original'}));
  assert.equal(student.packet.base, 0);
  assert.equal(recovered.lineage.role, 'heir');
  assert.equal(recovered.lineage.master, 'ดาว');
  assert.deepEqual(recovered.skills.known.map(s => [s.key,s.amount,s.xp]), [['lunar',28,0]]);
  assert.equal((await teacher.sync()).lineage.used, true);
  assert.equal(db.load('player_1',0).info.book.known.lunar.role, 'heir');
  assert.equal(db.load('player_2',0).info.book, undefined);
});

test('five HTTP players hunt the Sapphire Crab, heal the party and each keep one share', async t => {
  // Step the actual server interval. All five clients use their own account,
  // session, input sequence and delta baseline. No monster state is injected.
  t.mock.timers.enable({apis: ['Date', 'setInterval'], now: Date.now()});
  function advance(ms) {
    for (let elapsed = 0; elapsed < ms; elapsed += CONFIG.tickMs) t.mock.timers.tick(CONFIG.tickMs);
  }
  const names = ['ดาว', 'เมฆ', 'ฝน', 'ใบชา', 'ฟ้า'];
  let db;
  const squad = await clients(t, names, (_, store) => {db = store}, login => {
    const hero = db.load(login, 0);
    hero.info.level = 3;
    hero.info.stats.VIT = 20;
    hero.info.hp = 200;
    if (login === 'player_4') {
      for (const skill of ['mend', 'bloom']) hero.info = study(hero.info, skill).info;
    }
    db.save(hero);
  });
  const lead = squad[0], healer = squad[4], fighters = squad.slice(0, 4);
  const sync = (cmd = {}) => Promise.all(squad.map(p => p.sync(cmd)));
  let group = null;
  for (const guest of squad.slice(1)) {
    advance(900);
    await lead.sync({social: {type: 'meetInvite', peer: guest.id, group}});
    group = lead.social.party.id;
    await guest.sync();
    await guest.sync({social: {type: 'join', key: guest.social.invite.key}});
  }
  await lead.sync({travel: 'cove'});
  const {hunt} = await lead.sync({hunt: {type: 'mark', group, target: 'boss'}});
  assert.equal(hunt.hp, 900);
  for (const guest of squad.slice(1)) await guest.sync({travel: {group, leader: lead.id, map: 'cove'}});
  const destination = {id: 1, map: 'cove', mark: hunt.serial, group};
  let views;
  for (let i = 0; i < 60; i++) {
    views = await sync({destination});
    if (views.every(s => s.targetInRange)) break;
    advance(200);
  }
  assert.ok(views.every(s => s.target === hunt.id && s.targetInRange && s.hunt.near === 5));
  const targetLife = views[0].lives[hunt.id] ?? 1;
  const attack = {attack: true, expectTarget: hunt.id, targetLife};
  const warnings = new Set();
  let healing = 0;
  for (let round = 0; round < 130 && views[0].hunt.hp; round++) {
    const s = views[4];
    if (s.bossWarning) {
      const kind = s.bossWarning.kind ?? 'stomp';
      warnings.add(kind);
      if (kind === 'moon') assert.ok(s.hunt.hp <= hunt.maxHP / 2);
      // Ally danger must match each recipient's own ring, excluding self.
      const atRisk = views.reduce((bits, v, i) => bits | (v.bossWarning.inside ? 1 << i : 0), 0);
      for (const [i, v] of views.entries()) {
        assert.equal(v.bossWarning.id, s.bossWarning.id);
        assert.equal(v.partyDanger ?? 0, atRisk & ~(1 << i));
        assert.equal(v.hunt.guard, true);
      }
    }
    if (!healing && s.bossImpact) {
      const card = s.skills.known.find(c => c.key === 'bloom');
      const preview = supportTargets(s, healer.social.party, card);
      assert.equal(preview.heals.length, 5);
      const bloom = {type: 'cast', key: 'bloom', slot: 1, group};
      // Lose the cast response and repeat the same command. No second charge.
      await healer.sync({skill: bloom}, true);
      const after = await healer.sync({skill: bloom, seq: healer.sequence});
      assert.equal(after.progress.mp, s.progress.mp - card.mp);
      for (const gain of preview.heals) {
        assert.equal(after.partyVitals.find(v => v.id === gain.id).hp, gain.current + gain.hp);
      }
      const ally = after.partyVitals.find(v => v.id !== healer.id && v.hp < v.maxHP);
      assert.ok(ally);
      const mend = {type: 'cast', key: 'mend', slot: 0, ally: ally.id, group};
      const next = await healer.sync({skill: mend});
      assert.equal(next.progress.mp, after.progress.mp - 6);
      assert.equal(next.partyVitals.find(v => v.id === ally.id).hp, ally.maxHP);
      // Only actual recovery on the other four players counts as support.
      healing = next.partyVitals.slice(0, 4).reduce((sum, v, i) => sum + v.hp - s.partyVitals[i].hp, 0);
      assert.ok(healing > 0);
    }
    if (round % 3 === 0) for (const p of fighters) await p.sync(attack);
    advance(200);
    views = await sync();
  }
  assert.ok(warnings.has('stomp') && warnings.has('moon') && healing > 0);
  for (const [i, s] of views.entries()) {
    assert.equal(s.hunt.status, 'won');
    assert.equal(s.hunt.near, 5);
    assert.deepEqual(s.hunt.roster.map(p => p.name), names);
    assert.equal(s.hunt.damage.reduce((sum, n) => sum + n, 0), 900);
    assert.ok(s.hunt.damage.slice(0, 4).every(n => n > 0));
    assert.equal(s.hunt.damage[4], 0);
    assert.equal(s.hunt.support[4][0], healing);
    assert.equal(s.target, null);
    assert.ok(!s.bossWarning && !s.bossImpact && !s.bossTarget);
    assert.equal(s.hunt.guard, false);
    assert.deepEqual([s.hunt.xp, s.hunt.gold], [72, 15]);
    assert.equal(s.rewards.length, 1);
    assert.equal(s.rewards[0].mob, 'ราชันปูไพลิน');
    const {info} = db.load('player_' + i, 0);
    assert.deepEqual([info.xp, info.gold], [72, 15]);
  }
  const repeated = await sync(attack);
  assert.ok(repeated.every(s => s.progress.xp === 72 && s.progress.gold === 15 && s.rewards.length === 1));
  advance(12000);
  assert.ok((await sync()).every(s => s.hunt === null && s.bossState[2] === 0));
});
