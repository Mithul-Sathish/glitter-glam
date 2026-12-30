// Local recordings, streamed one at a time through the shared audio context.
// See vendor/music/CREDITS.md for artist, original sources and licence.
import { G } from './game.js';
import { save, persist } from './save.js';
import { audioContext, isAudible } from './sound.js';
import { isNight } from './theme.js';
import { on, emit } from './events.js';

const QUIET_SCENES = new Set(['RhythmScene', 'SimonScene']);
const tracks = [
  { title: 'Funky Disco Beats', artist: 'Fupi', file: 'funky-disco.mp3' },
  { title: 'Wednesday Night', artist: 'Zane Little', file: 'wednesday-night.mp3' },
  { title: 'Rhythm Factory', artist: 'Zane Little', file: 'rhythm-factory.mp3' },
];
const preferredIndex = () => Math.max(0, tracks.findIndex(track => track.file === save.musicTrack));
let index = preferredIndex();
let player, output;
let attempt = 0;

export function musicEnabled() { return save.music !== false; }
export function setMusicEnabled(enabled) {
  save.music = !!enabled;
  persist();
  syncMusic();
}

export function trackTitle() { return tracks[index].title; }
export function trackArtist() { return tracks[index].artist; }

export function nextTrack() {
  select((index + 1) % tracks.length);
  save.musicTrack = tracks[index].file;
  persist();
}

function select(next) {
  index = next;
  attempt++;
  if (player) {
    player.pause();
    output.gain.setValueAtTime(0, audioContext().currentTime);
    player.removeAttribute('src');
    player.load();
  }
  emit('music:track', { title: trackTitle() });
  syncMusic();
}

function prepare(ctx) {
  player = new Audio();
  player.preload = 'none';
  output = ctx.createGain();
  output.gain.value = 0;
  output.connect(ctx.destination);
  ctx.createMediaElementSource(player).connect(output);
  // Natural playlist changes leave the player's chosen starting track alone.
  player.addEventListener('ended', () => select((index + 1) % tracks.length));
}

// Music and effects have independent switches. Pausing the element keeps the
// playhead in place across ads, background tabs and the two rhythm games.
export function syncMusic() {
  const ctx = audioContext();
  if (!ctx || !musicEnabled() || !isAudible() || document.hidden ||
      QUIET_SCENES.has(G.scene?.constructor.name)) {
    attempt++;
    if (output) output.gain.setValueAtTime(0, ctx.currentTime);
    player?.pause();
    return;
  }
  if (!player) prepare(ctx);
  output.gain.setTargetAtTime(isNight() ? 0.12 : 0.21, ctx.currentTime, 0.045);
  if (!player.paused) return;
  if (!player.hasAttribute('src')) {
    player.src = new URL('../vendor/music/' + tracks[index].file, import.meta.url).href;
  }
  const id = ++attempt;
  player.play()?.catch(error => {
    // A pending play is normally aborted by a scene change or skip. Retry
    // a blocked autoplay only inside the next user gesture (mobile Safari).
    if (attempt === id && error.name === 'NotAllowedError') {
      document.addEventListener('click', syncMusic, { once: true, capture: true });
    }
  });
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', syncMusic);
  on('audio:unlock', syncMusic);
  on('scene:mounted', syncMusic);
  on('save:restored', () => {
    const preferred = preferredIndex();
    if (index !== preferred) select(preferred);
    else syncMusic();
  });
  on('audio:mute', syncMusic);
}
