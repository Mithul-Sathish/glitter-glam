// One remix changes up to three slots, keeping the player's dress as the
// starting point. Only the owned items and loans supplied by this round count.
import { itemMatch } from './themes.js';

export function remix(eq, available, theme, random = Math.random) {
  const next = { ...eq };
  const changes = [];
  for (const cat of ['hair', 'shoes', 'hat', 'neck', 'bag', 'special']) {
    const options = available(cat)
      .filter(it => it.id !== eq[cat])
      .map(it => ({ id: it.id, fit: itemMatch(it, theme) }));
    // Removing an accessory is also an option on a small starter rack.
    if (eq[cat] && cat !== 'hair' && cat !== 'shoes') options.push({ id: null, fit: 0 });
    if (!options.length) continue;
    const best = Math.max(...options.map(it => it.fit));
    const pool = options.filter(it => it.fit >= best - 0.4);
    const choice = pool[Math.floor(random() * pool.length)];
    changes.push({ cat, id: choice.id, weight: choice.fit + random() });
  }
  changes.sort((a, b) => b.weight - a.weight);
  for (const { cat, id } of changes.slice(0, 3)) next[cat] = id;
  return next;
}
