// A pose recipe for each earned card. No pixels, camera access or equipment
// changes. Keep the client's old outfit even when the card is restyled.
import { save, ext, persist } from '../save.js';
import { byId, CATS, SKINS, DYES, EYE_COLORS, FEATURES } from '../items.js';
import { clients, portrait, solved } from './orders.js';

export const poses = ['peace', 'wave', 'hips', 'yay'];
export const scenes = 6;
const traits = { hairDye: DYES.length, eyeColor: EYE_COLORS.length };
for (const { key, opts } of FEATURES) traits[key] = opts.length;
const index = (i, n) => Number.isInteger(i) && i >= 0 && i < n;

export function newPhoto(client) {
  const pieces = clients.includes(client) && portrait(client);
  if (!pieces) return null;
  // Only copy known wardrobe slots. Ignore unrelated fields in old saves.
  const eq = {}, look = {};
  for (const { id } of CATS) eq[id] = byId[save.eq[id]]?.cat === id ? save.eq[id] : null;
  for (const [key, n] of Object.entries(traits)) look[key] = index(save.look[key], n) ? save.look[key] : 0;
  return {
    eq, look, skin: index(save.skin, SKINS.length) ? save.skin : 0,
    pieces: pieces.slice(), twin: false, left: 0, right: 1,
    backdrop: clients.indexOf(client) % scenes,
  };
}

function valid(client, p) {
  return clients.includes(client) && !!portrait(client) && !!p
    && solved(client, p.pieces) && typeof p.twin === 'boolean'
    && index(p.left, poses.length) && index(p.right, poses.length)
    && index(p.backdrop, scenes) && index(p.skin, SKINS.length)
    && !!p.look && Object.entries(traits).every(([key, n]) => index(p.look[key], n))
    && !!p.eq && CATS.every(({ id }) => p.eq[id] === null || byId[p.eq[id]]?.cat === id);
}

export function savedPhoto(client) {
  const photo = save.duoPhotos?.[client.id];
  return valid(client, photo) ? structuredClone(photo) : null;
}

export function snap(client, photo) {
  if (!valid(client, photo)) return false;
  ext('duoPhotos', {})[client.id] = structuredClone(photo);
  persist();
  return true;
}

export function outfits(client, photo) {
  const [dress, hat, bag] = photo.pieces;
  const friend = { hair: client.hair, shoes: client.shoes, dress, hat, bag };
  const mine = photo.twin ? { ...friend, hair: photo.eq.hair } : photo.eq;
  return [mine, friend];
}
