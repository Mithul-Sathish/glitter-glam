// Item thumbnails: the real piece, drawn on a mini version of the player's
// character and cropped to the part that matters (a portrait for hair, the
// dress on her body, her feet for shoes...), so shop cards show what the item
// actually looks like instead of a tinted category icon.
//
//   itemThumb(item, size, fallback?) -> PIXI.Container
//     A size x size box centred on (0,0). It shows `fallback` (any display
//     object, e.g. the old category icon) until the thumbnail is ready, then
//     fades the picture in. Thumbnails are rendered a few per frame from a
//     queue (no hitch when a grid of 40 cards is built) and cached as textures
//     per item + skin tone, so later visits are instant.
//
// Pictures are round (baked with a circle mask), to sit in a card's swatch.
// Falls back to the icon for good if texture rendering is unavailable.

import { G } from './game.js';
import { save } from './save.js';
import { createCharacter } from './character.js';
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

const cache = new Map(); // key -> PIXI.Texture
const queue = [];
let pumping = false;
let broken = false;

function outfitFor(it) {
  const eq = { hair: null, dress: null, shoes: null, hat: null, neck: null, bag: null, special: null };
  eq[it.cat] = it.id;
  if (it.cat === 'hat' || it.cat === 'special') eq.hair = save.eq.hair || BASE_HAIR;
  // (necklaces sit on her plain white camisole, so the piece stands out)
  if (it.cat === 'special' || it.cat === 'bag') eq.dress = BASE_DRESS;
  if (it.cat === 'special' || it.cat === 'bag') eq.shoes = save.eq.shoes || null;
  return eq;
}

function render(it) {
  const skin = save.skin || 0;
  const key = `${it.id}|${skin}`;
  if (cache.has(key)) return cache.get(key);
  const look = { ...(save.look || {}), hairDye: 0 }; // shop pictures show the piece's own colours
  const ch = createCharacter(outfitFor(it), skin, { look });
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
  // with the stencil mask), and the whole catalog stays well under 20 MB
  const tex2 = Math.round(Math.min(200, Math.max(128, 62 * (G.app.renderer.resolution || 1) * (G.S || 1) * 1.2)));
  const res = tex2 / (2 * r);
  const opts = { region: new PIXI.Rectangle(cx - r, cy - r, 2 * r, 2 * r), resolution: res };
  const tex = G.app.renderer.generateTexture(wrap, opts);
  wrap.destroy({ children: true });
  cache.set(key, tex);
  return tex;
}

function pump() {
  if (pumping) return;
  pumping = true;
  const step = () => {
    const t0 = performance.now();
    while (queue.length && performance.now() - t0 < 7) {
      const job = queue.shift();
      if (job.box.destroyed) continue;
      let tex = null;
      try { tex = render(job.it); } catch (e) { console.warn('[thumbs] falling back to icons', e); broken = true; queue.length = 0; break; }
      place(job.box, tex, job.size, true);
    }
    if (queue.length && !broken) requestAnimationFrame(step);
    else pumping = false;
  };
  requestAnimationFrame(step);
}

function place(box, tex, size, fade) {
  if (box.destroyed || !tex) return;
  const sp = new PIXI.Sprite(tex);
  sp.anchor.set(0.5);
  const k = size / Math.max(tex.width, tex.height);
  sp.scale.set(k);
  box.addChild(sp);
  if (box.fallback && !box.fallback.destroyed) box.fallback.visible = false;
  if (fade) { sp.alpha = 0; tween(sp, { alpha: 1 }, 180); }
}

/** A size x size picture of the item (see header). */
export function itemThumb(it, size, fallback = null) {
  const box = new PIXI.Container();
  if (fallback) { box.fallback = fallback; box.addChild(fallback); }
  if (!it || broken || !G.app || !G.app.renderer || !G.app.renderer.generateTexture) return box;
  const key = `${it.id}|${save.skin || 0}`;
  if (cache.has(key)) place(box, cache.get(key), size, false);
  else { queue.push({ it, size, box }); pump(); }
  return box;
}
