// Sync with the same Firestore collection the Android app uses ("life": p_<page>, t_<task>, c_today).
// Each document: k (kind), j (item JSON), u (changed on a device, ms), d (taken out), t (server time).
import { CLIENT_ID, PROJECT } from './config.js';
import { db, dirty, reindex } from './model.js';

const DOCS = `projects/${PROJECT}/databases/(default)/documents`;
const BASE = `https://firestore.googleapis.com/v1/${DOCS}`;
const SCOPE = 'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/drive';
let token = null, tokenAt = 0, client = null;

export const state = { status: 'idle', error: null, last: 0 };

function waitForGis() {
  return new Promise(res => { const t = setInterval(() => { if (window.google && google.accounts && google.accounts.oauth2) { clearInterval(t); res(); } }, 100); });
}

/** Asks Google for a token; interactive the first time (button tap), silent after. */
export async function signIn(interactive) {
  if (!CLIENT_ID) throw new Error('setup');
  await waitForGis();
  return new Promise((res, rej) => {
    client = google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID, scope: SCOPE,
      callback: r => { if (r.error) { rej(new Error(r.error)); return; } token = r.access_token; tokenAt = Date.now(); localStorage.setItem('li.signed', '1'); res(token); },
      error_callback: e => rej(new Error(e.type || 'sign-in')),
    });
    client.requestAccessToken({ prompt: interactive ? 'consent' : '' });
  });
}
export function signedBefore() { return localStorage.getItem('li.signed') === '1'; }

async function tok() {
  if (token && Date.now() - tokenAt < 50 * 60 * 1000) return token;
  return signIn(false);
}

async function call(method, url, body) {
  for (let i = 0; i < 2; i++) {
    const r = await fetch(url, { method, headers: { Authorization: 'Bearer ' + await tok(), 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 401 && i === 0) { token = null; continue; }
    if (!r.ok) throw new Error(r.status + ' ' + (await r.text()).slice(0, 200));
    return r.json();
  }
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
    if (!s) return false;
    db.pages = new Map(s.pages.map(n => [n.id, n]));
    db.tasks = new Map(s.tasks.map(t => [t.id, t]));
    db.cards = s.cards || null;
    for (const k of s.dirty || []) dirty.add(k);
    state.pulled = s.pulled || '1970-01-01T00:00:00Z';
    reindex();
    return true;
  } catch (e) { return false; }
}
export async function saveLocal() {
  await kvSet('data', { pages: [...db.pages.values()], tasks: [...db.tasks.values()], cards: db.cards, dirty: [...dirty], pulled: state.pulled || '1970-01-01T00:00:00Z' });
}

// ---------- sync ----------
let running = false;
export async function sync() {
  if (running) return; running = true; state.status = 'syncing';
  try {
    const since = state.pulled || '1970-01-01T00:00:00Z';
    const q = { structuredQuery: { from: [{ collectionId: 'life' }], where: { fieldFilter: { field: { fieldPath: 't' }, op: 'GREATER_THAN', value: { timestampValue: since } } }, orderBy: [{ field: { fieldPath: 't' }, direction: 'ASCENDING' }] } };
    const res = await call('POST', BASE + ':runQuery', q);
    let newest = since, any = false;
    for (const r of res) {
      const doc = r.document; if (!doc) continue;
      const f = doc.fields || {}, keyName = doc.name.slice(doc.name.lastIndexOf('/') + 1);
      const t = f.t && f.t.timestampValue; if (t && t > newest) newest = t;
      const kind = f.k && f.k.stringValue, del = f.d && f.d.booleanValue, u = Number(f.u && f.u.integerValue || 0);
      const json = f.j && f.j.stringValue;
      const id = keyName.slice(2);
      const map = kind === 'p' ? db.pages : kind === 't' ? db.tasks : null;
      if (kind === 'c') { if (!del && json) db.cards = JSON.parse(json); continue; }
      if (!map) continue;
      const mine = [...map.values()].find(x => safe(x.id) === id);
      const dk = kind + ':' + (mine ? mine.id : id);
      if (mine && dirty.has(dk) && (mine.updated || 0) > u) continue; // mine is newer: pushed below
      if (del) { if (mine) map.delete(mine.id); }
      else { const item = JSON.parse(json); item.updated = u; map.set(item.id, item); }
      dirty.delete(dk); any = true;
    }
    state.pulled = newest;
    if (any) reindex();
    // push
    const writes = [];
    for (const dk of [...dirty]) {
      const kind = dk[0], id = dk.slice(2);
      const map = kind === 'p' ? db.pages : db.tasks;
      const item = map.get(id);
      const fields = { k: { stringValue: kind }, u: { integerValue: String(item ? item.updated || Date.now() : Date.now()) }, d: { booleanValue: !item } };
      if (item) fields.j = { stringValue: JSON.stringify(item) };
      writes.push({ update: { name: `${DOCS}/life/${kind}_${safe(id)}`, fields }, updateTransforms: [{ fieldPath: 't', setToServerValue: 'REQUEST_TIME' }] });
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
function safe(id) { return String(id).replace(/\//g, '_'); }
