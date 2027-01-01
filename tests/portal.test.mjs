// Run in an isolated Node test process. No network or portal credentials needed.
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';

const calls = [];
const writes = [];
let finishInit;
const sdk = {
  init: () => new Promise(resolve => { finishInit = resolve; }),
  game: {
    loadingStart: () => calls.push('loading'),
    loadingStop: () => calls.push('loaded'),
    gameplayStart: () => calls.push('start'),
    gameplayStop: () => calls.push('stop'),
  },
  data: {
    getItem() { throw new Error('temporarily unavailable'); },
    setItem(key, value) { writes.push(JSON.parse(value)); },
  },
  ad: {},
};
globalThis.location = { search: '?portal=crazygames' };
globalThis.window = { CrazyGames: { SDK: sdk }, addEventListener() {} };

const portal = await import('../src/portal.js');
const { reconcileCloudSave } = await import('../src/cloudsave.js');
const { save, persist } = await import('../src/save.js');
const { soundEnabled, isAudible } = await import('../src/sound.js');

test('a round in progress at SDK startup sends one matching pair', async () => {
  const ready = portal.portalInit();
  portal.gameplayStart();
  await Promise.resolve();
  finishInit();
  assert.equal(await ready, true);
  portal.gameplayStart();
  portal.gameplayStop();
  portal.gameplayStop();
  assert.deepEqual(calls, ['start', 'stop']);
});

test('fresh and resumed studios start on mount, with no gesture or rotation restart', async () => {
  globalThis.PIXI = { Container: class {} };
  const { OnboardingScene } = await import('../src/scenes/onboarding.js');
  for (const step of ['intro', 'gift']) {
    const from = calls.length;
    save.onboard = { step };
    portal.loadingStart();
    const scene = new OnboardingScene({});
    scene.root = { removeChildren: () => [] };
    const controls = [];
    for (const fn of ['buildStudio', 'showIntro', 'showDressPick', 'buildTopBar']) {
      scene[fn] = () => controls.push(fn);
    }
    scene.build(390, 844);
    assert.deepEqual(controls, ['buildStudio', step === 'intro' ? 'showIntro' : 'showDressPick', 'buildTopBar']);
    assert.deepEqual(calls.slice(from), ['loading']);
    portal.loadingStop();
    assert.deepEqual(calls.slice(from), ['loading', 'loaded', 'start']);
    assert.equal(scene.relayout(844, 390), true);
    scene.checkpoint();
    portal.gameplayStop();
    scene.dispose();
    assert.deepEqual(calls.slice(from), ['loading', 'loaded', 'start', 'stop']);
  }
  delete save.onboard;
  delete globalThis.PIXI;
});

test('resuming straight into a runway reports play only after loading finishes', () => {
  const from = calls.length;
  portal.loadingStart();
  portal.gameplayStart();
  portal.loadingStop();
  portal.gameplayStop();
  assert.deepEqual(calls.slice(from), ['loading', 'loaded', 'start', 'stop']);
});

test('only closing a live Wardrobe panel resumes dressing', async (t) => {
  globalThis.PIXI = { Container: class {} };
  const { G } = await import('../src/game.js');
  const previous = G.scene;
  t.after(() => {
    portal.gameplayStop();
    G.scene = previous;
    delete globalThis.PIXI;
  });
  const { WardrobeScene } = await import('../src/scenes/wardrobe.js');
  const scene = G.scene = new WardrobeScene({});
  const from = calls.length;
  portal.gameplayStart();
  const first = new EventEmitter();
  scene.pauseFor(first);
  first.emit('destroyed');
  first.emit('destroyed');
  assert.equal(scene.modal, null);
  assert.deepEqual(calls.slice(from), ['start', 'stop', 'start']);

  // Navigation disposes the scene before destroying its Pixi children.
  const second = new EventEmitter();
  scene.pauseFor(second);
  portal.gameplayStop();
  scene.dispose();
  second.emit('destroyed');
  assert.deepEqual(calls.slice(from), ['start', 'stop', 'start', 'stop']);
});

test('failed reads preserve the remote slot until a valid save can be merged', () => {
  const owned = [...save.owned];
  assert.equal(reconcileCloudSave(), false);
  persist();
  for (const invalid of ['invalid', '{}']) {
    sdk.data.getItem = () => invalid;
    assert.equal(reconcileCloudSave(), false);
  }
  assert.equal(writes.length, 0);

  sdk.data.getItem = () => JSON.stringify({ ...save, earned: 1500, sound: false, owned: ['neck_heart'] });
  assert.equal(reconcileCloudSave(), true);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].earned, 1500);
  assert.deepEqual(new Set(writes[0].owned), new Set([...owned, 'neck_heart']));
  assert.equal(soundEnabled(), false);
});

test('rejected or late ad callbacks release mute and only completion pays once', async () => {
  let rewards = 0;
  const grant = () => { rewards++; };
  sdk.ad.requestAd = (kind, cb) => {
    cb.adStarted();
    return Promise.reject(new Error('blocked'));
  };
  assert.equal(await portal.rewardedAd(grant), false);
  assert.equal(isAudible(), true);
  sdk.ad.requestAd = (kind, cb) => { cb.adError(); cb.adStarted(); cb.adFinished(); };
  assert.equal(await portal.rewardedAd(grant), false);
  assert.equal(isAudible(), true);
  assert.equal(rewards, 0);
  sdk.ad.requestAd = (kind, cb) => { cb.adStarted(); cb.adFinished(); cb.adFinished(); };
  assert.equal(await portal.rewardedAd(grant), true);
  assert.equal(isAudible(), true);
  assert.equal(rewards, 1);
});
