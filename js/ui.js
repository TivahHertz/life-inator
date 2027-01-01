// Shared screen pieces: escaping, the app's icons, bottom sheets (popups) and the undo bar.
import { ICONS } from './icons.js';
import * as IC from './iconlib.js';

export const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Icons: the phone's own set (assets/lucide.txt and its drawings), drawn inline; her imported ones (png:/svg:) as pictures.
const ALIAS = { 'chart-no-axes-gantt': 'chart-gantt', 'calendar-search': 'search' };
export const ic = (n, cls = '') => {
  n = String(n || '');
  if (n.startsWith('lucide:')) n = n.slice(7);
  if (n.startsWith('png:') || n.startsWith('svg:')) { const u = IC.own(n); return u ? `<img class="lucide own ${cls}" src="${u}" alt="">` : `<svg class="lucide ${cls}" viewBox="0 0 24 24"></svg>`; }
  const body = ICONS[n] || ICONS[ALIAS[n]] || ICONS['circle'];
  return `<svg class="lucide ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
};

// ---------- undo bar ----------
let toastT = null;
export const lastUndoRef = { v: null };
export function toast(text, undo) {
  document.querySelectorAll('.toast').forEach(x => x.remove());
  const t = document.createElement('div');
  t.className = 'toast';
  t.innerHTML = `<span>${esc(text)}</span>${undo ? `<button>${ic('undo-2')}Undo</button>` : ''}`;
  document.body.appendChild(t);
  lastUndoRef.v = undo || lastUndoRef.v;
  if (undo) t.querySelector('button').onclick = () => { if (lastUndoRef.v === undo) lastUndoRef.v = null; undo(); t.remove(); };
  clearTimeout(toastT); toastT = setTimeout(() => t.remove(), 7000);
}


// ---------- sheets ----------
export function sheet(html, onClick) {
  const s = document.createElement('div');
  s.className = 'sheet';
  // Toolkit popups: X top-left and the title (19) on one line; the orange check sits at the bottom right.
  const m = /^\s*<div class="gh">([\s\S]*?)<\/div>/.exec(html);
  if (m) html = `<div class="ph"><button class="px" data-px="1" title="Close">${ic('x')}</button><b>${m[1]}</b></div>` + html.slice(m[0].length);
  s.innerHTML = `<div class="bg"></div><div class="bd"><div class="hd"><i></i></div>${html}</div>`;
  document.body.appendChild(s);
  const close = () => s.remove();
  s.querySelector('.bg').onclick = close;
  // Swipe down on the handle closes it (Tia 21 Dec), only on the handle so the sheet still scrolls.
  const hd = s.querySelector('.hd');
  let y0 = null;
  hd.addEventListener('pointerdown', e => { y0 = e.clientY; hd.setPointerCapture(e.pointerId); });
  hd.addEventListener('pointerup', e => { if (y0 != null && e.clientY - y0 > 40) close(); y0 = null; });
  s.querySelector('.bd').addEventListener('click', e => { if (e.target.closest('[data-px]')) { close(); return; } const b = e.target.closest('[data-v]'); if (b) { close(); onClick(b.dataset.v); } });
  return close;
}

/**
 * A popup that stays open while she picks (the phone's sheets with an OK bar): X + title on top, `top` stays as it is
 * (text boxes keep what she typed), `render()` is drawn again after each pick, the orange check saves.
 */
export function popup(title, { top = '', render = () => '', onClick = () => {}, onOk = null, onClose = null } = {}) {
  const s = document.createElement('div');
  s.className = 'sheet pop';
  s.innerHTML = `<div class="bg"></div><div class="bd"><div class="ph"><button class="px" data-px="1" title="Close">${ic('x')}</button><b>${title}</b></div>${top}<div class="pb"></div>${onOk ? `<div class="pf"><button class="okb" data-pok="1" title="OK">${ic('check')}</button></div>` : ''}</div>`;
  const pb = s.querySelector('.pb');
  const api = { root: s, paint: () => { pb.innerHTML = render(api); }, close: () => { s.remove(); if (onClose) onClose(); } };
  api.paint();
  document.body.appendChild(s);
  s.querySelector('.bg').onclick = api.close;
  s.querySelector('[data-px]').onclick = api.close;
  if (onOk) s.querySelector('[data-pok]').onclick = () => { if (onOk(api) !== false) api.close(); };
  s.querySelector('.bd').addEventListener('click', e => { if (e.target.closest('[data-px],[data-pok]')) return; const b = e.target.closest('[data-v]'); if (b) onClick(b.dataset.v, b, api); });
  const f = s.querySelector('input[autofocus],textarea[autofocus]'); if (f) setTimeout(() => f.focus(), 30);
  return api;
}
/** The toolkit's question popup: says what, asks, the action in orange at the bottom right. Resolves true on yes. */
export function ask(question, detail = '', yes = 'OK') {
  return new Promise(res => {
    let done = false;
    const api = popup(esc(question), { top: detail ? `<div class="pq">${esc(detail)}</div>` : '', onOk: () => { done = true; res(true); }, onClose: () => { if (!done) res(false); } });
    const b = api.root.querySelector('[data-pok]'); if (b) { b.classList.add('word'); b.innerHTML = esc(yes); }
  });
}

