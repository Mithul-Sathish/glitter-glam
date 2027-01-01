// Two picture tags per piece. Tags belong to the Boutique rack only, so
// loaners never change owned items, Style Battle scores or the player's look.
import { byId } from '../items.js';
import { shuffle, choice } from '../util.js';
import { earnCoins, ext, isOwned, ownItem, persist } from '../save.js';
import { emit } from '../events.js';

export const clients = [
  { id: 'coco', want: 'hhh', hair: 'hair_twin_honey', shoes: 'shoes_flat_pink',
    event: 'Cupcake shop',
    ask: 'It’s opening day at\nmy cupcake shop!',
    thanks: 'We sold every cupcake!\nI saved one for you.' },
  { id: 'posie', want: 'fffh', hair: 'hair_bun_rose', shoes: 'shoes_flat_lilac',
    event: 'Flower parade',
    ask: 'Help me dress for\nthe flower parade!',
    thanks: 'A butterfly landed on me\nand rode the whole way!' },
  { id: 'nova', want: 'sssg', hair: 'hair_curls_lav', shoes: 'shoes_boot_white',
    event: 'Star party',
    ask: 'I’m hosting a rooftop\nstargazing party!',
    thanks: 'We saw a shooting star!\nI wished for a telescope.' },
  { id: 'aria', want: 'hhggf', hair: 'hair_bun_platinum', shoes: 'shoes_flat_lilac',
    event: 'Ballet solo',
    ask: 'My first solo! Can I\ntry a ballet look?',
    thanks: 'I did my big spin! I could\nhear you cheering.' },
  { id: 'luna', want: 'ssggh', hair: 'hair_pony_ruby', shoes: 'shoes_heel_glass',
    event: 'School play',
    ask: 'I play the moon in\nour school play!',
    thanks: 'My little brother thought\nI lit up the whole sky!' },
  { id: 'stella', want: 'hhhssg', hair: 'hair_bob_berry', shoes: 'shoes_boot_star',
    event: 'Park concert',
    ask: 'It’s my band’s first\nshow in the park!',
    thanks: 'The whole park sang along!\nEven the ducks joined in.' },
  { id: 'jade', want: 'gggffh', hair: 'hair_long_mermaid', shoes: 'shoes_heel_gold',
    event: 'Art gallery',
    ask: 'My sea glass art is\nin a gallery today!',
    thanks: 'Everyone loved my mosaic.\nCan we make one together?' },
  { id: 'mimi', want: 'hhffss', hair: 'hair_twin_candy', shoes: 'shoes_sneaker_gum',
    event: 'Surprise party',
    ask: 'A surprise party for\nmy best friend!',
    thanks: 'Surprise! The party is for YOU!\nLove, the Glam Squad' },
];
export const symbols = { h: 'heart', s: 'star', g: 'gem', f: 'flower' };
export const categories = ['dress', 'hat', 'bag'];
export const prize = 'sp_hearts';

const pieces = {
  hh: ['dress_hearts', 'hat_bow_pink', 'bag_heart'],
  ss: ['dress_star_navy', 'hat_starclips', 'bag_clutch_gold'],
  gg: ['dress_ice', 'cap_hat_frost', 'cap_bag_shell'],
  ff: ['dress_sakura', 'hat_flower', 'bag_picnic'],
  hs: ['dress_rainbow', 'cap_hat_sprinkle', 'bag_unicorn'],
  hf: ['cap_dress_pixie', 'cap_hat_blossom', 'cap_bag_peach'],
  hg: ['dress_ruby_ball', 'hat_crown', 'bag_purse_pink'],
  sg: ['dress_galaxy', 'hat_tiara', 'cap_bag_nightsky'],
  sf: ['cap_dress_starlet', 'cap_hat_lemon', 'pass_bag_straw'],
  fg: ['dress_flutter', 'hat_bfly', 'bag_tote_mint'],
};
export const tags = Object.fromEntries(Object.entries(pieces).flatMap(([pair, ids]) => ids.map(id => [id, pair])));

// A single tag can light up only one matching wish, including duplicates.
export function matches(client, picks) {
  let available = picks.map(id => tags[id]).join('');
  return [...client.want].map(tag => {
    if (!available.includes(tag)) return false;
    available = available.replace(tag, '');
    return true;
  });
}

export const solved = (client, picks) => Array.isArray(picks) && picks.length === categories.length
  && categories.every((cat, row) => typeof picks[row] === 'string' && byId[picks[row]]?.cat === cat && tags[picks[row]])
  && matches(client, picks).every(Boolean);

function solutions(client, rows) {
  const wins = [];
  for (const dress of rows[0]) for (const hat of rows[1]) for (const bag of rows[2]) {
    const picks = [dress, hat, bag];
    if (matches(client, picks).every(Boolean)) wins.push(picks);
  }
  return wins;
}

// Seed each rack with two solutions that share no pieces. Every request
// leaves a choice of dresses, accessories and bags, even in the last round.
export function deal(client) {
  const rows = categories.map((_, row) => Object.values(pieces).map(ids => ids[row]));
  const wins = solutions(client, rows);
  const first = choice(wins);
  const second = choice(wins.filter(win => win.every((id, i) => id !== first[i])));
  return rows.map((row, i) => shuffle([first[i], second[i], choice(row.filter(id => id !== first[i] && id !== second[i]))]));
}

// Keep as many choices as possible. Following the hint always moves at least
// one step closer, even if some of the player's picks don't work together.
export function hint(client, rows, picks) {
  const cost = win => win.filter((id, i) => picks[i] !== id).length;
  const best = solutions(client, rows).sort((a, b) => cost(a) - cost(b))[0];
  return best.find((id, i) => picks[i] !== id);
}

// After solving a rack, try the most different look that still fits.
// Prefer a new dress if two alternatives change the same number of pieces.
export function remix(client, rows, picks) {
  if (!solved(client, picks)) return null;
  const difference = win => 2 * win.filter((id, i) => picks[i] !== id).length + (win[0] !== picks[0] ? 1 : 0);
  return solutions(client, rows).sort((a, b) => difference(b) - difference(a))[0];
}

const book = () => ext('styleRequests', {});
export function portrait(client) {
  const picks = book()[client.id];
  return solved(client, picks) ? picks : null;
}
export const count = () => clients.filter(portrait).length;
export const nextClient = () => clients.findIndex(client => !portrait(client));

// Offer two stories at a time. An unfinished card the player browsed to
// always gets its own button, even if it is later in the album.
export function nextRequests(album) {
  const choices = clients[album] && !portrait(clients[album]) ? [album] : [];
  for (let i = 0; i < clients.length && choices.length < 2; i++) {
    if (i !== album && !portrait(clients[i])) choices.push(i);
  }
  return choices;
}

export function deliver(client, picks) {
  if (!clients.includes(client) || !solved(client, picks)) return null;
  const first = !portrait(client);
  book()[client.id] = picks.slice();
  const finished = first && count() === clients.length;
  const item = finished && !isOwned(prize) ? prize : null;
  const coins = first ? 35 + (finished && !item ? 100 : 0) : 0;
  if (item) ownItem(item, 'styleRequests');
  if (coins) earnCoins(coins, { source: 'styleRequests' });
  else persist();
  emit('boutique:styled', { id: client.id, first, item, coins });
  return { first, item, coins };
}
