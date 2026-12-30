// Use the real events, save code and effects pack with a small Web Audio stub.
import { readFileSync, existsSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import assert from 'node:assert/strict';
import test, { before } from 'node:test';

const players = [], starts = [], requests = [];
const storage = new Map();
globalThis.localStorage = { getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v) };
globalThis.document = new EventTarget();
globalThis.window = new EventTarget();
globalThis.Audio = class extends EventTarget {
  paused = true;
  constructor() { super(); players.push(this); }
  hasAttribute(name) { return !!this[name]; }
  removeAttribute(name) { delete this[name]; }
  load() {}
  pause() { this.paused = true; }
  async play() { this.paused = false; }
};
globalThis.fetch = async url => {
  requests.push(url);
  return { arrayBuffer: async () => readFileSync(url) };
};
const connect = destination => destination;
window.AudioContext = class {
  currentTime = 0;
  state = 'running';
  createMediaElementSource() { return { connect }; }
  async decodeAudioData(wav) {
    return { duration: wav.readUInt32LE(40) / wav.readUInt32LE(28) };
  }
  createGain() {
    const set = function(value) { this.value = value; };
    return { connect, gain: { setValueAtTime: set, setTargetAtTime: set, linearRampToValueAtTime: set } };
  }
  createBufferSource() {
    return { connect, playbackRate: {}, start(time, offset, length) {
      starts.push({ time, offset, length, duration: this.buffer.duration });
    } };
  }
};

const { emit } = await import('../src/events.js');
const { save } = await import('../src/save.js');
const { G } = await import('../src/game.js');
const { initSound, Sfx, setMuted, setSoundEnabled, audioContext } = await import('../src/sound.js');
const { nextTrack, setMusicEnabled, trackTitle } = await import('../src/music.js');
const saved = () => JSON.parse(storage.get('glitterglam_save_v1'));

before(async () => {
  initSound();
  assert.equal(audioContext(), null);
  setMuted('portal', true);
  window.dispatchEvent(new Event('pointerdown'));
  assert.equal(requests.length + players.length, 0);
  setMuted('portal', false);
  await setImmediate();
});

test('first gesture respects portal silence, then loads one stream and one effects pack', () => {
  assert.equal(requests.length, 1);
  assert.equal(players.length, 1);
  assert.equal(players[0].paused, false);
  for (const cue of ['tap', 'whoosh', 'equip', 'coin', 'buy', 'sparkle', 'shutter', 'clap', 'fanfare']) Sfx[cue]();
  Sfx.coin();
  assert.equal(starts.length, 10, 'fanfare layers applause, repeated coin is throttled');
  for (const { offset, length, duration } of starts) {
    assert.ok(offset >= 0 && length > 0 && offset + length <= duration);
  }
  audioContext().currentTime += 1;
  Sfx.coin();
  assert.equal(starts.length, 11);
});

test('ad and SDK mutes overlap without changing either player preference', () => {
  const start = starts.length;
  const player = players[0];
  setMuted('ad', true);
  setMuted('portal', true);
  setMuted('ad', false);
  Sfx.tap();
  assert.equal(player.paused, true);
  assert.equal(starts.length, start);
  setSoundEnabled(false);
  setMuted('portal', false);
  assert.equal(player.paused, false);
  Sfx.tap();
  assert.equal(starts.length, start);
  setMusicEnabled(false);
  setSoundEnabled(true);
  setMuted('portal', true);
  setMuted('portal', false);
  Sfx.tap();
  assert.equal(starts.length, start + 1);
  assert.equal(player.paused, true);
  assert.equal(saved().music, false);
  assert.equal(requests.length, 1);
  setMusicEnabled(true);
});

test('only an explicit skip changes the saved track, including across cloud restore', () => {
  const player = players[0];
  assert.ok(existsSync(new URL(player.src)));
  nextTrack();
  assert.ok(existsSync(new URL(player.src)));
  const picked = saved().musicTrack;
  assert.ok(player.src.endsWith(picked));
  const title = trackTitle();
  player.dispatchEvent(new Event('ended'));
  assert.notEqual(trackTitle(), title);
  assert.ok(existsSync(new URL(player.src)));
  assert.equal(saved().musicTrack, picked);
  emit('save:restored');
  assert.equal(trackTitle(), title);
  save.musicTrack = 'removed-track.mp3';
  emit('save:restored');
  assert.ok(player.src.endsWith('funky-disco.mp3'));
  assert.equal(players.length, 1);
});

test('tabs and rhythm games pause the same stream until both conditions clear', () => {
  const player = players[0];
  const source = player.src;
  for (const scene of [class RhythmScene {}, class SimonScene {}]) {
    G.scene = new scene();
    emit('scene:mounted');
    assert.equal(player.paused, true);
    document.hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    G.scene = null;
    emit('scene:mounted');
    assert.equal(player.paused, true);
    document.hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    assert.equal(player.paused, false);
    assert.equal(player.src, source);
  }
});
