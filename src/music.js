// Boutique pop, played through the game's gesture-unlocked Web Audio context.
// Settings -> Music is independent of effects. Both obey portal and ad mutes.
import { G } from './game.js';
import { save, persist } from './save.js';
import { audioContext, isAudible } from './sound.js';
import { isNight } from './theme.js';
import { on } from './events.js';

const QUIET_SCENES = new Set(['RhythmScene', 'SimonScene']);
const EIGHTH = 30 / 104;
const LOOKAHEAD = 0.45;

// D major. Bass note followed by a close electric-piano voicing, in MIDI.
const D = [38, 54, 57, 61, 64], Fsm = [37, 52, 57, 61, 66];
const Bm = [47, 54, 57, 62, 66], A = [45, 52, 57, 61, 64];
const Gmaj = [43, 54, 57, 59, 62], Dfs = [42, 50, 57, 62, 64];
const Em = [40, 55, 59, 62, 66], A7 = [45, 52, 55, 61, 64];

// A row is a bar. Each melody note is [eighth, pitch, length in eighths].
// Leave space for the player to hear taps and rewards between phrases.
const hook = [
  [D,   [0, 69, 1.5], [2, 71, 1], [3, 69, 1], [5, 66, 2]],
  [Fsm, [1, 64, 1], [2, 66, 2.5]],
  [Bm,  [0, 66, 1.5], [2, 69, 1], [3, 71, 2], [6, 74, 1]],
  [A,   [0, 73, 2], [3, 69, 2]],
  [Gmaj,[0, 71, 1.5], [2, 69, 1], [3, 66, 1], [5, 67, 2]],
  [Dfs, [1, 66, 1], [2, 62, 2.5]],
  [Em,  [1, 64, 1], [2, 67, 1], [4, 71, 1], [5, 69, 2]],
  [A7,  [0, 64, 2], [5, 64, 1], [6, 66, 1]],
];
const bridge = [
  [Gmaj, [1, 74, 2], [4, 71, 1], [5, 69, 2]],
  [A,    [0, 73, 2], [3, 69, 1], [4, 64, 2]],
  [Dfs,  [2, 66, 1], [3, 69, 2], [6, 74, 1]],
  [Bm,   [0, 71, 3]],
  [Em,   [0, 67, 1], [1, 66, 1], [2, 64, 2]],
  [Dfs,  [1, 62, 1], [2, 66, 2], [5, 69, 1]],
  [Gmaj, [0, 71, 2], [3, 74, 2], [6, 71, 1]],
  [A7,   [0, 69, 3]],
];
// A contrasting middle eight, then a reprise and an instrumental breather.
const song = [...hook, ...bridge, ...hook, [Bm], [A], [Gmaj], [Dfs],
  [Em, [2, 67, 2]], [Dfs, [2, 66, 2]], [Gmaj, [2, 62, 2]], [A7, [5, 64, 1], [6, 66, 1]]];

let band;
let playing = false;
let nextT = 0;
let step = 0;

export function musicEnabled() { return save.music !== false; }
export function setMusicEnabled(enabled) {
  save.music = !!enabled;
  persist();
  tick();
}

function instruments(ctx) {
  const bus = ctx.createGain();
  bus.gain.value = 0;
  bus.connect(ctx.destination);
  // A few low harmonics give each instrument its own colour on phone speakers.
  const wave = (...partials) => ctx.createPeriodicWave(new Float32Array(partials.length), new Float32Array(partials));
  const bass = wave(0, 1, 0.48, 0.14);
  const keys = wave(0, 1, 0.24, 0.06, 0.07);
  const lead = wave(0, 1, 0.10, 0.038);
  // A single quiet dotted-eighth echo on the melody.
  const echo = ctx.createDelay();
  echo.delayTime.value = 1.5 * EIGHTH;
  const wet = ctx.createGain();
  wet.gain.value = 0.14;
  echo.connect(wet).connect(bus);

  // Generate the two short percussion hits once. A falling kick and a
  // brushed snap, with a little pitched wood sound under the noise.
  function hit(duration, sample) {
    const buffer = ctx.createBuffer(1, Math.ceil(16000 * duration), 16000);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = sample(i / 16000) * Math.min(1, i / 24);
    return buffer;
  }
  const kick = hit(0.24, t => Math.sin(2 * Math.PI * (58 * t + 1.6 * (1 - Math.exp(-54 * t)))) * Math.exp(-27 * t));
  const snap = hit(0.12, t => (Math.random() - 0.5 + 0.45 * Math.sin(2 * Math.PI * 420 * t)) * Math.exp(-60 * t));
  return { bus, bass, keys, lead, echo, kick, snap };
}

function note(ctx, wave, pitch, t, beats, level) {
  const osc = ctx.createOscillator();
  osc.setPeriodicWave(wave);
  osc.frequency.value = 440 * 2 ** ((pitch - 69) / 12);
  const gain = ctx.createGain();
  const end = t + EIGHTH * beats;
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(level, t + 0.014);
  gain.gain.exponentialRampToValueAtTime(level * 0.22, end);
  gain.gain.exponentialRampToValueAtTime(0.0001, end + 0.14);
  osc.connect(gain).connect(band.bus);
  if (wave === band.lead) gain.connect(band.echo);
  osc.start(t);
  osc.stop(end + 0.15);
}

function drum(ctx, buffer, t, level) {
  const src = ctx.createBufferSource();
  const gain = ctx.createGain();
  src.buffer = buffer;
  gain.gain.value = level;
  src.connect(gain).connect(band.bus);
  src.start(t);
}

function scheduleStep(ctx, t) {
  const bar = Math.floor(step / 8);
  const i = step % 8;
  const row = song[bar], chord = row[0];
  const quiet = isNight() || bar >= 24;
  const reprise = bar >= 16 && bar < 24;
  if (i % 2) t += 0.023; // slight swing
  if (i === 0 || i === (reprise ? 3 : 4)) {
    note(ctx, band.bass, chord[0], t, i === 0 ? 2.55 : 1.75, i === 0 ? 0.115 : 0.082);
    if (!quiet) drum(ctx, band.kick, t, 0.115);
  }
  if (!quiet && (i === 2 || i === 6)) drum(ctx, band.snap, t + 0.012, 0.057);
  if (i === 0 || (!quiet && i === (bar % 2 ? 5 : 3))) {
    // A rolled, sustained first chord with a short syncopated answer.
    for (let j = 1; j < chord.length; j++) {
      note(ctx, band.keys, chord[j], t + j * 0.009, i ? 0.8 : quiet ? 5 : 2.5, i ? 0.026 : 0.036);
    }
  }
  for (let j = 1; j < row.length; j++) {
    const [when, pitch, length] = row[j];
    if (i === when) note(ctx, band.lead, pitch, t, length, quiet ? 0.047 : 0.076);
  }
  step = (step + 1) % (song.length * 8);
}

function tick() {
  const ctx = audioContext();
  if (!ctx || ctx.state !== 'running' || !musicEnabled() || !isAudible() ||
      document.hidden || QUIET_SCENES.has(G.scene?.constructor.name)) {
    if (playing) {
      const gain = band.bus.gain, now = band.bus.context.currentTime;
      gain.cancelScheduledValues(now);
      gain.setTargetAtTime(0, now, 0.009);
      playing = false;
    }
    return;
  }
  if (!playing) {
    if (!band || band.bus.context !== ctx) band = instruments(ctx);
    playing = true;
    nextT = ctx.currentTime + 0.06;
    const gain = band.bus.gain;
    gain.cancelScheduledValues(ctx.currentTime);
    gain.setValueAtTime(gain.value, ctx.currentTime);
    gain.linearRampToValueAtTime(0.39, ctx.currentTime + 0.55);
  }
  // After a long stall, continue without firing a burst of missed notes.
  if (nextT < ctx.currentTime) nextT = ctx.currentTime + 0.04;
  while (nextT < ctx.currentTime + LOOKAHEAD) {
    scheduleStep(ctx, nextT);
    nextT += EIGHTH;
  }
}

if (typeof document !== 'undefined') {
  setInterval(tick, 150);
  document.addEventListener('visibilitychange', tick);
  on('scene:mounted', tick);
  on('ad:start', tick);
  on('ad:end', tick);
}
