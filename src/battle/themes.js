// Style Battle themes + the item tagging system that judges theme fit.
//
// Every catalog item gets a set of weighted TAGS derived from its drawing
// parameters, so new items are tagged automatically:
//   - colours  (c1 full strength, c2 half): colour family (pink, blue...), plus
//              pastel / dark / bright / gold / ocean / icy / neon...
//   - style    (dress silhouette, hairstyle, shoe/hat/bag/necklace kind)
//   - deco     (ice -> winter, petals -> flower/spring, galaxy -> night...)
//   - TAG_OVERRIDES for the few items whose meaning the numbers can't capture.
//
// A THEME lists the tags it loves (positive weights) and clashes with
// (negative). themeScore(eq, theme, look) turns an outfit into a 0..100 score:
// mostly theme fit, a little glam (rarity) and completeness (accessories).
// Pure data + maths: no PIXI, safe to import from a server later.

import { ITEMS, byId, isMythic, isCapsule, DYES } from '../items.js';
import { colorFamily } from '../util.js';

// ------------------------------------------------------------------ themes
// id, name, icon (makeIcon kind), accent, bg [top, bottom], hint (shown while
// dressing), want { tag: weight }.
export const THEMES = [
  { id: 'royal', name: 'Royal Ball', icon: 'crown', accent: 0xf5a91a, bg: [0x5a2a7e, 0xc0609a], hint: 'ballgowns · tiaras · gold',
    want: { royal: 1, princess: 0.7, glam: 0.45, gold: 0.45, sparkle: 0.35, elegant: 0.5, sporty: -0.5, casual: -0.35 } },
  { id: 'beach', name: 'Beach Day', icon: 'bubble', accent: 0x3cb6e0, bg: [0x58c3ee, 0xffd89a], hint: 'sunny brights · ocean blues · comfy',
    want: { beach: 1, summer: 0.8, ocean: 0.55, casual: 0.4, bright: 0.3, yellow: 0.3, blue: 0.25, sporty: 0.2, winter: -0.6, gothic: -0.6, royal: -0.3, dark: -0.3 } },
  { id: 'popstar', name: 'Pop Star', icon: 'note', accent: 0xff3d9a, bg: [0x3a1466, 0xff5fae], hint: 'stage sparkle · neon · stars',
    want: { pop: 1, star: 0.6, sparkle: 0.5, party: 0.6, bright: 0.35, neon: 0.6, y2k: 0.3, cozy: -0.3, cottage: -0.4 } },
  { id: 'winter', name: 'Winter Wonderland', icon: 'sparkle', accent: 0x5bb8ec, bg: [0x8fc8f0, 0xeaf6ff], hint: 'icy blues · snowy white · cosy boots',
    want: { winter: 1, ice: 0.9, icy: 0.65, white: 0.45, sparkle: 0.3, cozy: 0.35, summer: -0.6, beach: -0.6, fire: -0.5, orange: -0.3 } },
  { id: 'y2k', name: 'Y2K Icon', icon: 'heart', accent: 0xff5fd0, bg: [0x8a5ae0, 0xffa8e0], hint: 'minis · pink · chunky sneakers',
    want: { y2k: 1, pop: 0.5, pink: 0.35, bright: 0.3, neon: 0.5, sparkle: 0.2, cute: 0.3, royal: -0.3, vintage: -0.3, elegant: -0.2 } },
  { id: 'fairy', name: 'Fairy Garden', icon: 'butterfly', accent: 0x46c791, bg: [0x7fd6a8, 0xf0ffd8], hint: 'wings · flowers · soft greens',
    want: { fairy: 1, flower: 0.75, nature: 0.6, green: 0.4, pastel: 0.35, spring: 0.45, magic: 0.4, gothic: -0.5, sporty: -0.4, dark: -0.3 } },
  { id: 'gothic', name: 'Gothic Night', icon: 'mythic', accent: 0x8a2a5e, bg: [0x1c0f26, 0x5a1a3e], hint: 'dark shades · lace · deep reds',
    want: { gothic: 1, dark: 0.8, black: 0.6, night: 0.45, red: 0.3, purple: 0.3, vintage: 0.3, pastel: -0.6, candy: -0.6, cute: -0.3, beach: -0.5, yellow: -0.3 } },
  { id: 'candy', name: 'Candy Land', icon: 'heart', accent: 0xff6fae, bg: [0xff9ccc, 0xfff0a8], hint: 'sweet pinks · stripes · cute',
    want: { candy: 1, pink: 0.55, pastel: 0.45, cute: 0.55, rainbow: 0.4, bright: 0.25, dark: -0.6, gothic: -0.6, elegant: -0.2 } },
  { id: 'mermaid', name: 'Mermaid Lagoon', icon: 'bubble', accent: 0x2fbfb0, bg: [0x1f6fa8, 0x6ee8d8], hint: 'sea teals · pearls · shimmer',
    want: { mermaid: 1, ocean: 0.9, pearl: 0.5, blue: 0.35, sparkle: 0.3, green: 0.25, magic: 0.3, fire: -0.7, red: -0.3, sporty: -0.3, brown: -0.3 } },
  { id: 'redcarpet', name: 'Red Carpet', icon: 'trophy', accent: 0xd1274b, bg: [0x5e0f24, 0xd1274b], hint: 'gowns · heels · diamonds',
    want: { redcarpet: 1, glam: 0.8, gold: 0.4, red: 0.35, sparkle: 0.4, elegant: 0.55, casual: -0.5, sporty: -0.5, cute: -0.2 } },
  { id: 'sporty', name: 'Sporty Chic', icon: 'star', accent: 0x3ca0e8, bg: [0x5ba8ec, 0xc8f0ff], hint: 'sneakers · ponytails · stripes',
    want: { sporty: 1, casual: 0.6, bright: 0.35, pop: 0.2, royal: -0.6, glam: -0.3, elegant: -0.4, magic: -0.3, redcarpet: -0.4 } },
  { id: 'cottage', name: 'Cottagecore', icon: 'flower', accent: 0xb07a4e, bg: [0xc9a37e, 0xfff2d8], hint: 'florals · lace · earthy cosy',
    want: { cottage: 1, flower: 0.7, vintage: 0.5, nature: 0.55, pastel: 0.3, cozy: 0.4, romantic: 0.3, brown: 0.3, neon: -0.6, y2k: -0.4, galaxy: -0.4, sporty: -0.3 } },
  { id: 'galaxy', name: 'Galaxy Dreams', icon: 'star', accent: 0x7a5ad0, bg: [0x120c3a, 0x5a3aa8], hint: 'stars · deep purples · cosmic magic',
    want: { galaxy: 1, star: 0.7, night: 0.55, magic: 0.5, dark: 0.3, purple: 0.4, sparkle: 0.3, beach: -0.4, cottage: -0.3, sporty: -0.3 } },
  { id: 'valentine', name: "Valentine's Date", icon: 'heart', accent: 0xe8264f, bg: [0xd1274b, 0xffb3cc], hint: 'hearts · reds & pinks · romance',
    want: { love: 1, red: 0.55, pink: 0.55, romantic: 0.7, cute: 0.3, gothic: -0.3, sporty: -0.3, green: -0.3 } },
  { id: 'sakura', name: 'Cherry Blossom', icon: 'flower', accent: 0xff8fb8, bg: [0xffb8d9, 0xfff3f8], hint: 'petals · blush pink · spring',
    want: { spring: 1, flower: 0.8, pink: 0.45, pastel: 0.5, romantic: 0.3, dark: -0.5, winter: -0.4, gothic: -0.4 } },
  { id: 'rainbow', name: 'Rainbow Party', icon: 'sparkle', accent: 0xff7a2a, bg: [0xff7ab0, 0x8fd4ff], hint: 'every colour · bright · fun',
    want: { rainbow: 1, bright: 0.55, party: 0.45, unicorn: 0.55, candy: 0.4, pop: 0.3, dark: -0.5, black: -0.4, gothic: -0.5 } },
  { id: 'angel', name: 'Heavenly Angel', icon: 'sparkle', accent: 0xf3b93c, bg: [0xbfe0ff, 0xfffbea], hint: 'white · gold · halos & wings',
    want: { angel: 1, white: 0.75, heavenly: 0.7, gold: 0.45, sparkle: 0.3, pastel: 0.3, dark: -0.7, gothic: -0.7, red: -0.2 } },
  { id: 'sunset', name: 'Summer Sunset', icon: 'flame', accent: 0xff8a3c, bg: [0xff7a4a, 0xffd27a], hint: 'oranges · golds · warm glow',
    want: { sunset: 1, orange: 0.8, summer: 0.55, yellow: 0.45, fire: 0.4, gold: 0.35, winter: -0.5, ice: -0.5, icy: -0.4 } },
  { id: 'school', name: 'Back to School', icon: 'bow', accent: 0x4f6fb8, bg: [0x7f9fe0, 0xfff0d0], hint: 'preppy · sailor · bows',
    want: { school: 1, casual: 0.55, cute: 0.35, retro: 0.3, vintage: 0.2, glam: -0.4, royal: -0.5, redcarpet: -0.5, magic: -0.3 } },
  { id: 'ballet', name: 'Ballet Recital', icon: 'dress', accent: 0xff8fc7, bg: [0xe8b8f0, 0xfff0f8], hint: 'tutus · buns · soft pastels',
    want: { ballet: 1, pastel: 0.55, pink: 0.35, elegant: 0.45, white: 0.3, cute: 0.2, sporty: -0.4, gothic: -0.4, dark: -0.3 } },
  { id: 'paris', name: 'Paris Café', icon: 'heart', accent: 0xa93a4e, bg: [0x8a5a7a, 0xffe3d0], hint: 'berets · chic · classic reds',
    want: { paris: 1, vintage: 0.6, chic: 0.6, red: 0.3, black: 0.3, cozy: 0.3, elegant: 0.4, beach: -0.3, neon: -0.4 } },
  { id: 'unicorn', name: 'Unicorn Dreams', icon: 'mythic', accent: 0xc39aec, bg: [0xc8a8f5, 0xffe3f3], hint: 'pastel rainbow · magic · horns',
    want: { unicorn: 1, rainbow: 0.65, pastel: 0.55, magic: 0.55, purple: 0.3, sparkle: 0.3, white: 0.25, dark: -0.6, gothic: -0.6 } },
  { id: 'fire', name: 'Fire & Phoenix', icon: 'flame', accent: 0xff5a1a, bg: [0x5a0f10, 0xff7a2a], hint: 'flame reds · orange · gold',
    want: { fire: 1, red: 0.65, orange: 0.6, gold: 0.4, glam: 0.3, ice: -0.6, winter: -0.6, pastel: -0.4, icy: -0.4 } },
  { id: 'night', name: 'Starry Night', icon: 'star', accent: 0x4a5ad0, bg: [0x0e1640, 0x3a4aa8], hint: 'midnight blue · stars · shimmer',
    want: { night: 1, star: 0.8, dark: 0.5, blue: 0.4, sparkle: 0.3, galaxy: 0.4, pastel: -0.3, beach: -0.4, yellow: -0.2 } },
  { id: 'disco', name: 'Disco Fever', icon: 'note', accent: 0xffc83a, bg: [0x4a1a6e, 0xff8a3c], hint: 'party sparkle · gold · retro',
    want: { party: 0.9, sparkle: 0.8, retro: 0.7, gold: 0.5, bright: 0.45, neon: 0.4, cottage: -0.4, cozy: -0.3 } },
  { id: 'teaparty', name: 'Garden Tea Party', icon: 'flower', accent: 0xe58fb1, bg: [0xb8e0c8, 0xfff3f8], hint: 'pastels · lace · pearls',
    want: { vintage: 0.8, elegant: 0.6, pastel: 0.6, flower: 0.5, romantic: 0.4, pearl: 0.4, cute: 0.3, sporty: -0.6, neon: -0.5, dark: -0.3 } },
  { id: 'autumn', name: 'Autumn Leaves', icon: 'flame', accent: 0xc0662e, bg: [0x9a4a2a, 0xf5c27a], hint: 'browns · rust · cosy boots',
    want: { autumn: 1, brown: 0.7, orange: 0.55, cozy: 0.7, red: 0.3, neon: -0.5, summer: -0.3, icy: -0.3, pastel: -0.3 } },
];
export const themeById = Object.fromEntries(THEMES.map((t) => [t.id, t]));

// ------------------------------------------------------------------ tagging
function hsl(c) {
  const r = ((c >> 16) & 255) / 255, g = ((c >> 8) & 255) / 255, b = (c & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2, d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  return { h, s, l, r, g, b };
}

/** Tags a single colour carries. */
export function colorTags(c) {
  if (c == null) return [];
  const fam = colorFamily(c);
  const { h, s, l, r, b } = hsl(c);
  const t = [fam];
  if (l > 0.74 && fam !== 'white') t.push('pastel');
  if (l < 0.36 || fam === 'black') t.push('dark');
  if (s > 0.7 && l >= 0.45 && l <= 0.7) t.push('bright');
  if (h >= 32 && h <= 52 && s > 0.6 && l >= 0.45 && l <= 0.72) t.push('gold');
  if (h >= 160 && h <= 200 && s > 0.4) t.push('ocean');
  if ((fam === 'blue' && l > 0.68) || (fam === 'white' && b > r)) t.push('icy');
  if (s > 0.68 && l >= 0.5 && l <= 0.66 && (h >= 150 && h <= 190 || h >= 300 && h <= 335)) t.push('neon');
  if (fam === 'brown') t.push('cozy', 'autumn');
  if (fam === 'orange') t.push('sunset', 'autumn');
  if (fam === 'green') t.push('nature');
  if (fam === 'red' || (fam === 'orange' && s > 0.75 && l < 0.6)) t.push('fire');
  if (fam === 'red' || fam === 'pink') t.push('love');
  if (fam === 'white' || (fam === 'yellow' && l > 0.7)) t.push('heavenly');
  return t;
}

const STYLE_TAGS = {
  hair: {
    long: ['elegant', 'romantic', 'mermaid'], bob: ['chic', 'retro', 'y2k', 'paris'], twin: ['cute', 'pop', 'y2k', 'candy'],
    pony: ['sporty', 'casual', 'school'], bun: ['elegant', 'ballet', 'royal'], curls: ['romantic', 'vintage', 'glam', 'party'],
    starfall: ['galaxy', 'night', 'magic', 'glam', 'star'],
  },
  dress: {
    mini: ['pop', 'party', 'y2k', 'casual'], aline: ['casual', 'cute', 'vintage', 'school'], tutu: ['ballet', 'fairy', 'cute', 'candy'],
    ball: ['royal', 'princess', 'glam', 'elegant'], gown: ['elegant', 'glam', 'redcarpet'], mermaid: ['mermaid', 'glam', 'redcarpet'],
    highlow: ['romantic', 'fairy', 'elegant'],
  },
  shoes: {
    flat: ['casual', 'ballet', 'cute', 'school'], sneaker: ['sporty', 'casual', 'y2k', 'pop'], boot: ['winter', 'cozy', 'autumn'],
    heel: ['glam', 'redcarpet', 'elegant', 'party'], crystal: ['magic', 'sparkle', 'royal', 'ice'],
  },
  hat: {
    bow: ['cute', 'candy', 'school'], flower: ['flower', 'cottage', 'spring', 'beach'], beret: ['vintage', 'paris', 'chic', 'cozy', 'autumn'],
    bunny: ['cute', 'candy', 'spring', 'pop'], tiara: ['royal', 'princess', 'sparkle'], crown: ['royal', 'glam'],
    starclips: ['star', 'pop', 'y2k'], halo: ['angel', 'heavenly', 'magic'], bfly: ['fairy', 'flower', 'spring', 'nature'],
    diadem: ['royal', 'glam', 'sparkle', 'princess'],
  },
  neck: {
    ribbon: ['cute', 'vintage', 'y2k'], heart: ['love', 'cute', 'romantic'], pearls: ['elegant', 'vintage', 'pearl', 'royal'],
    gem: ['glam', 'sparkle', 'elegant'], royalgem: ['royal', 'glam', 'princess'],
  },
  bag: {
    tote: ['casual', 'beach', 'school', 'cottage'], purse: ['cute', 'party', 'y2k'], heartbag: ['love', 'cute', 'candy'],
    clutch: ['glam', 'redcarpet', 'elegant', 'party'], comet: ['galaxy', 'night', 'star', 'magic'],
  },
  special: {
    wand: ['magic', 'fairy', 'princess', 'star'], wings: ['fairy', 'angel', 'magic'], aura: ['sparkle', 'glam', 'magic'],
    butterflies: ['fairy', 'nature', 'spring', 'flower'], orbit: ['star', 'galaxy', 'pop', 'magic'], planet: ['galaxy', 'magic', 'star'],
  },
};

const DECO_TAGS = {
  dots: ['cute', 'retro', 'candy'], hearts: ['love', 'cute', 'romantic'], stars: ['night', 'star', 'galaxy', 'pop'],
  sparkle: ['sparkle', 'glam'], galaxy: ['galaxy', 'night', 'magic', 'star'], stripes: ['candy', 'sporty', 'beach', 'retro'],
  rainbow: ['rainbow', 'candy', 'pop', 'unicorn'], lace: ['vintage', 'romantic', 'cottage'], petals: ['flower', 'spring', 'fairy', 'cottage'],
  ice: ['winter', 'ice', 'sparkle'], zodiac: ['galaxy', 'star', 'magic', 'night', 'royal'], dragonscale: ['fire', 'gothic', 'glam'],
  sakura: ['flower', 'spring', 'romantic'], prism: ['rainbow', 'sparkle', 'magic', 'glam', 'royal', 'unicorn'],
  bowline: ['school', 'beach', 'cute'],
  moons: ['night', 'star', 'magic', 'galaxy'], bubbles: ['ocean', 'mermaid', 'beach', 'pearl'], swirls: ['candy', 'pop', 'cute'],
};

/** Hand-picked meanings the parameters can't express. */
export const TAG_OVERRIDES = {
  dress_sail: ['beach', 'school', 'retro'],
  dress_neon: ['neon', 'y2k', 'pop', 'party', 'sporty'],
  dress_candy: ['candy', 'sweet'],
  dress_rainbow: ['unicorn', 'party'],
  dress_seraph: ['angel', 'heavenly', 'royal'],
  dress_star_navy: ['night', 'star'],
  dress_ice: ['winter', 'ice', 'royal', 'princess'],
  dress_hearts: ['love', 'valentine'],
  dress_ruby_ball: ['love', 'redcarpet', 'fire'],
  dress_gold_gown: ['redcarpet', 'gold', 'party'],
  dress_galaxy: ['princess', 'royal'],
  dress_mermaid: ['ocean', 'pearl'],
  dress_day_pink: ['summer', 'spring'],
  dress_flutter: ['fairy', 'magic'],
  dress_lace: ['paris', 'teaparty', 'gothic'],
  dress_sakura: ['ballet'],
  dress_tutu_mint: ['spring'],
  dress_zodiac: ['royal', 'gothic'],
  dress_dragonheart: ['fire', 'gothic'],
  dress_eternal_sakura: ['spring', 'royal'],
  hair_twin_candy: ['candy', 'unicorn'],
  hair_twin_rainbow: ['rainbow', 'unicorn', 'pop'],
  hair_long_mermaid: ['mermaid', 'ocean'],
  hair_bun_platinum: ['winter', 'royal', 'icy'],
  hair_curls_fire: ['sunset', 'fire', 'autumn'],
  hair_long_gold: ['royal', 'angel', 'summer'],
  hair_bun_rose: ['ballet', 'sakura', 'spring'],
  hair_curls_lav: ['unicorn', 'fairy'],
  hair_bob_black: ['gothic', 'paris'],
  hair_pony_rosegold: ['glam'],
  shoes_sneaker_gum: ['candy'],
  shoes_boot_white: ['winter', 'icy'],
  shoes_boot_star: ['star', 'pop', 'party'],
  shoes_heel_glass: ['royal', 'princess', 'ice', 'sparkle'],
  shoes_heel_gold: ['royal', 'redcarpet'],
  shoes_heel_red: ['love', 'paris'],
  shoes_flat_lilac: ['ballet', 'fairy'],
  shoes_crystal: ['winter'],
  shoes_boot_choc: ['school'],
  hat_bunny: ['candy'],
  hat_halo: ['heavenly'],
  hat_starclips: ['night', 'party'],
  neck_candy: ['candy'],
  neck_gem_blue: ['ocean', 'mermaid'],
  neck_diamond: ['redcarpet', 'ice', 'royal'],
  neck_star: ['star', 'night', 'pop'],
  neck_pearls: ['mermaid', 'teaparty'],
  neck_kingdom: ['love'],
  bag_unicorn: ['unicorn', 'rainbow', 'magic'],
  bag_cloud: ['heavenly', 'icy'],
  bag_berry: ['love'],
  bag_clutch_gold: ['gold'],
  sp_wings_gold: ['angel', 'heavenly', 'royal'],
  sp_wings_fairy: ['fairy', 'winter'],
  sp_hearts: ['love', 'valentine', 'romantic'],
  sp_snow: ['winter', 'ice'],
  sp_starring: ['star', 'pop', 'night'],
  sp_butterflies: ['fairy', 'spring'],
  sp_wings_phoenix: ['fire'],
  sp_aura: ['party', 'pop'],
  sp_wand: ['fairy'],
  dress_track: ['sporty', 'school'],
  dress_sunset: ['sunset', 'summer', 'beach'],
  dress_maple: ['autumn', 'cozy', 'cottage'],
  dress_goth: ['gothic', 'night'],
  dress_flame: ['fire', 'redcarpet', 'party'],
  hair_bob_maple: ['autumn', 'cozy'],
  shoes_boot_ink: ['gothic', 'night', 'paris'],
  bag_picnic: ['cottage', 'autumn'],
};

const tagCache = new Map();

/** Weighted tags for an item: { tag: strength } (1 = defining, 0.5 = hint). */
export function itemTags(item, colorOverride) {
  if (!item) return {};
  const key = item.id + (colorOverride != null ? '#' + colorOverride : '');
  if (tagCache.has(key)) return tagCache.get(key);
  const p = item.p || {};
  const out = {};
  const add = (tags, w) => { for (const t of tags) out[t] = Math.max(out[t] || 0, w); };
  add(colorTags(colorOverride != null ? colorOverride : p.c1), 1);
  if (p.c2 != null && colorOverride == null) add(colorTags(p.c2), 0.5);
  if (p.tips != null) add(colorTags(p.tips), 0.4);
  const st = STYLE_TAGS[item.cat] && STYLE_TAGS[item.cat][p.style];
  if (st) add(st, 0.9);
  if (p.deco && DECO_TAGS[p.deco]) add(DECO_TAGS[p.deco], 1);
  if (p.glass) add(['sparkle', 'princess', 'icy'], 0.7);
  if (p.sparkle) add(['sparkle', 'glam'], 0.8);
  if (p.gold) add(['gold', 'angel', 'heavenly'], 0.9);
  if (p.horn) add(['unicorn', 'magic'], 1);
  if (p.phoenix) add(['fire', 'glam'], 1);
  if (p.shape === 'heart') add(['love', 'romantic'], 1);
  if (p.shape === 'flake') add(['winter', 'ice'], 1);
  if (TAG_OVERRIDES[item.id]) add(TAG_OVERRIDES[item.id], 1);
  if (item.tags) add(item.tags, 1); // hand-set tags carried by the item (capsule exclusives)
  if (item.rar >= 5) add(['glam'], 0.5);
  if (isMythic(item)) add(['glam', 'magic', 'sparkle'], 0.6);
  tagCache.set(key, out);
  return out;
}

// ------------------------------------------------------------------ scoring
export const SLOT_WEIGHT = { dress: 3, hair: 1.4, shoes: 1, hat: 1.1, neck: 0.8, bag: 0.8, special: 1.2 };
const TOTAL_WEIGHT = Object.values(SLOT_WEIGHT).reduce((a, b) => a + b, 0);
const ACCESSORIES = ['hat', 'neck', 'bag', 'special'];

/** How well one item suits a theme: -1 (clashes) .. 1 (perfect). */
export function itemMatch(item, theme, colorOverride) {
  if (!item || !theme) return 0;
  const tags = itemTags(item, colorOverride);
  let m = 0;
  for (const t in tags) if (theme.want[t]) m += theme.want[t] * tags[t];
  return Math.max(-1, Math.min(1, m));
}

function hairDyeHex(item, look) {
  if (!item || item.cat !== 'hair' || !look || !look.hairDye || item.rar >= 6) return null;
  const d = DYES[look.hairDye % DYES.length];
  return d && d.hex != null ? d.hex : null;
}

/**
 * Score an outfit for a theme.
 * Returns { score 0..100, fit 0..1, glam 0..1, complete 0..1, slots { cat: match } }.
 */
export function themeScore(eq, theme, look) {
  let fitSum = 0, rarSum = 0, worn = 0, acc = 0;
  const slots = {};
  for (const cat of Object.keys(SLOT_WEIGHT)) {
    const it = eq && eq[cat] ? byId[eq[cat]] : null;
    if (!it) continue;
    const m = itemMatch(it, theme, hairDyeHex(it, look));
    slots[cat] = m;
    fitSum += SLOT_WEIGHT[cat] * m;
    rarSum += Math.min(5, it.rar);
    worn++;
    if (ACCESSORIES.includes(cat)) acc++;
  }
  const fit = Math.max(0, Math.min(1, fitSum / TOTAL_WEIGHT));
  const glam = worn ? rarSum / worn / 5 : 0;
  const complete = acc / ACCESSORIES.length;
  const score = Math.round(100 * (0.74 * fit + 0.14 * glam + 0.12 * complete));
  return { score, fit, glam, complete, slots };
}

/** 0..5 "theme match" stars for the live meter while dressing. */
export function matchStars(score) {
  return Math.max(0, Math.min(5, (score - 12) / 13));
}

// ------------------------------------------------------------------ dressing helpers
/** Items of a category from a list of ids/items, sorted best match first. */
export function rankForTheme(items, theme) {
  return items
    .map((it) => ({ it, m: itemMatch(it, theme) + it.rar * 0.015 }))
    .sort((a, b) => b.m - a.m)
    .map((x) => x.it);
}

/** Greedy best outfit from a pool of items (what a perfect stylist would wear). */
export function bestOutfit(pool, theme, look) {
  const eq = { hair: null, dress: null, shoes: null, hat: null, neck: null, bag: null, special: null };
  for (const cat of Object.keys(eq)) {
    const opts = pool.filter((it) => it.cat === cat);
    let best = null, bestScore = -Infinity;
    for (const it of opts) {
      const s = SLOT_WEIGHT[cat] * 0.74 * itemMatch(it, theme, hairDyeHex(it, look)) / TOTAL_WEIGHT + 0.03 * Math.min(5, it.rar) / 5;
      if (s > bestScore) { bestScore = s; best = it; }
    }
    // accessories only when they help
    if (best && (!ACCESSORIES.includes(cat) || bestScore > -0.02)) eq[cat] = best.id;
  }
  return eq;
}

/**
 * An NPC stylist's outfit. skill 0..1: high skill picks on-theme pieces and
 * accessorises; low skill grabs whatever looks cute. rng() -> [0,1).
 */
export function dressBot(pool, theme, skill, rng = Math.random) {
  const eq = { hair: null, dress: null, shoes: null, hat: null, neck: null, bag: null, special: null };
  for (const cat of Object.keys(eq)) {
    const ranked = rankForTheme(pool.filter((it) => it.cat === cat), theme);
    if (!ranked.length) continue;
    const isAcc = ACCESSORIES.includes(cat);
    if (isAcc && rng() > 0.25 + skill * 0.6) continue;
    let pick;
    const r = rng();
    if (r < skill * 0.85) pick = ranked[Math.floor(rng() * Math.min(2, ranked.length))];
    else if (r < skill * 0.85 + 0.3) pick = ranked[Math.floor(rng() * Math.max(1, Math.ceil(ranked.length / 2)))];
    else pick = ranked[Math.floor(rng() * ranked.length)];
    if (isAcc && skill > 0.5 && itemMatch(pick, theme) < -0.1) continue;
    eq[cat] = pick.id;
  }
  return eq;
}

/**
 * Loaner "battle rack": a few on-theme pieces anyone may wear this round, so
 * a brand-new stylist can still compete. Picks from items the player doesn't
 * own, capped near their level so owning great pieces still matters.
 */
export function battleRack(theme, ownedIds, lv, rng = Math.random) {
  const owned = new Set(ownedIds);
  const cap = Math.max(6, lv + 2);
  const pool = ITEMS.filter((it) => !isMythic(it) && !isCapsule(it) && !owned.has(it.id) && it.lvl <= cap);
  const pickFrom = (cat) => {
    const ranked = rankForTheme(pool.filter((it) => it.cat === cat), theme).filter((it) => itemMatch(it, theme) > 0.25);
    if (!ranked.length) return null;
    return ranked[Math.floor(rng() * Math.min(3, ranked.length))];
  };
  const rack = [];
  for (const cat of ['dress', 'hair', 'shoes']) {
    const it = pickFrom(cat);
    if (it) rack.push(it.id);
  }
  // the two accessory categories with the strongest on-theme loaner
  const acc = ACCESSORIES.map((cat) => ({ cat, it: pickFrom(cat) }))
    .filter((x) => x.it)
    .sort((a, b) => itemMatch(b.it, theme) - itemMatch(a.it, theme))
    .slice(0, 2);
  for (const a of acc) rack.push(a.it.id);
  return rack;
}

/** Short theme hint words, e.g. for the reveal card. */
export function themeHint(theme) { return theme.hint; }
