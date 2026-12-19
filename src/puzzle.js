// Daily picture puzzles. The UI supplies the player's local calendar date.
import { seededRng } from './battle/stylists.js';
import { emit } from './events.js';
import { earnCoins, ext, persist } from './save.js';

const validSize = n => n === 3 || n === 4;
const progress = () => ext('puzzle', { day: '', 3: 0, 4: 0 });

export function puzzleFor(day, n) {
  if (!validSize(n) || typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  // Count calendar days in UTC so daylight-saving changes don't skip a theme.
  const date = new Date(day);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== day) return null;
  const theme = ((date.getTime() / 86400000) % 6 + 6) % 6;
  const rng = seededRng('puzzle:' + day);
  const picks = Array.from({ length: 3 }, () => Math.floor(rng() * 3));

  // Shuffle until no tile starts in place. Unlike a single cycle, this lets
  // the minimum number of swaps vary from day to day.
  const order = Array.from({ length: n * n }, (_, i) => i);
  do {
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
  } while (order.some((tile, i) => tile === i));
  return { order, theme, picks };
}

// A cycle of k misplaced tiles needs k - 1 swaps.
function minimumSwaps(order) {
  const seen = new Set();
  let swaps = order.length;
  for (const tile of order) {
    if (seen.has(tile)) continue;
    swaps--;
    for (let i = tile; !seen.has(i); i = order[i]) seen.add(i);
  }
  return swaps;
}

export function puzzleBest(day, n) {
  const p = progress();
  return validSize(n) && p.day === day ? p[n] : 0;
}

export function finishPuzzle(day, n, order, moves) {
  if (!Number.isSafeInteger(moves) || moves <= 0 || !Array.isArray(order)) return null;
  const start = puzzleFor(day, n);
  if (!start || order.length !== n * n || start.order.some((_, i) => order[i] !== i) ||
      moves < minimumSwaps(start.order)) return null;

  // Only a valid completion advances the date. Looking up a different day
  // must never erase today's rewards or let a clock rollback pay them twice.
  const p = progress();
  if (p.day > day) return null;
  if (p.day !== day) Object.assign(p, { day, 3: 0, 4: 0 });
  const coins = p[n] ? 0 : n === 3 ? 40 : 60;
  const best = Math.min(p[n] || moves, moves);
  if (best !== p[n]) {
    p[n] = best;
    if (coins) earnCoins(coins, { source: 'puzzle' });
    else persist();
  }
  emit('puzzle:solved', { day, n, moves, best, coins });
  return { coins, best };
}
