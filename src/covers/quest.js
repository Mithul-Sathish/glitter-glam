import { emit } from '../events.js';
import { earnCoins, ext, isOwned, ownItem } from '../save.js';
import { shuffle } from '../util.js';
import { issues, reward } from './issues.js';

export const prizes = [
  'bag_picnic', 'neck_ribbon', 'bag_tote_mint',
  'shoes_sneaker_gum', 'shoes_boot_choc', 'hat_flower',
];
export const grandPrize = 'sp_wings_fairy';

const valid = index => Number.isInteger(index) && index >= 0 && index < issues.length;
const progress = () => ext('coverQuest', {});

export function cleared(index) {
  return valid(index) && progress()[issues[index].id] === true;
}

// Shuffle each category separately, then read across categories for each puzzle.
export function targets(index) {
  if (!valid(index)) return [];
  const rows = issues[index].rows.map(shuffle);
  return rows[0].map((_, i) => rows.map(row => row[i]));
}

export function complete(index) {
  if (!valid(index) || cleared(index)) return { items: [], coins: 0, first: false };

  // Record the clear before granting anything. Both reward helpers persist
  // the save and notify listeners, which can query progress immediately.
  const done = progress();
  done[issues[index].id] = true;
  const rewards = [prizes[index]];
  if (issues.every(issue => done[issue.id] === true)) rewards.push(grandPrize);

  const items = rewards.filter(id => !isOwned(id));
  const coins = (rewards.length - items.length) * reward;
  for (const id of items) ownItem(id, 'coverQuest');
  if (coins) earnCoins(coins, { source: 'coverQuest' });
  emit('cover:quest', { index, items, coins });
  return { items, coins, first: true };
}
