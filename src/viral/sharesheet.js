// DOM sheets for sharing (real text boxes are needed for names, pasting codes
// and the select-to-copy fallback). Styled like the other DOM panels
// (savecode.js, accountpanel.js).
//
//   openShareSheet({ title, sub, canvas, link(), code(), askName, filename, kind, onClose })
//       Card preview + link box + Copy link / Share / Save picture. Copy uses
//       navigator.clipboard inside the click, falls back to execCommand, then to
//       "press and hold to copy" with the text selected. Save picture is offered
//       when <a download> exists; Share when the Web Share API does.
//   openNamePrompt({ title, sub, onDone(name) })   stylist-name entry
//   openPastePrompt({ onCode(raw) -> string|null })  paste a friend's code (returns an error or null)
//   copyText(text) -> Promise<boolean>

import { stylistName, setStylistName, noteShare, SHARE_BONUS } from './social.js';
import { cleanName, nameProblem } from './codec.js';
import { Sfx } from '../sound.js';

const FONT = '"GameFont","Comic Sans MS","Chalkboard SE","Segoe UI",sans-serif';
const btn = (col) => `background:${col};color:#fff;border:0;border-radius:22px;padding:11px 15px;font-weight:900;font-size:15px;font-family:inherit;cursor:pointer;box-shadow:0 4px 0 rgba(0,0,0,.15);margin:3px`;
const inputCss = 'width:100%;box-sizing:border-box;border:2px solid #e8b8d8;border-radius:12px;padding:9px 10px;font-size:16px;font-family:inherit;user-select:text;-webkit-user-select:text;color:#8a3060;background:#fff8fc';

let openSheet = null;
export const sheetOpen = () => !!(openSheet && openSheet.isConnected);

function shell(id, border = '#ff5f9e') {
  if (openSheet && openSheet.isConnected) openSheet.remove();
  const wrap = document.createElement('div');
  wrap.id = id;
  wrap.style.cssText = `position:fixed;inset:0;z-index:30;display:flex;padding:10px;box-sizing:border-box;background:rgba(60,10,56,.62);font-family:${FONT};touch-action:auto;overflow:auto;-webkit-user-select:none;user-select:none;opacity:0;transition:opacity .18s`;
  const card = document.createElement('div');
  card.style.cssText = `position:relative;background:linear-gradient(#fff,#fff4fa);border:4px solid ${border};border-radius:26px;padding:16px 16px 14px;width:min(94vw,420px);box-sizing:border-box;color:#8a3060;text-align:center;margin:auto;box-shadow:0 10px 0 rgba(120,30,90,.25);transform:scale(.9);transition:transform .22s cubic-bezier(.3,1.6,.5,1)`;
  wrap.appendChild(card);
  document.body.appendChild(wrap);
  requestAnimationFrame(() => { wrap.style.opacity = '1'; card.style.transform = 'scale(1)'; });
  openSheet = wrap;
  // keep the game's keyboard shortcuts quiet while typing
  wrap.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') close(); });
  let onClose = null;
  const close = () => {
    if (!wrap.isConnected) return;
    wrap.remove();
    if (onClose) { const f = onClose; onClose = null; try { f(); } catch (e) { /* ignore */ } }
  };
  wrap.addEventListener('pointerdown', (e) => { if (e.target === wrap) close(); });
  const x = document.createElement('button');
  x.textContent = '✕';
  x.setAttribute('aria-label', 'Close');
  x.style.cssText = 'position:absolute;top:8px;right:10px;width:34px;height:34px;border-radius:50%;border:0;background:#e9d4e4;color:#fff;font-weight:900;font-size:16px;cursor:pointer;font-family:inherit';
  x.onclick = close;
  card.appendChild(x);
  return { wrap, card, close, setOnClose: (f) => { onClose = f; } };
}

function el(tag, css, text) {
  const e = document.createElement(tag);
  if (css) e.style.cssText = css;
  if (text != null) e.textContent = text;
  return e;
}

/** Copy text; true when it reached the clipboard. Call from inside a tap/click handler. */
export async function copyText(text, inputEl) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (e) { /* blocked in this frame: try the old way */ }
  try {
    let ta = inputEl;
    let temp = false;
    if (!ta) {
      ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
      document.body.appendChild(ta);
      temp = true;
    }
    ta.focus();
    ta.select();
    try { ta.setSelectionRange(0, text.length); } catch (e) { /* ignore */ }
    const ok = document.execCommand && document.execCommand('copy');
    if (temp) ta.remove();
    return !!ok;
  } catch (e) { return false; }
}

const canDownload = () => {
  try { return 'download' in document.createElement('a'); } catch (e) { return false; }
};

/** Save a canvas as a PNG (returns false when the browser refused). */
export function downloadCanvas(canvas, filename) {
  try {
    const a = document.createElement('a');
    a.download = filename;
    a.href = canvas.toDataURL('image/png');
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    return true;
  } catch (e) { return false; }
}

function canvasBlob(canvas) {
  return new Promise((res) => {
    try { canvas.toBlob((b) => res(b), 'image/png'); } catch (e) { res(null); }
  });
}

/**
 * The share sheet.
 * opts: { title, sub, canvas?, link: () => string, shareText: (link) => string,
 *         askName (bool), filename, kind: 'challenge'|'look'|'photo', codeLabel?, code: () => string, onClose }
 */
export function openShareSheet(opts) {
  const { card, close, setOnClose } = shell('gg-share', opts.border || '#ff5f9e');
  setOnClose(opts.onClose || null);
  const kind = opts.kind || 'challenge';
  card.appendChild(el('div', 'font-weight:900;font-size:22px;color:#ff5f9e;padding:2px 30px 0;line-height:1.15', opts.title || 'Share'));
  if (opts.sub) card.appendChild(el('div', 'font-size:14px;margin:5px 0 8px;line-height:1.3;color:#9a5a88', opts.sub));

  let img = null;
  if (opts.canvas) {
    try {
      img = el('img', `display:block;margin:6px auto 4px;max-width:78%;max-height:${window.innerHeight < 520 ? 22 : 34}vh;border-radius:14px;box-shadow:0 4px 12px rgba(120,30,90,.3);-webkit-touch-callout:default;user-select:auto;-webkit-user-select:auto`);
      img.alt = 'Glitter & Glam picture';
      img.src = opts.canvas.toDataURL('image/png');
      card.appendChild(img);
    } catch (e) { img = null; }
  }

  // stylist name (signs the challenge)
  let nameMsg = null;
  if (opts.askName) {
    const row = el('div', 'display:flex;align-items:center;gap:8px;margin:8px 0 2px;text-align:left');
    row.appendChild(el('label', 'font-weight:800;font-size:14px;white-space:nowrap', 'Sign it:'));
    const ni = el('input', inputCss);
    ni.maxLength = 14;
    ni.placeholder = 'Your stylist name';
    ni.value = stylistName();
    ni.setAttribute('autocomplete', 'off');
    ni.setAttribute('spellcheck', 'false');
    ni.setAttribute('aria-label', 'Your stylist name');
    row.appendChild(ni);
    card.appendChild(row);
    nameMsg = el('div', 'min-height:16px;font-size:12px;font-weight:700;color:#b07aa0;text-align:left;padding-left:58px', stylistName() ? '' : 'Not your real name! Pick a fun stylist name.');
    card.appendChild(nameMsg);
    let tm = 0;
    ni.addEventListener('input', () => {
      clearTimeout(tm);
      tm = setTimeout(() => {
        const v = cleanName(ni.value);
        if (!v) { nameMsg.textContent = 'Not your real name! Pick a fun stylist name.'; nameMsg.style.color = '#b07aa0'; return; }
        const bad = setStylistName(v);
        if (bad) { nameMsg.textContent = bad; nameMsg.style.color = '#d1274b'; }
        else { nameMsg.textContent = `Signed: ${v} ✓`; nameMsg.style.color = '#2f9e57'; refresh(); }
      }, 250);
    });
  }

  // the link box (select-able fallback for copying by hand)
  const box = el('textarea', inputCss + ';height:58px;resize:none;font-size:13px;font-family:monospace;margin-top:6px;word-break:break-all');
  box.readOnly = true;
  box.setAttribute('aria-label', 'Share link');
  box.addEventListener('focus', () => { try { box.select(); } catch (e) { /* ignore */ } });
  card.appendChild(box);
  const refresh = () => { box.value = opts.link(); };
  refresh();

  const msg = el('div', 'min-height:20px;font-size:14px;font-weight:800;margin:6px 0 4px;color:#a66ae0', '');
  card.appendChild(msg);
  const say = (t, col = '#2f9e57') => { msg.textContent = t; msg.style.color = col; };

  const row = el('div', 'display:flex;gap:4px;justify-content:center;flex-wrap:wrap');
  card.appendChild(row);
  let bonusShown = false;
  const shared = (method) => {
    const coins = noteShare(kind, method);
    if (coins && !bonusShown) { bonusShown = true; setTimeout(() => say(`+${coins} coins: thanks for sharing! ♥`, '#e08a00'), 1400); }
  };

  const copyBtn = el('button', btn('#ff5f9e'), kind === 'look' && opts.code ? 'Copy link' : 'Copy link');
  copyBtn.onclick = async () => {
    Sfx.tap();
    const ok = await copyText(box.value, box);
    if (ok) { say('Copied! Paste it in a message to a friend ♥'); shared('copy'); }
    else {
      box.focus();
      try { box.select(); } catch (e) { /* ignore */ }
      say('Press and hold the link above, then Copy.', '#a66ae0');
    }
  };
  row.appendChild(copyBtn);

  if (opts.code) {
    const codeBtn = el('button', btn('#a66ae0'), opts.codeLabel || 'Copy code');
    codeBtn.onclick = async () => {
      Sfx.tap();
      const code = opts.code();
      const ok = await copyText(code);
      if (ok) { say(`Code copied: ${code}`); shared('code'); }
      else { box.value = code; box.focus(); try { box.select(); } catch (e) { /* ignore */ } say('Press and hold the code above, then Copy.', '#a66ae0'); }
    };
    row.appendChild(codeBtn);
  }

  if (navigator.share) {
    const sh = el('button', btn('#46c791'), 'Share…');
    sh.onclick = async () => {
      Sfx.tap();
      const link = box.value;
      const text = opts.shareText ? opts.shareText(link) : link;
      try {
        let data = { title: 'Glitter & Glam', text, url: link };
        if (opts.canvas && navigator.canShare) {
          const blob = await canvasBlob(opts.canvas);
          const file = blob && typeof File === 'function' ? new File([blob], opts.filename || 'glitter-glam.png', { type: 'image/png' }) : null;
          if (file && navigator.canShare({ files: [file] })) data = { ...data, files: [file] };
        }
        await navigator.share(data);
        say('Shared! ♥');
        shared('share');
      } catch (e) {
        if (e && e.name === 'AbortError') return;
        say('Sharing is not allowed here: use Copy link.', '#a66ae0');
      }
    };
    row.appendChild(sh);
  }

  if (opts.canvas && canDownload()) {
    const dl = el('button', btn('#f5a91a'), 'Save picture');
    dl.onclick = () => {
      Sfx.tap();
      if (downloadCanvas(opts.canvas, opts.filename || 'glitter-glam.png')) {
        say('Saved! If nothing downloaded, press and hold the picture.', '#2f9e57');
        shared('save');
      } else say('Press and hold the picture to save it.', '#a66ae0');
    };
    row.appendChild(dl);
  }
  if (opts.note) card.appendChild(el('div', 'font-size:12px;color:#b07aa0;margin-top:8px;line-height:1.3', opts.note));
  else card.appendChild(el('div', 'font-size:12px;color:#b07aa0;margin-top:8px;line-height:1.3', `Only your look and stylist name are in the link. First share each day: +${SHARE_BONUS} coins.`));
  return { close, say };
}

/** Ask for the stylist name. onDone(name) runs after a valid name was saved. */
export function openNamePrompt({ title = 'Your stylist name', sub = 'Friends see it on your challenges and looks. Use a fun nickname, never your real name.', onDone } = {}) {
  const { card, close } = shell('gg-name', '#a66ae0');
  card.appendChild(el('div', 'font-weight:900;font-size:22px;color:#a66ae0;padding:2px 30px 0', title));
  card.appendChild(el('div', 'font-size:14px;margin:6px 0 10px;line-height:1.35', sub));
  const ni = el('input', inputCss);
  ni.maxLength = 14;
  ni.placeholder = 'e.g. Glitter Queen';
  ni.value = stylistName();
  ni.setAttribute('autocomplete', 'off');
  ni.setAttribute('spellcheck', 'false');
  card.appendChild(ni);
  const ideas = el('div', 'display:flex;gap:6px;justify-content:center;flex-wrap:wrap;margin:8px 0 2px');
  for (const s of ['Sparkle', 'Glam Star', 'Pixie', 'Velvet', 'Moonbeam', 'Cupcake']) {
    const b = el('button', 'border:2px solid #e8b8d8;background:#fff;color:#c2447c;border-radius:16px;padding:4px 10px;font-family:inherit;font-weight:800;font-size:13px;cursor:pointer', s);
    b.onclick = () => { ni.value = s; ni.focus(); };
    ideas.appendChild(b);
  }
  card.appendChild(ideas);
  const msg = el('div', 'min-height:20px;font-size:14px;font-weight:800;margin:6px 0;color:#d1274b', '');
  card.appendChild(msg);
  const save = el('button', btn('#46c791'), 'Save name');
  const submit = () => {
    const bad = setStylistName(ni.value);
    if (bad) { msg.textContent = bad; Sfx.bad && Sfx.bad(); return; }
    Sfx.buy && Sfx.buy();
    close();
    if (onDone) onDone(stylistName());
  };
  save.onclick = submit;
  ni.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  card.appendChild(save);
  setTimeout(() => { try { ni.focus(); } catch (e) { /* ignore */ } }, 60);
  return { close };
}

/** Paste a friend's code or link. onCode(raw) returns an error string, or null when accepted. */
export function openPastePrompt({ onCode } = {}) {
  const { card, close } = shell('gg-paste', '#5ba8ec');
  card.appendChild(el('div', 'font-weight:900;font-size:22px;color:#5ba8ec;padding:2px 30px 0', "Add a friend's look"));
  card.appendChild(el('div', 'font-size:14px;margin:6px 0 10px;line-height:1.35', 'Paste the look code (GG-…) or link your friend sent you.'));
  const ni = el('textarea', inputCss + ';height:64px;resize:none;font-family:monospace;font-size:14px');
  ni.placeholder = 'GG-…';
  ni.setAttribute('autocomplete', 'off');
  ni.setAttribute('spellcheck', 'false');
  card.appendChild(ni);
  const msg = el('div', 'min-height:20px;font-size:14px;font-weight:800;margin:6px 0;color:#d1274b', '');
  card.appendChild(msg);
  const row = el('div', 'display:flex;gap:4px;justify-content:center;flex-wrap:wrap');
  card.appendChild(row);
  if (navigator.clipboard && navigator.clipboard.readText) {
    const pb = el('button', btn('#a66ae0'), 'Paste');
    pb.onclick = async () => {
      try { ni.value = (await navigator.clipboard.readText()) || ''; } catch (e) { msg.textContent = 'Press and hold the box, then Paste.'; msg.style.color = '#a66ae0'; ni.focus(); }
    };
    row.appendChild(pb);
  }
  const go = el('button', btn('#46c791'), 'See her look!');
  go.onclick = () => {
    const err = onCode ? onCode(ni.value) : null;
    if (err) { msg.textContent = err; msg.style.color = '#d1274b'; return; }
    close();
  };
  row.appendChild(go);
  setTimeout(() => { try { ni.focus(); } catch (e) { /* ignore */ } }, 60);
  return { close };
}
