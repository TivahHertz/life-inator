// Sync with the same Firestore collection the Android app uses ("life": p_<page>, t_<task>, m_<chat message>,
// c_today, c_share, c_recent). Each document: k (kind), j (item JSON), u (changed on a device, ms), d (taken out),
// t (server time), and on shared items r / w (who may read / change) and sr (the shared place's document).
//
// Two ways in (2.6):
//  - The owner (her Google email): a Google token with Firestore + Drive access, sees and changes everything.
//  - Anyone else (Kristy): a Firebase sign-in; the Firestore rules let them read the documents whose r has their
//    email and change the ones whose w has it. They see only the places shared with them.
import { CLIENT_ID, API_KEY, PROJECT, OWNER_HASH } from './config.js';
import { db, dirty, reindex, access, safeId, mergeRecent } from './model.js';

const DOCS = `projects/${PROJECT}/databases/(default)/documents`;
const BASE = `https://firestore.googleapis.com/v1/${DOCS}`;
const BASIC = 'openid email profile';
const OWNER_SCOPE = 'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/drive https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/calendar.events';
let token = null, tokenAt = 0;          // owner: Google access token; guest: Firebase ID token
let refresh = null;                       // guest: Firebase refresh token

export const state = { status: 'idle', error: null, last: 0 };

function waitForGis() {
  // Already there: no wait, so the Google window still opens from the tap.
  if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
  return new Promise(res => { const t = setInterval(() => { if (window.google && google.accounts && google.accounts.oauth2) { clearInterval(t); res(); } }, 100); });
}

function googleToken(scope, prompt, hint) {
  return new Promise((res, rej) => {
    const c = google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID, scope, ...(hint ? { login_hint: hint } : {}),
      callback: r => r.error ? rej(new Error(r.error)) : res(r.access_token),
      error_callback: e => rej(new Error(e.type || 'sign-in')),
    });
    c.requestAccessToken({ prompt });
  });
}

async function sha256(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}

/** Her own sign-in: one Google window that asks for everything at once. Later refreshes reuse it quietly. */
export async function signIn(interactive) {
  if (!CLIENT_ID) throw new Error('setup');
  const saved = JSON.parse(localStorage.getItem('li.me') || 'null');
  if (!interactive && saved && !saved.owner) return guestRefresh(saved);
  // Google only opens its window after a tap, so a reload never asks by itself: it reuses the saved hour-long
  // permission, and once that runs out the cloud shows Reconnect (22 Dec: the window opened alone and closed).
  // 658B/667: the Cloudflare Worker keeps Google's lasting key, so a new hour needs no tap. Reconnect only when it says so.
  if (!interactive) {
    const dk = localStorage.getItem('li.dk');
    if (!dk) throw new Error('reconnect');
    let r;
    try { r = await fetch(WORKER + '/token', { method: 'POST', headers: { Authorization: 'Bearer ' + dk } }); } catch (e) { throw new Error('reconnect'); }
    if (r.status === 401) { localStorage.removeItem('li.dk'); throw new Error('reconnect'); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) throw new Error('reconnect');
    token = j.access_token; tokenAt = Date.now();
    localStorage.setItem('li.tok', JSON.stringify({ t: token, at: tokenAt }));
    return token;
  }
  await waitForGis();
  let t = null;
  try { t = await workerConnect(saved && saved.owner ? saved.email : ''); } catch (e) { if (e.message === 'Pick your own Google account') throw e; t = null; }
  if (!t) t = await googleToken(BASIC + ' ' + OWNER_SCOPE, saved && saved.owner ? '' : 'select_account', saved && saved.owner ? saved.email : '');
  const me = await (await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: 'Bearer ' + t } })).json();
  const email = String(me.email || '').toLowerCase();
  if ((await sha256(email)) !== OWNER_HASH) throw new Error('Pick your own Google account');
  db.me = { email, name: me.given_name || me.name || email, owner: true };
  token = t; tokenAt = Date.now();
  localStorage.setItem('li.tok', JSON.stringify({ t, at: tokenAt }));
  localStorage.setItem('li.me', JSON.stringify(db.me));
  localStorage.setItem('li.signed', '1');
  return token;
}

const WORKER = 'https://life-inator-key.tivahcompras.workers.dev';
/** One Google window (code, with consent so Google gives the lasting key); the Worker keeps the key and gives this device its own key. */
function workerConnect(hint) {
  return new Promise((res, rej) => {
    const c = google.accounts.oauth2.initCodeClient({
      client_id: CLIENT_ID, scope: BASIC + ' ' + OWNER_SCOPE, ux_mode: 'popup', ...(hint ? { login_hint: hint } : {}),
      callback: async r => {
        if (r.error) { rej(new Error(r.error)); return; }
        try {
          const x = await fetch(WORKER + '/connect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: r.code }) });
          const j = await x.json().catch(() => ({}));
          if (x.status === 403 && j.error === 'not the owner') { rej(new Error('Pick your own Google account')); return; }
          if (!x.ok || !j.access_token) { rej(new Error(j.error || 'worker')); return; }
          localStorage.setItem('li.dk', j.device_key);
          res(j.access_token);
        } catch (e) { rej(e); }
      },
      error_callback: e => rej(new Error(e.type || 'sign-in')),
    });
    c.requestCode();
  });
}

/** Someone she shares with: Firebase mails a sign-in link (no Google needed). */
export async function sendLink(email) {
  if (!API_KEY) throw new Error('setup');
  email = String(email || '').trim().toLowerCase();
  const r = await (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${API_KEY}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ requestType: 'EMAIL_SIGNIN', email, continueUrl: location.origin + location.pathname, canHandleCodeInApp: true }),
  })).json();
  if (r.error) throw new Error(r.error.message || 'sign-in');
  localStorage.setItem('li.pendingEmail', email);
  if (location.hash) localStorage.setItem('li.pendingHash', location.hash);
}
/** The mailed link came back to this page: its code is in the address. */
export function linkCode() {
  const q = new URLSearchParams(location.search);
  let code = q.get('oobCode'), mode = q.get('mode');
  for (const k of ['link', 'deep_link_id']) {
    if (!code && q.get(k)) { try { const u = new URL(q.get(k)); code = u.searchParams.get('oobCode'); mode = u.searchParams.get('mode'); } catch (e) {} }
  }
  return code && mode === 'signIn' ? code : null;
}
export function pendingEmail() { return localStorage.getItem('li.pendingEmail') || ''; }
export async function finishLink(code, email) {
  email = String(email || '').trim().toLowerCase();
  const r = await (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithEmailLink?key=${API_KEY}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, oobCode: code }),
  })).json();
  if (!r.idToken) throw new Error((r.error && r.error.message) || 'sign-in');
  token = r.idToken; tokenAt = Date.now(); refresh = r.refreshToken;
  db.me = { email, name: email.split('@')[0], owner: false };
  localStorage.setItem('li.refresh', refresh);
  localStorage.setItem('li.me', JSON.stringify(db.me));
  localStorage.setItem('li.signed', '1');
  localStorage.removeItem('li.pendingEmail');
  const h = localStorage.getItem('li.pendingHash') || ''; localStorage.removeItem('li.pendingHash');
  history.replaceState(null, '', location.pathname + h);
  return token;
}
/** Same check without waiting, so the Google window opens straight from the tap. */
function sha256Sync(str) {
  const K = [], H = [];
  let n = 2;
  const frac = x => (x - Math.floor(x)) * 4294967296 | 0;
  while (K.length < 64) { let p = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) { p = false; break; } if (p) { if (H.length < 8) H.push(frac(Math.pow(n, 1 / 2))); K.push(frac(Math.pow(n, 1 / 3))); } n++; }
  const b = new TextEncoder().encode(str), l = b.length, words = new Array(((l + 9 + 63) >> 6) << 4).fill(0);
  for (let i = 0; i < l; i++) words[i >> 2] |= b[i] << (24 - (i % 4) * 8);
  words[l >> 2] |= 0x80 << (24 - (l % 4) * 8);
  words[words.length - 1] = l * 8;
  const r = (x, c) => (x >>> c) | (x << (32 - c));
  const h = H.slice();
  for (let j = 0; j < words.length; j += 16) {
    const w = words.slice(j, j + 16);
    let [a, bb, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      if (i >= 16) { const x = w[i - 15], y = w[i - 2]; w[i] = (w[i - 16] + (r(x, 7) ^ r(x, 18) ^ (x >>> 3)) + w[i - 7] + (r(y, 17) ^ r(y, 19) ^ (y >>> 10))) | 0; }
      const t1 = (hh + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & bb) ^ (a & c) ^ (bb & c))) | 0;
      hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = bb; bb = a; a = (t1 + t2) | 0;
    }
    [a, bb, c, d, e, f, g, hh].forEach((v, i) => { h[i] = (h[i] + v) | 0; });
  }
  return h.map(v => (v >>> 0).toString(16).padStart(8, '0')).join('');
}
export function isOwnerEmailNow(email) { return sha256Sync(String(email || '').trim().toLowerCase()) === OWNER_HASH; }
export async function isOwnerEmail(email) { return (await sha256(String(email || '').trim().toLowerCase())) === OWNER_HASH; }

async function guestRefresh(saved) {
  db.me = saved;
  refresh = refresh || localStorage.getItem('li.refresh');
  if (!refresh) throw new Error('sign-in');
  const r = await (await fetch(`https://securetoken.googleapis.com/v1/token?key=${API_KEY}`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(refresh),
  })).json();
  if (!r.id_token) throw new Error('sign-in');
  token = r.id_token; tokenAt = Date.now(); refresh = r.refresh_token; localStorage.setItem('li.refresh', refresh);
  return token;
}

export function signedBefore() { return localStorage.getItem('li.signed') === '1'; }
export function restoreMe() { const s = JSON.parse(localStorage.getItem('li.me') || 'null'); if (s) db.me = s; return s; }
export function signOut() {
  const dk = localStorage.getItem('li.dk'); if (dk) { fetch(WORKER + '/forget', { method: 'POST', headers: { Authorization: 'Bearer ' + dk } }).catch(() => {}); localStorage.removeItem('li.dk'); } ['li.me', 'li.signed', 'li.refresh', 'li.tok'].forEach(k => localStorage.removeItem(k)); token = null; }

async function tok() {
  if (!token && db.me.owner) { const s = JSON.parse(localStorage.getItem('li.tok') || 'null'); if (s) { token = s.t; tokenAt = s.at; } }
  if (token && Date.now() - tokenAt < 55 * 60 * 1000) return token;
  token = null;
  return signIn(false);
}
/** Her tap on Reconnect: Google's window for her own account, no account list. */
export function reconnect() { return signIn(true); }
export function needsReconnect() { return state.error === 'reconnect'; }
export async function driveToken() { return db.me.owner ? tok() : null; }

async function call(method, url, body) {
  for (let i = 0; i < 2; i++) {
    const r = await fetch(url, { method, headers: { Authorization: 'Bearer ' + await tok(), 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 401 && i === 0) { token = null; localStorage.removeItem('li.tok'); continue; }
    if (!r.ok) throw new Error(r.status + ' ' + (await r.text()).slice(0, 200));
    const j = await r.json();
    // R175: the website counts its own reads and writes of the day, like every Inator app.
    if (method === 'GET') fpCount(Array.isArray(j.documents) ? Math.max(1, j.documents.length) : 1, 0);
    else if (method === 'POST' && Array.isArray(j)) fpCount(j.length, 0); else fpCount(0, method === 'POST' && url.includes(':commit') && body && body.writes ? body.writes.length : 1);
    return j;
  }
}

// ---------- free plan count (R175, R188): the day as Google counts it (Pacific time) ----------
export const FP = { READS: 50000, WRITES: 20000 };
export const fpKey = () => new Date().toLocaleDateString('sv', { timeZone: 'America/Los_Angeles' }).replace(/-/g, '');
function fpCount(r, w) { const k = fpKey(); localStorage.setItem('li.fpR' + k, String(Number(localStorage.getItem('li.fpR' + k) || 0) + r)); localStorage.setItem('li.fpW' + k, String(Number(localStorage.getItem('li.fpW' + k) || 0) + w)); }
export const fpMine = () => ({ r: Number(localStorage.getItem('li.fpR' + fpKey()) || 0), w: Number(localStorage.getItem('li.fpW' + fpKey()) || 0) });
export function fpTotal() { const t = JSON.parse(localStorage.getItem('li.fpTot' + fpKey()) || '{"r":0,"w":0}'), m = fpMine(); return { r: Math.max(t.r, m.r), w: Math.max(t.w, m.w) }; }
/** Saves this website's count in the shared spot (shared/usage-YYYYMMDD) and adds up every app's, at most every 20 minutes. */
export async function fpShare(force) {
  if (!db.me || !db.me.owner) return;
  if (!force && Date.now() - Number(localStorage.getItem('li.fpAt') || 0) < 20 * 6e4) return;
  localStorage.setItem('li.fpAt', String(Date.now()));
  const doc = 'shared/usage-' + fpKey(), field = 'lifeinator_website', m = fpMine();
  try {
    await call('PATCH', `${BASE}/${doc}?updateMask.fieldPaths=${field}`, { fields: { [field]: { mapValue: { fields: { r: { integerValue: String(m.r) }, w: { integerValue: String(m.w) } } } } } });
    const d = await call('GET', `${BASE}/${doc}`);
    let tr = 0, tw = 0;
    for (const v of Object.values(d.fields || {})) { const f = v.mapValue && v.mapValue.fields; if (!f) continue; tr += Number((f.r || {}).integerValue || 0); tw += Number((f.w || {}).integerValue || 0); }
    localStorage.setItem('li.fpTot' + fpKey(), JSON.stringify({ r: tr, w: tw }));
  } catch (e) { /* the card keeps this website's own count */ }
}

// ---------- local copy (IndexedDB) ----------
function idb() {
  return new Promise((res, rej) => { const o = indexedDB.open('life-inator', 1); o.onupgradeneeded = () => o.result.createObjectStore('kv'); o.onsuccess = () => res(o.result); o.onerror = () => rej(o.error); });
}
async function kvGet(k) { const d = await idb(); return new Promise(res => { const r = d.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => res(r.result); r.onerror = () => res(undefined); }); }
async function kvSet(k, v) { const d = await idb(); return new Promise(res => { const tx = d.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = () => res(); tx.onerror = () => res(); }); }

export async function loadLocal() {
  try {
    const s = await kvGet('data');
    if (!s || (s.who && s.who !== db.me.email)) return false;
    db.pages = new Map(s.pages.map(n => [n.id, n]));
    db.tasks = new Map(s.tasks.map(t => [t.id, t]));
    db.cards = s.cards || null; db.cardsAt = s.cardsAt || 0;
    db.shares = s.shares || {}; db.sharesAt = s.sharesAt || 0;
    db.chat = new Map((s.chat || []).map(m => [m.id, m]));
    db.recent = s.recent || []; db.recentAt = s.recentAt || 0;
    db.settings = s.settings || { app: {}, cal: {} }; db.settingsAt = s.settingsAt || 0;
    db.acc = new Map(s.acc || []);
    for (const k of s.dirty || []) dirty.add(k);
    state.pulled = s.pulled || '1970-01-01T00:00:00Z';
    reindex();
    return true;
  } catch (e) { return false; }
}
export async function saveLocal() {
  await kvSet('data', {
    who: db.me.email, pages: [...db.pages.values()], tasks: [...db.tasks.values()], cards: db.cards, cardsAt: db.cardsAt, shares: db.shares, sharesAt: db.sharesAt,
    chat: [...db.chat.values()], recent: db.recent, recentAt: db.recentAt, settings: db.settings, settingsAt: db.settingsAt, acc: [...db.acc.entries()], dirty: [...dirty], pulled: state.pulled || '1970-01-01T00:00:00Z',
  });
}

// ---------- documents ----------
const arr = f => (f && f.arrayValue && f.arrayValue.values || []).map(v => v.stringValue);
const listField = l => ({ arrayValue: { values: l.map(s => ({ stringValue: s })) } });
const strip = o => { const x = { ...o }; delete x.updated; return x; };

/** Puts one cloud document in. Returns true when something changed here. */
function takeIn(doc) {
  const f = doc.fields || {}, keyName = doc.name.slice(doc.name.lastIndexOf('/') + 1);
  const kind = f.k && f.k.stringValue, del = f.d && f.d.booleanValue, u = Number(f.u && f.u.integerValue || 0);
  const json = f.j && f.j.stringValue;
  if (kind === 'c') { if (!del && json && !(dirty.has('c:today') && db.cardsAt > u)) { db.cards = JSON.parse(json); db.cardsAt = u; dirty.delete('c:today'); } return true; }
  if (kind === 's') { if (!del && json && !dirty.has('s:share')) { db.shares = JSON.parse(json); db.sharesAt = u; } return true; }
  // R155: Cacu, her mail rules and the calendar profiles, the same on every device (the newer change wins).
  if (kind === 'g') { if (!del && json && u > (db.settingsAt || 0) && !dirty.has('g:settings')) { db.settings = JSON.parse(json); db.settingsAt = u; } return true; }
  if (kind === 'o') { if (!del && json) mergeRecent(JSON.parse(json)); return true; }
  const map = kind === 'p' ? db.pages : kind === 't' ? db.tasks : kind === 'm' ? db.chat : null;
  if (!map) return false;
  const id = keyName.slice(2);
  const mine = map.get(id) || [...map.values()].find(x => safeId(x.id) === id);
  const realId = mine ? mine.id : json ? JSON.parse(json).id : id;
  const dk = kind + ':' + realId;
  if (f.r) db.acc.set(dk, { r: arr(f.r), w: arr(f.w), sr: f.sr && f.sr.stringValue || null });
  if (mine && dirty.has(dk) && (mine.updated || mine.at || 0) > u) return false; // mine is newer: pushed below
  if (del) { if (mine) map.delete(mine.id); }
  else if (json) { const item = JSON.parse(json); if (kind !== 'm') item.updated = u; map.set(item.id, item); }
  dirty.delete(dk);
  return true;
}

function writeOf(dk, acc) {
  const kind = dk[0], id = dk.slice(2);
  let item = null, key;
  if (kind === 's') { key = 'c_share'; item = db.shares; }
  else if (kind === 'o') { key = 'c_recent'; item = db.recent; }
  else if (kind === 'c') { key = 'c_today'; item = db.cards; }
  else if (kind === 'g') { key = 'c_settings'; item = db.settings; }
  else {
    const map = kind === 'p' ? db.pages : kind === 't' ? db.tasks : db.chat;
    item = map.get(id) || null;
    key = `${kind}_${safeId(id)}`;
  }
  const u = kind === 's' ? db.sharesAt : kind === 'o' ? db.recentAt : kind === 'c' ? db.cardsAt : kind === 'g' ? db.settingsAt : item ? item.updated || item.at || Date.now() : Date.now();
  const fields = { k: { stringValue: kind }, u: { integerValue: String(u || Date.now()) }, d: { booleanValue: !item } };
  if (item) fields.j = { stringValue: JSON.stringify(Array.isArray(item) || kind === 's' || kind === 'c' || kind === 'g' ? item : strip(item)) };
  const a = acc(dk);
  if (a && a.r.length) { fields.r = listField(a.r); fields.w = listField(a.w); if (a.sr) fields.sr = { stringValue: a.sr }; }
  return { update: { name: `${DOCS}/life/${key}`, fields }, updateTransforms: [{ fieldPath: 't', setToServerValue: 'REQUEST_TIME' }] };
}

// ---------- sync ----------
let running = false;
export async function sync() {
  if (running) return; running = true; state.status = 'syncing';
  try {
    let any = false;
    if (db.me.owner) {
      const since = state.pulled || '1970-01-01T00:00:00Z';
      const q = { structuredQuery: { from: [{ collectionId: 'life' }], where: { fieldFilter: { field: { fieldPath: 't' }, op: 'GREATER_THAN', value: { timestampValue: since } } }, orderBy: [{ field: { fieldPath: 't' }, direction: 'ASCENDING' }] } };
      const res = await call('POST', BASE + ':runQuery', q);
      let newest = since;
      for (const r of res) {
        const doc = r.document; if (!doc) continue;
        const t = doc.fields && doc.fields.t && doc.fields.t.timestampValue; if (t && t > newest) newest = t;
        if (takeIn(doc)) any = true;
      }
      state.pulled = newest;
    } else {
      // Everything shared with this person, every time (it's small; no index needed).
      const q = { structuredQuery: { from: [{ collectionId: 'life' }], where: { fieldFilter: { field: { fieldPath: 'r' }, op: 'ARRAY_CONTAINS', value: { stringValue: db.me.email } } } } };
      const res = await call('POST', BASE + ':runQuery', q);
      const seen = new Set();
      for (const r of res) {
        const doc = r.document; if (!doc) continue;
        const f = doc.fields || {};
        if (f.j && f.j.stringValue) { try { seen.add((f.k.stringValue) + ':' + JSON.parse(f.j.stringValue).id); } catch (e) {} }
        if (takeIn(doc)) any = true;
      }
      // What was unshared since: gone from here (unless changed here and not pushed yet).
      for (const [kind, map] of [['p', db.pages], ['t', db.tasks], ['m', db.chat]])
        for (const id of [...map.keys()]) if (!seen.has(kind + ':' + id) && !dirty.has(kind + ':' + id)) { map.delete(id); any = true; }
    }
    if (any) reindex();
    // Push.
    const acc = db.me.owner ? (() => {
      const a = access();
      return dk => {
        const kind = dk[0], id = dk.slice(2);
        if (kind === 'p') return a.nodes.get(id);
        if (kind === 't') return a.tasks.get(id);
        if (kind === 'm') { const m = db.chat.get(id); return m && a.nodes.get(m.page); }
        return null;
      };
    })() : dk => db.acc.get(dk);
    const writes = [];
    for (const dk of [...dirty]) {
      if (!db.me.owner && (dk[0] === 's' || dk[0] === 'o' || dk[0] === 'c' || dk[0] === 'g')) continue;
      writes.push(writeOf(dk, acc));
    }
    for (let i = 0; i < writes.length; i += 400) await call('POST', BASE + ':commit', { writes: writes.slice(i, i + 400) });
    dirty.clear();
    state.last = Date.now(); state.status = 'ok'; state.error = null;
    await saveLocal();
    return any;
  } catch (e) {
    state.status = 'error'; state.error = e.message;
    await saveLocal();
    throw e;
  } finally { running = false; }
}

/** 3.4: a document another Inator app shares in the same Firebase project (field j = JSON), e.g. shared/budget-inator-summary. */
export async function sharedJson(path) {
  if (!db.me || !db.me.owner) return null;
  const d = await call('GET', `${BASE}/${path}`);
  const j = d && d.fields && d.fields.j && d.fields.j.stringValue;
  return j ? JSON.parse(j) : null;
}
