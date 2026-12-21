// Boutique piano, played through the game's gesture-unlocked Web Audio context.
// Settings -> Music is independent of effects. Both obey portal and ad mutes.
import { G } from './game.js';
import { save, persist } from './save.js';
import { audioContext, isAudible } from './sound.js';
import { isNight } from './theme.js';
import { on } from './events.js';

const QUIET_SCENES = new Set(['RhythmScene', 'SimonScene']);
// Chopin, Nocturne in E-flat major, Op. 9 No. 2 (1830s, public domain).
// A trio arrangement transposed down a fourth to B-flat. The four beats in each bar subdivide
// into threes. Pitch numbers are MIDI, durations are in eighths.
const EIGHTH = 20 / 76; // 76 dotted quarters per minute
const SECTION = 4 * 12;
const LOOKAHEAD = 0.45;

// Bass and right-hand shell voicings. Keep the melody clear of the keys.
const Eb = [39, 55, 62, 65], BbEb = [39, 56, 58, 62], EbD = [38, 55, 58, 63];
const C7 = [36, 52, 58, 62], Fm = [41, 55, 56, 63], Falt = [41, 52, 58, 61];
const Bb = [34, 53, 56, 62], G7 = [35, 53, 55, 62], Cm = [36, 55, 58, 63];
const Adim = [33, 54, 60, 63], sus = [34, 53, 56, 63], home = [39, 55, 58, 60];
const Ab = [44, 55, 60, 63], Abm = [44, 54, 59, 63], F7 = [41, 57, 63, 67];
const FA = [33, 53, 60, 65], Edim = [40, 55, 58, 61], Gm = [43, 53, 58, 62];
const A = [
  [Eb, BbEb, home, EbD], [C7, C7, Falt, Fm],
  [Bb, G7, Cm, Adim], [sus, Bb, home, home],
];
const B = [
  [Bb, Bb, FA, FA], [Ab, Abm, Eb, home],
  [Edim, C7, F7, Gm], [Cm, F7, sus, Bb],
];
// Each bar is a continuous line of [pitch, length] pairs. Zero is a rest.
const theme = [
  [79,4, 77,1, 79,1, 77,3, 75,2, 70,1],
  [79,2, 72,1, 84,2, 79,1, 82,3, 80,2, 79,1],
  [77,3, 79,2, 74,1, 75,3, 72,3],
  [70,1, 86,1, 84,1, 82,.5, 80,.5, 79,.5, 80,.5, 72,.5, 74,.5, 75,4, 0,1, 70,1],
];
const bridge = [
  [77,3, 79,2, 77,1, 77,3, 72,3],
  [75,1, 75,1, 75,1, 75,1, 74,.5, 75,.5, 77,.5, 75,.5, 75,3, 70,3],
  [82,3, 81,2, 79,1, 77,3, 74,3],
  [75,3, 74,1, 72,1, 74,1, 70,2, 71,1, 72,2, 74,1],
];
const variation = [
  [79,3, 77,.5, 79,.5, 77,.5, 76,.5, 77,.5, 79,.5, 77,2, 75,3, 77,1],
  [79,1, 71,.5, 72,.5, 73,.5, 72,.5, 77,1, 76,.5, 80,.5, 79,1, 82,3, 80,2, 79,1],
  theme[2],
  [70,1, 86,1, 84,1, 82,1, 80,1, 74,1, 75,5, 0,1],
];
// Give the melody room to disappear. The last two bars thin down to
// sustained chords, then the B-flat pickup leads back into the opening.
const song = [
  [A,theme], [B,bridge], [A,variation], [B,null],
  [A,theme], [B,bridge], [A,variation], [A,null],
];

let band;
let playing = false;
let nextT = 0;
let step = song.length * SECTION - 1; // begin on the pickup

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
  // Tine and resonator. The attack loses harmonics quickly, leaving a
  // round sustain. Two slightly different tunings beat against each other.
  const keys = sample(3, t => {
    const p = tau * 195.998 * t;
    return (0.56 * Math.sin(p) + 0.24 * Math.sin(p * 1.0025)) * Math.exp(-1.25*t)
      + 0.18 * Math.sin(2.002*p) * Math.exp(-3*t)
      + 0.16 * Math.sin(3.006*p) * Math.exp(-7*t)
      + 0.06 * Math.sin(6.97*p) * Math.exp(-26*t);
  });
  const lead = sample(4, t => {
    const p = tau * 391.995 * t;
    // Slightly stretched partials and a pair of unison strings. Let the
    // hammer noise die out before the key itself reaches full volume.
    const strings = 0.42 * Math.sin(p) + 0.30 * Math.sin(p*0.9977)
      + 0.25 * Math.sin(2.001*p) * Math.exp(-1.6*t)
      + 0.16 * Math.sin(3.004*p) * Math.exp(-3.1*t)
      + 0.09 * Math.sin(4.012*p) * Math.exp(-9*t)
      + 0.04 * Math.sin(5.024*p) * Math.exp(-16*t);
    const hammer = (Math.random()-0.5) * 0.042 * Math.exp(-115*t);
    return strings * Math.min(1, 115*t) * Math.exp(-1.15*t) + hammer;
  });
  const bass = sample(2.4, t => {
    const p = tau * 58.27 * t;
    return (0.7*Math.sin(p) + 0.36*Math.sin(2*p)*Math.exp(-1.2*t)
      + 0.17*Math.sin(3*p)*Math.exp(-8*t)) * Math.exp(-1.75*t);
  });
  const kick = sample(0.32, t => Math.sin(tau * (52*t + 1.5*(1-Math.exp(-60*t)))) * Math.exp(-15*t));
  let low = 0;
  const brush = sample(0.24, t => {
    low += 0.27 * (Math.random()*2 - 1 - low);
    return low * Math.min(1, t*90) * Math.exp(-21*t);
  });
  // A single stereo room return shared by every note, including the tails.
  const room = ctx.createConvolver();
  const impulse = ctx.createBuffer(2, Math.ceil(0.68 * ctx.sampleRate), ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = Math.floor(ctx.sampleRate * 0.018); i < data.length; i++) data[i] = (Math.random()*2-1)*Math.exp(-i/(0.15 * ctx.sampleRate));
  }
  room.buffer = impulse;
  const wet = ctx.createGain();
  wet.gain.value = 0.28;
  room.connect(wet).connect(bus);
  return { bus, keys, bass, lead, kick, brush, room };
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
  if (buffer === band.lead || buffer === band.keys) gain.connect(band.room);
  src.start(t);
  if (length) src.stop(t + length * EIGHTH + 0.08);
}

function scheduleStep(ctx, t) {
  const section = Math.floor(step / SECTION);
  const bar = Math.floor(step / 12) % 4;
  const i = step % 12, beat = Math.floor(i / 3);
  const [changes, melody] = song[section];
  const chord = changes[bar][beat];
  const soft = isNight() || section === song.length - 1;
  const intensity = soft ? 0.7 : 1;
  // The first statement rolls outward from the bass. Answer with tighter
  // chords on the return, then leave just the broken chords in the outro.
  const roll = !melody || (section === 0 && beat % 2 === 0);
  if (i % 3 === 0) {
    const repeat = beat > 0 && changes[bar][beat-1] === chord;
    if (!repeat) play(ctx, band.bass, t, 0.105*intensity, chord[0]-39, beat === 0 ? 3.5 : 2.7);
    if (!soft && (section || bar)) {
      if (beat % 2) play(ctx, band.brush, t+0.025, 0.041);
      else play(ctx, band.kick, t, beat ? 0.068 : 0.092);
    }
    if (!repeat || !melody || (!soft && beat === 3)) {
      const start = t + (repeat || roll ? EIGHTH : 0.033);
      for (let j=1; j<=3; j++) {
        const lift = roll && j === 3 ? EIGHTH : (j-1)*0.015;
        const level = (melody ? 0.032 : 0.048) * intensity;
        play(ctx, band.keys, start + lift, level, chord[j]-60, repeat || roll ? 1.8 : 3.1);
      }
    }
  } else if (i % 3 === 2 && !soft && section && i !== 11) {
    play(ctx, band.brush, t, 0.014);
  }
  if (melody) {
    const line = melody[bar];
    for (let j=0, at=0; j<line.length; j+=2) {
      const pitch = line[j], length = line[j+1];
      if (pitch && Math.floor(at) === i) {
        const volume = length < 1 ? 0.039 : length === 1 ? 0.057 : 0.078;
        const accent = pitch > 81 ? 0.78 : beat === 3 ? 0.84 : 1;
        const delay = (at-i)*EIGHTH + (i%3 ? 0.012 : 0.024);
        play(ctx, band.lead, t+delay, volume*intensity*accent, pitch-72, length + 0.48);
      }
      at += length;
    }
  } else if (bar === 3 && i === 11) {
    play(ctx, band.lead, t, 0.056*intensity, -2, 1.5);
  }
  step = (step + 1) % (song.length * SECTION);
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
