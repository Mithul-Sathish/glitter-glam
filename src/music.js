// Boutique pop, played through the game's gesture-unlocked Web Audio context.
// Settings -> Music is independent of effects. Both obey portal and ad mutes.
import { G } from './game.js';
import { save, persist } from './save.js';
import { audioContext, isAudible } from './sound.js';
import { isNight } from './theme.js';
import { on } from './events.js';

const QUIET_SCENES = new Set(['RhythmScene', 'SimonScene']);
const EIGHTH = 30 / 118;
const LOOKAHEAD = 0.45;

// "Catwalk" — bass root, then a compact guitar voicing. MIDI notes.
const F = [41, 57, 60, 64, 67], G6 = [43, 55, 59, 62, 64];
const Em = [40, 55, 59, 62, 67], Am = [45, 55, 60, 64, 69];
const Dm = [38, 57, 60, 65, 69], C = [36, 55, 60, 64, 67];
const C6 = [36, 57, 60, 64, 67], G7 = [43, 55, 59, 62, 65];

// Each phrase is a bar. Notes are [eighth, pitch, duration in eighths].
// A short call and answer comes back with a different landing each time.
const call = [F, [0,69,0.7], [1,69,1.35], [3,72,1.6], [5,69,0.8], [6,67,1.5]];
const reply = [G6, [0,71,2.4], [3,69,0.7], [4,67,1.4], [6,64,1.4]];
const hook = [
  call, reply,
  [Em, [0,67,0.7], [1,67,1.35], [3,71,1.6], [5,67,0.8], [6,64,1.5]],
  [Am, [0,69,2.3], [3,67,0.75], [4,64,2.5]],
  call, [G6, [0,71,1.5], [2,69,0.7], [3,67,1.6], [6,62,0.8], [7,64,0.7]],
  [C, [0,67,2.3], [3,64,0.75], [4,60,2.8]], [C6],
];
const verse = [
  [Am], [Em, [3,64,0.8], [4,67,1.5], [6,71,1.4]],
  [F, [0,69,2.6]], [C, [5,67,0.7], [6,64,1.4]],
  [Dm, [1,65,1.3], [3,64,0.7], [4,62,1.6]], [Em],
  [F, [3,60,0.8], [4,65,1.6], [6,69,1.4]], [G7, [0,67,3]],
];
const breakaway = [
  [Dm, [0,65,3], [5,69,1.7]], [G6, [1,67,2.7]],
  [C, [0,64,3], [5,67,1.7]], [Am, [1,60,2.7]],
  [Dm], [Em], [F, [4,65,1.5], [6,64,1.4]], [G7, [0,62,3.5]],
];
const song = [...hook, ...verse, ...hook, ...breakaway, ...hook,
  [F], [G6], [Em], [Am, [5,60,0.8], [6,64,1.2]], [Dm], [Em], [F], [G7]];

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
  // Generate the instruments once. A sampled string loses its bright upper
  // partials faster than the fundamental, unlike a fixed oscillator wave.
  const tau = 2 * Math.PI;
  function sample(seconds, fn) {
    const rate = 24000;
    const buffer = ctx.createBuffer(1, Math.ceil(rate * seconds), rate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = fn(i / rate) * Math.min(1, i / 32, (data.length - 1 - i) / 160);
    }
    return buffer;
  }
  const guitar = sample(1.5, t => {
    const p = tau * 261.626 * t;
    return (0.52 * Math.sin(p) + 0.25 * Math.sin(p * 1.003)) * Math.exp(-4 * t)
      + 0.28 * Math.sin(p * 2.001) * Math.exp(-9 * t)
      + (0.19 * Math.sin(3 * p) + 0.09 * Math.sin(5 * p)) * Math.exp(-20 * t);
  });
  const bass = sample(1.6, t => {
    const p = tau * (87.307 * t + 0.08 * (1 - Math.exp(-70 * t)));
    return (0.7 * Math.sin(p) + 0.38 * Math.sin(2 * p)
      + 0.17 * Math.sin(3 * p) * Math.exp(-9 * t)) * Math.exp(-1.5 * t);
  });
  // A double-tracked, softly scooped lead with a little vibrato on long notes.
  const lead = sample(2, t => {
    const p = tau * (392 * t + 0.44 * Math.exp(-38 * t)
      + 0.32 * Math.sin(tau * 5 * t) * Math.min(1, Math.max(0, (t - 0.18) * 7)));
    return (0.51 * Math.sin(p) + 0.28 * Math.sin(p * 0.996)
      + 0.16 * Math.sin(2 * p) + 0.07 * Math.sin(3 * p)) * Math.min(1, t * 50);
  });
  const echo = ctx.createDelay();
  echo.delayTime.value = 1.5 * EIGHTH;
  const wet = ctx.createGain();
  wet.gain.value = 0.16;
  echo.connect(wet).connect(bus);

  const kick = sample(0.32, t => Math.sin(tau * (56 * t + 2 * (1 - Math.exp(-55 * t)))) * Math.exp(-16 * t));
  const noise = () => Math.random() * 2 - 1;
  let low = 0, high = 0, last = 0;
  const clap = sample(0.23, t => {
    const n = noise();
    low += 0.18 * (n - low);
    high += 0.65 * (n - high);
    const burst = t < 0.036 ? Math.exp(-130 * (t % 0.012)) : Math.exp(-22 * (t - 0.036));
    return (high - low) * burst;
  });
  const hat = sample(0.11, t => {
    const n = noise(), h = n - last;
    last = n;
    return h * Math.exp(-48 * t);
  });
  return { bus, guitar, bass, lead, kick, clap, hat, echo };
}

function play(ctx, buffer, t, level, semitones = 0, length = 0) {
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = 2 ** (semitones / 12);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(level, t);
  if (length) {
    const end = t + length * EIGHTH;
    gain.gain.exponentialRampToValueAtTime(level * 0.65, end - 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, end + 0.07);
  }
  src.connect(gain).connect(band.bus);
  if (buffer === band.lead) gain.connect(band.echo);
  src.start(t);
  if (length) src.stop(t + length * EIGHTH + 0.08);
}

function scheduleStep(ctx, t) {
  const bar = Math.floor(step / 8), i = step % 8;
  const [chord, ...notes] = song[bar];
  const night = isNight();
  const chorus = Math.floor(bar / 8) % 2 === 0;
  const light = night || (bar >= 24 && bar < 28) || bar >= 44;
  const turnaround = bar % 8 === 7;
  const rest = turnaround && i >= 6;
  if (!rest) {
    if (i % 2 === 0 && (i % 4 === 0 || (chorus && !light))) {
      play(ctx, band.kick, t, light ? 0.058 : 0.145);
    }
    if (i % 4 === 2 && !night) play(ctx, band.clap, t + 0.009, light ? 0.042 : 0.105);
    if (i % 2 && !light) play(ctx, band.hat, t, i === 7 ? 0.026 : 0.016);
    if (i === 0 || i === 5 || (!light && i === 3)) {
      const offset = i === 3 ? 12 : i === 5 && chorus ? 7 : 0;
      play(ctx, band.bass, t + 0.01, night ? 0.084 : 0.14, chord[0] + offset - 41, i ? 1.2 : 2.4);
    }
  }
  if (i === 7 && !light && bar % 2) {
    const nextRoot = song[(bar + 1) % song.length][0][0];
    play(ctx, band.bass, t, 0.09, nextRoot - 42, 0.7);
  }
  // Strum across the beat with alternating downstrokes and upstrokes.
  if (i === 0 || (!light && (i === 3 || (i === 6 && !turnaround)))) {
    for (let j = 1; j < chord.length; j++) {
      play(ctx, band.guitar, t + (i === 3 ? 4 - j : j - 1) * 0.009,
        night ? 0.042 : 0.053, chord[j] - 60, light ? 3.2 : i ? 0.68 : 1.5);
    }
  }
  for (const [when, pitch, length] of notes) {
    if (i === when) play(ctx, band.lead, t + 0.012, night ? 0.047 : 0.079, pitch - 67, length);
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
  on('audio:mute', tick);
  on('ad:start', tick);
  on('ad:end', tick);
}
