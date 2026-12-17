// Background music: a soft, looping music-box tune synthesised live with
// WebAudio (no audio files). Off with Settings -> Music (save.music).
//
// It only plays when it is allowed to:
//   - the AudioContext exists and runs (i.e. after the player's first tap:
//     autoplay-policy safe, nothing is created here),
//   - no temporary mute is active (an ad is playing, the portal asks for
//     silence: sound.js isAudible()),
//   - the tab is visible (nothing plays in a background tab),
//   - the current scene doesn't need the quiet: Runway Rhythm and Encore have
//     their own beats and melodies to listen to.
// Notes are scheduled a few hundred ms ahead on a light timer; stopping just
// fades the music bus out and stops scheduling.
//
// API: musicEnabled(), setMusicEnabled(on)

import { G } from './game.js';
import { save, persist } from './save.js';
import { audioContext, isAudible } from './sound.js';
import { isNight } from './theme.js';

const QUIET_SCENES = new Set(['RhythmScene', 'SimonScene']);
const BPM = 92;
const EIGHTH = 60 / BPM / 2;
const VOL = 0.5;          // music bus level (each voice is quiet on its own)
const LOOKAHEAD = 0.35;   // seconds scheduled ahead

// I - vi - IV - V - I - vi - ii - V in C major, one bar (8 eighths) each.
// Chord tones as semitones above C4 (MIDI 60).
const CHORDS = [
  [0, 4, 7], [-3, 0, 4], [-7, -3, 0], [-5, -1, 2],
  [0, 4, 7], [-3, 0, 4], [-10, -7, -3], [-5, -1, 2],
];
// music-box arpeggio over each chord: index into [root, 3rd, 5th, root+12, 3rd+12]
const ARP = [0, 2, 3, 2, 4, 2, 3, 1];
// a little tune on top (semitones above C5, null = rest), one bar per row
const MELODY = [
  [7, null, 4, null, 5, 7, null, null], [9, null, 7, null, 4, null, null, null],
  [5, null, 4, null, 2, 0, null, null], [2, null, 4, null, 7, null, null, null],
  [7, null, 9, null, 7, 4, null, null], [4, null, 2, null, 0, null, null, null],
  [2, null, 5, null, 4, 2, null, null], [-1, null, 2, null, 7, null, null, null],
];

const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

let bus = null;
let playing = false;
let nextT = 0;
let step = 0;

export function musicEnabled() { return save.music !== false; }
export function setMusicEnabled(on) {
  save.music = !!on;
  persist();
  tick();
}

function allowed(ctx) {
  if (!musicEnabled() || !ctx || ctx.state !== 'running' || !isAudible()) return false;
  try { if (document.visibilityState === 'hidden') return false; } catch (e) { /* ignore */ }
  const sc = G.scene;
  if (sc && sc.constructor && QUIET_SCENES.has(sc.constructor.name)) return false;
  return true;
}

function ensureBus(ctx) {
  if (bus && bus.context === ctx) return bus;
  const g = ctx.createGain();
  g.gain.value = 0;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 3200;
  g.connect(lp).connect(ctx.destination);
  bus = g;
  return bus;
}

function voice(ctx, freq, t, dur, vol, type = 'triangle') {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(bus);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function scheduleStep(ctx, t) {
  const bar = Math.floor(step / 8) % CHORDS.length;
  const i = step % 8;
  const night = isNight();
  const ch = CHORDS[bar];
  const tones = [ch[0], ch[1], ch[2], ch[0] + 12, ch[1] + 12];
  // music box arpeggio (one octave up at night: softer, starrier)
  voice(ctx, midi(60 + tones[ARP[i]] + (night ? 12 : 0)), t, EIGHTH * 2.6, night ? 0.05 : 0.07, 'triangle');
  // soft bass on beats 1 and 3
  if (i === 0 || i === 4) voice(ctx, midi(48 + ch[0]), t, EIGHTH * 3.5, 0.11, 'sine');
  // the tune comes in on every other pass of the loop, so it never gets tiring
  const pass = Math.floor(step / (8 * CHORDS.length)) % 2;
  const m = MELODY[bar][i];
  if (pass === 1 && m != null) voice(ctx, midi(72 + m), t, EIGHTH * 3, 0.06, 'sine');
  // a twinkle at the end of every other bar
  if (i === 7 && bar % 2 === 1) voice(ctx, midi(84 + ch[2]), t + EIGHTH * 0.5, 0.5, 0.025, 'sine');
  step = (step + 1) % (8 * CHORDS.length * 2);
}

function tick() {
  const ctx = audioContext();
  const ok = allowed(ctx);
  if (!ok) {
    if (playing && bus) {
      const now = ctx ? ctx.currentTime : 0;
      try { bus.gain.cancelScheduledValues(now); bus.gain.setTargetAtTime(0, now, 0.08); } catch (e) { /* ignore */ }
    }
    playing = false;
    return;
  }
  ensureBus(ctx);
  if (!playing) {
    playing = true;
    nextT = ctx.currentTime + 0.12;
    bus.gain.cancelScheduledValues(ctx.currentTime);
    bus.gain.setValueAtTime(bus.gain.value, ctx.currentTime);
    bus.gain.linearRampToValueAtTime(VOL, ctx.currentTime + 1.2);
  }
  // after a long stall (slow device), skip ahead instead of firing a burst of notes
  if (nextT < ctx.currentTime - 0.2) nextT = ctx.currentTime + 0.05;
  while (nextT < ctx.currentTime + LOOKAHEAD) {
    scheduleStep(ctx, nextT);
    nextT += EIGHTH;
  }
}

try {
  setInterval(tick, 90);
  document.addEventListener('visibilitychange', tick);
} catch (e) { /* non-browser */ }
