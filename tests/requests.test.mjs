import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { clients, symbols, tags, categories, deal, matches, hint, remix, deliver, portrait, prize, nextClient, nextRequests, count } from '../src/requests/orders.js';
import { byId } from '../src/items.js';
import { stylistById } from '../src/battle/stylists.js';
import { save, loadSaveData, exportSave, importSave, ownItem } from '../src/save.js';
import { on } from '../src/events.js';

const initial = structuredClone(save);
beforeEach(() => loadSaveData(structuredClone(initial)));

function winners(client, rows) {
  const wins = [];
  for (const d of rows[0]) for (const h of rows[1]) for (const b of rows[2]) {
    const outfit = [d, h, b];
    if (matches(client, outfit).every(Boolean)) wins.push(outfit);
  }
  return wins;
}

test('the rack can always offer two entirely different solutions for each customer', () => {
  assert.equal(new Set(clients.map(c => c.id)).size, clients.length);
  for (const [id, pair] of Object.entries(tags)) {
    assert.ok(categories.includes(byId[id].cat));
    assert.equal(pair.length, 2);
    assert.ok([...pair].every(tag => symbols[tag]));
  }
  const stock = categories.map(cat => Object.keys(tags).filter(id => byId[id].cat === cat));
  for (const client of clients) {
    assert.ok(stylistById[client.id]);
    assert.equal(byId[client.hair].cat, 'hair');
    assert.equal(byId[client.shoes].cat, 'shoes');
    const wins = winners(client, stock);
    assert.ok(wins.length);
    for (const a of wins) assert.ok(wins.some(b => a.every((id, row) => id !== b[row])));
    const rack = deal(client);
    rack.forEach((row, i) => {
      assert.equal(new Set(row).size, 3);
      assert.ok(row.every(id => stock[i].includes(id)));
    });
    assert.ok(winners(client, rack).length >= 2);
  }
});

test('a tag counts once and hints can recover from any combination in at most three swaps', () => {
  assert.deepEqual(matches(clients[0], ['dress_hearts', null, null]), [true, true, false]);
  for (const client of clients) {
    const rack = deal(client);
    for (const dress of [...rack[0], null]) for (const hat of [...rack[1], null]) for (const bag of [...rack[2], null]) {
      const picks = [dress, hat, bag];
      for (let step = 0; step < 3; step++) {
        const id = hint(client, rack, picks);
        if (!id) break;
        const row = rack.findIndex(items => items.includes(id));
        assert.ok(row >= 0 && picks[row] !== id);
        picks[row] = id;
      }
      assert.ok(picks.every(Boolean));
      assert.ok(matches(client, picks).every(Boolean));
      assert.equal(hint(client, rack, picks), undefined);
    }
  }
});

test('remix only previews solved outfits, maximizes variety and never delivers or mutates the original', () => {
  for (const client of clients) {
    const rack = deal(client);
    const wins = winners(client, rack);
    assert.equal(remix(client, rack, [null, null, null]), null);
    for (const win of wins) {
      const original = win.slice();
      const alt = remix(client, rack, win);
      assert.deepEqual(win, original);
      assert.notDeepEqual(alt, original);
      assert.ok(alt.every((id, row) => rack[row].includes(id)));
      assert.ok(matches(client, alt).every(Boolean));
      const changes = picks => picks.filter((id, row) => id !== original[row]).length;
      assert.equal(changes(alt), Math.max(...wins.map(changes)));
      if (wins.some(picks => changes(picks) === changes(alt) && picks[0] !== original[0])) {
        assert.notEqual(alt[0], original[0]);
      }
    }
  }
  assert.equal(count(), 0);
  assert.equal(save.earned, initial.earned);
});

test('the album survives save transfer and restyling replaces the portrait without repaying tips', t => {
  const events = [];
  t.after(on('boutique:styled', data => events.push(data)));
  for (const [i, client] of clients.entries()) {
    assert.equal(nextClient(), i);
    const [first, second] = winners(client, deal(client));
    const item = i === clients.length - 1 ? prize : null;
    const tip = deliver(client, first);
    assert.deepEqual(tip, { first: true, coins: 35, item });
    assert.deepEqual(events.at(-1), { id: client.id, ...tip });
    first[0] = null;
    assert.ok(importSave(exportSave()));
    assert.equal(count(), i + 1);
    assert.deepEqual(deliver(client, second), { first: false, coins: 0, item: null });
    assert.deepEqual(portrait(client), second);
  }
  assert.equal(nextClient(), -1);
  assert.deepEqual(save.owned, [...initial.owned, prize]);
  assert.deepEqual(save.eq, initial.eq);
  assert.equal(save.earned, initial.earned + clients.length * 35);
});

test('choosing the second story keeps skipped clients available after reload and avoids duplicate requests', () => {
  const finish = i => deliver(clients[i], winners(clients[i], deal(clients[i]))[0]);
  finish(0);
  assert.deepEqual(nextRequests(0).map(i => clients[i].event), ['Flower parade', 'Star party']);
  finish(2);
  assert.ok(importSave(exportSave()));
  assert.equal(nextClient(), 1);
  assert.deepEqual(nextRequests(2), [1, 3]);
  assert.deepEqual(nextRequests(5), [5, 1]);
  assert.deepEqual(nextRequests(1), [1, 3]);
  for (let i = 3; i < clients.length; i++) finish(i);
  assert.deepEqual(nextRequests(0), [1]);
  assert.deepEqual(nextRequests(1), [1]);
  finish(1);
  assert.deepEqual(nextRequests(1), []);
  assert.equal(save.earned, initial.earned + clients.length * 35);
});

test('a player with the Heart Halo gets the alternate bonus only once, regardless of request order', () => {
  ownItem(prize);
  for (const client of clients.slice().reverse()) {
    const [picks] = winners(client, deal(client));
    const reward = deliver(client, picks);
    assert.equal(reward.coins, client === clients[0] ? 135 : 35);
    assert.equal(reward.item, null);
    assert.equal(deliver(client, picks).coins, 0);
  }
  assert.equal(save.earned, initial.earned + clients.length * 35 + 100);
});

test('incomplete and invalid combinations do not pay and malformed portraits never load', () => {
  const client = clients[0];
  save.styleRequests = { [client.id]: ['broken'] };
  assert.equal(portrait(client), null);
  for (const picks of [null, [], ['dress_hearts', 'hat_bow_pink'], ['dress_hearts', 'dress_hearts', 'bag_heart'],
    ['dress_ice', 'hat_tiara', 'bag_picnic'], ['dress_hearts', 'hat_bow_pink', 'unknown']]) {
    assert.equal(deliver(client, picks), null);
  }
  assert.equal(count(), 0);
  assert.deepEqual(save.owned, initial.owned);
  assert.equal(save.earned, initial.earned);
});
