// Web Audio effects and the shared audio context for the soundtrack.

import { emit } from './events.js';

let ctx = null;
let effectsBus = null;
let lastCoin = -Infinity;
let enabled = true;

export function setSoundEnabled(v) {
  enabled = v;
  if (!enabled) silenceEffects();
}
export function soundEnabled() { return enabled; }

// Temporary mutes that don't touch the player's own sound setting: an ad is
// playing, the portal asked for silence... Each reason is lifted on its own.
const holds = new Set();
export function setMuted(reason, on) {
  const wasMuted = holds.size > 0;
  if (on) holds.add(reason); else holds.delete(reason);
  const muted = holds.size > 0;
  if (muted === wasMuted) return;
  if (muted) silenceEffects();
  emit('audio:mute', { muted });
}

// Fade the entire effect, including any scheduled notes in a fanfare. A new
// bus on the next tap keeps old notes silent even after a very short mute.
function silenceEffects() {
  if (!effectsBus) return;
  const now = ctx.currentTime;
  effectsBus.gain.setValueAtTime(effectsBus.gain.value, now);
  effectsBus.gain.linearRampToValueAtTime(0, now + 0.01);
  effectsBus = null;
  lastCoin = -Infinity;
}

function effectsOutput() {
  if (!enabled || holds.size || !ctx || document.hidden) return null;
  if (ctx.state !== 'running') { resumeCtx(); return null; }
  if (!effectsBus) {
    effectsBus = ctx.createGain();
    effectsBus.gain.value = 0.8;
    effectsBus.connect(ctx.destination);
  }
  return effectsBus;
}

// Background music (src/music.js) shares the context and has its own on/off
// setting, but obeys the same temporary mutes (ad playing, portal settings).
/** True when no temporary mute is active (no ad playing, portal allows audio). */
export function isAudible() { return holds.size === 0; }
/** The shared AudioContext, or null before the first user gesture created it. */
export function audioContext() { return ctx; }

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) ctx = new AC();
  }
  if (ctx && (ctx.state === 'suspended' || ctx.state === 'interrupted')) resumeCtx();
  return ctx;
}

function resumeCtx() {
  try { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* old webkit */ }
}

// Unlock audio on a user gesture (mobile requirement). iOS only counts some
// events as gestures (touchend / click, not always pointerdown), and a phone
// call or tab switch can suspend the context again, so keep listening until
// the context is actually running and resume it when the tab comes back.
export function initSound() {
  const evs = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'];
  const unlock = () => {
    const c = ac();
    if (c) emit('audio:unlock');
    if (c && c.state === 'running') evs.forEach((e) => window.removeEventListener(e, unlock, true));
  };
  evs.forEach((e) => window.addEventListener(e, unlock, true));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { silenceEffects(); return; }
    if (!ctx || ctx.state === 'running') return;
    resumeCtx();
    evs.forEach((e) => window.addEventListener(e, unlock, true)); // in case resume needs a fresh gesture
  });
}

function tone(freq, dur = 0.12, type = 'sine', vol = 0.16, when = 0, slide = 0) {
  const out = effectsOutput();
  if (!out) return;
  const c = out.context;
  const t0 = c.currentTime + when;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(out);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

function noise(dur = 0.15, vol = 0.08, when = 0) {
  const out = effectsOutput();
  if (!out) return;
  const c = out.context;
  const t0 = c.currentTime + when;
  const buf = c.createBuffer(1, c.sampleRate * dur, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = c.createBufferSource();
  src.buffer = buf;
  const g = c.createGain();
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(g).connect(out);
  src.start(t0);
}

// Streak pitch: climbs a major scale from D4, two octaves at most.
const SCALE = [0, 2, 4, 5, 7, 9, 11];
function comboFreq(n) {
  const k = Math.max(0, Math.min(14, (n | 0) - 1));
  return 293.66 * Math.pow(2, (Math.floor(k / 7) * 12 + SCALE[k % 7]) / 12);
}

// Two short, reusable downbeat/backbeat samples for Runway Rhythm. The
// descending kick gives body, while a pitched rim and brush cut through on phones.
let runwayKit;
function runwayHit(backbeat) {
  const b = ctx.createBuffer(1, 3200, 16000);
  const data = b.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    const t = i / 16000;
    const kick = Math.sin(2 * Math.PI * (72 * t + 2.4 * (1 - Math.exp(-58 * t))));
    const rim = Math.sin(2 * Math.PI * (backbeat ? 440 : 294) * t);
    const brush = (Math.random() - 0.5) * (backbeat ? 0.23 : 0.06);
    data[i] = Math.min(1, i / 16) * (kick * Math.exp(-26 * t) * (backbeat ? 0.13 : 0.24)
      + (rim * 0.11 + brush) * Math.exp(-45 * t));
  }
  return b;
}

export const Sfx = {
  runwayBeat(index, delayMs) {
    const out = effectsOutput();
    if (!out) return null;
    if (!runwayKit) runwayKit = [runwayHit(false), runwayHit(true)];
    const src = ctx.createBufferSource();
    src.buffer = runwayKit[index % 2];
    src.connect(out);
    src.start(ctx.currentTime + Math.max(0, delayMs) / 1000);
    return src;
  },
  tap() { tone(660, 0.06, 'sine', 0.1); },
  pop() { tone(520, 0.09, 'triangle', 0.18, 0, 400); noise(0.06, 0.05); },
  sparkle() { tone(1320, 0.1, 'sine', 0.09); tone(1760, 0.12, 'sine', 0.07, 0.05); },
  good() { tone(784, 0.1, 'triangle', 0.14); tone(1047, 0.14, 'triangle', 0.12, 0.07); },
  perfect() { tone(1047, 0.09, 'triangle', 0.13); tone(1319, 0.09, 'triangle', 0.12, 0.06); tone(1568, 0.16, 'triangle', 0.12, 0.12); },
  bad() { tone(220, 0.2, 'sawtooth', 0.08, 0, -80); },
  miss() { tone(300, 0.12, 'sine', 0.07, 0, -120); },
  coin() {
    // Coin flights can land several coins on one frame. Play one soft chime.
    if (!effectsOutput() || ctx.currentTime - lastCoin < 0.1) return;
    lastCoin = ctx.currentTime;
    tone(740, 0.09, 'triangle', 0.075);
    tone(988, 0.15, 'sine', 0.06, 0.055);
  },
  buy() { tone(659, 0.08, 'triangle', 0.13); tone(880, 0.08, 'triangle', 0.13, 0.07); tone(1319, 0.2, 'triangle', 0.13, 0.14); },
  equip() { tone(587, 0.09, 'sine', 0.085); tone(740, 0.14, 'sine', 0.065, 0.055); },
  flip() { tone(740, 0.07, 'sine', 0.09, 0, 200); },
  match() { tone(880, 0.09, 'triangle', 0.13); tone(1109, 0.09, 'triangle', 0.12, 0.07); tone(1319, 0.14, 'triangle', 0.12, 0.14); },
  clap() { noise(0.09, 0.12); },
  whoosh() { tone(200, 0.25, 'sine', 0.06, 0, 500); },
  fanfare() {
    const seq = [523, 659, 784, 1047, 784, 1047, 1319];
    seq.forEach((f, i) => tone(f, 0.16, 'triangle', 0.13, i * 0.11));
    tone(1568, 0.5, 'triangle', 0.14, seq.length * 0.11);
  },
  drum() { tone(120, 0.2, 'sine', 0.2, 0, -60); noise(0.1, 0.1); },
  note(i) { tone([523, 659, 784, 988][i % 4], 0.18, 'triangle', 0.14); },
  tick() { tone(880, 0.04, 'sine', 0.05); },
  countdown() { tone(660, 0.12, 'sine', 0.12); },
  go() { tone(990, 0.3, 'triangle', 0.15); },
  // Style Battle
  reel() { tone(1200, 0.03, 'square', 0.035); },
  shutter() { noise(0.04, 0.07); tone(2400, 0.03, 'square', 0.025, 0.01); },
  urgent() { tone(988, 0.07, 'square', 0.07); tone(988, 0.07, 'square', 0.06, 0.12); },
  cheer() {
    for (let i = 0; i < 6; i++) noise(0.08, 0.06 + Math.random() * 0.05, i * 0.07 + Math.random() * 0.03);
    tone(880, 0.12, 'triangle', 0.06, 0.05, 220); tone(1175, 0.16, 'triangle', 0.05, 0.16, 200);
  },
  drumroll(sec = 1.2) {
    const n = Math.round(sec / 0.06);
    for (let i = 0; i < n; i++) tone(140, 0.06, 'sine', 0.05 + 0.1 * (i / n), i * 0.06, -40);
    tone(110, 0.35, 'sine', 0.22, sec, -50); noise(0.2, 0.12, sec);
  },
  star(i) { tone([659, 784, 988, 1175, 1568][Math.max(0, Math.min(4, i))], 0.14, 'triangle', 0.12); },
  // Glam Capsule machine
  crank() { for (let i = 0; i < 6; i++) { tone(320 + i * 40, 0.05, 'square', 0.04, i * 0.09); noise(0.03, 0.04, i * 0.09); } },
  plop() { tone(260, 0.16, 'sine', 0.18, 0, -120); tone(180, 0.12, 'triangle', 0.1, 0.12, -60); },
  wobble() { tone(520, 0.08, 'triangle', 0.1, 0, 160); noise(0.05, 0.05); },
  rarityUp(i) { const b = [659, 880, 1175][Math.max(0, Math.min(2, i))]; tone(b, 0.12, 'triangle', 0.13); tone(b * 1.26, 0.12, 'triangle', 0.12, 0.08); tone(b * 1.5, 0.22, 'triangle', 0.12, 0.16); },
  crack() { noise(0.12, 0.14); tone(1400, 0.08, 'square', 0.05, 0, -600); tone(880, 0.25, 'triangle', 0.1, 0.06, 440); },
  legendary() {
    const seq = [523, 659, 784, 1047, 1319, 1568, 2093];
    seq.forEach((f, i) => tone(f, 0.2, 'triangle', 0.12, i * 0.08));
    tone(1047, 0.8, 'sine', 0.1, 0.6); tone(1319, 0.8, 'sine', 0.08, 0.6); tone(1568, 0.9, 'sine', 0.08, 0.6);
  },
  // My Boutique + Pets
  ding() { tone(1568, 0.5, 'sine', 0.07); tone(2093, 0.6, 'sine', 0.04, 0.02); },
  register() { noise(0.05, 0.08); tone(420, 0.05, 'square', 0.05, 0.04); tone(1568, 0.45, 'sine', 0.11, 0.1); tone(2093, 0.5, 'sine', 0.06, 0.12); },
  munch() { for (let i = 0; i < 3; i++) { noise(0.05, 0.07, i * 0.13); tone(300 + i * 30, 0.05, 'triangle', 0.06, i * 0.13); } },
  petHappy() { tone(880, 0.08, 'sine', 0.11, 0, 300); tone(1175, 0.1, 'sine', 0.1, 0.09, 300); },
  // Minigame streaks (src/juice.js): each hit rings a note higher; milestones arpeggiate
  combo(n) {
    const f = comboFreq(n);
    tone(f, 0.11, 'triangle', 0.105, 0, f * 0.025);
    if (f < 800) tone(f * 2, 0.07, 'sine', 0.025, 0.03);
  },
  milestone(k = 1) {
    const f = comboFreq(3 + Math.min(4, k) * 2);
    [1, 1.26, 1.5, 2].forEach((m, i) => tone(f * m, 0.13, 'triangle', 0.085, i * 0.05));
    noise(0.05, 0.035);
  },
};
