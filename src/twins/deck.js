// Version 1 links depend on these pairs and their order. Keep them stable
// even when the wardrobe changes. Short hems leave the shoe choice visible.
import { byId } from '../items.js';

const pairs = [
  [
    ['dress_sakura', 'dress_neon'],
    ['dress_sail', 'pass_dress_islandsunset'],
    ['dress_candy', 'dress_tutu_mint'],
    ['pass_dress_neonstage', 'dress_hearts'],
    ['cap_dress_pixie', 'dress_track'],
    ['dress_eternal_sakura', 'pass_dress_hibiscus'],
    ['cap_dress_mint_polka', 'dress_maple'],
    ['pass_dress_velvetrose', 'dress_mini_sky'],
  ],
  [
    ['hair_twin_candy', 'hair_bob_black'],
    ['hair_starfall', 'hair_bun_rose'],
    ['hair_long_mermaid', 'hair_pony_ruby'],
    ['cap_hair_cotton', 'pass_hair_sunkissed'],
    ['cap_hair_amber', 'hair_twin_rainbow'],
    ['hair_bun_platinum', 'pass_hair_plumcurls'],
    ['hair_curls_lav', 'hair_long_gold'],
    ['hair_curls_fire', 'cap_hair_lunar'],
  ],
  [
    ['shoes_crystal', 'pass_shoes_platform'],
    ['shoes_boot_ink', 'shoes_sneaker_gum'],
    ['shoes_heel_red', 'cap_shoes_icyboots'],
    ['pass_shoes_surf', 'shoes_heel_gold'],
    ['shoes_boot_white', 'pass_shoes_velvet'],
    ['cap_shoes_gumdrop', 'cap_shoes_coral'],
    ['cap_shoes_sky', 'shoes_boot_choc'],
    ['cap_shoes_leaf', 'cap_shoes_midnight'],
  ],
  [
    ['hat_bow_pink', 'hat_crown'],
    ['hat_beret', 'cap_hat_crystal_bunny'],
    ['cap_hat_frost', 'pass_hat_hibiscus'],
    ['cap_hat_velvet', 'hat_halo'],
    ['cap_hat_lemon', 'pass_hat_masquecrown'],
    ['cap_hat_sprinkle', 'hat_bunny'],
    ['hat_diadem', 'cap_hat_rosebfly'],
    ['cap_hat_sunburst', 'cap_hat_snowclips'],
  ],
  [
    ['sp_wings_phoenix', 'sp_orbit'],
    ['sp_wand', 'pass_sp_twilight'],
    ['sp_butterflies', 'sp_starring'],
    ['cap_sp_wings_emerald', 'sp_hearts'],
    ['sp_wings_fairy', 'pass_sp_tropical'],
    ['cap_sp_orbit_violet', 'sp_wings_gold'],
    ['cap_sp_wings_rose', 'cap_sp_seasparkle'],
    ['cap_sp_gumdrops', 'sp_snow'],
  ],
];

function validSeed(seed) {
  return Number.isInteger(seed) && seed >= 0 && seed <= 65535;
}

export function deal(seed) {
  if (!validSeed(seed)) throw new RangeError('Expected a 16-bit seed');
  // One deterministic draw per round, including which side each item is on.
  return pairs.map(round => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const [a, b] = round[seed >>> 29];
    return seed & 0x10000000 ? [byId[b], byId[a]] : [byId[a], byId[b]];
  });
}

function pack(picks) {
  if (!Array.isArray(picks) || picks.length !== 5) throw new RangeError('Expected five picks');
  let bits = 0;
  for (const pick of picks) {
    if (pick !== 0 && pick !== 1) throw new RangeError('Expected left or right');
    bits = bits * 2 + pick;
  }
  return bits.toString(36);
}

function unpack(char) {
  const bits = parseInt(char, 36);
  return Array.from({ length: 5 }, (_, i) => (bits >> (4 - i)) & 1);
}

// A single check digit catches mistyped codes. Format is version, four
// base-36 seed digits, two five-bit choices ('x' for no reply), check digit.
function checkDigit(body) {
  let sum = 0;
  for (const digit of body) sum = (sum * 7 + parseInt(digit, 36)) % 36;
  return sum.toString(36);
}

export function encode(seed, picks, reply = null) {
  if (!validSeed(seed)) throw new RangeError('Expected a 16-bit seed');
  const body = '1' + seed.toString(36).padStart(4, '0') + pack(picks) + (reply === null ? 'x' : pack(reply));
  return body + checkDigit(body);
}

export function decode(str) {
  if (typeof str !== 'string' || !/^1[0-9a-z]{4}[0-9a-v][0-9a-vx][0-9a-z]$/i.test(str)) return null;
  const code = str.toLowerCase();
  const seed = parseInt(code.slice(1, 5), 36);
  if (!validSeed(seed) || checkDigit(code.slice(0, 7)) !== code[7]) return null;
  return { seed, picks: unpack(code[5]), reply: code[6] === 'x' ? null : unpack(code[6]) };
}
