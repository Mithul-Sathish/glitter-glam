// Item thumbnails: the real piece, drawn on a mini version of the player's
// character and cropped to the part that matters (a portrait for hair, the
// dress on her body, her feet for shoes...), so shop cards show what the item
// actually looks like instead of a tinted category icon.
//
//   itemThumb(item, size, fallback?, model?) -> PIXI.Container
//     Pass { skin, eq, look } to style a Boutique client instead of the player.
//     A size x size box centred on (0,0). It shows `fallback` (any display
//     object or a function making one) until the thumbnail is ready, then
//     fades the picture in. Thumbnails are rendered one new picture per frame from a
//     queue (no hitch when a grid of 40 cards is built) and cached as textures
//     per item and avatar, so later visits are instant.
//
// Pictures are round (baked with a circle mask), to sit in a card's swatch.
// Falls back to the icon for good if texture rendering is unavailable.

import { G } from './game.js';
import { save } from './save.js';
import { createCharacter, FIG_SCALE, FIG_Y } from './character.js';
import { SKINS } from './items.js';
import { legData, legShape } from './charbody.js';
import { footSkins } from './chardress.js';
import { drawShoes } from './characc.js';
import { beginClips, finalizeClips, getInkLW, group, setInkLW, skinPal } from './charink.js';
import { tween } from './tween.js';

// Crop circles in character units (feet at y = 0, head centre near y = -384,
// see the anchor table at the top of character.js): [centre x, centre y, radius].
// The picture is baked round, ready for a swatch.
const BOX = {
  hair: [0, -376, 104], // bun / pony tops reach y -476
  hat: [0, -418, 82], // bunny ears / crowns reach y -476
  dress: [0, -180, 146],
  shoes: [-3, -24, 37],
  neck: [0, -306, 34],
  bag: [48, -180, 50], // bags draw at 1.35x (characc.js drawBag BK)
  special: [0, -292, 188], // head + halos (to y -476) down to the calves; wings span x +-116
  wand: [-50, -238, 66], // the star wand in her left hand (characc.js drawWand)
};
const BASE_HAIR = 'hair_waves_choc';
const BASE_DRESS = 'dress_day_pink';

// Up to ~15 MiB of RGBA pixels at 200x200. Switching skin tones should
// not leave a full set of textures for every previous look on the GPU.
const CACHE_LIMIT = 96;
const cache = new Map(); // oldest first, key -> { tex, users }

function cached(key) {
  const entry = cache.get(key);
  if (entry) {
    cache.delete(key);
    cache.set(key, entry);
  }
  return entry;
}

function remember(key, tex) {
  for (const [id, entry] of cache) {
    if (cache.size < CACHE_LIMIT) break;
    if (entry.users) continue; // still on a card
    cache.delete(id);
    entry.tex.destroy(true);
  }
  const entry = { tex, users: 0 };
  cache.set(key, entry);
  return entry;
}

const queue = [];
let pumping = false;
let broken = false;

function outfitFor(it, model) {
  const eq = { hair: null, dress: null, shoes: null, hat: null, neck: null, bag: null, special: null };
  eq[it.cat] = it.id;
  if (it.cat === 'hat' || it.cat === 'special') eq.hair = model.eq.hair || BASE_HAIR;
  // (necklaces sit on her plain white camisole, so the piece stands out)
  if (it.cat === 'special' || it.cat === 'bag') eq.dress = BASE_DRESS;
  if (it.cat === 'special' || it.cat === 'bag') eq.shoes = model.eq.shoes || null;
  return eq;
}

function thumbnailModel(it, model) {
  const skin = model.skin || 0;
  if (it.cat === 'shoes') return { skin, key: `${it.id}|${skin}` };
  // Queue the same snapshot we used for the cache key. The shop shows
  // natural hair colours, but a client's hair dye is part of her portrait.
  const eq = outfitFor(it, model);
  const look = model === save ? { ...save.look, hairDye: 0 } : { ...model.look };
  return { eq, skin, look, key: JSON.stringify([eq, skin, look]) };
}

// The shoe crop ends well below both knees. Use the same leg silhouettes,
// bare feet and shoe renderer without building the rest of a character.
function shoePreview(it, skin) {
  const root = new PIXI.Container();
  const fig = new PIXI.Container();
  fig.y = FIG_Y;
  fig.scale.set(FIG_SCALE);
  root.addChild(fig);
  const prevInk = getInkLW();
  try {
    setInkLW(1.3);
    beginClips();
    const sp = skinPal(SKINS[((skin % SKINS.length) + SKINS.length) % SKINS.length]);
    const legs = [legData(1), legData(-1)];
    const shapes = legs.map(leg => legShape(leg));
    if (it.p.style !== 'boot') shapes.push(...footSkins(legs));
    group(fig, shapes, sp.base, sp.line, 1.45, 1.1);
    drawShoes(fig, it.p, legs, sp, it.id);
    finalizeClips();
    return root;
  } finally {
    setInkLW(prevInk);
  }
}

function render(it, { eq, skin, look, key }) {
  const hit = cached(key);
  if (hit) return hit;
  const ch = it.cat === 'shoes' ? shoePreview(it, skin) : createCharacter(eq, skin, { look });
  const [cx, cy, r] = (it.p && it.p.style === 'wand' && BOX.wand) || BOX[it.cat] || BOX.special;
  const wrap = new PIXI.Container();
  const mask = new PIXI.Graphics();
  mask.beginFill(0xffffff);
  mask.drawCircle(cx, cy, r);
  mask.endFill();
  wrap.addChild(ch, mask);
  ch.mask = mask;
  // one texture size per item (about 1.2x the size a card shows it at on this
  // screen): oversampling gives smooth edges without MSAA (several times slower
  // with the stencil mask).
  const tex2 = Math.round(Math.min(200, Math.max(128, 62 * (G.app.renderer.resolution || 1) * (G.S || 1) * 1.2)));
  const res = tex2 / (2 * r);
  const opts = { region: new PIXI.Rectangle(cx - r, cy - r, 2 * r, 2 * r), resolution: res };
  try {
    return remember(key, G.app.renderer.generateTexture(wrap, opts));
  } finally {
    wrap.destroy({ children: true });
  }
}

function pump() {
  if (pumping) return;
  pumping = true;
  const step = () => {
    // A rapid tab switch can leave whole racks of hidden items ahead of
    // the current one. Give the visible rack the next frame, then finish
    // the rest in the background. Still only one new texture per frame.
    while (queue[0]?.box.destroyed) queue.shift();
    if (queue.length) {
      const visible = queue.findIndex(({ box }) => !box.destroyed && box.worldVisible);
      const job = visible > 0 ? queue.splice(visible, 1)[0] : queue.shift();
      let entry;
      try { entry = render(job.it, job.preview); } catch (e) { console.warn('[thumbs] falling back to icons', e); broken = true; queue.length = 0; }
      if (entry) place(job.box, entry, job.size, true);
    }
    if (queue.length && !broken) requestAnimationFrame(step);
    else pumping = false;
  };
  requestAnimationFrame(step);
}

function place(box, entry, size, fade) {
  if (box.destroyed) return;
  const { tex } = entry;
  const sp = new PIXI.Sprite(tex);
  entry.users++;
  sp.once('destroyed', () => { entry.users--; });
  sp.anchor.set(0.5);
  const k = size / Math.max(tex.width, tex.height);
  sp.scale.set(k);
  box.addChild(sp);
  if (box.fallback) {
    box.fallback.destroy({ children: true });
    box.fallback = null;
  }
  if (fade) { sp.alpha = 0; tween(sp, { alpha: 1 }, 180); }
}

/** A size x size picture of the item (see header). */
export function itemThumb(it, size, fallback = null, model = save) {
  const box = new PIXI.Container();
  const preview = it && thumbnailModel(it, model);
  const hit = preview && cached(preview.key);
  if (hit) {
    place(box, hit, size, false);
    return box;
  }
  if (fallback) {
    box.fallback = typeof fallback === 'function' ? fallback() : fallback;
    box.addChild(box.fallback);
  }
  if (it && !broken && G.app?.renderer?.generateTexture) {
    queue.push({ it, size, box, preview });
    pump();
  }
  return box;
}
