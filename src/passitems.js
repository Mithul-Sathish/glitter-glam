// Glam Pass exclusives: items that only come from the free Glam Pass season
// track (src/pass.js). They are appended to the main catalog in items.js so the
// wardrobe, character renderer and battles all know them.
//
// Marked with src: 'pass' (see isPassItem() in items.js) and `season` = index
// into the four rotating season themes in pass.js. They can't be bought:
//   - lvl 99 keeps them out of every level-gated pool (daily gifts, battle
//     loaners, NPC rival outfits, onboarding picks) without touching those;
//     the wardrobe shows them as "Glam Pass reward" instead of a level lock.
//   - price is only their style value (styleScore), never shown as a price.
//
// Pure data: this module must not import items.js (items.js imports it).

const P = (id, cat, name, rar, season, p) => ({
  id, cat, name, src: 'pass', season, rar, lvl: 99, price: rar >= 5 ? 2600 : rar >= 4 ? 1400 : 700, p,
});

export const PASS_ITEMS = [
  // ---------------- Season theme 0: Starlight Gala ----------------
  P('pass_dress_gala', 'dress', 'Starlight Gala Gown', 5, 0, { style: 'ball', c1: 0x1f2a6b, c2: 0xffd35c, deco: 'stars' }),
  P('pass_dress_nebula', 'dress', 'Nebula Mermaid Gown', 4, 0, { style: 'mermaid', c1: 0x3a2a8a, c2: 0xc0a8ff, deco: 'galaxy' }),
  P('pass_hair_starlet', 'hair', 'Midnight Starlet Waves', 4, 0, { style: 'long', c1: 0x2b2a5c, c2: 0x6f6fc4, tips: 0xffd35c }),
  P('pass_hat_galatiara', 'hat', 'Gala Star Tiara', 4, 0, { style: 'tiara', c1: 0xffd35c, c2: 0xfff3c0 }),
  P('pass_neck_comet', 'neck', 'Comet Pendant', 4, 0, { style: 'gem', c1: 0xffe08a, sparkle: true }),
  P('pass_shoes_moonglass', 'shoes', 'Moonglass Heels', 4, 0, { style: 'heel', c1: 0x8f9bff, glass: true }),
  P('pass_bag_nightsky', 'bag', 'Starlit Gala Clutch', 3, 0, { style: 'clutch', c1: 0x2b2a6b }),
  P('pass_sp_moonbeam', 'special', 'Moonbeam Aura', 5, 0, { style: 'aura', c1: 0x9fb8ff }),

  // ---------------- Season theme 1: Pop Star Tour ----------------
  P('pass_dress_encore', 'dress', 'Encore Sequin Gown', 5, 1, { style: 'gown', c1: 0xff3d9a, c2: 0xffd35c, deco: 'sparkle' }),
  P('pass_dress_neonstage', 'dress', 'Neon Stage Mini', 4, 1, { style: 'mini', c1: 0x9b6ef0, c2: 0x3ce0c8, deco: 'stars' }),
  P('pass_hair_idolpony', 'hair', 'Pop Idol Pony', 4, 1, { style: 'pony', c1: 0xff6fd8, c2: 0xffb3ec }),
  P('pass_hat_spotlight', 'hat', 'Spotlight Star Clips', 3, 1, { style: 'starclips', c1: 0xff6fd8 }),
  P('pass_neck_micdrop', 'neck', 'Mic Drop Heart', 3, 1, { style: 'heart', c1: 0xc0c8d8, c2: 0xff3d9a }),
  P('pass_shoes_platform', 'shoes', 'Popstar Platform Boots', 4, 1, { style: 'boot', c1: 0xff3d9a }),
  P('pass_bag_backstage', 'bag', 'Backstage Purse', 3, 1, { style: 'purse', c1: 0x2b2233, c2: 0xff6fd8 }),
  P('pass_sp_fanhalo', 'special', 'Fan Heart Halo', 5, 1, { style: 'aura', c1: 0xff3d9a, shape: 'heart' }),

  // ---------------- Season theme 2: Enchanted Masquerade ----------------
  P('pass_dress_masque', 'dress', 'Masquerade Ballgown', 5, 2, { style: 'ball', c1: 0x6a1a4e, c2: 0xffd35c, deco: 'lace' }),
  P('pass_dress_velvetrose', 'dress', 'Velvet Rose Gown', 4, 2, { style: 'highlow', c1: 0xa0284e, c2: 0xffc0d0, deco: 'petals' }),
  P('pass_hair_plumcurls', 'hair', 'Royal Plum Curls', 4, 2, { style: 'curls', c1: 0x5a2a6e, c2: 0x8a4a9e }),
  P('pass_hat_masquecrown', 'hat', 'Masquerade Crown', 4, 2, { style: 'crown', c1: 0xd8c8f0, c2: 0x7a2a6e }),
  P('pass_neck_lavpearls', 'neck', 'Lavender Pearls', 3, 2, { style: 'pearls', c1: 0xe8d0ff }),
  P('pass_shoes_velvet', 'shoes', 'Velvet Heels', 3, 2, { style: 'heel', c1: 0x6a1a4e }),
  P('pass_bag_midrose', 'bag', 'Midnight Rose Bag', 3, 2, { style: 'heartbag', c1: 0x7a1a3e }),
  P('pass_sp_twilight', 'special', 'Twilight Wings', 5, 2, { style: 'wings', c1: 0xb89ae0 }),

  // ---------------- Season theme 3: Tropical Getaway ----------------
  P('pass_dress_islandsunset', 'dress', 'Island Sunset Gown', 5, 3, { style: 'highlow', c1: 0xff7a5a, c2: 0xffd35c, deco: 'sparkle' }),
  P('pass_dress_hibiscus', 'dress', 'Hibiscus Sundress', 4, 3, { style: 'aline', c1: 0x3cc8b4, c2: 0xffffff, deco: 'petals' }),
  P('pass_hair_sunkissed', 'hair', 'Sun-Kissed Bob', 3, 3, { style: 'bob', c1: 0xe9b64c, c2: 0xffe08a }),
  P('pass_hat_hibiscus', 'hat', 'Hibiscus Clip', 3, 3, { style: 'flower', c1: 0xff5f7a, c2: 0xffd35c }),
  P('pass_neck_seaglass', 'neck', 'Seaglass Teardrop', 4, 3, { style: 'gem', c1: 0x3cc8b4 }),
  P('pass_shoes_surf', 'shoes', 'Surf Kicks', 3, 3, { style: 'sneaker', c1: 0x3cc8b4, c2: 0xff8a6a }),
  P('pass_bag_straw', 'bag', 'Straw Beach Tote', 3, 3, { style: 'tote', c1: 0xe8c88a }),
  P('pass_sp_tropical', 'special', 'Tropical Butterflies', 5, 3, { style: 'butterflies', c1: 0xff8a6a }),
];
