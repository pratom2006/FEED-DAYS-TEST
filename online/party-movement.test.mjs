import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld, CONFIG} from './server.mjs';
import {emptyBag} from './loot.mjs';
import {fresh} from './progress.mjs';

function setup(map = 'town') {
  const world = createWorld();
  const bag = emptyBag();
  bag.slots[0] = {id: 'crystal', name: 'ผลึกน้ำค้าง'};
  const leader = world.join('ดาว', null, map);
  const member = world.join('เมฆ', {id: 'guest', bag, info: fresh()}, map);
  const other = world.join('ฟ้า', null, map);
  let now = Date.now(), seq = 0;
  const read = p => world.state(p.token, now);
  const send = (p, cmd) => world.input(p.token, {seq: ++seq, ...cmd}, now);
  const tick = () => world.tick(now += CONFIG.tickMs);
  send(leader, {social: {type: 'meetInvite', group: null, peer: member.id}});
  send(member, {social: {type: 'join', key: read(member).social.invite.key}});
  const group = read(member).social.party.id;
  const rally = {travel: {group, leader: leader.id, map: 'field'}};
  if (map === 'town') send(leader, {travel: 'field'});
  return {leader, member, other, read, send, tick, rally};
}

test('rally leaves an open trade intact until the member explicitly cancels it', () => {
  const {member, other, read, send, rally} = setup();
  function trade(p, type, data = {}) {
    const current = read(p).trade;
    send(p, {trade: {type, id: current?.id, revision: current?.revision, ...data}});
  }
  trade(other, 'invite', {peer: member.id});
  trade(member, 'accept');
  trade(member, 'toggle', {itemId: 'crystal', from: 0, version: 0});
  trade(other, 'confirm');
  const before = read(member).trade, peer = read(other).trade;
  assert.equal(before.phase, 'open');
  assert.equal(before.mine.items[0].item.id, 'crystal');
  assert.equal(before.theirs.ready, true);
  send(member, rally);
  const blocked = read(member);
  assert.equal(blocked.world.map, 'town');
  assert.deepEqual(blocked.trade, before);
  assert.deepEqual(read(other).trade, peer);
  assert.equal(blocked.bag.slots[0].id, 'crystal');
  trade(member, 'cancel');
  send(member, rally);
  assert.equal(read(member).world.map, 'field');
});

test('rally preserves the seller’s open stall, quoted price and listing key', () => {
  const {member, other, read, send, rally} = setup();
  send(member, {stall: {type: 'list', from: 0, itemId: 'crystal', price: 35, version: 0}});
  const before = read(other).market;
  assert.equal(before.stores[0].seller, member.id);
  assert.equal(before.stores[0].items[0].price, 35);
  assert.ok(before.stores[0].items[0].key);
  send(member, rally);
  const blocked = read(member);
  assert.equal(blocked.world.map, 'town');
  assert.deepEqual(blocked.market, before);
  assert.deepEqual(read(other).market, before);
  assert.equal(blocked.bag.slots[0].id, 'crystal');
  send(member, {stall: {type: 'close'}});
  send(member, rally);
  assert.equal(read(member).world.map, 'field');
  assert.equal(read(other).market.stores.length, 0);
});

test('party compass follows actual walks in eight clockwise directions, including range boundaries', () => {
  const {leader, member, other, read, send, tick} = setup('field');
  const center = read(leader).players.find(p => p.id === leader.id);
  let id = 0;
  function walk(dx, dy, expected) {
    const destination = {map: 'field', id: ++id, x: center.x + dx, y: center.y + dy};
    for (let i = 0; i < 100; i++) {
      send(member, {destination});
      tick();
      const view = read(member);
      if (view.walking) continue;
      const me = view.players.find(p => p.id === member.id);
      assert.ok(Math.hypot(me.x - destination.x, me.y - destination.y) < 0.01);
      assert.deepEqual(read(leader).compass, [-1, expected]);
      const reverse = expected === 0 ? 0 : expected + ((expected - 1) % 8 < 4 ? 4 : -4);
      assert.deepEqual(view.compass, [reverse, -1]);
      assert.equal(read(other).compass, null);
      return;
    }
    assert.fail('member did not finish the walk');
  }
  const directions = [[1,0], [1,1], [0,1], [-1,1], [-1,0], [-1,-1], [0,-1], [1,-1]];
  walk(75, 0, 0);
  walk(76, 0, 1);
  for (const [i, [x, y]] of directions.entries()) {
    walk(110 * x, 110 * y, 1 + i);
    walk(251 * x, 251 * y, 9 + i);
  }
  walk(250, 0, 1);
  walk(60, 0, 0);
});
