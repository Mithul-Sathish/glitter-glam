import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { on } from '../src/events.js';
import { byId } from '../src/items.js';
import { save, loadSaveData, ownItem } from '../src/save.js';
import { issues, album } from '../src/covers/issues.js';
import { prizes, grandPrize, cleared, complete, targets } from '../src/covers/quest.js';

const initial = structuredClone(save);
const noGrant = { items: [], coins: 0, first: false };
beforeEach(() => loadSaveData(structuredClone(initial)));

test('each puzzle set uses every choice once without rearranging the studio', () => {
  issues.forEach((issue, index) => {
    const rows = structuredClone(issue.rows);
    const puzzles = targets(index);
    assert.equal(puzzles.length, 3);
    for (const puzzle of puzzles) assert.equal(puzzle.length, 3);
    rows.forEach((row, i) => {
      assert.deepEqual(puzzles.map(p => p[i]).sort(), [...row].sort());
    });
    assert.deepEqual(issue.rows, rows);
  });
});

test('each issue awards a distinct ordinary piece and the last clear adds Fairy Wings', t => {
  assert.equal(prizes.length, issues.length);
  assert.equal(new Set(prizes).size, 6);
  assert.equal(grandPrize, 'sp_wings_fairy');
  assert.equal(byId[grandPrize].cat, 'special');
  for (const id of prizes) {
    const item = byId[id];
    assert.ok(!item.src && !item.req && item.cat !== 'special');
    assert.ok(item.price > 0 && item.price <= 260);
  }
  const events = [];
  t.after(on('cover:quest', e => events.push(e)));
  for (const index of [5, 1, 0, 3, 4, 2]) {
    assert.equal(cleared(index), false);
    const items = index === 2 ? [prizes[index], grandPrize] : [prizes[index]];
    assert.deepEqual(complete(index), { first: true, items, coins: 0 });
    assert.deepEqual(events.at(-1), { index, items, coins: 0 });
    assert.ok(loadSaveData(JSON.parse(JSON.stringify(save))));
    assert.ok(cleared(index));
    assert.deepEqual(complete(index), noGrant);
  }
  assert.equal(events.length, 6);
  assert.deepEqual(save.owned, [...initial.owned, ...events.flatMap(e => e.items)]);
  assert.deepEqual(save.eq, initial.eq);
  assert.deepEqual(album(), {});
  assert.equal(save.coins, initial.coins);
});

test('owned items including the grand prize pay 35 coins each just once', () => {
  ownItem(prizes[0]);
  ownItem(prizes[5]);
  ownItem(grandPrize);
  assert.deepEqual(complete(0), { first: true, items: [], coins: 35 });
  for (let i = 1; i < 5; i++) complete(i);
  assert.deepEqual(complete(5), { first: true, items: [], coins: 70 });
  assert.deepEqual(complete(5), noGrant);
  assert.equal(save.coins, initial.coins + 105);
  assert.equal(save.earned, initial.earned + 105);
  assert.equal(new Set(save.owned).size, save.owned.length);
});

test('invalid indices cannot grant prizes or change progress', () => {
  for (const i of [-1, 6, 0.5, '1', undefined]) {
    assert.equal(cleared(i), false);
    assert.deepEqual(complete(i), noGrant);
    assert.deepEqual(targets(i), []);
  }
  assert.deepEqual(save, initial);
});
