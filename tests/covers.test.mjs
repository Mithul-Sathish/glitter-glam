import test from 'node:test';
import assert from 'node:assert/strict';
import { byId } from '../src/items.js';
import { save, loadSaveData } from '../src/save.js';
import { album, categories, issues, reward, saveCover } from '../src/covers/issues.js';

test('each cover has three valid choices per row and ordinary loaners only', () => {
  assert.equal(new Set(issues.map(i => i.id)).size, 6);
  for (const issue of issues) {
    assert.equal(byId[issue.shoes].cat, 'shoes');
    assert.equal(issue.rows.length, categories.length);
    issue.rows.forEach((row, i) => {
      assert.equal(new Set(row).size, 3);
      for (const id of row) {
        assert.equal(byId[id].cat, categories[i]);
        assert.ok(!byId[id].src && !byId[id].req);
      }
    });
  }
});

test('studio rewards a complete issue once and keeps borrowed pieces separate', () => {
  const { coins, owned, eq } = structuredClone(save);
  const issue = issues[0];
  const page = { picks: issue.rows.map(row => row[0]), pose: 2 };
  assert.equal(saveCover(issue, { ...page, picks: page.picks.slice(1) }), null);
  assert.equal(save.coins, coins);
  assert.equal(saveCover(issue, page), true);
  const original = structuredClone(album()[issue.id]);
  page.picks[0] = issue.rows[0][2];
  save.skin = 5;
  assert.deepEqual(album()[issue.id], original);
  assert.ok(loadSaveData(JSON.parse(JSON.stringify(save))));
  assert.equal(saveCover(issue, { ...original, ...page }), false);
  assert.deepEqual(album()[issue.id].picks, page.picks);
  assert.equal(album()[issue.id].skin, original.skin);
  assert.equal(save.coins, coins + reward);
  assert.deepEqual(save.owned, owned);
  assert.deepEqual(save.eq, eq);
});
