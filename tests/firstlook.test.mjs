import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { save, exportSave, importSave } from '../src/save.js';
import { studioChoices, checkpointStudio, awardDebut } from '../src/firstlook.js';
import { emit } from '../src/events.js';

// The onboarding plug-in imports the shared effects layer. No renderer
// is needed for save migration or the menu's popup policy.
globalThis.PIXI = { Container: class {} };
const { needsOnboarding, setStep, finishOnboarding } = await import('../src/onboarding.js');
const { popupsHeld } = await import('../src/features.js');

const fresh = exportSave();
const choice = {
  pick: { skin: 6, hair: 4, skinTapped: true, hairTapped: true },
  tryDress: 'dress_candy', extra: 'hat_beret', pinned: true,
};

beforeEach(() => assert.equal(importSave(fresh), true));

test('an interrupted free outfit survives a save round trip without granting previews', () => {
  assert.ok(needsOnboarding());
  const preview = structuredClone(choice);
  setStep('intro');
  checkpointStudio(preview);
  setStep('gift');
  preview.pick.hair = 1;
  assert.ok(importSave(exportSave()));
  assert.equal(save.onboard.step, 'gift');
  assert.deepEqual(studioChoices(save.onboard.draft), choice);
  assert.equal(save.coins, 120);
  assert.equal(save.owned.length, 3);
  assert.equal(save.skin, 0);
  assert.equal(save.eq.hat, null);
  setStep('runway');
  checkpointStudio(choice);
  assert.ok(!save.onboard.draft);
});

test('only starter pieces form a pair and invalid swatches fall back to the saved look', () => {
  save.skin = 3;
  save.eq.hair = 'hair_bob_black';
  save.look.hairDye = 4;
  const pick = { skin: 3, hair: 3, skinTapped: false, hairTapped: false };
  assert.deepEqual(studioChoices(), { pick });
  assert.deepEqual(studioChoices({ ...choice, pick: { skin: -1, hair: 2.5 }, extra: 'bag_heart' }), { pick });
  assert.equal(studioChoices({ ...choice, tryDress: 'dress_day_pink' }).extra, undefined);
});

test('the debut pays once, saves an independent look in the first free slot and survives reload', () => {
  const oldLook = { eq: { ...save.eq }, look: { ...save.look }, skin: 3 };
  save.looks[0] = structuredClone(oldLook);
  save.skin = 6;
  setStep('gift');
  assert.equal(awardDebut(), null);
  setStep('runway');
  assert.deepEqual(awardDebut(), { slot: 1, bonus: 200 });
  save.eq.neck = 'neck_heart';
  save.look.hairDye = 3;
  save.skin = 4;
  assert.deepEqual(save.looks[0], oldLook);
  assert.deepEqual(save.looks[1], { ...oldLook, skin: 6 });
  assert.equal(awardDebut(), null);
  // Even a reload between payment and the scene's completion event is safe.
  assert.ok(importSave(exportSave()));
  assert.equal(needsOnboarding(), false);
  assert.equal(awardDebut(), null);
  assert.equal(save.coins, 570);
  assert.equal(save.earned, 370);
  assert.equal(save.onboard.done, true);
});

test('a full saved-look rack never blocks the prize or loses a look', () => {
  setStep('runway');
  const full = save.looks.map((_, skin) => ({ skin, eq: { ...save.eq }, look: { ...save.look } }));
  save.looks = structuredClone(full);
  assert.deepEqual(awardDebut(), { slot: -1, bonus: 200 });
  assert.deepEqual(save.looks, full);
  assert.equal(save.coins, 570);
});

test('skipping discards the draft, prevents delayed rewards and keeps manual home choices open', () => {
  setStep('gift');
  checkpointStudio(choice);
  finishOnboarding(true);
  finishOnboarding();
  assert.equal(save.onboard.skipped, true);
  assert.ok(!save.onboard.draft);
  assert.equal(needsOnboarding(), false);
  assert.equal(awardDebut(), null);
  assert.equal(save.coins, 120);
  emit('menu:built', { scene: { params: {} } });
  assert.ok(popupsHeld());
  emit('game:end');
  assert.equal(popupsHeld(), false);
});

test('styling a client first keeps the first home screen quiet through rotation', () => {
  setStep('runway');
  awardDebut();
  finishOnboarding();
  emit('boutique:styled');
  const params = {};
  for (let i = 0; i < 2; i++) {
    const scene = { params };
    emit('menu:built', { scene });
    emit('scene:mounted', { scene });
    assert.ok(popupsHeld());
  }
  emit('scene:mounted', { scene: { params: {} } });
  assert.equal(popupsHeld(), false);
});

test('legacy shop, returning and partially completed saves keep their progress', () => {
  save.plays = 4;
  assert.equal(needsOnboarding(), false);
  save.onboard = { step: 'shop', target: 'neck_heart' };
  save.coins = 403;
  assert.equal(needsOnboarding(), false);
  assert.equal(save.onboard.done, true);
  assert.equal(save.coins, 403);
  assert.equal(save.owned.length, 3);
  save.onboard = { step: 'runway', paid: false };
  assert.ok(needsOnboarding());
});
