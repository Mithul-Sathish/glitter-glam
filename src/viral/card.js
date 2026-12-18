// Share cards: a 540x720 picture of a look with the game title, drawn with
// Pixi Graphics and turned into a <canvas> with renderer.extract.
//
//   buildCard({ avatar, pose, tilt, backdrop, frame, name, line1, line2, theme }) -> Container (CW x CH)
//   cardCanvas(container) -> HTMLCanvasElement | null
//   drawSticker(kind) -> Container     (photo booth stickers, ~70 px)
//   BACKDROPS, FRAMES, STICKERS, POSES  option lists for the photo booth

import { G } from '../game.js';
import { textStyle, makeIcon, PALETTE } from '../ui.js';
import { characterAtHeight } from '../character.js';
import { drawStageBg } from '../battle/widgets.js';
import { starPoints, drawHeart, drawSparkle, mixColor, darken, lighten } from '../util.js';

export const CW = 540;
export const CH = 720;

// deterministic sparkle positions (the preview and the saved picture match)
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

function gradient(g, top, bot, w = CW, h = CH, bands = 36) {
  for (let i = 0; i < bands; i++) {
    g.beginFill(mixColor(top, bot, i / (bands - 1)));
    g.drawRect(0, (h / bands) * i - 1, w, h / bands + 2);
    g.endFill();
  }
}
function twinkles(g, n, seed, color = 0xffffff, maxY = CH, a = [0.3, 0.85]) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    g.beginFill(color, a[0] + r() * (a[1] - a[0]));
    const x = r() * CW, y = r() * maxY, s = 2 + r() * 6;
    g.drawPolygon(starPoints(x, y, 4, s, s * 0.32));
    g.endFill();
  }
}

// ------------------------------------------------------------------ backdrops
export const BACKDROPS = [
  { id: 'studio', name: 'Pink Studio', swatch: 0xffb1d8 },
  { id: 'carpet', name: 'Red Carpet', swatch: 0xd1274b },
  { id: 'night', name: 'Starry Night', swatch: 0x2a1f6e },
  { id: 'beach', name: 'Sunset Beach', swatch: 0xff9a5a },
  { id: 'candy', name: 'Candy Land', swatch: 0xffa8d6 },
  { id: 'garden', name: 'Fairy Garden', swatch: 0x7fd6a8 },
  { id: 'hearts', name: 'Heart Wall', swatch: 0xff6fa8 },
  { id: 'royal', name: 'Royal Hall', swatch: 0x7a4ab0 },
];

export function drawBackdrop(id, theme) {
  const c = new PIXI.Container();
  const g = new PIXI.Graphics();
  c.addChild(g);
  if (id === 'theme' && theme) {
    c.removeChildren();
    c.addChild(drawStageBg(CW, CH, theme, { dark: 0.2 }));
    const fl = new PIXI.Graphics();
    fl.beginFill(0xffffff, 0.22);
    fl.drawEllipse(CW / 2, CH - 118, 190, 34);
    fl.endFill();
    c.addChild(fl);
    return c;
  }
  switch (id) {
    case 'carpet': {
      gradient(g, 0x3a0a1e, 0x7a1430);
      // curtains
      for (const s of [0, 1]) {
        for (let i = 0; i < 5; i++) {
          g.beginFill(i % 2 ? 0xa01a3a : 0xc0244a);
          const x0 = s ? CW - (i + 1) * 22 : i * 22;
          g.drawRect(x0, 0, 22, CH * 0.78);
          g.endFill();
        }
      }
      g.beginFill(0xf5c04a);
      g.drawRect(0, 0, CW, 20);
      g.endFill();
      // spotlights
      for (const x of [CW * 0.3, CW * 0.7]) {
        g.beginFill(0xfff3c0, 0.12);
        g.drawPolygon([x - 20, 0, x + 20, 0, x + 170, CH, x - 170, CH]);
        g.endFill();
      }
      // carpet
      g.beginFill(0xd1274b);
      g.drawPolygon([CW * 0.36, CH * 0.62, CW * 0.64, CH * 0.62, CW * 0.92, CH, CW * 0.08, CH]);
      g.endFill();
      g.beginFill(0xffffff, 0.12);
      g.drawPolygon([CW * 0.36, CH * 0.62, CW * 0.4, CH * 0.62, CW * 0.16, CH, CW * 0.08, CH]);
      g.endFill();
      // rope posts
      for (const x of [CW * 0.14, CW * 0.86]) {
        g.beginFill(0xf5c04a);
        g.drawRect(x - 5, CH * 0.66, 10, 92);
        g.drawCircle(x, CH * 0.66, 11);
        g.endFill();
      }
      g.lineStyle({ width: 7, color: 0x8a1030 });
      g.moveTo(CW * 0.14, CH * 0.68);
      g.quadraticCurveTo(CW * 0.24, CH * 0.75, CW * 0.3, CH * 0.69);
      g.moveTo(CW * 0.86, CH * 0.68);
      g.quadraticCurveTo(CW * 0.76, CH * 0.75, CW * 0.7, CH * 0.69);
      g.lineStyle(0);
      // camera flashes
      const r = rng(7);
      for (let i = 0; i < 9; i++) {
        g.beginFill(0xffffff, 0.75);
        const x = r() < 0.5 ? r() * 110 + 10 : CW - 120 + r() * 110, y = 120 + r() * 300, s = 8 + r() * 10;
        g.drawPolygon(starPoints(x, y, 4, s, s * 0.25));
        g.endFill();
      }
      break;
    }
    case 'night': {
      gradient(g, 0x0f0a33, 0x4a2f8e);
      twinkles(g, 70, 11, 0xffffff, CH * 0.8);
      g.beginFill(0xfff3c0);
      g.drawCircle(CW * 0.78, 120, 54);
      g.endFill();
      g.beginFill(0x1c1450);
      g.drawCircle(CW * 0.78 + 22, 106, 46);
      g.endFill();
      // city / hills
      g.beginFill(0x1a1040);
      g.drawEllipse(CW * 0.2, CH, 260, 150);
      g.drawEllipse(CW * 0.85, CH, 260, 120);
      g.endFill();
      g.beginFill(0xffffff, 0.12);
      g.drawEllipse(CW / 2, CH - 118, 190, 34);
      g.endFill();
      break;
    }
    case 'beach': {
      gradient(g, 0xff7a6a, 0xffd27a, CW, CH * 0.62, 24);
      g.beginFill(0xfff0a8);
      g.drawCircle(CW / 2, CH * 0.56, 90);
      g.endFill();
      for (let i = 0; i < 6; i++) {
        g.beginFill(mixColor(0x3cb6e0, 0x1f6fa8, i / 5));
        g.drawRect(0, CH * 0.6 + i * 18, CW, 19);
        g.endFill();
        g.beginFill(0xffffff, 0.35);
        g.drawRect(60 + ((i * 97) % 380), CH * 0.6 + i * 18 + 7, 60, 3);
        g.endFill();
      }
      g.beginFill(0xffe2a8);
      g.drawEllipse(CW / 2, CH + 30, CW * 0.8, 170);
      g.endFill();
      // palm
      g.lineStyle({ width: 16, color: 0x8a5a3a, cap: PIXI.LINE_CAP.ROUND });
      g.moveTo(40, CH);
      g.quadraticCurveTo(70, CH * 0.6, 40, CH * 0.36);
      g.lineStyle(0);
      g.beginFill(0x3f9a5a);
      for (let i = 0; i < 6; i++) {
        const a = -Math.PI + (i / 5) * Math.PI * 1.1 - 0.2;
        g.drawEllipse(40 + Math.cos(a) * 60, CH * 0.36 + Math.sin(a) * 26, 64, 16);
      }
      g.endFill();
      break;
    }
    case 'candy': {
      for (let i = 0; i < 12; i++) {
        g.beginFill(i % 2 ? 0xffc7e4 : 0xfff0f7);
        g.drawRect((CW / 12) * i, 0, CW / 12 + 1, CH);
        g.endFill();
      }
      const r = rng(3);
      for (let i = 0; i < 7; i++) {
        const x = 30 + r() * (CW - 60), y = 40 + r() * 320, rr = 22 + r() * 16;
        g.lineStyle({ width: 6, color: 0xffffff });
        g.moveTo(x, y + rr); g.lineTo(x, y + rr + 70);
        g.lineStyle(0);
        g.beginFill([0xff5f9e, 0x5bc8ec, 0xffd35c, 0xa66ae0][i % 4]);
        g.drawCircle(x, y, rr);
        g.endFill();
        g.beginFill(0xffffff, 0.55);
        g.drawCircle(x, y, rr * 0.55);
        g.endFill();
        g.beginFill([0xff5f9e, 0x5bc8ec, 0xffd35c, 0xa66ae0][i % 4]);
        g.drawCircle(x, y, rr * 0.28);
        g.endFill();
      }
      g.beginFill(0xffffff);
      for (const [x, y] of [[90, CH - 60], [CW - 90, CH - 50], [CW / 2, CH - 20]]) {
        g.drawCircle(x - 50, y, 46); g.drawCircle(x, y - 24, 58); g.drawCircle(x + 54, y, 46);
      }
      g.endFill();
      break;
    }
    case 'garden': {
      gradient(g, 0xbff0d8, 0x7fd6a8);
      g.beginFill(0x5ab884);
      g.drawEllipse(CW * 0.2, CH, 300, 190);
      g.drawEllipse(CW * 0.9, CH, 280, 170);
      g.endFill();
      const r = rng(5);
      for (let i = 0; i < 26; i++) {
        const x = r() * CW, y = CH * 0.72 + r() * CH * 0.28, rr = 7 + r() * 8;
        const col = [0xff8fc7, 0xffffff, 0xffd35c, 0xc39aec][i % 4];
        g.beginFill(col);
        for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; g.drawCircle(x + Math.cos(a) * rr * 0.6, y + Math.sin(a) * rr * 0.6, rr * 0.5); }
        g.endFill();
        g.beginFill(0xffd35c);
        g.drawCircle(x, y, rr * 0.3);
        g.endFill();
      }
      twinkles(g, 30, 9, 0xfffbe0, CH * 0.7);
      // hanging vines
      g.lineStyle({ width: 4, color: 0x3f9a5a });
      for (const x of [30, 110, CW - 40, CW - 120]) {
        g.moveTo(x, 0);
        g.quadraticCurveTo(x + 20, 90, x, 180);
      }
      g.lineStyle(0);
      break;
    }
    case 'hearts': {
      gradient(g, 0xff8fc0, 0xffc7e0);
      const r = rng(13);
      for (let row = 0; row < 9; row++) {
        for (let col = 0; col < 6; col++) {
          const x = col * 100 + (row % 2 ? 50 : 0) + 10, y = row * 86 + 20;
          g.beginFill(r() < 0.3 ? 0xffffff : 0xff5f9e, 0.32);
          drawHeart(g, x, y, 22 + r() * 10);
          g.endFill();
        }
      }
      g.beginFill(0xffffff, 0.3);
      g.drawEllipse(CW / 2, CH - 118, 190, 34);
      g.endFill();
      break;
    }
    case 'royal': {
      gradient(g, 0x3a1a5e, 0xa060b0);
      // pillars
      for (const x of [60, CW - 60]) {
        g.beginFill(0xf3e6ff, 0.9);
        g.drawRect(x - 30, 70, 60, CH - 160);
        g.drawRect(x - 42, 52, 84, 22);
        g.drawRect(x - 42, CH - 96, 84, 22);
        g.endFill();
        g.beginFill(0xc9b0e8, 0.8);
        for (let k = -1; k <= 1; k++) g.drawRect(x + k * 16 - 3, 80, 6, CH - 180);
        g.endFill();
      }
      // chandelier
      g.lineStyle({ width: 3, color: 0xf5c04a });
      g.moveTo(CW / 2, 0); g.lineTo(CW / 2, 60);
      g.lineStyle(0);
      g.beginFill(0xf5c04a);
      g.drawEllipse(CW / 2, 72, 90, 18);
      g.endFill();
      for (let k = -4; k <= 4; k++) {
        g.beginFill(0xfff3c0);
        g.drawCircle(CW / 2 + k * 20, 92 + Math.abs(k) * -2, 6);
        g.endFill();
        g.beginFill(0xffffff, 0.8);
        drawSparkle(g, CW / 2 + k * 20, 92, 4);
        g.endFill();
      }
      // floor
      g.beginFill(0x2a1046, 0.5);
      g.drawRect(0, CH - 140, CW, 140);
      g.endFill();
      for (let i = 0; i < 9; i++) {
        g.beginFill(i % 2 ? 0xf3e6ff : 0xc9b0e8, 0.25);
        g.drawPolygon([i * 60, CH - 140, i * 60 + 60, CH - 140, i * 80 + 60 - 60, CH, i * 80 - 60, CH]);
        g.endFill();
      }
      twinkles(g, 30, 17, 0xffe08a, CH * 0.6);
      break;
    }
    case 'studio':
    default: {
      gradient(g, 0xffc7e4, 0xc9a8f5);
      twinkles(g, 46, 21);
      g.beginFill(0xffffff, 0.3);
      g.drawEllipse(CW / 2, CH - 118, 190, 34);
      g.endFill();
    }
  }
  return c;
}

// ------------------------------------------------------------------ frames
export const FRAMES = [
  { id: 'polaroid', name: 'Polaroid', swatch: 0xffffff },
  { id: 'gold', name: 'Gold', swatch: 0xf5c04a },
  { id: 'hearts', name: 'Hearts', swatch: 0xff5f9e },
  { id: 'film', name: 'Film', swatch: 0x2a2028 },
  { id: 'neon', name: 'Neon', swatch: 0x5bf0ff },
  { id: 'stars', name: 'Stars', swatch: 0xc39aec },
  { id: 'none', name: 'No frame', swatch: 0xe9d4e4 },
];

export function drawFrame(id) {
  const g = new PIXI.Graphics();
  const ring = (w, col, a = 1, inset = 0) => {
    g.beginFill(col, a);
    g.drawRect(inset, inset, CW - inset * 2, w);
    g.drawRect(inset, CH - inset - w, CW - inset * 2, w);
    g.drawRect(inset, inset + w, w, CH - inset * 2 - w * 2);
    g.drawRect(CW - inset - w, inset + w, w, CH - inset * 2 - w * 2);
    g.endFill();
  };
  switch (id) {
    case 'polaroid':
      ring(22, 0xffffff);
      g.beginFill(0xffffff);
      g.drawRect(0, CH - 112, CW, 112);
      g.endFill();
      g.lineStyle({ width: 2, color: 0xe3c8dc });
      g.drawRect(22, 22, CW - 44, CH - 134);
      g.lineStyle(0);
      break;
    case 'gold':
      ring(16, 0xc78a00);
      ring(8, 0xffd35c, 1, 4);
      ring(3, 0xfff3c0, 1, 20);
      for (const [x, y] of [[18, 18], [CW - 18, 18], [18, CH - 18], [CW - 18, CH - 18]]) {
        g.beginFill(0xff5f9e);
        g.drawPolygon([x, y - 16, x + 12, y, x, y + 16, x - 12, y]);
        g.endFill();
        g.beginFill(0xffffff, 0.7);
        g.drawCircle(x - 3, y - 5, 3);
        g.endFill();
      }
      break;
    case 'hearts': {
      ring(26, 0xffc7e4);
      const per = 16;
      for (let i = 0; i <= per; i++) {
        const t = i / per;
        for (const [x, y] of [[t * CW, 13], [t * CW, CH - 13]]) { g.beginFill(i % 2 ? 0xff5f9e : 0xffffff); drawHeart(g, x, y, 10); g.endFill(); }
      }
      for (let i = 1; i < 20; i++) {
        const y = (i / 20) * CH;
        for (const x of [13, CW - 13]) { g.beginFill(i % 2 ? 0xffffff : 0xff5f9e); drawHeart(g, x, y, 10); g.endFill(); }
      }
      break;
    }
    case 'film':
      ring(30, 0x2a2028);
      g.beginFill(0xffffff, 0.85);
      for (let y = 18; y < CH - 10; y += 34) { g.drawRoundedRect(8, y, 14, 18, 4); g.drawRoundedRect(CW - 22, y, 14, 18, 4); }
      g.endFill();
      break;
    case 'neon':
      g.lineStyle({ width: 18, color: 0xff3d9a, alpha: 0.25 });
      g.drawRoundedRect(16, 16, CW - 32, CH - 32, 30);
      g.lineStyle({ width: 7, color: 0xff6fc0, alpha: 0.95 });
      g.drawRoundedRect(16, 16, CW - 32, CH - 32, 30);
      g.lineStyle({ width: 12, color: 0x5bf0ff, alpha: 0.22 });
      g.drawRoundedRect(34, 34, CW - 68, CH - 68, 22);
      g.lineStyle({ width: 4, color: 0x9bf6ff, alpha: 0.95 });
      g.drawRoundedRect(34, 34, CW - 68, CH - 68, 22);
      g.lineStyle(0);
      break;
    case 'stars': {
      ring(24, 0xe3d0ff);
      const per = 14;
      for (let i = 0; i <= per; i++) {
        const t = i / per;
        for (const [x, y] of [[t * CW, 12], [t * CW, CH - 12]]) { g.beginFill(i % 2 ? 0xa66ae0 : 0xffd35c); g.drawPolygon(starPoints(x, y, 5, 11, 5)); g.endFill(); }
      }
      for (let i = 1; i < 18; i++) {
        const y = (i / 18) * CH;
        for (const x of [12, CW - 12]) { g.beginFill(i % 2 ? 0xffd35c : 0xa66ae0); g.drawPolygon(starPoints(x, y, 5, 11, 5)); g.endFill(); }
      }
      break;
    }
    default: break;
  }
  return g;
}

// ------------------------------------------------------------------ stickers
export const STICKERS = [
  { id: 'heart', icon: 'heart', color: 0xff5f9e },
  { id: 'star', icon: 'star', color: 0xffd35c },
  { id: 'crown', icon: 'crown', color: 0xf5a91a },
  { id: 'bow', icon: 'bow', color: 0xff6fae },
  { id: 'butterfly', icon: 'butterfly', color: 0xa66ae0 },
  { id: 'flower', icon: 'flower', color: 0xff8fc7 },
  { id: 'gem', icon: 'gem', color: 0x5bc8ec },
  { id: 'lips', icon: 'lip', color: 0xd1274b },
  { id: 'slay', text: 'SLAY!', color: 0xff3d9a },
  { id: 'queen', text: 'QUEEN', color: 0xa66ae0 },
  { id: 'omg', text: 'OMG', color: 0x3cb6e0 },
  { id: 'iconic', text: 'ICONIC', color: 0xf5a91a },
  { id: 'cute', text: 'so cute!', color: 0x46c791 },
  { id: 'bff', text: 'BFF ♥', color: 0xff6f91 },
];
export const stickerById = Object.fromEntries(STICKERS.map((s) => [s.id, s]));

/** A die-cut style sticker, centred on (0, 0). */
export function drawSticker(id, size = 74) {
  const def = stickerById[id] || STICKERS[0];
  const c = new PIXI.Container();
  if (def.text) {
    const t = new PIXI.Text(def.text, { ...textStyle(size * 0.4, 0xffffff, darken(def.color, 0.35), size * 0.07) });
    t.anchor.set(0.5);
    const w = t.width + size * 0.42, h = size * 0.62;
    const g = new PIXI.Graphics();
    g.beginFill(0x000000, 0.16);
    g.drawRoundedRect(-w / 2 + 3, -h / 2 + 5, w, h, h / 2);
    g.endFill();
    g.beginFill(0xffffff);
    g.drawRoundedRect(-w / 2 - 5, -h / 2 - 5, w + 10, h + 10, h / 2 + 5);
    g.endFill();
    g.beginFill(def.color);
    g.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2);
    g.endFill();
    g.beginFill(0xffffff, 0.3);
    g.drawRoundedRect(-w / 2 + 6, -h / 2 + 4, w - 12, h * 0.36, h * 0.18);
    g.endFill();
    c.addChild(g, t);
    c.hitR = Math.max(w, h) / 2 + 6;
  } else {
    const g = new PIXI.Graphics();
    g.beginFill(0x000000, 0.16);
    g.drawCircle(3, 5, size * 0.5);
    g.endFill();
    g.beginFill(0xffffff);
    g.drawCircle(0, 0, size * 0.5);
    g.endFill();
    g.lineStyle({ width: 3, color: lighten(def.color, 0.55) });
    g.drawCircle(0, 0, size * 0.43);
    g.lineStyle(0);
    c.addChild(g);
    const ic = makeIcon(def.icon, size * 0.62, def.color);
    c.addChild(ic);
    c.hitR = size * 0.5 + 4;
  }
  return c;
}

// ------------------------------------------------------------------ poses
// arm poses are drawn by character.js (opts.pose); tilt leans the whole body
export const POSES = [
  { id: 'classic', name: 'Classic', pose: null, tilt: 0 },
  { id: 'wave', name: 'Hi there!', pose: 'wave', tilt: -0.03 },
  { id: 'hips', name: 'Sassy', pose: 'hips', tilt: 0.05 },
  { id: 'peace', name: 'Peace', pose: 'peace', tilt: -0.06 },
  { id: 'yay', name: 'Yay!', pose: 'yay', tilt: 0, hop: true },
  { id: 'lean', name: 'Model lean', pose: 'hips', tilt: -0.12 },
];
export const poseById = Object.fromEntries(POSES.map((p) => [p.id, p]));

// ------------------------------------------------------------------ the card
/**
 * opts: { avatar {eq, skin, look}, poseId, backdrop (id | 'theme'), theme (for 'theme'),
 *         frame, name, line1 (big), line2 (small), stickers: [{ id, x, y, s, r }] }
 */
export function buildCard(opts) {
  const card = new PIXI.Container();
  card.addChild(drawBackdrop(opts.backdrop || 'studio', opts.theme));
  const P = poseById[opts.poseId] || POSES[0];
  const av = opts.avatar;
  const frame = opts.frame || 'polaroid';
  const bottomPad = frame === 'polaroid' ? 112 : 70;
  const ch = characterAtHeight(av.eq, av.skin, 560, { look: av.look, pose: P.pose });
  ch.position.set(CW / 2, CH - bottomPad - 14 - (P.hop ? 26 : 0));
  ch.rotation = P.tilt || 0;
  card.addChild(ch);
  card.char = ch;
  if (P.hop) {
    const sp = new PIXI.Graphics();
    sp.beginFill(0xffffff, 0.85);
    for (const [x, y, r] of [[-90, -12, 10], [96, -20, 8], [-60, 8, 6], [70, 6, 7]]) drawSparkle(sp, CW / 2 + x, CH - bottomPad + y, r);
    sp.endFill();
    card.addChild(sp);
  }
  // stickers
  const stickers = new PIXI.Container();
  for (const s of opts.stickers || []) {
    const st = drawSticker(s.id);
    st.position.set(s.x, s.y);
    st.scale.set(s.s || 1);
    st.rotation = s.r || 0;
    stickers.addChild(st);
  }
  card.addChild(stickers);
  card.stickerLayer = stickers;
  card.addChild(drawFrame(frame));

  // title ribbon (always): the game's name
  const title = new PIXI.Text('Glitter & Glam', {
    ...textStyle(40, 0xffffff, PALETTE.pinkDark, 8),
    fill: ['#ffffff', '#ffe0f0'], fillGradientType: 0,
  });
  title.anchor.set(0.5);
  title.position.set(CW / 2, frame === 'none' ? 42 : 58);
  title.rotation = -0.03;
  const tb = new PIXI.Graphics();
  const tw = title.width + 46, th = 56;
  tb.beginFill(PALETTE.pink, 0.92);
  tb.drawRoundedRect(-tw / 2, -th / 2, tw, th, th / 2);
  tb.endFill();
  tb.lineStyle({ width: 3, color: 0xffffff, alpha: 0.9 });
  tb.drawRoundedRect(-tw / 2, -th / 2, tw, th, th / 2);
  tb.position.copyFrom(title.position);
  tb.rotation = title.rotation;
  card.addChild(tb, title);

  // bottom caption: name + challenge line
  const dark = frame === 'polaroid';
  const capY = CH - (frame === 'polaroid' ? 70 : 52);
  if (opts.line1) {
    const l1 = new PIXI.Text(opts.line1, dark ? textStyle(30, PALETTE.pink, 0xffffff, 0) : textStyle(30, 0xffffff, PALETTE.pinkDark, 6));
    l1.anchor.set(0.5);
    l1.position.set(CW / 2, capY - (opts.line2 ? 14 : 0));
    if (l1.width > CW - 60) l1.scale.set((CW - 60) / l1.width);
    card.addChild(l1);
  }
  if (opts.line2) {
    const l2 = new PIXI.Text(opts.line2, dark ? { ...textStyle(20, PALETTE.purple, 0xffffff, 0), fontWeight: '800' } : textStyle(20, 0xffe08a, 0x3a1030, 5));
    l2.anchor.set(0.5);
    l2.position.set(CW / 2, capY + 22);
    if (l2.width > CW - 60) l2.scale.set((CW - 60) / l2.width);
    card.addChild(l2);
  }
  // clip to the card (wings and auras can poke outside)
  const clip = new PIXI.Graphics();
  clip.beginFill(0xffffff);
  clip.drawRect(0, 0, CW, CH);
  clip.endFill();
  card.addChild(clip);
  card.mask = clip;
  return card;
}

/** Render a card container (local transform ignored) to a canvas. */
export function cardCanvas(card) {
  try {
    const rt = PIXI.RenderTexture.create({ width: CW, height: CH, resolution: 1 });
    const keep = { x: card.x, y: card.y, sx: card.scale.x, sy: card.scale.y, r: card.rotation };
    card.position.set(0, 0);
    card.scale.set(1);
    card.rotation = 0;
    G.app.renderer.render(card, { renderTexture: rt, clear: true });
    card.position.set(keep.x, keep.y);
    card.scale.set(keep.sx, keep.sy);
    card.rotation = keep.r;
    const canvas = G.app.renderer.extract.canvas(rt);
    rt.destroy(true);
    return canvas;
  } catch (e) {
    return null;
  }
}
