// Glam Capsule exclusives: items that only drop from the capsule machine
// (src/capsule.js) or can be picked with Glitter Dust. They are appended to the
// main catalog in items.js, so the wardrobe, battles and NPC rivals all know
// them. Marked with src: 'capsule' (see isCapsule() in items.js) — they can't
// be bought with coins and are left out of free gifts and battle loaners.
//
// Fields on top of the normal item fields:
//   crar  capsule rarity: 'common' | 'rare' | 'epic' | 'legendary'
//   set   'core' (always in the machine) or a seasonal set id (SETS below)
//   tags  extra Style Battle theme tags (src/battle/themes.js itemTags)
// rar (stars), price (style value, used by styleScore) and lvl (when NPC
// rivals may start wearing it) are derived from crar.
//
// Pure data: this module must not import items.js (items.js imports it).

/** Seasonal sets: one is featured each ISO week, in this order. */
export const SETS = [
  { id: 'moonlight', name: 'Moonlight Set', color: 0x6f78d8, tagline: 'Glow like the midnight moon' },
  { id: 'lagoon', name: 'Mermaid Lagoon Set', color: 0x1fb5c9, tagline: 'Pearls, bubbles and sea sparkle' },
  { id: 'candy', name: 'Candy Pop Set', color: 0xff6fb5, tagline: 'Sweet, swirly and sugar-bright' },
  { id: 'garden', name: 'Fairy Garden Set', color: 0x3fbf86, tagline: 'Petals, wings and morning dew' },
  { id: 'sunset', name: 'Sunset Starlet Set', color: 0xff8a4c, tagline: 'Golden hour on the red carpet' },
  { id: 'snow', name: 'Snow Princess Set', color: 0x5ba8ec, tagline: 'Frosty, sparkly and so royal' },
];

/** The always-available capsule pool. */
export const CORE_SET = { id: 'core', name: 'Glam Classics', color: 0xff5f9e, tagline: 'Always in the machine' };

const RAR = {
  common: { rar: 2, price: 260, lvl: 2 },
  rare: { rar: 3, price: 640, lvl: 4 },
  epic: { rar: 4, price: 1250, lvl: 6 },
  legendary: { rar: 5, price: 2400, lvl: 8 },
};

const C = (id, cat, name, crar, set, p, tags) => ({
  id, cat, name, src: 'capsule', crar, set, ...RAR[crar], p, ...(tags ? { tags } : {}),
});

export const CAPSULE_ITEMS = [
  // ---------------------------- Glam Classics (always) ----------------------------
  C('cap_dress_celestial', 'dress', 'Celestial Ballgown', 'legendary', 'core',
    { style: 'ball', c1: 0xffe3f5, c2: 0xc8b4ff, deco: 'stars' }, ['star', 'royal', 'princess', 'pastel']),
  C('cap_sp_wings_rose', 'special', 'Rose-Gold Angel Wings', 'legendary', 'core',
    { style: 'wings', c1: 0xffb3c9, gold: true }, ['angel', 'heavenly', 'glam', 'pink']),
  C('cap_hair_twin_lilac', 'hair', 'Lilac Dream Twintails', 'epic', 'core',
    { style: 'twin', c1: 0xc8a8ff, c2: 0xe6d8ff }, ['unicorn', 'pastel', 'cute']),
  C('cap_neck_pinkdiamond', 'neck', 'Pink Diamond', 'epic', 'core',
    { style: 'gem', c1: 0xff8fc7, sparkle: true }, ['glam', 'redcarpet', 'love']),
  C('cap_sp_orbit_violet', 'special', 'Violet Star Ring', 'epic', 'core',
    { style: 'orbit', c1: 0xc39aec }, ['star', 'galaxy', 'magic']),
  C('cap_hat_crystal_bunny', 'hat', 'Crystal Bunny Ears', 'epic', 'core',
    { style: 'bunny', c1: 0xd6ecff, c2: 0xb58fe8 }, ['cute', 'candy', 'pastel']),
  C('cap_hat_velvet', 'hat', 'Velvet Beret', 'rare', 'core',
    { style: 'beret', c1: 0x6b3fa0 }, ['paris', 'chic', 'vintage']),
  C('cap_dress_mint_polka', 'dress', 'Mint Polka Mini', 'rare', 'core',
    { style: 'mini', c1: 0x7fe0c0, c2: 0xffffff, deco: 'dots' }, ['retro', 'cute', 'summer']),
  C('cap_bag_peach', 'bag', 'Peach Heart Bag', 'rare', 'core',
    { style: 'heartbag', c1: 0xffa98a }, ['love', 'cute']),
  C('cap_shoes_rosegold', 'shoes', 'Rose-Gold Glass Heels', 'rare', 'core',
    { style: 'heel', c1: 0xe8a090, glass: true }, ['glam', 'redcarpet']),
  C('cap_hair_cotton', 'hair', 'Cotton Candy Curls', 'rare', 'core',
    { style: 'curls', c1: 0xffb0d6, c2: 0xc8e6ff }, ['candy', 'pastel', 'unicorn']),
  C('cap_hat_lemon', 'hat', 'Lemon Drop Bow', 'common', 'core',
    { style: 'bow', c1: 0xffcf3f }, ['summer', 'cute']),
  C('cap_shoes_sky', 'shoes', 'Sky High Sneakers', 'common', 'core',
    { style: 'sneaker', c1: 0xc8e6ff, c2: 0xff8fc7 }, ['sporty', 'y2k', 'casual']),
  C('cap_bag_plum', 'bag', 'Plum Tote', 'common', 'core',
    { style: 'tote', c1: 0x9a6ee0 }, ['school', 'casual']),
  C('cap_neck_lilac', 'neck', 'Lilac Ribbon Choker', 'common', 'core',
    { style: 'ribbon', c1: 0xb58fe8 }, ['cute', 'ballet']),
  C('cap_dress_peach', 'dress', 'Peachy Keen Dress', 'common', 'core',
    { style: 'aline', c1: 0xffb38a, c2: 0xffe3d0, deco: 'hearts' }, ['love', 'cute', 'summer']),

  // ---------------------------- Moonlight Set ----------------------------
  C('cap_dress_moonbeam', 'dress', 'Moonbeam Ballgown', 'legendary', 'moonlight',
    { style: 'ball', c1: 0x2c2a6b, c2: 0xbfc8ff, deco: 'moons' }, ['night', 'star', 'galaxy', 'royal', 'magic']),
  C('cap_hair_lunar', 'hair', 'Lunar Silver Waves', 'epic', 'moonlight',
    { style: 'long', c1: 0xc9cde8, c2: 0xffffff, tips: 0x8f9bff }, ['night', 'icy', 'magic']),
  C('cap_hat_crescent', 'hat', 'Crescent Tiara', 'epic', 'moonlight',
    { style: 'tiara', c1: 0xe8ecff, c2: 0x8f9bff }, ['night', 'princess', 'royal']),
  C('cap_neck_moonstone', 'neck', 'Moonstone Drop', 'rare', 'moonlight',
    { style: 'gem', c1: 0xbfc8ff, sparkle: true }, ['night', 'magic']),
  C('cap_shoes_midnight', 'shoes', 'Midnight Glass Heels', 'rare', 'moonlight',
    { style: 'heel', c1: 0x6f78d8, glass: true }, ['night', 'princess']),
  C('cap_bag_nightsky', 'bag', 'Night Sky Clutch', 'common', 'moonlight',
    { style: 'clutch', c1: 0x3b3a7a }, ['night', 'star']),

  // ---------------------------- Mermaid Lagoon Set ----------------------------
  C('cap_dress_siren', 'dress', 'Lagoon Siren Gown', 'legendary', 'lagoon',
    { style: 'mermaid', c1: 0x1fb5c9, c2: 0xb8f5ff, deco: 'bubbles' }, ['mermaid', 'ocean', 'pearl', 'beach', 'glam']),
  C('cap_hair_seafoam', 'hair', 'Seafoam Curls', 'epic', 'lagoon',
    { style: 'curls', c1: 0x4fc9b0, c2: 0xa8f0d8 }, ['mermaid', 'ocean', 'beach']),
  C('cap_sp_seasparkle', 'special', 'Sea Sparkle Aura', 'epic', 'lagoon',
    { style: 'aura', c1: 0x7fe8ff }, ['ocean', 'mermaid', 'sparkle']),
  C('cap_neck_seapearls', 'neck', 'Ocean Pearl Strand', 'rare', 'lagoon',
    { style: 'pearls', c1: 0xd9f5ff }, ['pearl', 'mermaid', 'ocean']),
  C('cap_bag_shell', 'bag', 'Seashell Purse', 'rare', 'lagoon',
    { style: 'purse', c1: 0xffc9d9, c2: 0xffe7a8 }, ['beach', 'mermaid', 'pearl']),
  C('cap_shoes_coral', 'shoes', 'Coral Ballet Flats', 'common', 'lagoon',
    { style: 'flat', c1: 0xff8a7a }, ['beach', 'summer']),

  // ---------------------------- Candy Pop Set ----------------------------
  C('cap_dress_lollipop', 'dress', 'Lollipop Dream Gown', 'legendary', 'candy',
    { style: 'ball', c1: 0xffa8d8, c2: 0xfff0a8, deco: 'swirls' }, ['candy', 'pop', 'party', 'cute', 'rainbow']),
  C('cap_bag_sugarcorn', 'bag', 'Sugar Unicorn Purse', 'epic', 'candy',
    { style: 'purse', c1: 0xfff0a8, c2: 0xff7ab8, horn: true }, ['candy', 'unicorn']),
  C('cap_sp_gumdrops', 'special', 'Gumdrop Star Ring', 'epic', 'candy',
    { style: 'orbit', c1: 0xff9ad5 }, ['candy', 'pop', 'party']),
  C('cap_hat_sprinkle', 'hat', 'Sprinkle Bow', 'rare', 'candy',
    { style: 'bow', c1: 0x5fc8f5 }, ['candy', 'cute', 'pop']),
  C('cap_neck_gummy', 'neck', 'Gummy Heart Locket', 'rare', 'candy',
    { style: 'heart', c1: 0xd8c26a, c2: 0x5fd3ae }, ['candy', 'cute']),
  C('cap_hair_bubblegum', 'hair', 'Bubblegum Bob', 'common', 'candy',
    { style: 'bob', c1: 0xff7ab8, c2: 0xffb0d6 }, ['candy', 'pop', 'y2k']),
  C('cap_shoes_gumdrop', 'shoes', 'Gumdrop Kicks', 'common', 'candy',
    { style: 'sneaker', c1: 0xb88aff, c2: 0xffe08a }, ['candy', 'sporty', 'y2k']),

  // ---------------------------- Fairy Garden Set ----------------------------
  C('cap_sp_wings_emerald', 'special', 'Emerald Fairy Wings', 'legendary', 'garden',
    { style: 'wings', c1: 0x9ef0c0 }, ['fairy', 'nature', 'spring', 'magic', 'flower']),
  C('cap_dress_pixie', 'dress', 'Petal Pixie Tutu', 'epic', 'garden',
    { style: 'tutu', c1: 0xa8ecc0, c2: 0xffd1e8, deco: 'petals' }, ['fairy', 'flower', 'spring', 'ballet']),
  C('cap_hat_rosebfly', 'hat', 'Rosebud Butterfly', 'epic', 'garden',
    { style: 'bfly', c1: 0xff8fc7 }, ['fairy', 'spring', 'flower']),
  C('cap_hair_rosybun', 'hair', 'Rosy Fairy Bun', 'rare', 'garden',
    { style: 'bun', c1: 0xf7a8c8, c2: 0xffd1e8 }, ['fairy', 'ballet', 'spring']),
  C('cap_hat_blossom', 'hat', 'Blossom Clip', 'rare', 'garden',
    { style: 'flower', c1: 0xffb0d0, c2: 0xfff0a8 }, ['flower', 'spring', 'cottage']),
  C('cap_neck_dewdrop', 'neck', 'Dewdrop Choker', 'common', 'garden',
    { style: 'ribbon', c1: 0x5fc79a }, ['nature', 'fairy']),
  C('cap_shoes_leaf', 'shoes', 'Leaf Ballet Flats', 'common', 'garden',
    { style: 'flat', c1: 0x7fd8a0 }, ['nature', 'ballet', 'fairy']),

  // ---------------------------- Sunset Starlet Set ----------------------------
  C('cap_dress_starlet', 'dress', 'Sunset Starlet Gown', 'legendary', 'sunset',
    { style: 'gown', c1: 0xff7a59, c2: 0xffd36e, deco: 'sparkle' }, ['sunset', 'redcarpet', 'glam', 'gold']),
  C('cap_hat_sunburst', 'hat', 'Sunburst Crown', 'epic', 'sunset',
    { style: 'crown', c1: 0xffb347, c2: 0xff5f9e }, ['royal', 'gold', 'sunset']),
  C('cap_sp_spotlight', 'special', 'Spotlight Aura', 'epic', 'sunset',
    { style: 'aura', c1: 0xffb347 }, ['redcarpet', 'glam', 'gold', 'party']),
  C('cap_shoes_sunset', 'shoes', 'Sunset Glass Heels', 'rare', 'sunset',
    { style: 'heel', c1: 0xffa07a, glass: true }, ['sunset', 'redcarpet']),
  C('cap_bag_amber', 'bag', 'Amber Starlet Clutch', 'rare', 'sunset',
    { style: 'clutch', c1: 0xff8a5c }, ['sunset', 'redcarpet', 'chic']),
  C('cap_hair_amber', 'hair', 'Amber Ponytail', 'common', 'sunset',
    { style: 'pony', c1: 0xd9782e, c2: 0xf5a25e }, ['sunset', 'autumn']),
  C('cap_neck_sunstone', 'neck', 'Sunstone Pendant', 'common', 'sunset',
    { style: 'gem', c1: 0xff9a3c }, ['sunset', 'summer']),

  // ---------------------------- Snow Princess Set ----------------------------
  C('cap_dress_snowprincess', 'dress', 'Snow Princess Gown', 'legendary', 'snow',
    { style: 'ball', c1: 0xe6f4ff, c2: 0x9fd4f2, deco: 'ice' }, ['winter', 'ice', 'princess', 'royal', 'icy']),
  C('cap_hair_frost', 'hair', 'Frosted Crown Bun', 'epic', 'snow',
    { style: 'bun', c1: 0xdfefff, c2: 0xffffff }, ['winter', 'icy', 'royal']),
  C('cap_hat_frost', 'hat', 'Frost Tiara', 'epic', 'snow',
    { style: 'tiara', c1: 0xdff3fb, c2: 0x4fa8e8 }, ['winter', 'ice', 'princess']),
  C('cap_shoes_icyboots', 'shoes', 'Icy Blue Boots', 'rare', 'snow',
    { style: 'boot', c1: 0xc8e6ff }, ['winter', 'icy', 'cozy']),
  C('cap_neck_icicle', 'neck', 'Icicle Pendant', 'rare', 'snow',
    { style: 'gem', c1: 0x9fd4f2, sparkle: true }, ['winter', 'ice']),
  C('cap_bag_cocoa', 'bag', 'Hot Cocoa Tote', 'common', 'snow',
    { style: 'tote', c1: 0xc98d5e }, ['winter', 'cozy']),
  C('cap_hat_snowclips', 'hat', 'Snowflake Clips', 'common', 'snow',
    { style: 'starclips', c1: 0xdff3fb }, ['winter', 'icy']),
];
