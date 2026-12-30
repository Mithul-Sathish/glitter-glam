// The starter rack is deliberately small. A draft can only preview these
// pieces. Nothing enters the wardrobe until the player confirms the outfit.
import { save, earnCoins, persist } from './save.js';
import { SKINS } from './items.js';

export const HAIRS = [
  { id: 'hair_waves_choc', dye: 0 },
  { id: 'hair_waves_choc', dye: 3 },
  { id: 'hair_bob_black', dye: 0 },
  { id: 'hair_bob_black', dye: 4 },
  { id: 'hair_twin_honey', dye: 0 },
  { id: 'hair_twin_honey', dye: 6 },
];
export const GIFTS = ['dress_tutu_mint', 'dress_candy', 'dress_sail'];
export const EXTRAS = ['hat_flower', 'hat_bow_pink', 'hat_beret'];
export const DEBUT_COINS = 250;

const validIndex = (list, i) => Number.isInteger(i) && i >= 0 && i < list.length;

export function studioChoices(draft) {
  const current = HAIRS.findIndex(h => h.id === save.eq.hair && h.dye === (save.look.hairDye || 0));
  const p = draft?.pick;
  const pick = {
    skin: validIndex(SKINS, p?.skin) ? p.skin : (validIndex(SKINS, save.skin) ? save.skin : 0),
    hair: validIndex(HAIRS, p?.hair) ? p.hair : Math.max(0, current),
    skinTapped: p?.skinTapped === true,
    hairTapped: p?.hairTapped === true,
  };
  if (!GIFTS.includes(draft?.tryDress) || !EXTRAS.includes(draft?.extra)) return { pick };
  return { pick, tryDress: draft.tryDress, extra: draft.extra, pinned: draft.pinned === true };
}

export function checkpointStudio(params) {
  const o = save.onboard;
  if (!o || o.done || !['intro', 'gift'].includes(o.step)) return;
  o.draft = studioChoices(params);
  persist();
}

// Store an independent snapshot in the first free saved-look slot. The
// payment flag, snapshot and coins are persisted together by earnCoins().
export function awardDebut() {
  const o = save.onboard;
  if (!o || o.done || o.step !== 'runway' || o.paid) return null;
  const slot = save.looks.findIndex(look => look == null);
  if (slot >= 0) save.looks[slot] = { eq: { ...save.eq }, skin: save.skin, look: { ...save.look } };
  o.paid = true;
  delete o.draft;
  const { levels } = earnCoins(DEBUT_COINS, { source: 'onboard' });
  return { slot, bonus: levels.reduce((total, item) => total + item.reward, 0) };
}
