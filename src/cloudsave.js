// Cloud save through the CrazyGames data module (synced for players who are
// logged in on CrazyGames). Off the portal this file does nothing.
//
// - After the SDK is ready, whichever copy has more lifetime progress
//   (save.earned) wins: a richer cloud copy replaces the local one, otherwise
//   the local save is pushed up. Items owned only in the other copy are kept
//   (unioned in), so a purchase made on one device is never lost; coins and
//   counters come from the richer copy (adding them would double-count).
// - Every local save is mirrored to the cloud (throttled), and immediately
//   when the tab is hidden or closed.

import { save, onPersist, loadSaveData, persist } from './save.js';
import { byId } from './items.js';
import { portalReady, cloudGet, cloudSet } from './portal.js';
import { emit } from './events.js';
import { setSoundEnabled } from './sound.js';

const CLOUD_KEY = 'glitterglam_save';
let synced = false;   // reconcile ran; mirroring is on from here
let timer = null;
let lastPush = 0;

function pushNow() {
  clearTimeout(timer);
  timer = null;
  if (!synced || !portalReady()) return;
  lastPush = Date.now();
  try { cloudSet(CLOUD_KEY, JSON.stringify(save)); } catch (e) { /* ignore */ }
}

function queuePush() {
  if (!synced) return;
  let hidden = false;
  try { hidden = document.visibilityState === 'hidden'; } catch (e) { /* ignore */ }
  if (hidden) { pushNow(); return; }
  if (timer) return;
  const wait = Math.max(0, 2000 - (Date.now() - lastPush));
  timer = setTimeout(pushNow, wait);
}

onPersist(queuePush);
try { window.addEventListener('pagehide', () => { if (synced) pushNow(); }); } catch (e) { /* ignore */ }

/** Add items owned in the other copy (known ids only); persist if anything was added. */
function unionOwned(ids) {
  if (!Array.isArray(save.owned)) return;
  let added = 0;
  for (const id of ids) if (typeof id === 'string' && byId[id] && !save.owned.includes(id)) { save.owned.push(id); added++; }
  if (added) persist();
}

/**
 * Compare the cloud copy with the local save, keep the richer one and start
 * mirroring. Returns true when the cloud copy replaced the local save
 * (the caller should rebuild the screen). Safe to call more than once.
 */
export function reconcileCloudSave() {
  if (synced || !portalReady()) return false;
  let restored = false;
  try {
    const raw = cloudGet(CLOUD_KEY);
    // A failed read or malformed payload may be recoverable on the next boot.
    // Keep local saves working without overwriting that slot on pagehide.
    if (raw === undefined) return false;
    if (raw !== null) {
      const data = JSON.parse(raw);
      if (!data || !Array.isArray(data.owned) || !Number.isFinite(data.coins) || !Number.isFinite(data.earned)) return false;
      if (data.earned > (save.earned || 0)) {
        const localOwned = Array.isArray(save.owned) ? save.owned.slice() : [];
        if (!loadSaveData(data)) return false;
        restored = true;
        unionOwned(localOwned);
        setSoundEnabled(save.sound !== false);
      } else {
        unionOwned(data.owned);
      }
    }
  } catch (e) { return false; }
  synced = true;
  if (restored) emit('save:restored', { from: 'cloud' });
  pushNow();
  return restored;
}
