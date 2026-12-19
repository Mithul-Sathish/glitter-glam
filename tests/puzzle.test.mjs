import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { on } from '../src/events.js';
import { save, loadSaveData } from '../src/save.js';
import { puzzleFor, puzzleBest, finishPuzzle } from '../src/puzzle.js';

const initial = structuredClone(save);
beforeEach(() => loadSaveData(structuredClone(initial)));
const day = '2028-02-29';
const solved = n => Array.from({ length: n * n }, (_, i) => i);

// Independently solve by putting each tile in its own slot, one swap at a time.
function solve(order) {
  const board = order.slice();
  let moves = 0;
  for (let i = 0; i < board.length; i++) {
    if (board[i] === i) continue;
    const j = board.indexOf(i);
    [board[i], board[j]] = [board[j], board[i]];
    moves++;
  }
  return moves;
}

test('themes rotate through leap day and both sizes show the same daily picture', () => {
  const counts = { 3: new Set(), 4: new Set() };
  let last;
  for (let offset = 0; offset < 120; offset++) {
    const date = new Date(Date.UTC(2027, 11, 1 + offset)).toISOString().slice(0, 10);
    const { theme, picks } = puzzleFor(date, 3);
    assert.ok(Number.isInteger(theme) && theme >= 0 && theme < 6);
    if (last !== undefined) assert.equal(theme, (last + 1) % 6);
    last = theme;
    assert.equal(picks.length, 3);
    assert.ok(picks.every(p => [0, 1, 2].includes(p)));
    for (const n of [3, 4]) {
      const { order } = puzzleFor(date, n);
      assert.deepEqual(puzzleFor(date, n), { order, theme, picks });
      assert.deepEqual([...order].sort((a, b) => a - b), solved(n));
      assert.ok(order.every((tile, i) => tile !== i));
      counts[n].add(solve(order));
    }
  }
  for (const n of [3, 4]) assert.ok(counts[n].size >= 3);
  assert.deepEqual(save, initial);
});

test('a solved puzzle pays once per size and replays can improve the saved best', t => {
  const events = [];
  t.after(on('puzzle:solved', e => events.push(e)));
  for (const n of [3, 4]) {
    const min = solve(puzzleFor(day, n).order);
    const coins = n === 3 ? 40 : 60;
    assert.equal(puzzleBest(day, n), 0);
    assert.equal(finishPuzzle(day, n, solved(n), min - 1), null);
    assert.deepEqual(finishPuzzle(day, n, solved(n), min + 2), { coins, best: min + 2 });
    assert.deepEqual(events.at(-1), { day, n, moves: min + 2, best: min + 2, coins });
    assert.deepEqual(finishPuzzle(day, n, solved(n), min), { coins: 0, best: min });
    assert.ok(loadSaveData(JSON.parse(JSON.stringify(save))));
    assert.equal(puzzleBest(day, n), min);
    assert.deepEqual(finishPuzzle(day, n, solved(n), min + 4), { coins: 0, best: min });
  }
  assert.equal(events.length, 6);
  assert.equal(save.coins, initial.coins + 100);
  assert.equal(save.earned, initial.earned + 100);
});

test('rollover is independent of lookup and rejects late claims after a new day clears', () => {
  const next = '2028-03-01';
  finishPuzzle(day, 3, solved(3), 20);
  assert.equal(puzzleBest(next, 3), 0);
  assert.equal(puzzleBest(day, 3), 20);
  assert.equal(finishPuzzle(next, 3, [], 20), null);
  assert.equal(finishPuzzle(day, 3, solved(3), 20).coins, 0);
  assert.deepEqual(finishPuzzle(next, 3, solved(3), 24), { coins: 40, best: 24 });
  assert.equal(finishPuzzle(day, 4, solved(4), 25), null);
  assert.equal(puzzleBest(next, 3), 24);
  assert.equal(save.coins, initial.coins + 80);
});

test('invalid dates, sizes, moves and unsolved or sparse boards never pay', () => {
  for (const date of ['2027-02-29', '2028-13-01', '2028-3-01', null]) {
    assert.equal(puzzleFor(date, 3), null);
    assert.equal(finishPuzzle(date, 3, solved(3), 20), null);
  }
  for (const n of [2, 5, '3']) assert.equal(finishPuzzle(day, n, solved(n), 40), null);
  for (const moves of [0, -1, 12.5, NaN, Infinity, '14']) {
    assert.equal(finishPuzzle(day, 3, solved(3), moves), null);
  }
  for (const order of [null, [], Array(9), solved(4), puzzleFor(day, 3).order, solved(3).fill(1)]) {
    assert.equal(finishPuzzle(day, 3, order, 15), null);
  }
  assert.deepEqual(save, initial);
});
