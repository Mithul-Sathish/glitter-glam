import { save, ext, persist, earnCoins } from '../save.js';
import { emit } from '../events.js';

export const categories = ['dress', 'hair', 'hat'];
function issue(id, title, ink, shoes, dresses, hair, hats) {
  const rows = [dresses, hair, hats].map((names, i) =>
    names.split(' ').map(name => categories[i] + '_' + name));
  return { id, title, ink, shoes: 'shoes_' + shoes, rows };
}

export const issues = [
  issue('berry', 'Strawberry Picnic', 0xbc305e, 'flat_pink',
    'hearts sakura candy', 'twin_honey bun_rose bob_berry', 'flower bunny bow_pink'),
  issue('moon', 'Moonlight Ball', 0x533394, 'heel_gold',
    'star_navy ball_lilac galaxy', 'long_gold bob_black curls_lav', 'tiara halo crown'),
  issue('reef', 'Mermaid Lagoon', 0x06697d, 'heel_glass',
    'mermaid tutu_mint sunset', 'long_mermaid pony_rosegold bun_platinum', 'starclips flower tiara'),
  issue('pop', 'Pop Tour', 0xa21d85, 'boot_star',
    'neon rainbow track', 'twin_candy pony_ruby bob_black', 'bunny starclips beret'),
  issue('snow', 'Snow Day', 0x38518d, 'boot_white',
    'ice ruby_ball lace', 'bun_platinum waves_choc bob_maple', 'crown bow_pink beret'),
  issue('bloom', 'Butterfly Garden', 0x7f3583, 'flat_lilac',
    'flutter sakura gold_gown', 'curls_lav twin_honey bun_rose', 'bfly flower halo'),
];

export const album = () => ext('covers', {});
export const reward = 35;

// Store only the selected studio pieces and portrait. Loaners never enter save.eq.
export function saveCover(issue, { picks, pose, skin = save.skin, look = save.look }) {
  if (!issue.rows.every((row, i) => row.includes(picks[i]))) return null;
  const pages = album();
  const first = !pages[issue.id];
  pages[issue.id] = { picks: [...picks], pose, skin, look: { ...look } };
  if (first) earnCoins(reward, { source: 'covers' });
  else persist();
  emit('cover:saved', { id: issue.id, first });
  return first;
}
