import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { clients, deliver, deal, hint, portrait, remix } from '../src/requests/orders.js';
import { newPhoto, outfits, savedPhoto, snap } from '../src/requests/photos.js';
import { save, exportSave, importSave, loadSaveData } from '../src/save.js';

const initial = structuredClone(save);
const coco = clients[0];
beforeEach(() => loadSaveData(structuredClone(initial)));

function earn(client) {
  const rows = deal(client), picks = [null, null, null];
  for (let i = 0; i < 3; i++) {
    const id = hint(client, rows, picks);
    picks[rows.findIndex(row => row.includes(id))] = id;
  }
  assert.ok(deliver(client, picks));
  return rows;
}

test('only earned cards open a studio, twinning never changes the wardrobe or rewards', () => {
  assert.equal(newPhoto(coco), null);
  earn(coco);
  const before = structuredClone(save);
  const photo = newPhoto(coco);
  assert.deepEqual(outfits(coco, photo)[0], save.eq);
  photo.twin = true;
  const [mine, friend] = outfits(coco, photo);
  assert.deepEqual(mine, { ...friend, hair: save.eq.hair });
  assert.equal(snap(coco, photo), true);
  const { duoPhotos, ...after } = save;
  assert.deepEqual(after, before);
  assert.deepEqual(duoPhotos.coco, photo);
  assert.equal(snap(clients[1], photo), false);
});

test('photos survive export, restyling and cancelled retakes, replacing only on snap', () => {
  const rows = earn(coco);
  const original = newPhoto(coco);
  snap(coco, original);
  const code = exportSave();
  delete save.duoPhotos;
  assert.ok(importSave(code));
  const retake = savedPhoto(coco);
  retake.left = 3;
  save.skin = 2;
  save.look.hairDye = 1;
  deliver(coco, remix(coco, rows, portrait(coco)));
  assert.deepEqual(savedPhoto(coco), original);
  assert.notDeepEqual(newPhoto(coco).pieces, original.pieces);
  assert.equal(snap(coco, newPhoto(coco)), true);
  assert.deepEqual(savedPhoto(coco), newPhoto(coco));
  assert.deepEqual(Object.keys(save.duoPhotos), ['coco']);
});

test('invalid stored recipes are ignored without losing the earned card', () => {
  earn(coco);
  const p = newPhoto(coco);
  for (const bad of [{ skin: -1 }, { left: 5 }, { backdrop: 6 }, { pieces: ['bad'] },
    { look: null }, { eq: { dress: 'missing' } }, { twin: 1 }]) {
    save.duoPhotos = { coco: { ...p, ...bad } };
    assert.equal(savedPhoto(coco), null);
    assert.equal(snap(coco, save.duoPhotos.coco), false);
    assert.deepEqual(newPhoto(coco), p);
  }
});
