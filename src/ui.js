// Shared UI kit, in the same flat-cute "sticker" style as the character
// (see the character style guide): soft rounded candy shapes, an outline in a
// darker shade of each fill (never black), one shade + one gloss per shape.
// Buttons, panels, HUD (coins + level), icons, backgrounds.

import { G } from './game.js';
import { tween, Ease, killTweensOf } from './tween.js';
import { Sfx } from './sound.js';
import { sparkleBurst } from './effects.js';
import { save, level, levelProgress, rankFor } from './save.js';
import { isNight, nite } from './theme.js';
import { drawHeart, drawSparkle, starPoints, lighten, darken, mixColor, fmt, rand, drawDiamond } from './util.js';

export const FONT = 'GameFont';

export const PALETTE = {
  pink: 0xff5f9e,
  pinkDark: 0xc2447c,
  purple: 0xa66ae0,
  blue: 0x5ba8ec,
  mint: 0x46c791,
  gold: 0xf5a91a,
  cream: 0xfff6fa,
  text: 0x8a3060,
};

const ROUND = { join: 'round', cap: 'round' };

// ---------------------------------------------------------------------------
// colour helpers: "ink" = the darker, slightly warmer/more saturated shade of a
// fill that hand-drawn cute art uses for outlines (never plain black)

function toHsl(c) {
  const r = ((c >> 16) & 255) / 255, g = ((c >> 8) & 255) / 255, b = (c & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  let h = 0, s = 0;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    if (mx === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  return [h, s, l];
}
function fromHsl(h, s, l) {
  const f = (p, q, t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  let r, g, b;
  if (s === 0) r = g = b = l;
  else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = f(p, q, h + 1 / 3); g = f(p, q, h); b = f(p, q, h - 1 / 3);
  }
  return (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255);
}
/** Darker shade of a fill for outlines / lips: lower lightness, a touch more
 *  saturation, hue nudged toward berry so shades stay warm and candy-like. */
function ink(c, amt = 0.3) {
  let [h, s, l] = toHsl(c);
  if (s < 0.06) return mixColor(c, 0x6a4a66, Math.min(1, amt * 1.6)); // greys/whites: soft plum-grey
  const target = 0.93; // ~335deg, raspberry
  let dh = target - h;
  if (dh > 0.5) dh -= 1;
  if (dh < -0.5) dh += 1;
  h = (h + dh * 0.08 + 1) % 1;
  s = Math.min(1, s * 1.08 + 0.04);
  l = Math.max(0.14, l - amt);
  return fromHsl(h, s, l);
}

// ---------------------------------------------------------------------------

export function textStyle(size, fill = 0xffffff, stroke = PALETTE.pinkDark, thick = Math.max(3, size / 7)) {
  const st = {
    fontFamily: FONT,
    fontSize: size,
    fontWeight: '900',
    fill,
    stroke,
    strokeThickness: thick,
    lineJoin: 'round', // rounded stroke corners suit Fredoka (no spiky miters)
    align: 'center',
  };
  if (thick > 0 && size >= 13) {
    // sticker "extrusion": a hard drop shadow in the stroke colour under the
    // outlined text, like the lip under the candy buttons
    st.dropShadow = true;
    st.dropShadowColor = stroke;
    st.dropShadowAlpha = 1;
    st.dropShadowAngle = Math.PI / 2;
    st.dropShadowBlur = 0;
    st.dropShadowDistance = Math.max(1.5, Math.min(5, thick * 0.6));
  }
  return st;
}

/** Big glossy candy pill button. onTap fires after the press pop. */
export function makeButton(label, { w = 260, h = 72, color = PALETTE.pink, fontSize, icon = null, onTap = null, enabled = true } = {}) {
  const c = new PIXI.Container();
  const base = enabled ? color : 0xc3b3c4;
  const line = ink(base, 0.3);
  const lipC = mixColor(base, line, 0.5);
  const r = h / 2;
  const lip = Math.max(3, Math.round(h * 0.085));
  const ow = Math.max(2, Math.min(3.5, h * 0.05));

  // under-layer: soft shadow + the candy "lip" the face sits on
  const g = new PIXI.Graphics();
  g.beginFill(line, 0.12);
  g.drawRoundedRect(-w / 2 - 1, -h / 2 + lip + 3, w + 2, h + 2, r + 1);
  g.endFill();
  g.beginFill(line, 0.14);
  g.drawRoundedRect(-w / 2 + 3, -h / 2 + lip + 2, w - 6, h, r);
  g.endFill();
  g.lineStyle({ width: ow, color: line, ...ROUND });
  g.beginFill(lipC);
  g.drawRoundedRect(-w / 2, -h / 2 + lip, w, h, r);
  g.endFill();
  g.lineStyle(0);
  c.addChild(g);

  // face: body, shade crescent, gloss, label (moves down onto the lip when pressed)
  const face = new PIXI.Container();
  const fg = new PIXI.Graphics();
  fg.lineStyle({ width: ow, color: line, ...ROUND });
  fg.beginFill(mixColor(base, line, 0.16)); // shade (shows as a crescent along the bottom)
  fg.drawRoundedRect(-w / 2, -h / 2, w, h, r);
  fg.endFill();
  fg.lineStyle(0);
  const sh = Math.max(2, h * 0.08);
  fg.beginFill(base);
  fg.drawRoundedRect(-w / 2 + ow / 2, -h / 2 + ow / 2, w - ow, h - ow - sh, r - ow / 2);
  fg.endFill();
  // gloss band + a little candy sparkle
  const gx = Math.min(r * 0.62, w * 0.2);
  fg.beginFill(0xffffff, enabled ? 0.42 : 0.3);
  fg.drawRoundedRect(-w / 2 + gx, -h / 2 + h * 0.11, w - gx * 2, h * 0.3, h * 0.15);
  fg.endFill();
  fg.beginFill(0xffffff, 0.9);
  fg.drawCircle(w / 2 - r * 0.62, -h * 0.2, Math.max(1.6, h * 0.045));
  drawSparkle(fg, w / 2 - r * 0.95, -h * 0.25, Math.max(3, h * 0.09));
  fg.endFill();
  face.addChild(fg);

  let tx = 0;
  if (icon) {
    const ic = makeIcon(icon, h * 0.42);
    ic.x = -w / 2 + h * 0.52;
    ic.y = -sh * 0.4;
    face.addChild(ic);
    tx = h * 0.18;
  }
  const t = new PIXI.Text(label, textStyle(fontSize || Math.min(30, h * 0.42), 0xffffff, line));
  t.anchor.set(0.5);
  t.x = tx;
  t.y = -sh * 0.45;
  face.addChild(t);
  c.addChild(face);
  c.label = t;

  if (enabled) {
    c.eventMode = 'static';
    c.cursor = 'pointer';
    const press = lip * 0.75;
    c.on('pointerover', () => { killTweensOf(c.scale); tween(c.scale, { x: 1.04, y: 1.04 }, 140, { ease: Ease.backOut }); });
    c.on('pointerout', () => { killTweensOf(c.scale); tween(c.scale, { x: 1, y: 1 }, 170, { ease: Ease.quadOut }); });
    c.on('pointerdown', () => {
      Sfx.tap();
      killTweensOf(c.scale);
      killTweensOf(face);
      // squish: wider + shorter, face pressed down onto the lip
      tween(c.scale, { x: 1.05, y: 0.9 }, 80, { ease: Ease.quadOut });
      tween(face, { y: press }, 70, { ease: Ease.quadOut });
    });
    const up = () => {
      killTweensOf(c.scale);
      killTweensOf(face);
      tween(c.scale, { x: 1, y: 1 }, 420, { ease: Ease.elasticOut });
      tween(face, { y: 0 }, 220, { ease: Ease.backOut });
    };
    c.on('pointerupoutside', up);
    c.on('pointerup', (e) => {
      up();
      sparkleBurst(e.global.x / G.S, e.global.y / G.S, { n: 8, power: 0.8 });
      if (onTap) onTap();
    });
  } else {
    c.alpha = 0.85;
  }
  return c;
}

function glyph(i, kind, s, col, w) {
  i.lineStyle({ width: w, color: col, ...ROUND });
  if (kind === 'back') {
    i.moveTo(s * 0.45, -s * 0.95); i.lineTo(-s * 0.5, 0); i.lineTo(s * 0.45, s * 0.95);
  } else if (kind === 'close') {
    i.moveTo(-s * 0.72, -s * 0.72); i.lineTo(s * 0.72, s * 0.72);
    i.moveTo(s * 0.72, -s * 0.72); i.lineTo(-s * 0.72, s * 0.72);
  }
  i.lineStyle(0);
}

function speaker(i, s, col, ow) {
  i.lineStyle(ow ? { width: ow, color: col, ...ROUND } : 0);
  i.beginFill(col);
  i.drawRoundedRect(-s * 1.0, -s * 0.42, s * 0.6, s * 0.84, s * 0.14);
  i.drawPolygon([-s * 0.55, -s * 0.42, s * 0.3, -s * 0.98, s * 0.3, s * 0.98, -s * 0.55, s * 0.42]);
  i.endFill();
  i.lineStyle(0);
}

/** Small round candy icon button (back, sound, close, moon/sun...). */
export function iconButton(kind, size = 56, color = PALETTE.pink, onTap = null) {
  const c = new PIXI.Container();
  const g = new PIXI.Graphics();
  const R = size / 2;
  const line = ink(color, 0.3);
  const lip = Math.max(3, size * 0.075);
  const ow = Math.max(2, Math.min(3, size * 0.05));
  // soft shadow + lip
  g.beginFill(line, 0.16);
  g.drawCircle(0, lip + 2.5, R + 1);
  g.endFill();
  g.lineStyle({ width: ow, color: line });
  g.beginFill(mixColor(color, line, 0.5));
  g.drawCircle(0, lip, R);
  g.endFill();
  // body with a bottom shade crescent
  g.beginFill(mixColor(color, line, 0.16));
  g.drawCircle(0, 0, R);
  g.endFill();
  g.lineStyle(0);
  g.beginFill(color);
  g.drawCircle(0, -R * 0.07, R - ow / 2 - R * 0.06);
  g.endFill();
  // gloss
  g.beginFill(0xffffff, 0.38);
  g.drawEllipse(-R * 0.05, -R * 0.5, R * 0.56, R * 0.27);
  g.endFill();
  g.beginFill(0xffffff, 0.9);
  g.drawCircle(R * 0.5, -R * 0.42, Math.max(1.5, R * 0.08));
  g.endFill();
  c.addChild(g);

  const s = size * 0.26;
  const i = new PIXI.Graphics();
  const gw = Math.max(3.5, size * 0.1);
  const dy = Math.max(1.5, size * 0.035); // glyph drop shadow
  if (kind === 'back' || kind === 'close') {
    glyph(i, kind, s, line, gw + 2.5);
    i.y = 0;
    const top = new PIXI.Graphics();
    glyph(top, kind, s, 0xffffff, gw);
    // shadow copy sits a bit lower
    i.position.set(0, dy * 0.5);
    top.position.set(0, -dy * 0.5);
    c.addChild(i, top);
  } else if (kind === 'sound' || kind === 'mute') {
    speaker(i, s, line, 3);
    i.position.set(-s * 0.15, dy * 0.6);
    const top = new PIXI.Graphics();
    speaker(top, s, 0xffffff, 0);
    top.position.set(-s * 0.15, -dy * 0.3);
    if (kind === 'sound') {
      const aw = Math.max(2.5, size * 0.06);
      for (const rr of [0.55, 0.95]) {
        const sx = s * 0.35 + Math.cos(-0.8) * s * rr, sy = Math.sin(-0.8) * s * rr;
        i.lineStyle({ width: aw + 2.5, color: line, ...ROUND });
        i.moveTo(sx, sy);
        i.arc(s * 0.35, 0, s * rr, -0.8, 0.8);
        top.lineStyle({ width: aw, color: 0xffffff, ...ROUND });
        top.moveTo(sx, sy);
        top.arc(s * 0.35, 0, s * rr, -0.8, 0.8);
      }
      i.lineStyle(0); top.lineStyle(0);
    } else {
      top.lineStyle({ width: Math.max(3, size * 0.07), color: 0xff4d7d, ...ROUND });
      top.moveTo(-s * 0.95, -s * 0.95); top.lineTo(s * 0.95, s * 0.95);
      top.lineStyle(0);
    }
    c.addChild(i, top);
  } else if (kind === 'moon') {
    // a sleepy crescent with a tiny star
    i.lineStyle({ width: 2, color: 0xe0a640 });
    i.beginFill(0xfff0b0);
    i.moveTo(s * 0.35, -s * 1.02);
    i.bezierCurveTo(-s * 1.15, -s * 0.95, -s * 1.15, s * 1.05, s * 0.55, s * 0.95);
    i.bezierCurveTo(-s * 0.4, s * 0.55, -s * 0.45, -s * 0.6, s * 0.35, -s * 1.02);
    i.endFill();
    i.lineStyle(0);
    i.beginFill(0xffffff, 0.95);
    drawSparkle(i, s * 0.6, -s * 0.15, s * 0.42);
    i.endFill();
    c.addChild(i);
  } else if (kind === 'sun') {
    i.lineStyle({ width: 3.5, color: 0xffe08a, ...ROUND });
    for (let k2 = 0; k2 < 8; k2++) {
      const a = (k2 / 8) * Math.PI * 2;
      i.moveTo(Math.cos(a) * s * 0.98, Math.sin(a) * s * 0.98);
      i.lineTo(Math.cos(a) * s * 1.28, Math.sin(a) * s * 1.28);
    }
    i.lineStyle({ width: 2, color: 0xe8a33a });
    i.beginFill(0xffe08a);
    i.drawCircle(0, 0, s * 0.72);
    i.endFill();
    i.lineStyle(0);
    i.beginFill(0xffffff, 0.7);
    i.drawCircle(-s * 0.25, -s * 0.25, s * 0.16);
    i.endFill();
    c.addChild(i);
  } else {
    // any makeIcon kind, drawn white with a soft shade under it
    const sh2 = makeIcon(kind, size * 0.56, line);
    sh2.alpha = 0.55;
    sh2.position.set(0, dy);
    const mi = makeIcon(kind, size * 0.56, 0xffffff);
    mi.position.set(0, -dy * 0.3);
    c.addChild(sh2, mi);
  }
  c.eventMode = 'static';
  c.cursor = 'pointer';
  c.on('pointerdown', () => { Sfx.tap(); killTweensOf(c.scale); tween(c.scale, { x: 0.94, y: 0.84 }, 70, { ease: Ease.quadOut }); });
  c.on('pointerup', () => {
    killTweensOf(c.scale);
    tween(c.scale, { x: 1, y: 1 }, 380, { ease: Ease.elasticOut });
    if (onTap) onTap();
  });
  c.iconKind = kind; // (lets tests and guides find e.g. the close button)
  c.on('pointerupoutside', () => { killTweensOf(c.scale); tween(c.scale, { x: 1, y: 1 }, 220, { ease: Ease.backOut }); });
  return c;
}

/** Points along a rounded rect's outline (clockwise from the top-left corner). */
function roundRectPoints(x, y, w, h, r, step = 2) {
  const pts = [];
  const seg = (x0, y0, x1, y1) => {
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / step));
    for (let k = 0; k < n; k++) pts.push([x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n]);
  };
  const arc = (cx, cy, a0) => {
    const n = Math.max(2, Math.round((r * Math.PI) / 2 / step));
    for (let k = 0; k < n; k++) {
      const a = a0 + ((Math.PI / 2) * k) / n;
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  };
  arc(x + r, y + r, Math.PI);
  seg(x + r, y, x + w - r, y);
  arc(x + w - r, y + r, -Math.PI / 2);
  seg(x + w, y + r, x + w, y + h - r);
  arc(x + w - r, y + h - r, 0);
  seg(x + w - r, y + h, x + r, y + h);
  arc(x + r, y + h - r, Math.PI / 2);
  seg(x, y + h - r, x, y + r);
  return pts;
}

/** Dashed "stitched" rounded rect. */
function stitch(g, x, y, w, h, r, color, alpha, width, dash = 7, gap = 6) {
  const pts = roundRectPoints(x, y, w, h, r, 1.5);
  pts.push(pts[0]);
  g.lineStyle({ width, color, alpha, ...ROUND });
  let acc = 0, on = true;
  let [px, py] = pts[0];
  g.moveTo(px, py);
  for (let k = 1; k < pts.length; k++) {
    const [qx, qy] = pts[k];
    acc += Math.hypot(qx - px, qy - py);
    if (on) g.lineTo(qx, qy); else g.moveTo(qx, qy);
    if (acc >= (on ? dash : gap)) { acc = 0; on = !on; if (on) g.moveTo(qx, qy); }
    px = qx; py = qy;
  }
  g.lineStyle(0);
}

/** Soft cute panel: candy frame with a stitched inner line, a tiny heart on the
 *  corner and a soft drop shadow. */
export function makePanel(w, h, { color = 0xffffff, alpha = 0.985, border = PALETTE.pink } = {}) {
  const g = new PIXI.Graphics();
  const R = 28;
  const line = ink(border, 0.22);
  // soft drop shadow (stacked, so it reads blurred)
  for (const [grow, dy, a] of [[6, 12, 0.07], [3, 10, 0.09], [0, 8, 0.12]]) {
    g.beginFill(line, a);
    g.drawRoundedRect(-w / 2 - grow + 2, -h / 2 + dy - grow, w + grow * 2, h + grow * 2, R + grow);
    g.endFill();
  }
  // body
  g.beginFill(color, alpha);
  g.drawRoundedRect(-w / 2, -h / 2, w, h, R);
  g.endFill();
  // pastel inner band + frame + darker outline
  g.lineStyle({ width: 5, color: mixColor(border, 0xffffff, 0.72), alpha: 0.9 });
  g.drawRoundedRect(-w / 2 + 5.5, -h / 2 + 5.5, w - 11, h - 11, R - 5.5);
  g.lineStyle({ width: 5, color: border });
  g.drawRoundedRect(-w / 2 + 0.5, -h / 2 + 0.5, w - 1, h - 1, R - 0.5);
  g.lineStyle({ width: 2, color: line });
  g.drawRoundedRect(-w / 2 - 2, -h / 2 - 2, w + 4, h + 4, R + 2);
  g.lineStyle(0);
  // top gloss on the frame
  g.lineStyle({ width: 2, color: 0xffffff, alpha: 0.75, ...ROUND });
  g.moveTo(-w / 2 + R + 6, -h / 2 + 0.5);
  g.lineTo(w / 2 - R - 6, -h / 2 + 0.5);
  g.lineStyle(0);
  // stitched inner line
  stitch(g, -w / 2 + 11, -h / 2 + 11, w - 22, h - 22, R - 11, mixColor(border, 0xffffff, 0.35), 0.75, 2);
  // corner charm: a tiny heart on the top-left corner, a sparkle on the bottom-right
  const hx = -w / 2 + 9, hy = -h / 2 + 9;
  g.lineStyle({ width: 4, color: line, ...ROUND });
  g.beginFill(line);
  drawHeart(g, hx, hy, 10);
  g.endFill();
  g.lineStyle(0);
  g.beginFill(border);
  drawHeart(g, hx, hy, 10);
  g.endFill();
  g.beginFill(0xffffff, 0.85);
  g.drawEllipse(hx - 4.5, hy - 3, 2.6, 1.8);
  g.endFill();
  g.beginFill(0xffffff, 0.95);
  drawSparkle(g, w / 2 - 9, h / 2 - 9, 7);
  g.endFill();
  g.lineStyle({ width: 1.5, color: line, alpha: 0.7 });
  drawSparkle(g, w / 2 - 9, h / 2 - 9, 7);
  g.lineStyle(0);
  return g;
}

/** Little vector icons used across cards / buttons: chunky sticker shapes with
 *  a darker-shade outline and a gloss dot. color === 0xffffff draws a flat white
 *  glyph (for coloured buttons) with no outline. */
export function makeIcon(kind, size = 32, color) {
  const g = new PIXI.Graphics();
  const s = size / 2;
  const plain = color === 0xffffff;
  const ow = Math.max(1.1, Math.min(3.2, size * 0.065));
  // silhouette outline: draw the shape fat in the ink colour, then the fill on top
  const sil = (fill, draw, alpha = 1) => {
    if (!plain) {
      const ln = ink(fill, 0.3);
      g.lineStyle({ width: ow * 2, color: ln, ...ROUND });
      g.beginFill(ln);
      draw();
      g.endFill();
      g.lineStyle(0);
    }
    g.beginFill(fill, alpha);
    draw();
    g.endFill();
  };
  const gloss = (x, y, r, a = 0.8) => {
    if (plain || size < 12) return;
    g.beginFill(0xffffff, a);
    g.drawEllipse(x, y, r, r * 0.68);
    g.endFill();
    if (size >= 22) {
      g.beginFill(0xffffff, a);
      g.drawCircle(x + r * 1.35, y - r * 0.6, r * 0.38);
      g.endFill();
    }
  };
  switch (kind) {
    case 'coin': {
      const f = color || 0xf7b52a;
      sil(f, () => g.drawCircle(0, 0, s * 0.95));
      if (!plain) {
        g.beginFill(0xffd766); g.drawCircle(0, -s * 0.06, s * 0.82); g.endFill();
        g.beginFill(0xf3ab22); g.drawCircle(0, 0, s * 0.6); g.endFill();
        g.beginFill(0xffd766); g.drawCircle(0, -s * 0.05, s * 0.57); g.endFill();
        g.beginFill(0xf0a01c); drawHeart(g, 0, s * 0.06, s * 0.34); g.endFill();
        g.beginFill(0xfff0b8); drawHeart(g, 0, s * 0.0, s * 0.3); g.endFill();
        g.beginFill(0xf5ad25); drawHeart(g, 0, s * 0.03, s * 0.3); g.endFill();
        gloss(-s * 0.45, -s * 0.48, s * 0.15, 0.9);
      } else {
        g.beginFill(0x000000, 0.18); drawHeart(g, 0, s * 0.06, s * 0.4); g.endFill();
      }
      break;
    }
    case 'star': {
      const f = color || 0xffd35c;
      const pts = starPoints(0, s * 0.06, 5, s * 0.98, s * 0.5);
      if (!plain) {
        const ln = ink(f, 0.3);
        g.lineStyle({ width: ow * 2 + Math.max(1, s * 0.12), color: ln, join: 'round' });
        g.beginFill(ln); g.drawPolygon(pts); g.endFill();
      }
      // fill with a same-colour round-joined stroke = soft rounded tips
      g.lineStyle({ width: Math.max(1, s * 0.12), color: f, join: 'round' });
      g.beginFill(f); g.drawPolygon(pts); g.endFill();
      g.lineStyle(0);
      if (!plain && size >= 14) {
        g.beginFill(0xffffff, 0.35); g.drawPolygon(starPoints(-s * 0.04, -s * 0.02, 5, s * 0.5, s * 0.25)); g.endFill();
      }
      gloss(-s * 0.24, -s * 0.24, s * 0.12, 0.85);
      break;
    }
    case 'heart': {
      const f = color || 0xff5f9e;
      sil(f, () => drawHeart(g, 0, s * 0.02, s * 0.85));
      gloss(-s * 0.4, -s * 0.24, s * 0.16);
      break;
    }
    case 'gem': {
      const f = color || 0x5bc8ec;
      sil(f, () => drawDiamond(g, 0, 0, s));
      if (!plain) {
        g.beginFill(0xffffff, 0.55); g.drawPolygon([0, -s, s * 0.4, -s * 0.2, 0, 0, -s * 0.4, -s * 0.2]); g.endFill();
        g.beginFill(ink(f, 0.15), 0.35); g.drawPolygon([0, 0, s * 0.4, -s * 0.2, s * 0.78, 0, 0, s]); g.endFill();
        gloss(-s * 0.32, -s * 0.18, s * 0.09, 0.9);
      }
      break;
    }
    case 'bubble': {
      const f = color || 0x9bd7f5;
      if (!plain) { g.lineStyle({ width: ow, color: ink(f, 0.2), alpha: 0.8 }); }
      g.beginFill(f, 0.75); g.drawCircle(0, 0, s * 0.96); g.endFill();
      g.lineStyle(0);
      g.beginFill(0xffffff, 0.28); g.drawCircle(-s * 0.08, -s * 0.1, s * 0.7); g.endFill();
      g.beginFill(0xffffff, 0.9); g.drawEllipse(-s * 0.38, -s * 0.4, s * 0.24, s * 0.15); g.endFill();
      g.beginFill(0xffffff, 0.8); g.drawCircle(s * 0.45, s * 0.42, s * 0.08); g.endFill();
      break;
    }
    case 'note': {
      const f = color || 0xa66ae0;
      sil(f, () => {
        g.drawEllipse(-s * 0.35, s * 0.55, s * 0.34, s * 0.26);
        g.drawRoundedRect(-s * 0.1, -s * 0.85, s * 0.18, s * 1.45, s * 0.06);
        g.moveTo(-s * 0.06, -s * 0.85);
        g.quadraticCurveTo(s * 0.6, -s * 0.75, s * 0.55, -s * 0.12);
        g.quadraticCurveTo(s * 0.4, -s * 0.5, -s * 0.06, -s * 0.48);
        g.closePath();
      });
      gloss(-s * 0.46, s * 0.47, s * 0.1);
      break;
    }
    case 'cards': {
      const f = color || 0xff5f9e;
      sil(0xffffff, () => g.drawRoundedRect(-s, -s * 0.7, s * 1.1, s * 1.5, s * 0.16));
      if (!plain) { g.lineStyle({ width: ow, color: 0xc2447c }); g.drawRoundedRect(-s, -s * 0.7, s * 1.1, s * 1.5, s * 0.16); g.lineStyle(0); }
      sil(f, () => g.drawRoundedRect(-s * 0.1, -s * 0.8, s * 1.1, s * 1.5, s * 0.16));
      g.beginFill(plain ? 0x000000 : 0xffffff, plain ? 0.2 : 1); drawHeart(g, s * 0.45, -s * 0.05, s * 0.3); g.endFill();
      break;
    }
    case 'eye': {
      sil(0xffffff, () => g.drawEllipse(0, 0, s, s * 0.62));
      if (!plain) { g.lineStyle({ width: ow, color: 0x8a5a6a }); g.drawEllipse(0, 0, s, s * 0.62); g.lineStyle(0); }
      const f = plain ? 0x000000 : color || 0x6b4632;
      g.beginFill(f, plain ? 0.3 : 1); g.drawCircle(0, 0, s * 0.44); g.endFill();
      g.beginFill(0xffffff); g.drawCircle(-s * 0.14, -s * 0.15, s * 0.14); g.drawCircle(s * 0.14, s * 0.14, s * 0.06); g.endFill();
      break;
    }
    case 'simon': {
      for (const [f, x, y] of [[0xff5f9e, 0, -0.5], [0xa66ae0, -0.5, 0], [0x5ba8ec, 0.5, 0], [0xffd35c, 0, 0.5]]) {
        sil(plain ? 0xffffff : f, () => drawDiamond(g, x * s, y * s, s * 0.42));
      }
      break;
    }
    case 'dress': {
      const f = color || 0xff5f9e;
      sil(f, () => {
        g.moveTo(-s * 0.32, -s);
        g.lineTo(s * 0.32, -s);
        g.lineTo(s * 0.2, -s * 0.35);
        g.quadraticCurveTo(s * 0.6, s * 0.2, s * 0.8, s * 0.8);
        g.quadraticCurveTo(0, s * 1.02, -s * 0.8, s * 0.8);
        g.quadraticCurveTo(-s * 0.6, s * 0.2, -s * 0.2, -s * 0.35);
        g.closePath();
      });
      if (!plain) {
        g.beginFill(ink(f, 0.12)); g.drawRoundedRect(-s * 0.26, -s * 0.42, s * 0.52, s * 0.14, s * 0.07); g.endFill();
        g.beginFill(0xffffff, 0.75); drawSparkle(g, s * 0.2, s * 0.3, s * 0.2); g.endFill();
        gloss(-s * 0.2, -s * 0.72, s * 0.08);
      }
      break;
    }
    case 'hair': {
      const f = color || 0x8a5a3a;
      sil(f, () => {
        g.drawCircle(0, -s * 0.2, s * 0.72);
        g.drawEllipse(-s * 0.55, s * 0.35, s * 0.3, s * 0.58);
        g.drawEllipse(s * 0.55, s * 0.35, s * 0.3, s * 0.58);
      });
      if (!plain) {
        g.beginFill(0xffdfc9); g.drawEllipse(0, s * 0.06, s * 0.42, s * 0.4); g.endFill();
        g.beginFill(f); g.drawEllipse(-s * 0.14, -s * 0.3, s * 0.38, s * 0.2); g.drawEllipse(s * 0.22, -s * 0.3, s * 0.3, s * 0.18); g.endFill();
        g.beginFill(0xff9ab8, 0.6); g.drawCircle(-s * 0.25, s * 0.18, s * 0.08); g.drawCircle(s * 0.25, s * 0.18, s * 0.08); g.endFill();
        gloss(-s * 0.3, -s * 0.62, s * 0.12, 0.6);
      } else {
        g.beginFill(0x000000, 0.25); g.drawEllipse(0, s * 0.06, s * 0.4, s * 0.38); g.endFill();
      }
      break;
    }
    case 'shoe': {
      // a cute Mary Jane: round toe, little heel, strap with a button
      const f = color || 0xe0457a;
      sil(f, () => {
        g.moveTo(-s * 0.95, s * 0.12);
        g.quadraticCurveTo(-s * 0.95, -s * 0.32, -s * 0.55, -s * 0.3);
        g.quadraticCurveTo(-s * 0.2, -s * 0.05, s * 0.25, -s * 0.12);
        g.quadraticCurveTo(s * 0.98, -s * 0.12, s * 0.98, s * 0.38);
        g.quadraticCurveTo(s * 0.98, s * 0.55, s * 0.7, s * 0.55);
        g.lineTo(-s * 0.55, s * 0.55);
        g.lineTo(-s * 0.62, s * 0.78);
        g.lineTo(-s * 0.9, s * 0.78);
        g.closePath();
      });
      if (!plain) {
        g.beginFill(ink(f, 0.14)); g.drawRoundedRect(-s * 0.55, s * 0.4, s * 1.5, s * 0.15, s * 0.07); g.endFill();
        g.beginFill(0xfff0f6); g.drawEllipse(-s * 0.5, -s * 0.12, s * 0.32, s * 0.12); g.endFill();
        g.lineStyle({ width: Math.max(1.5, s * 0.13), color: ink(f, 0.12), ...ROUND });
        g.moveTo(-s * 0.3, -s * 0.22); g.lineTo(-s * 0.05, s * 0.2);
        g.lineStyle(0);
        g.beginFill(0xffffff); g.drawCircle(-s * 0.03, s * 0.16, s * 0.08); g.endFill();
        gloss(s * 0.48, s * 0.05, s * 0.1);
      } else {
        g.beginFill(0x000000, 0.2); g.drawEllipse(-s * 0.5, -s * 0.12, s * 0.32, s * 0.12); g.endFill();
      }
      break;
    }
    case 'bow':
      bowIcon(g, 0, 0, color || 0xff5f9e, s, plain ? 0 : ow);
      break;
    case 'bag': {
      const f = color || 0xf5a91a;
      const ln = plain ? 0xffffff : ink(f, 0.3);
      g.lineStyle({ width: Math.max(2, s * 0.16) + (plain ? 0 : ow * 2), color: ln, ...ROUND });
      g.moveTo(-s * 0.4, -s * 0.35); g.quadraticCurveTo(0, -s * 1.05, s * 0.4, -s * 0.35);
      if (!plain) {
        g.lineStyle({ width: Math.max(2, s * 0.16), color: f, ...ROUND });
        g.moveTo(-s * 0.4, -s * 0.35); g.quadraticCurveTo(0, -s * 1.05, s * 0.4, -s * 0.35);
      }
      g.lineStyle(0);
      sil(f, () => g.drawRoundedRect(-s * 0.82, -s * 0.4, s * 1.64, s * 1.22, s * 0.34));
      if (!plain) {
        g.beginFill(ink(f, 0.1)); g.drawRoundedRect(-s * 0.82, -s * 0.4, s * 1.64, s * 0.36, s * 0.18); g.endFill();
        g.beginFill(0xffffff, 0.95); drawHeart(g, 0, s * 0.3, s * 0.22); g.endFill();
        gloss(-s * 0.5, s * 0.15, s * 0.1);
      }
      break;
    }
    case 'wand': {
      const stick = plain ? 0xffffff : 0xc9a0ec;
      if (!plain) {
        g.lineStyle({ width: Math.max(3, s * 0.22) + ow * 2, color: ink(stick, 0.3), ...ROUND });
        g.moveTo(-s * 0.7, s * 0.9); g.lineTo(s * 0.25, -s * 0.25);
      }
      g.lineStyle({ width: Math.max(3, s * 0.22), color: stick, ...ROUND });
      g.moveTo(-s * 0.7, s * 0.9); g.lineTo(s * 0.25, -s * 0.25);
      g.lineStyle(0);
      const f = color || 0xffd35c;
      const pts = starPoints(s * 0.42, -s * 0.42, 5, s * 0.58, s * 0.3);
      sil(f, () => g.drawPolygon(pts));
      gloss(s * 0.3, -s * 0.52, s * 0.08);
      break;
    }
    case 'crown': {
      const f = color || 0xf5b21a;
      sil(f, () => {
        g.moveTo(-s, s * 0.6);
        g.lineTo(-s * 0.95, -s * 0.35);
        g.lineTo(-s * 0.45, 0);
        g.lineTo(0, -s * 0.72);
        g.lineTo(s * 0.45, 0);
        g.lineTo(s * 0.95, -s * 0.35);
        g.lineTo(s, s * 0.6);
        g.closePath();
        g.drawCircle(-s * 0.95, -s * 0.42, s * 0.14);
        g.drawCircle(0, -s * 0.8, s * 0.15);
        g.drawCircle(s * 0.95, -s * 0.42, s * 0.14);
      });
      if (!plain) {
        g.beginFill(ink(f, 0.1)); g.drawRect(-s * 0.98, s * 0.36, s * 1.96, s * 0.22); g.endFill();
        g.beginFill(0xff5f9e); drawHeart(g, 0, s * 0.18, s * 0.2); g.endFill();
        g.beginFill(0x7fd0f5); g.drawCircle(-s * 0.55, s * 0.26, s * 0.09); g.drawCircle(s * 0.55, s * 0.26, s * 0.09); g.endFill();
        gloss(-s * 0.6, -s * 0.02, s * 0.09);
      } else {
        g.beginFill(0x000000, 0.22); drawHeart(g, 0, s * 0.2, s * 0.2); g.endFill();
      }
      break;
    }
    case 'trophy': {
      const f = color || 0xf5b21a;
      const ln = ink(f, 0.3);
      const hw = Math.max(2.5, s * 0.16);
      if (!plain) {
        g.lineStyle({ width: hw + ow * 2, color: ln });
        g.moveTo(-s * 0.62, -s * 0.2);
        g.arc(-s * 0.62, -s * 0.48, s * 0.28, Math.PI * 0.5, Math.PI * 1.5);
        g.moveTo(s * 0.62, -s * 0.76);
        g.arc(s * 0.62, -s * 0.48, s * 0.28, -Math.PI * 0.5, Math.PI * 0.5);
      }
      g.lineStyle({ width: hw, color: f });
      g.moveTo(-s * 0.62, -s * 0.2);
      g.arc(-s * 0.62, -s * 0.48, s * 0.28, Math.PI * 0.5, Math.PI * 1.5);
      g.moveTo(s * 0.62, -s * 0.76);
      g.arc(s * 0.62, -s * 0.48, s * 0.28, -Math.PI * 0.5, Math.PI * 0.5);
      g.lineStyle(0);
      sil(f, () => {
        g.moveTo(-s * 0.58, -s * 0.85);
        g.lineTo(s * 0.58, -s * 0.85);
        g.quadraticCurveTo(s * 0.6, s * 0.1, 0, s * 0.12);
        g.quadraticCurveTo(-s * 0.6, s * 0.1, -s * 0.58, -s * 0.85);
        g.closePath();
        g.drawRect(-s * 0.12, 0, s * 0.24, s * 0.5);
        g.drawRoundedRect(-s * 0.46, s * 0.48, s * 0.92, s * 0.32, s * 0.1);
      });
      if (!plain) {
        g.beginFill(0xffffff, 0.8); drawSparkle(g, s * 0.12, -s * 0.42, s * 0.22); g.endFill();
        gloss(-s * 0.32, -s * 0.62, s * 0.09);
      }
      break;
    }
    case 'lock': {
      const f = color || 0xa696b8;
      const ln = ink(f, 0.3);
      const lw = Math.max(3, s * 0.2);
      if (!plain) { g.lineStyle({ width: lw + ow * 2, color: ln }); g.moveTo(-s * 0.36, -s * 0.2); g.arc(0, -s * 0.2, s * 0.36, Math.PI, 0); }
      g.lineStyle({ width: lw, color: plain ? 0xffffff : lighten(f, 0.2) });
      g.moveTo(-s * 0.36, -s * 0.2);
      g.arc(0, -s * 0.2, s * 0.36, Math.PI, 0);
      g.lineStyle(0);
      sil(f, () => g.drawRoundedRect(-s * 0.62, -s * 0.18, s * 1.24, s * 0.98, s * 0.26));
      g.beginFill(plain ? 0x000000 : 0xffffff, plain ? 0.25 : 0.9);
      drawHeart(g, 0, s * 0.3, s * 0.2);
      g.endFill();
      gloss(-s * 0.4, -s * 0.02, s * 0.08, 0.7);
      break;
    }
    case 'lip': {
      const f = color || 0xd1274b;
      sil(f, () => g.drawRoundedRect(-s * 0.24, -s * 0.85, s * 0.48, s * 0.62, s * 0.2));
      sil(plain ? 0xffffff : 0xb07ad0, () => g.drawRoundedRect(-s * 0.36, -s * 0.25, s * 0.72, s * 1.05, s * 0.16));
      if (!plain) {
        g.beginFill(0xffffff, 0.5); g.drawRoundedRect(-s * 0.36, s * 0.05, s * 0.72, s * 0.16, s * 0.05); g.endFill();
        gloss(-s * 0.1, -s * 0.66, s * 0.07);
      }
      break;
    }
    case 'flower': {
      const f = color || 0xff8fc7;
      sil(f, () => {
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
          g.drawCircle(Math.cos(a) * s * 0.52, Math.sin(a) * s * 0.52, s * 0.4);
        }
      });
      sil(plain ? 0xffffff : 0xffd35c, () => g.drawCircle(0, 0, s * 0.3));
      gloss(-s * 0.1, -s * 0.1, s * 0.07);
      break;
    }
    case 'butterfly': {
      const f = color || 0xa66ae0;
      sil(f, () => {
        g.drawEllipse(-s * 0.42, -s * 0.25, s * 0.4, s * 0.5);
        g.drawEllipse(s * 0.42, -s * 0.25, s * 0.4, s * 0.5);
        g.drawEllipse(-s * 0.3, s * 0.32, s * 0.28, s * 0.34);
        g.drawEllipse(s * 0.3, s * 0.32, s * 0.28, s * 0.34);
      }, 0.97);
      if (!plain) {
        g.beginFill(lighten(f, 0.5)); g.drawCircle(-s * 0.45, -s * 0.3, s * 0.15); g.drawCircle(s * 0.45, -s * 0.3, s * 0.15); g.endFill();
      }
      g.beginFill(plain ? 0xffffff : ink(f, 0.35)); g.drawEllipse(0, 0, s * 0.12, s * 0.5); g.endFill();
      break;
    }
    case 'flame': {
      const f = color || 0xff7a2a;
      sil(f, () => {
        g.moveTo(0, -s);
        g.bezierCurveTo(s * 0.9, -s * 0.2, s * 0.85, s * 0.9, 0, s);
        g.bezierCurveTo(-s * 0.85, s * 0.9, -s * 0.75, s * 0.1, -s * 0.3, -s * 0.25);
        g.bezierCurveTo(-s * 0.2, -s * 0.05, 0, -s * 0.3, 0, -s);
        g.closePath();
      });
      if (!color) {
        g.beginFill(0xffd35c);
        g.moveTo(0, -s * 0.15);
        g.bezierCurveTo(s * 0.45, s * 0.3, s * 0.4, s * 0.85, 0, s * 0.85);
        g.bezierCurveTo(-s * 0.4, s * 0.85, -s * 0.4, s * 0.35, 0, -s * 0.15);
        g.endFill();
        gloss(-s * 0.35, s * 0.3, s * 0.08);
      }
      break;
    }
    case 'check': {
      const f = color || 0x46c791;
      sil(f, () => g.drawCircle(0, 0, s * 0.95));
      if (!plain) { g.beginFill(0xffffff, 0.25); g.drawEllipse(0, -s * 0.45, s * 0.6, s * 0.3); g.endFill(); }
      g.lineStyle({ width: Math.max(2.5, s * 0.28), color: color ? 0x46c791 : 0xffffff, ...ROUND });
      g.moveTo(-s * 0.42, 0); g.lineTo(-s * 0.1, s * 0.34); g.lineTo(s * 0.46, -s * 0.32);
      g.lineStyle(0);
      break;
    }
    case 'gift': {
      const f = color || 0xf2607a;
      const rib = plain ? 0xffffff : 0xffd35c;
      // bow loops behind the lid
      sil(f, () => {
        g.drawEllipse(-s * 0.3, -s * 0.76, s * 0.3, s * 0.22);
        g.drawEllipse(s * 0.3, -s * 0.76, s * 0.3, s * 0.22);
      });
      sil(f, () => g.drawRoundedRect(-s * 0.8, -s * 0.3, s * 1.6, s * 1.2, s * 0.2));
      sil(f, () => g.drawRoundedRect(-s * 0.95, -s * 0.6, s * 1.9, s * 0.42, s * 0.16));
      g.beginFill(rib, plain ? 0.5 : 1);
      g.drawRect(-s * 0.15, -s * 0.6, s * 0.3, s * 1.5);
      g.endFill();
      if (!plain) {
        g.beginFill(ink(f, 0.12), 0.5); g.drawRect(-s * 0.78, -s * 0.18, s * 1.56, s * 0.08); g.endFill();
        gloss(-s * 0.55, -s * 0.48, s * 0.08);
      }
      break;
    }
    case 'camera': {
      const f = color || 0xa66ae0;
      sil(f, () => {
        g.drawRoundedRect(-s, -s * 0.55, s * 2, s * 1.4, s * 0.3);
        g.drawRoundedRect(-s * 0.45, -s * 0.9, s * 0.9, s * 0.5, s * 0.14);
      });
      g.beginFill(plain ? 0x000000 : 0xffffff, plain ? 0.28 : 0.95); g.drawCircle(0, s * 0.15, s * 0.5); g.endFill();
      g.beginFill(plain ? 0xffffff : ink(f, 0.1)); g.drawCircle(0, s * 0.15, s * 0.3); g.endFill();
      if (!plain) {
        g.beginFill(0xffffff, 0.9); g.drawCircle(-s * 0.1, s * 0.05, s * 0.08); g.endFill();
        g.beginFill(0xff8fc7); g.drawCircle(s * 0.68, -s * 0.3, s * 0.1); g.endFill();
      }
      break;
    }
    case 'dice': {
      const f = color || 0xff5f9e;
      sil(f, () => g.drawRoundedRect(-s * 0.85, -s * 0.85, s * 1.7, s * 1.7, s * 0.4));
      g.beginFill(plain ? 0x000000 : 0xffffff, plain ? 0.3 : 1);
      for (const [dx, dy] of [[-0.42, -0.42], [0.42, 0.42], [-0.42, 0.42], [0.42, -0.42]]) g.drawCircle(dx * s, dy * s, s * 0.15);
      g.endFill();
      g.beginFill(plain ? 0x000000 : 0xffffff, plain ? 0.3 : 1); drawHeart(g, 0, 0, s * 0.2); g.endFill();
      break;
    }
    case 'face': {
      const f = color || 0xf7cdae;
      sil(f, () => g.drawCircle(0, 0, s * 0.95));
      if (!plain) {
        g.beginFill(0xff8fb0, 0.5); g.drawEllipse(-s * 0.55, s * 0.2, s * 0.17, s * 0.11); g.drawEllipse(s * 0.55, s * 0.2, s * 0.17, s * 0.11); g.endFill();
      }
      g.beginFill(plain ? 0x000000 : 0x5a3428, plain ? 0.35 : 1);
      g.drawEllipse(-s * 0.34, -s * 0.06, s * 0.13, s * 0.18);
      g.drawEllipse(s * 0.34, -s * 0.06, s * 0.13, s * 0.18);
      g.endFill();
      if (!plain) { g.beginFill(0xffffff); g.drawCircle(-s * 0.38, -s * 0.12, s * 0.05); g.drawCircle(s * 0.3, -s * 0.12, s * 0.05); g.endFill(); }
      g.lineStyle({ width: Math.max(1.6, s * 0.12), color: plain ? 0x000000 : 0xc2447c, alpha: plain ? 0.35 : 1, cap: 'round' });
      g.moveTo(-s * 0.22, s * 0.32); g.quadraticCurveTo(0, s * 0.52, s * 0.22, s * 0.32);
      g.lineStyle(0);
      break;
    }
    case 'medal': {
      sil(plain ? 0xffffff : 0xf2607a, () => g.drawPolygon([-s * 0.5, -s, -s * 0.05, -s, s * 0.15, -s * 0.2, -s * 0.3, -s * 0.2]));
      sil(plain ? 0xffffff : 0x6ab4f0, () => g.drawPolygon([s * 0.5, -s, s * 0.05, -s, -s * 0.15, -s * 0.2, s * 0.3, -s * 0.2]));
      const f = color || 0xf5b21a;
      sil(f, () => g.drawCircle(0, s * 0.3, s * 0.66));
      if (!plain) { g.beginFill(lighten(f, 0.3)); g.drawCircle(0, s * 0.27, s * 0.48); g.endFill(); }
      g.beginFill(plain ? 0x000000 : 0xffffff, plain ? 0.22 : 0.9);
      g.drawPolygon(starPoints(0, s * 0.3, 5, s * 0.36, s * 0.18));
      g.endFill();
      break;
    }
    case 'mythic': {
      const f = color || 0xc39aec;
      sil(f, () => g.drawPolygon(starPoints(0, 0, 4, s, s * 0.36)));
      g.beginFill(0xffffff, plain ? 0.4 : 0.85); g.drawPolygon(starPoints(0, 0, 4, s * 0.48, s * 0.16)); g.endFill();
      break;
    }
    case 'calendar': {
      const f = color || 0xff5f9e;
      sil(f, () => g.drawRoundedRect(-s * 0.9, -s * 0.8, s * 1.8, s * 1.7, s * 0.3));
      g.beginFill(plain ? 0x000000 : 0xffffff, plain ? 0.25 : 1); g.drawRoundedRect(-s * 0.68, -s * 0.32, s * 1.36, s * 1.0, s * 0.16); g.endFill();
      g.beginFill(plain ? 0xffffff : f); drawHeart(g, 0, s * 0.18, s * 0.3); g.endFill();
      if (!plain) {
        g.beginFill(ink(f, 0.3)); g.drawCircle(-s * 0.45, -s * 0.56, s * 0.08); g.drawCircle(s * 0.45, -s * 0.56, s * 0.08); g.endFill();
      }
      break;
    }
    case 'save': {
      const f = color || 0x5ba8ec;
      sil(f, () => g.drawRoundedRect(-s * 0.85, -s * 0.85, s * 1.7, s * 1.7, s * 0.26));
      g.beginFill(plain ? 0x000000 : 0xffffff, plain ? 0.28 : 1);
      g.drawRoundedRect(-s * 0.45, -s * 0.85, s * 0.9, s * 0.55, s * 0.06);
      g.drawRoundedRect(-s * 0.55, s * 0.05, s * 1.1, s * 0.8, s * 0.12);
      g.endFill();
      if (!plain) { g.beginFill(f); drawHeart(g, 0, s * 0.42, s * 0.2); g.endFill(); }
      break;
    }
    case 'sparkle': {
      const f = color || 0xffffff;
      if (!color) {
        g.lineStyle({ width: ow * 1.5, color: 0xf0b84a, join: 'round' });
      }
      g.beginFill(f); drawSparkle(g, 0, 0, s); g.endFill();
      g.lineStyle(0);
      break;
    }
    case 'capsule': {
      // a capsule-toy ball: coloured top half, clear bottom half, a seam band
      const top = color || 0xff5f9e;
      const white = top === 0xffffff;
      if (!white) {
        g.lineStyle({ width: ow * 2, color: ink(top, 0.3) });
        g.drawCircle(0, 0, s * 0.92);
        g.lineStyle(0);
      }
      g.beginFill(white ? 0xffffff : 0xfff6fa, white ? 0.45 : 1);
      g.arc(0, 0, s * 0.92, 0, Math.PI); g.closePath();
      g.endFill();
      g.beginFill(top);
      g.arc(0, 0, s * 0.92, Math.PI, Math.PI * 2); g.closePath();
      g.endFill();
      g.beginFill(white ? 0xffffff : ink(top, 0.12), white ? 0.9 : 1);
      g.drawRoundedRect(-s * 0.96, -s * 0.09, s * 1.92, s * 0.18, s * 0.09);
      g.endFill();
      if (!white) { g.beginFill(0xffd35c); g.drawCircle(0, 0, s * 0.14); g.endFill(); }
      g.beginFill(0xffffff, white ? 0.5 : 0.8);
      g.drawEllipse(-s * 0.36, -s * 0.5, s * 0.22, s * 0.14);
      g.endFill();
      break;
    }
    case 'league': {
      // Style League shield with a star (src/league.js)
      const c = color || 0xf0a414;
      const white = c === 0xffffff;
      const w = s * 0.82, h = s * 0.95;
      sil(c, () => {
        g.moveTo(-w, -h * 0.72);
        g.quadraticCurveTo(0, -h * 1.08, w, -h * 0.72);
        g.lineTo(w, h * 0.02);
        g.quadraticCurveTo(w * 0.85, h * 0.68, 0, h);
        g.quadraticCurveTo(-w * 0.85, h * 0.68, -w, h * 0.02);
        g.closePath();
      });
      g.beginFill(white ? 0x000000 : 0xffffff, white ? 0.22 : 0.9);
      g.drawPolygon(starPoints(0, -h * 0.05, 5, s * 0.42, s * 0.21));
      g.endFill();
      gloss(-w * 0.55, -h * 0.5, s * 0.08, 0.7);
      break;
    }
    case 'shop': {
      // My Boutique storefront: striped awning over a window + door (src/boutique.js)
      const c = color || 0xff5f9e;
      const white = c === 0xffffff;
      sil(white ? 0xffffff : 0xfff6fa, () => g.drawRoundedRect(-s * 0.78, -s * 0.3, s * 1.56, s * 1.12, s * 0.14), white ? 0.9 : 1);
      if (!white) { g.lineStyle({ width: ow, color: ink(c, 0.25) }); g.drawRoundedRect(-s * 0.78, -s * 0.3, s * 1.56, s * 1.12, s * 0.14); g.lineStyle(0); }
      sil(c, () => g.drawRoundedRect(-s * 0.92, -s * 0.86, s * 1.84, s * 0.3, s * 0.12));
      for (let k = 0; k < 4; k++) {
        g.beginFill(k % 2 && !white ? 0xffffff : c);
        g.arc(-s * 0.69 + k * s * 0.46, -s * 0.56, s * 0.23, 0, Math.PI);
        g.closePath();
        g.endFill();
      }
      g.beginFill(white ? 0x000000 : 0x8ecdf5, white ? 0.25 : 1);
      g.drawRoundedRect(-s * 0.62, -s * 0.12, s * 0.62, s * 0.5, s * 0.08);
      g.drawRoundedRect(s * 0.16, -s * 0.12, s * 0.46, s * 0.94, s * 0.08);
      g.endFill();
      break;
    }
    case 'paw': {
      // Pets: a paw print (src/pets.js)
      const c = color || 0xff8fc7;
      sil(c, () => {
        g.drawEllipse(0, s * 0.3, s * 0.5, s * 0.42);
        g.drawEllipse(-s * 0.62, -s * 0.12, s * 0.2, s * 0.26);
        g.drawEllipse(-s * 0.24, -s * 0.52, s * 0.21, s * 0.27);
        g.drawEllipse(s * 0.24, -s * 0.52, s * 0.21, s * 0.27);
        g.drawEllipse(s * 0.62, -s * 0.12, s * 0.2, s * 0.26);
      });
      gloss(-s * 0.2, s * 0.16, s * 0.1, 0.6);
      break;
    }
    case 'gear': {
      // Settings (home screen): a rounded cog with a heart-shaped hole
      const c = color || 0x8f7ab8;
      const cog = () => {
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          g.drawCircle(Math.cos(a) * s * 0.76, Math.sin(a) * s * 0.76, s * 0.24);
        }
        g.drawCircle(0, 0, s * 0.78);
      };
      if (!plain) {
        const ln = ink(c, 0.3);
        g.lineStyle({ width: ow * 2, color: ln });
        g.beginFill(ln); cog(); g.endFill();
        g.beginHole(); drawHeart(g, 0, s * 0.02, s * 0.36); g.endHole();
        g.lineStyle(0);
      }
      g.beginFill(c); cog(); g.endFill();
      g.beginHole();
      drawHeart(g, 0, s * 0.02, s * 0.36);
      g.endHole();
      if (!plain) {
        g.lineStyle({ width: ow, color: ink(c, 0.3) });
        drawHeart(g, 0, s * 0.02, s * 0.36);
        g.lineStyle(0);
        gloss(-s * 0.42, -s * 0.4, s * 0.09, 0.6);
      }
      break;
    }
  }
  return g;
}

function bowIcon(g, x, y, c, s, ow = 0) {
  // two puffy loops, two little tails and a round knot
  const shape = () => {
    for (const d of [-1, 1]) {
      g.moveTo(x, y);
      g.bezierCurveTo(x + d * s * 0.5, y - s * 0.95, x + d * s * 1.15, y - s * 0.8, x + d * s * 1.0, y - s * 0.1);
      g.bezierCurveTo(x + d * s * 0.95, y + s * 0.45, x + d * s * 0.45, y + s * 0.35, x, y);
      g.closePath();
      g.moveTo(x + d * s * 0.08, y + s * 0.1);
      g.lineTo(x + d * s * 0.62, y + s * 0.88);
      g.lineTo(x + d * s * 0.38, y + s * 0.78);
      g.lineTo(x + d * s * 0.28, y + s * 0.95);
      g.lineTo(x - d * s * 0.06, y + s * 0.2);
      g.closePath();
    }
    g.drawCircle(x, y + s * 0.02, s * 0.27);
  };
  if (ow) {
    const ln = ink(c, 0.3);
    g.lineStyle({ width: ow * 2, color: ln, ...ROUND });
    g.beginFill(ln); shape(); g.endFill();
    g.lineStyle(0);
  }
  g.beginFill(c);
  shape();
  g.endFill();
  if (ow) {
    g.beginFill(ink(c, 0.1));
    g.drawEllipse(x - s * 0.42, y - s * 0.05, s * 0.2, s * 0.13);
    g.drawEllipse(x + s * 0.42, y - s * 0.05, s * 0.2, s * 0.13);
    g.endFill();
  }
  if (ow) g.beginFill(lighten(c, 0.18));
  else if (c === 0xffffff) g.beginFill(0x000000, 0.15);
  else g.beginFill(darken(c, 0.2));
  g.drawCircle(x, y + s * 0.02, s * 0.24);
  g.endFill();
  if (ow) {
    g.beginFill(0xffffff, 0.85);
    g.drawEllipse(x - s * 0.7, y - s * 0.45, s * 0.13, s * 0.08);
    g.endFill();
  }
}

/** Cute white candy pill (HUD): soft shadow, lip, coloured outline, inner gloss. */
function hudPill(g, w, h, edge) {
  const line = ink(edge, 0.18);
  g.beginFill(line, 0.16);
  g.drawRoundedRect(1, 5, w, h, h / 2);
  g.endFill();
  g.lineStyle({ width: 2.5, color: line });
  g.beginFill(mixColor(edge, 0xffffff, 0.35));
  g.drawRoundedRect(0, 3, w, h, h / 2);
  g.endFill();
  g.beginFill(0xfffbfd);
  g.drawRoundedRect(0, 0, w, h, h / 2);
  g.endFill();
  g.lineStyle(0);
  g.lineStyle({ width: 3, color: mixColor(edge, 0xffffff, 0.75), alpha: 0.9 });
  g.drawRoundedRect(4, 4, w - 8, h - 8, (h - 8) / 2);
  g.lineStyle(0);
  g.beginFill(0xffffff, 0.9);
  g.drawRoundedRect(h * 0.5, 4, w - h, h * 0.22, h * 0.11);
  g.endFill();
}

/** HUD with coins + level bar. Scene adds it last so it sits on top. */
export function makeHUD(W, leftInset = 0) {
  const c = new PIXI.Container();

  // coin pill
  const pill = new PIXI.Container();
  const pg = new PIXI.Graphics();
  hudPill(pg, 150, 46, 0xf5b21a);
  pill.addChild(pg);
  const coin = makeIcon('coin', 36);
  coin.position.set(25, 23);
  pill.addChild(coin);
  const amount = new PIXI.Text(fmt(save.coins), { ...textStyle(24, 0x8a3060, 0xffffff, 0), fontWeight: '700' });
  amount.anchor.set(0, 0.5);
  amount.position.set(49, 23);
  pill.addChild(amount);
  const fitAmt = () => { amount.scale.set(1); if (amount.width > 92) amount.scale.set(92 / amount.width); };
  fitAmt();
  // Keep the two pills apart even on a 320px phone.
  const scale = Math.min(1, (W - leftInset - 34) / (168 + 150));
  pill.scale.set(scale);
  pill.position.set(W - 12 - 150 * scale, 12);
  c.addChild(pill);

  // level pill with progress
  const lp = new PIXI.Container();
  const lg = new PIXI.Graphics();
  hudPill(lg, 168, 46, 0xff5f9e);
  lp.addChild(lg);
  const badge = new PIXI.Graphics();
  badge.lineStyle({ width: 2.5, color: ink(0xff8fc7, 0.25) });
  badge.beginFill(0xffc2dc);
  badge.drawCircle(24, 23, 17);
  badge.endFill();
  badge.lineStyle(0);
  badge.beginFill(0xffffff, 0.55);
  badge.drawEllipse(22, 14, 9, 4);
  badge.endFill();
  lp.addChild(badge);
  const starIc = makeIcon('star', 28);
  starIc.position.set(24, 23);
  lp.addChild(starIc);
  const lvLabel = () => `Lv ${level()} · ${rankFor().name}`;
  const lvText = new PIXI.Text(lvLabel(), { ...textStyle(14, 0x8a3060, 0xffffff, 0), fontWeight: '700' });
  lvText.anchor.set(0, 0.5);
  lvText.position.set(46, 16);
  const fitLv = () => { lvText.scale.set(1); if (lvText.width > 112) lvText.scale.set(112 / lvText.width); };
  fitLv();
  lp.addChild(lvText);
  // progress bar
  const barBg = new PIXI.Graphics();
  barBg.lineStyle({ width: 1.5, color: 0xe7a9c8 });
  barBg.beginFill(0xfbe1ee);
  barBg.drawRoundedRect(46, 27, 108, 11, 5.5);
  barBg.endFill();
  barBg.lineStyle(0);
  lp.addChild(barBg);
  const bar = new PIXI.Graphics();
  bar.beginFill(0xff6fa8);
  bar.drawRoundedRect(0, 0, 108, 11, 5.5);
  bar.endFill();
  bar.beginFill(0xffffff, 0.45);
  bar.drawRoundedRect(3, 1.5, 102, 3.5, 1.75);
  bar.endFill();
  bar.position.set(46, 27);
  bar.scale.x = Math.max(0.06, levelProgress());
  lp.addChild(bar);
  lp.scale.set(scale);
  lp.position.set(12 + leftInset, 12);
  c.addChild(lp);

  c.coinTarget = () => ({ x: pill.x + coin.x * scale, y: pill.y + coin.y * scale });
  c.refresh = () => {
    amount.text = fmt(save.coins);
    fitAmt();
    lvText.text = lvLabel();
    fitLv();
    bar.scale.x = Math.max(0.06, levelProgress());
  };
  c.bumpCoin = () => {
    killTweensOf(coin.scale);
    coin.scale.set(1.4);
    tween(coin.scale, { x: 1, y: 1 }, 300, { ease: Ease.backOut });
    c.refresh();
  };
  return c;
}

/** Dreamy pastel background: smooth vertical gradient, soft bokeh orbs, a few
 *  faint hearts and twinkles, and a soft cloud bank along the bottom.
 *  In night mode the same hues are deepened toward an evening plum, the
 *  bokeh dims and the twinkles brighten into stars. */
export function makeBackground(W, H, topColor = 0xffd9ec, botColor = 0xffb1d8, blobColor = 0xffffff) {
  const night = isNight();
  const top = nite(topColor);
  const bot = nite(botColor);
  const g = new PIXI.Graphics();
  const bands = 48;
  for (let i = 0; i < bands; i++) {
    const t = i / (bands - 1);
    g.beginFill(mixHex(top, bot, t * t * (3 - 2 * t)));
    g.drawRect(0, (H / bands) * i - 1, W, H / bands + 2);
    g.endFill();
  }
  const area = W * H;
  // soft bokeh: each orb is a few stacked circles so its edge falls off softly
  const nb = Math.round(Math.min(18, Math.max(8, area / 60000)));
  for (let i = 0; i < nb; i++) {
    const x = rand(0, W), y = rand(0, H), r = rand(30, 110);
    const a = night ? 0.035 : rand(0.06, 0.1);
    for (let k = 0; k < 3; k++) {
      g.beginFill(blobColor, a * (k === 2 ? 1.4 : 0.7));
      g.drawCircle(x, y, r * (1 - k * 0.12));
      g.endFill();
    }
    if (!night && r > 60) {
      g.beginFill(0xffffff, 0.12);
      g.drawEllipse(x - r * 0.35, y - r * 0.4, r * 0.25, r * 0.15);
      g.endFill();
    }
  }
  // faint floating hearts
  const nh = Math.round(Math.min(14, Math.max(6, area / 70000)));
  for (let i = 0; i < nh; i++) {
    g.beginFill(0xffffff, night ? 0.06 : rand(0.16, 0.28));
    drawHeart(g, rand(0, W), rand(0, H), rand(6, 16));
    g.endFill();
  }
  // tiny dots + twinkles (stars at night)
  for (let i = 0; i < 40; i++) {
    g.beginFill(0xffffff, night ? rand(0.3, 0.8) : rand(0.18, 0.45));
    g.drawCircle(rand(0, W), rand(0, H), night ? rand(1, 2.5) : rand(1.5, 3.5));
    g.endFill();
  }
  for (let i = 0; i < 12; i++) {
    g.beginFill(0xffffff, night ? rand(0.5, 0.9) : rand(0.35, 0.6));
    drawSparkle(g, rand(0, W), rand(0, H), rand(4, 9));
    g.endFill();
  }
  // soft cloud bank along the bottom edge
  const cloudA = night ? 0.05 : 0.22;
  for (const [yy, a, rr] of [[H + 10, cloudA * 0.7, 70], [H + 24, cloudA, 56]]) {
    g.beginFill(0xffffff, a);
    for (let x = -40; x < W + 60; x += rr * 1.25) g.drawCircle(x + rand(-10, 10), yy + rand(-8, 8), rr * rand(0.8, 1.1));
    g.endFill();
  }
  return staticBackdrop(g, W, H);
}

// Canvas replays every gradient band, cloud and sparkle on every frame.
// Keep one screen-sized image for this scene, released with the backdrop.
export function staticBackdrop(art, W, H) {
  art.eventMode = 'none';
  const renderer = G.app?.renderer;
  if (renderer?.type !== PIXI.RENDERER_TYPE.CANVAS) return art;
  let texture;
  try {
    texture = renderer.generateTexture(art, {
      region: new PIXI.Rectangle(0, 0, W, H),
      resolution: Math.min(1, Math.sqrt(1200000 / (W * H))),
    });
  } catch { return art; }
  art.destroy({ children: true });
  const sprite = new PIXI.Sprite(texture);
  sprite.width = W;
  sprite.height = H;
  sprite.eventMode = 'none';
  sprite.once('destroyed', () => texture.destroy(true));
  return sprite;
}

function mixHex(c1, c2, t) {
  const r = Math.round(((c1 >> 16) & 255) + (((c2 >> 16) & 255) - ((c1 >> 16) & 255)) * t);
  const g = Math.round(((c1 >> 8) & 255) + (((c2 >> 8) & 255) - ((c1 >> 8) & 255)) * t);
  const b = Math.round((c1 & 255) + ((c2 & 255) - (c1 & 255)) * t);
  return (r << 16) | (g << 8) | b;
}

/** Rarity stars row (for shop cards). */
export function rarityStars(n, size = 14) {
  const c = new PIXI.Container();
  for (let i = 0; i < n; i++) {
    const s = n >= 6 ? makeIcon('mythic', size + 2) : makeIcon('star', size);
    s.x = i * (size + 2);
    c.addChild(s);
  }
  c.pivot.x = ((n - 1) * (size + 2)) / 2;
  return c;
}
