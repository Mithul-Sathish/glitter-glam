import test from 'node:test';
import assert from 'node:assert/strict';
import { byId } from '../src/items.js';
import { deal, encode, decode } from '../src/twins/deck.js';

const bits = n => n.toString(2).padStart(5, '0').split('').map(Number);

test('v1 links keep their original rounds, order and choices', () => {
  const seed = 43763;
  const picks = [1, 1, 0, 1, 0], reply = [0, 0, 1, 0, 1];
  assert.equal(encode(seed, picks), '10xrnqxh');
  assert.equal(encode(seed, picks, reply), '10xrnq5p');
  assert.deepEqual(decode('10XRNQXH'), { seed, picks, reply: null });
  assert.deepEqual(decode('10xrnq5p'), { seed, picks, reply });
  const ids = () => deal(seed).map(pair => pair.map(it => it.id));
  const expected = [
    ['pass_dress_islandsunset', 'dress_sail'],
    ['pass_hair_plumcurls', 'hair_bun_platinum'],
    ['cap_shoes_coral', 'cap_shoes_gumdrop'],
    ['pass_hat_masquecrown', 'cap_hat_lemon'],
    ['sp_snow', 'cap_sp_gumdrops'],
  ];
  assert.deepEqual(ids(), expected);
  deal(seed)[0].reverse();
  assert.deepEqual(ids(), expected);
});

test('every seed deals real catalog items in contrasting pairs on both sides', () => {
  const cats = ['dress', 'hair', 'shoes', 'hat', 'special'];
  const seen = cats.map(() => new Set());
  for (let seed = 0; seed < 65536; seed++) {
    const rounds = deal(seed);
    assert.equal(rounds.length, 5);
    rounds.forEach(([left, right], i) => {
      assert.equal(left.cat, cats[i]);
      assert.equal(right.cat, cats[i]);
      assert.equal(left, byId[left.id]);
      assert.equal(right, byId[right.id]);
      assert.notEqual(left.p.style, right.p.style);
      assert.notEqual(left.p.c1, right.p.c1);
      seen[i].add(left.id);
    });
  }
  for (const options of seen) assert.equal(options.size, 16);
});

test('all choices and replies round-trip including zero and maximum seeds', () => {
  for (const seed of [0, 65535]) {
    for (let i = 0; i < 32; i++) {
      const picks = bits(i);
      for (let j = -1; j < 32; j++) {
        const reply = j < 0 ? null : bits(j);
        const code = encode(seed, picks, reply);
        assert.match(code, /^[0-9a-z]{8}$/);
        assert.deepEqual(decode(code), { seed, picks, reply });
      }
    }
  }
});

test('rejects malformed links, typos, invalid seeds and incomplete or non-binary picks', () => {
  const code = encode(0, bits(0));
  for (const input of [null, undefined, 0, {}, [code], '', '2' + code.slice(1), code + 'a', code.slice(1), '1zzzz0x0', 'a'.repeat(4000)]) {
    assert.equal(decode(input), null);
  }
  for (let i = 0; i < code.length; i++) {
    const typo = code.slice(0, i) + (code[i] === '0' ? '1' : '0') + code.slice(i + 1);
    assert.equal(decode(typo), null);
  }
  for (const seed of [-1, 65536, 1.2, '10', NaN]) {
    assert.throws(() => deal(seed), RangeError);
    assert.throws(() => encode(seed, bits(0)), RangeError);
  }
  for (const bad of [[], [0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 2], [0, 1, 0, 1, true], Array(5), '01010']) {
    assert.throws(() => encode(1, bad), RangeError);
    assert.throws(() => encode(1, bits(0), bad), RangeError);
  }
});
