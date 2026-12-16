// Cloud save through the CrazyGames data module (synced for players who are
// logged in on CrazyGames). Off the portal this file does nothing.
//
// - After the SDK is ready, whichever copy has more lifetime progress
//   (save.earned) wins: a richer cloud copy replaces the local one, otherwise
//   the local save is pushed up.
// - Every local save is mirrored to the cloud (throttled), and immediately
//   when the tab is hidden or closed.

import { save, onPersist, loadSaveData } from './save.js';
import { portalReady, cloudGet, cloudSet } from './portal.js';
import { emit } from './events.js';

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

/**
 * Compare the cloud copy with the local save, keep the richer one and start
 * mirroring. Returns true when the cloud copy replaced the local save
 * (the caller should rebuild the screen). Safe to call more than once.
 */
export function reconcileCloudSave() {
  if (synced || !portalReady()) return false;
  synced = true;
  let restored = false;
  try {
    const raw = cloudGet(CLOUD_KEY);
    const data = raw ? JSON.parse(raw) : null;
    if (data && typeof data === 'object' && (Number(data.earned) || 0) > (save.earned || 0)) {
      restored = loadSaveData(data);
    }
  } catch (e) { restored = false; }
  if (restored) emit('save:restored', { from: 'cloud' });
  pushNow();
  return restored;
}
