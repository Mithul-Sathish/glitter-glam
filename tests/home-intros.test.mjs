import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { save, loadSaveData } from '../src/save.js';
import { G } from '../src/game.js';

globalThis.PIXI = { Container: class {} };
const { passState } = await import('../src/pass.js');
const { petState, ownedPets } = await import('../src/pets.js');
const { capsuleState, weekIndex, freeReady } = await import('../src/capsule.js');
const { menuPopups, sideButtons } = await import('../src/features.js');
const button = id => sideButtons.find(b => b.id === id);
const ready = id => menuPopups.find(p => p.id === id)?.ready();

const initial = structuredClone(save);
beforeEach(() => {
  loadSaveData({ ...structuredClone(initial), plays: 1, shows: 1, onboard: { done: true }, battle: { played: 1 } });
});

test('revisiting Home after Battle and Wardrobe leaves new features for the player to open', () => {
  for (let visit = 0; visit < 3; visit++) {
    for (const id of ['pass', 'pets', 'capsule']) {
      assert.equal(typeof button(id).onTap, 'function');
      button(id).label();
      button(id).badge();
    }
    assert.deepEqual(menuPopups.filter(p => p.ready()).map(p => p.id), []);
    assert.equal(passState().seen, 0);
    assert.equal(petState().starterSeen, false);
    assert.deepEqual(ownedPets(), []);
    assert.equal(capsuleState().introSeen, false);
    assert.ok(freeReady());
    assert.ok(loadSaveData(structuredClone(save)));
  }
});

test('a late import after leaving Home cannot consume an introduction', async () => {
  const scene = { root: { destroyed: false } };
  G.scene = scene;
  const pending = [button('pass').onTap(scene), button('pets').onTap(scene)];
  G.scene = null;
  scene.root.destroyed = true;
  await Promise.all(pending);
  assert.equal(passState().seen, 0);
  assert.equal(petState().starterSeen, false);
  assert.deepEqual(ownedPets(), []);
});

test('a gift pull alone does not trigger news, returning collectors still get new sets', () => {
  const st = capsuleState();
  st.pulls = 1;
  st.introSeen = true;
  assert.equal(ready('capsule-news'), false);
  st.seenWeek = weekIndex() - 1;
  assert.equal(ready('capsule-news'), true);
  st.seenWeek = weekIndex();
  assert.equal(ready('capsule-news'), false);
});

test('earned pet milestones and outstanding season rewards remain available on Home', () => {
  save.daily.best = 7;
  assert.equal(ready('pets-milestone'), true);
  const pass = passState();
  pass.prev = { season: 1, xp: 600, claimed: [], gclaimed: [], gold: false, end: Date.now() };
  assert.equal(ready('pass-leftovers'), true);
});

test('a next story takes priority for just one Home visit, including a rotation', async () => {
  const { emit } = await import('../src/events.js');
  const { nextGoal, allGoals } = await import('../src/goals.js');
  const { clients, deliver } = await import('../src/requests/orders.js');
  await import('../src/requests/plugin.js');
  assert.ok(deliver(clients[0], ['dress_hearts', 'hat_bow_pink', 'bag_heart']));
  const params = {};
  for (let i = 0; i < 2; i++) {
    const scene = { params };
    emit('menu:built', { scene });
    emit('scene:mounted', { scene });
    assert.equal(nextGoal().title, 'Style Posie · Flower parade');
    assert.equal(nextGoal().progress, 1 / 8);
  }
  emit('scene:mounted', { scene: { params: {} } });
  assert.notEqual(nextGoal().id, 'requests');
  assert.ok(allGoals().some(goal => goal.id === 'requests'));
});
