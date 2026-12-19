import test from 'node:test';
import assert from 'node:assert/strict';
import { ITEMS } from '../src/items.js';
import { remix } from '../src/battle/remix.js';
import { seededRng } from '../src/battle/stylists.js';
import { THEMES, battleRack } from '../src/battle/themes.js';

const starter = Object.freeze({
  dress: 'dress_day_pink', hair: 'hair_waves_choc', shoes: 'shoes_flat_pink',
  hat: null, neck: null, bag: null, special: null,
});

test('remixes preserve the dress and use only available items in every theme', () => {
  const rng = seededRng(42);
  const owned = Object.values(starter).filter(Boolean);
  for (const theme of THEMES) {
    const ids = new Set([...owned, ...battleRack(theme, owned, 1, rng)]);
    for (const pool of [ITEMS.filter(it => ids.has(it.id)), ITEMS]) {
      const available = cat => pool.filter(it => it.cat === cat);
      let eq = starter;
      for (let i = 0; i < 10; i++) {
        const next = remix(Object.freeze(eq), available, theme, rng);
        assert.equal(next.dress, starter.dress);
        assert.ok(next.hair && next.shoes);
        const changes = Object.keys(next).filter(cat => next[cat] !== eq[cat]);
        assert.ok(changes.length > 0 && changes.length <= 3, theme.id);
        for (const cat of changes) {
          if (next[cat]) assert.ok(available(cat).some(it => it.id === next[cat]));
        }
        eq = next;
      }
    }
  }
});

test('a rack without alternatives leaves the core outfit intact', () => {
  assert.deepEqual(remix(starter, () => [], THEMES[0]), starter);
});

test('a full rack can produce different looks for the same theme', () => {
  const rng = seededRng(7);
  const available = cat => ITEMS.filter(it => it.cat === cat);
  const looks = Array.from({ length: 12 }, () => JSON.stringify(remix(starter, available, THEMES[0], rng)));
  assert.ok(new Set(looks).size > 1);
});
