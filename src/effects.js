// Particle-ish effects: sparkles, confetti, floating hearts/text, coin flights.
// All drawn with Graphics and animated by one shared updater (registered in main.js).

import { rand, choice, starPoints, drawHeart, drawSparkle } from './util.js';
import { tween, Ease } from './tween.js';
import { Sfx } from './sound.js';
import { G } from './game.js';

export const fxLayer = new PIXI.Container(); // always on top, added by main.js
fxLayer.eventMode = 'none'; // decorative bursts never receive pointer events
const parts = [];
const motionPref = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
export const reducedMotion = () => !!motionPref?.matches;

const SPARKLE_COLORS = [0xffffff, 0xffe08a, 0xffb3d3, 0xc4e4fb, 0xe6d4fa];

// Each pool keeps a bounded number of detached, already-drawn Graphics.
// Recolour and scale the same vector paths instead of rebuilding geometry
// (and tessellating it again in WebGL) for every sparkle and confetti piece.
const pools = { star4: [], star5: [], paper: [], heart: [] };
const POOL_LIMIT = 96;

function particle(shape, color, scale = 1) {
  const pool = pools[shape];
  let g = pool.pop();
  if (!g) {
    g = new PIXI.Graphics();
    g.particlePool = pool;
    g.beginFill(0xffffff);
    if (shape === 'paper') g.drawRect(-4, -6, 8, 12);
    else if (shape === 'heart') drawHeart(g, 0, 0, 6);
    else {
      const spikes = shape === 'star4' ? 4 : 5;
      g.drawPolygon(starPoints(0, 0, spikes, 10, spikes === 4 ? 3.2 : 5));
    }
    g.endFill();
  }
  g.tint = color;
  g.visible = true;
  g.alpha = 1;
  g.rotation = 0;
  g.scale.set(scale);
  return g;
}

function recycle(g) {
  const pool = g.particlePool;
  if (!pool || pool.length >= POOL_LIMIT) {
    g.destroy();
    return;
  }
  fxLayer.removeChild(g);
  pool.push(g);
}

// Clear purely decorative flights at the cut. Rewards have already been
// credited. A replay should never start under the last round's confetti.
export function clearEffects() {
  for (const { g } of parts) if (!g.destroyed) recycle(g);
  parts.length = 0;
  for (const child of fxLayer.removeChildren()) child.destroy({ children: true });
}

function makeStarG(color, r, spikes = 4) {
  return particle(spikes === 4 ? 'star4' : 'star5', color, r / 10);
}

/** Star burst at a point (global coordinates). */
export function sparkleBurst(x, y, opts = {}) {
  const quiet = reducedMotion();
  const n = quiet ? Math.min(opts.n || 12, 3) : opts.n || 12;
  const colors = opts.colors || SPARKLE_COLORS;
  for (let i = 0; i < n; i++) {
    const g = makeStarG(choice(colors), rand(4, 10), Math.random() < 0.3 ? 5 : 4);
    g.x = x; g.y = y;
    g.rotation = rand(0, Math.PI);
    const a = rand(0, Math.PI * 2);
    const sp = quiet ? 0.8 : rand(1.5, 5.5) * (opts.power || 1);
    fxLayer.addChild(g);
    parts.push({ g, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 1.5, vr: rand(-0.2, 0.2), grav: 0.12, life: quiet ? 240 : rand(500, 900), t: 0, fade: true });
  }
}

/** Gentle ambient falling sparkles across the top of the screen. Call every frame-ish. */
export function ambientSparkle(W, H, ms = 1000 / 60) {
  if (reducedMotion() || Math.random() > 0.12 * ms / 16.667) return;
  const g = makeStarG(choice(SPARKLE_COLORS), rand(3, 7));
  g.x = rand(0, W); g.y = -10;
  g.alpha = rand(0.4, 0.9);
  fxLayer.addChild(g);
  parts.push({ g, vx: rand(-0.3, 0.3), vy: rand(0.7, 1.6), vr: rand(-0.05, 0.05), grav: 0, life: 9000, t: 0, floorY: H + 20, twinkle: true });
}

/** A shower plus two party poppers for bigger rewards. Set the launch
 *  velocity from the screen height so each arc peaks beside the prize. */
export function confetti(W, count = 80) {
  if (reducedMotion()) return;
  const colors = [0xff5f9e, 0xffd35c, 0x8ec9f5, 0x9be8c8, 0xc39aec, 0xffffff];
  const n = Math.min(count, 84);
  for (let i = 0; i < n; i++) {
    const launch = n >= 50 && i < n * 0.7;
    const shape = i % 5 === 0 ? 'star4' : i % 3 ? 'paper' : 'heart';
    const g = particle(shape, choice(colors));
    g.rotation = rand(0, Math.PI * 2);
    fxLayer.addChild(g);
    const p = { g, vr: rand(-0.2, 0.2), sway: rand(0.5, 1.4), swayT: rand(0, 9), t: 0, fade: true, flip: shape === 'paper' };
    if (launch) {
      const side = i % 2 ? 1 : -1;
      const rise = G.H * rand(0.35, 0.8), frames = rand(34, 55);
      g.x = side > 0 ? 0 : G.W;
      g.y = G.H * 0.93;
      p.vx = side * G.W * rand(0.06, 0.37) / frames;
      p.vy = -2 * rise / frames;
      p.grav = -p.vy / frames;
      p.life = frames * 34;
    } else {
      g.x = rand(0, W);
      g.y = rand(-200, -10);
      p.vx = rand(-1, 1);
      p.vy = rand(2, 5);
      p.grav = 0.03;
      p.life = 3300;
    }
    parts.push(p);
  }
}

/** A ring of tapered rays opening behind an award as it lands. Local to
 *  the prize so the flash follows a moving or scaled results panel. */
export function prizeGlow(target, radius, color = 0xffbe23, delay = 0) {
  if (reducedMotion()) return;
  const rays = new PIXI.Graphics();
  rays.position.copyFrom(target.position);
  rays.eventMode = 'none';
  rays.alpha = 0;
  target.parent.addChildAt(rays, target.parent.getChildIndex(target));
  for (let i = 0; i < 16; i++) {
    const angle = i * Math.PI / 8;
    const x = Math.cos(angle), y = Math.sin(angle);
    rays.beginFill(i % 2 ? 0xfff2ae : color)
      .drawPolygon([x*23, y*23, x*46-y*4, y*46+x*4, x*76, y*76, x*46+y*4, y*46-x*4]).endFill();
    if (!(i % 2)) {
      rays.beginFill(color);
      drawSparkle(rays, x*91, y*91, 9);
      rays.endFill();
    }
  }
  tween(rays, {}, 560, {
    delay, ease: Ease.linear,
    onUpdate(p) {
      if (rays.destroyed) return;
      rays.alpha = Math.sin(Math.PI * p);
      rays.rotation = p * 0.45;
      rays.scale.set(Ease.cubicOut(p) * radius / 100);
    },
    onDone: () => { if (!rays.destroyed) rays.destroy(); },
  });
}

/** Floating heart(s) rising from a point. */
export function floatHearts(x, y, n = 3, color = 0xff5f9e) {
  if (reducedMotion()) return;
  for (let i = 0; i < n; i++) {
    const g = particle('heart', color, rand(1, 2));
    g.x = x + rand(-24, 24); g.y = y;
    fxLayer.addChild(g);
    parts.push({ g, vx: rand(-0.4, 0.4), vy: rand(-2.4, -1.2), vr: rand(-0.06, 0.06), grav: -0.005, sway: rand(0.5, 1.4), swayT: rand(0, 9), life: rand(900, 1500), t: 0, fade: true });
  }
}

/** Floating score/text popup at a point. opts: { size, fill, stroke, dur, hold (ms fully visible first) } */
export function floatText(x, y, str, opts = {}) {
  const t = new PIXI.Text(str, {
    fontFamily: 'GameFont',
    fontSize: opts.size || 30,
    fontWeight: '900',
    fill: opts.fill || 0xffffff,
    stroke: opts.stroke ?? 0xc2447c,
    strokeThickness: 5,
  });
  t.anchor.set(0.5);
  // keep long messages on screen when they pop up near an edge (incl. the 1.15 pop)
  const half = t.width * 0.58;
  if (G.W && half * 2 < G.W - 8) x = Math.max(half + 4, Math.min(G.W - half - 4, x));
  t.x = x; t.y = y;
  fxLayer.addChild(t);
  const dur = opts.dur || 900;
  if (opts.hold) {
    // a big moment: stay fully visible for opts.hold ms, then fade while drifting up
    tween(t, { y: y - 70 }, dur, { ease: Ease.quadOut });
    tween(t, { alpha: 0 }, Math.max(200, dur - opts.hold), { delay: opts.hold, ease: Ease.quadIn, onDone: () => !t.destroyed && t.destroy() });
  } else tween(t, { y: y - 70, alpha: 0 }, dur, { ease: Ease.quadOut, onDone: () => !t.destroyed && t.destroy() });
  tween(t.scale, { x: 1.15, y: 1.15 }, 160, { ease: Ease.backOut });
}

function drawCoin(g, r = 12) {
  g.beginFill(0xbc6617); g.drawCircle(0, 1, r); g.endFill();
  g.beginFill(0xffec99); g.drawCircle(0, 0, r); g.endFill();
  g.beginFill(0xffd35c); g.drawCircle(0, 0, r * 0.78); g.endFill();
  g.beginFill(0xe9961e); drawHeart(g, 0, r * 0.06, r * 0.5); g.endFill();
  g.beginFill(0xffffff); drawSparkle(g, -5, -6, 4); g.endFill();
}

/** Coins fly from (x,y) to (tx,ty); onArrive fires per coin (update the HUD there). */
export function coinFly(x, y, tx, ty, n, onArrive) {
  if (n <= 0) return;
  n = Math.min(n, 14);
  if (reducedMotion()) {
    Sfx.coin();
    for (let i = 0; i < n; i++) onArrive?.(i);
    return;
  }
  for (let i = 0; i < n; i++) {
    const g = new PIXI.Graphics();
    drawCoin(g);
    g.visible = false;
    g.x = x + rand(-30, 30); g.y = y + rand(-20, 20);
    fxLayer.addChild(g);
    const midx = (g.x + tx) / 2 + rand(-80, 80);
    const midy = Math.max(14, Math.min(g.y, ty) - rand(40, 140));
    const start = { x: g.x, y: g.y };
    tween(g, {}, 540, {
      delay: i * 45,
      ease: Ease.quadIn,
      onUpdate: (e, progress) => {
        if (g.destroyed) return;
        g.visible = true;
        const size = Math.min(1, progress * 5);
        g.scale.set(size * (0.18 + 0.82 * Math.abs(Math.cos(progress * Math.PI * 3))), size);
        const u = 1 - e;
        g.x = u * u * start.x + 2 * u * e * midx + e * e * tx;
        g.y = u * u * start.y + 2 * u * e * midy + e * e * ty;
        g.rotation = Math.sin(progress * Math.PI) * 0.4;
      },
      onDone: () => {
        if (g.destroyed) return;
        g.destroy();
        Sfx.coin();
        sparkleBurst(tx, ty, { n: 4, power: 0.5 });
        if (onArrive) onArrive(i);
      },
    });
  }
}

// The reverse loop already visited the tail. Swap it into the vacated
// slot without changing the display list's drawing order.
function removePart(i) {
  const tail = parts.pop();
  if (i < parts.length) parts[i] = tail;
}

/** Per-frame particle update — call with deltaMS. */
export function updateEffects(ms) {
  const k = ms / 16.667;
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.t += ms;
    if (p.g.destroyed) { removePart(i); continue; }
    if (p.sway !== undefined) { p.swayT += ms / 300; p.g.x += Math.sin(p.swayT) * p.sway * k; }
    p.vy += (p.grav || 0) * k;
    p.g.x += p.vx * k;
    p.g.y += p.vy * k;
    p.g.rotation += (p.vr || 0) * k;
    if (p.flip) p.g.scale.x = Math.cos(p.t / 90 + p.swayT);
    // Confetti starts above the viewport and can fall past it long before
    // its fade ends. Keep simulating off-screen pieces for resize and re-entry.
    p.g.visible = p.g.x >= -16 && p.g.x <= G.W + 16 && p.g.y >= -16 && p.g.y <= G.H + 16;
    if (p.twinkle) p.g.alpha = 0.5 + 0.5 * Math.sin(p.t / 120);
    if (p.fade && p.t > p.life * 0.6) p.g.alpha = Math.max(0, 1 - (p.t - p.life * 0.6) / (p.life * 0.4));
    const dead = p.t >= p.life || (p.floorY !== undefined && p.g.y > p.floorY);
    if (dead) { recycle(p.g); removePart(i); }
  }
}

/** Quick screen shake on a container (usually the scene root). Overlapping
 *  shakes merge into one (the container always returns to where it was). */
export function shake(container, power = 8, dur = 300) {
  if (reducedMotion()) return;
  const cur = container._shake;
  if (cur && !cur.done) {
    // already shaking: restart the decay at the stronger power
    cur.power = Math.max(power, cur.power * (1 - Math.min(1, (performance.now() - cur.start) / cur.dur)));
    cur.dur = Math.max(dur, 120);
    cur.start = performance.now();
    return;
  }
  const sh = { ox: container.x, oy: container.y, power, dur, start: performance.now(), done: false };
  container._shake = sh;
  const step = () => {
    const t = (performance.now() - sh.start) / sh.dur;
    if (t >= 1 || container.destroyed) {
      sh.done = true;
      if (!container.destroyed) { container.x = sh.ox; container.y = sh.oy; }
      PIXI.Ticker.shared.remove(step);
      return;
    }
    const damp = 1 - t;
    container.x = sh.ox + rand(-sh.power, sh.power) * damp;
    container.y = sh.oy + rand(-sh.power, sh.power) * damp;
  };
  PIXI.Ticker.shared.add(step);
}
