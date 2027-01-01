// Note-Inator notes on the website (owner only): the same Markdown files in Drive's "Note-Inator" folder that the
// phone syncs (appProperties noteId / kind note). Handwriting shows as the picture the phone keeps (kind png).
import { driveToken } from './cloud.js';
import { uid } from './model.js';

const API = 'https://www.googleapis.com/drive/v3/files';
const UP = 'https://www.googleapis.com/upload/drive/v3/files';
const SPECIAL = id => ['ask-claude', 'ask-claude-archive', 'note-inator-rules', 'note-inator-read'].includes(id) || String(id).startsWith('page-');

export const notes = { list: [], loaded: false, folder: null, error: null, pngs: new Map(), inks: new Map() };

export async function g(url, opt = {}) {
  const r = await fetch(url, { ...opt, headers: { Authorization: 'Bearer ' + await driveToken(), ...(opt.headers || {}) } });
  if (!r.ok) throw new Error(r.status + ' ' + (await r.text()).slice(0, 160));
  return r;
}

export async function folderId() {
  if (notes.folder) return notes.folder;
  const q = encodeURIComponent("mimeType='application/vnd.google-apps.folder' and name='Note-Inator' and 'root' in parents and trashed=false");
  const r = await (await g(`${API}?q=${q}&fields=files(id)`)).json();
  if (!r.files.length) throw new Error('no Note-Inator folder');
  return (notes.folder = r.files[0].id);
}

export function parse(s) {
  const n = { id: null, title: '', tags: [], pinned: false, type: 'text', body: '', head: {} };
  let text = s.replace(/\r\n/g, '\n'), body = text;
  if (text.startsWith('---\n')) {
    const end = text.indexOf('\n---', 3);
    if (end > 0) {
      for (const line of text.slice(4, end).split('\n')) {
        const c = line.indexOf(':'); if (c <= 0) continue;
        const k = line.slice(0, c).trim(), v = line.slice(c + 1).trim();
        n.head[k] = v;
        if (k === 'id') n.id = v; else if (k === 'title') n.title = v; else if (k === 'tags') n.tags = v.split(',').map(x => x.trim()).filter(Boolean);
        else if (k === 'pinned') n.pinned = v === 'true'; else if (k === 'type') n.type = v;
      }
      const bs = text.indexOf('\n', end + 1);
      body = bs < 0 ? '' : text.slice(bs + 1);
    }
  }
  n.body = body.endsWith('\n') ? body.slice(0, -1) : body;
  return n;
}

function iso(t) { return new Date(t).toISOString().replace(/\.\d{3}Z$/, 'Z'); }
export function toFile(n) {
  const h = { ...n.head, id: n.id, title: (n.title || '').replace(/\n/g, ' '), tags: n.tags.join(', '), pinned: String(!!n.pinned), type: n.type || 'text', edited: iso(n.edited || Date.now()), device: 'iPad', app: 'Note-Inator' };
  if (!h.paper) h.paper = 'lined'; if (!h.ink) h.ink = 'below'; if (!h.created) h.created = iso(Date.now());
  const order = ['id', 'title', 'tags', 'pinned', 'watch', 'type', 'paper', 'ink', 'created', 'edited', 'device', 'conflict-with', 'conflict-this', 'conflict-other', 'app'];
  const keys = [...order.filter(k => k in h), ...Object.keys(h).filter(k => !order.includes(k))];
  return '---\n' + keys.map(k => `${k}: ${h[k]}`).join('\n') + '\n---\n' + (n.body || '') + (n.body && !n.body.endsWith('\n') ? '\n' : '');
}

export function displayTitle(n) {
  if (n.title) return n.title;
  const l = (n.body || '').split('\n').find(x => x.trim());
  return l ? l.replace(/^(- \[[ x]\] |- |#+ )/, '').slice(0, 60) : '';
}

/** Lists the notes (newest first) and reads each one. */
export async function load() {
  const f = await folderId();
  const q = encodeURIComponent(`'${f}' in parents and trashed=false`);
  let files = [], page = '';
  do {
    const r = await (await g(`${API}?q=${q}&pageSize=1000&fields=nextPageToken,files(id,name,version,modifiedTime,appProperties)${page ? '&pageToken=' + page : ''}`)).json();
    files = files.concat(r.files || []); page = r.nextPageToken || '';
  } while (page);
  const out = [];
  notes.pngs = new Map(); notes.inks = new Map();
  for (const x of files) {
    const p = x.appProperties || {};
    if (p.kind === 'png' && p.noteId) notes.pngs.set(p.noteId, x.id);
    if (p.kind === 'ink' && p.noteId) notes.inks.set(p.noteId, x.id);
    if (p.kind !== 'note' || !p.noteId || SPECIAL(p.noteId)) continue;
    out.push({ fileId: x.id, version: x.version, modified: Date.parse(x.modifiedTime), noteId: p.noteId, name: x.name });
  }
  await Promise.all(out.map(async o => {
    const n = parse(await (await g(`${API}/${o.fileId}?alt=media`)).text());
    Object.assign(o, n, { id: o.noteId });
  }));
  out.sort((a, b) => (b.pinned - a.pinned) || b.modified - a.modified);
  notes.list = out; notes.loaded = true; notes.error = null;
  return out;
}

export async function png(noteId) {
  const id = notes.pngs.get(noteId); if (!id) return null;
  const b = await (await g(`${API}/${id}?alt=media`)).blob();
  return URL.createObjectURL(b);
}

export function multipart(meta, text) {
  const b = 'li' + Math.random().toString(36).slice(2);
  return { body: `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: text/markdown\r\n\r\n${text}\r\n--${b}--`, type: 'multipart/related; boundary=' + b };
}
const base = n => (displayTitle(n) || 'Note').replace(/[\\/:*?"<>|\n\r]/g, ' ').trim().slice(0, 60) || 'Note';

/** Saves a note. If the phone changed it since it was read here, both are kept (a copy with this version). */
export async function save(n) {
  n.edited = Date.now();
  const props = { noteId: n.id, kind: 'note', device: 'iPad', edited: iso(n.edited) };
  if (n.fileId) {
    const cur = await (await g(`${API}/${n.fileId}?fields=version`)).json();
    if (cur.version !== n.version) {
      const copy = { ...n, id: uid(), fileId: null, head: { ...n.head, 'conflict-with': n.id, 'conflict-this': 'iPad | ' + iso(n.edited) } };
      await save(copy);
      notes.list.unshift(copy);
      return 'copy';
    }
    const m = multipart({ name: base(n) + '.md', appProperties: props }, toFile(n));
    const r = await (await g(`${UP}/${n.fileId}?uploadType=multipart&fields=id,version`, { method: 'PATCH', headers: { 'Content-Type': m.type }, body: m.body })).json();
    n.version = r.version;
  } else {
    const m = multipart({ name: base(n) + '.md', parents: [await folderId()], mimeType: 'text/markdown', appProperties: props }, toFile(n));
    const r = await (await g(`${UP}?uploadType=multipart&fields=id,version`, { method: 'POST', headers: { 'Content-Type': m.type }, body: m.body })).json();
    n.fileId = r.id; n.version = r.version;
  }
  return 'ok';
}

export function newNote() {
  const n = { id: uid(), fileId: null, version: null, title: '', tags: [], pinned: false, type: 'text', body: '', head: { created: iso(Date.now()) }, modified: Date.now() };
  notes.list.unshift(n);
  return n;
}

// ---------- handwriting (the phone's ink: page 1000 units wide, strokes {c, s, p}) ----------
export async function ink(noteId) {
  const id = notes.inks.get(noteId); if (!id) return { v: 1, width: 1000, strokes: [] };
  try { const j = JSON.parse(await (await g(`${API}/${id}?alt=media`)).text()); return { v: 1, width: 1000, strokes: (j.strokes || []).filter(x => Array.isArray(x.p) && x.p.length >= 2) }; }
  catch (e) { if (e.message === 'reconnect') throw e; return { v: 1, width: 1000, strokes: [] }; }
}
function binPart(meta, blob, type) {
  const b = 'li' + Math.random().toString(36).slice(2);
  return { body: new Blob([`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: ${type}\r\n\r\n`, blob, `\r\n--${b}--`]), type: 'multipart/related; boundary=' + b };
}
async function upFile(id, name, type, blob, props) {
  const m = binPart(id ? { name, appProperties: props } : { name, parents: [await folderId()], mimeType: type, appProperties: props }, blob, type);
  const r = await (await g(id ? `${UP}/${id}?uploadType=multipart&fields=id` : `${UP}?uploadType=multipart&fields=id`, { method: id ? 'PATCH' : 'POST', headers: { 'Content-Type': m.type }, body: m.body })).json();
  return r.id;
}
/** Saves the ink and its picture next to the note, then the note itself, so every phone picks the change up. */
export async function saveInk(n, inkObj, pngBlob) {
  const props = { noteId: n.id, device: 'iPad', edited: iso(Date.now()) };
  const b = base(n);
  const json = JSON.stringify({ v: 1, width: 1000, strokes: inkObj.strokes.map(s => ({ c: s.c, s: s.s, p: s.p.map(v => Math.round(v * 10) / 10) })) });
  if (!n.fileId) await save(n);
  if (inkObj.strokes.length) {
    notes.inks.set(n.id, await upFile(notes.inks.get(n.id), b + '.ink.json', 'application/json', new Blob([json], { type: 'application/json' }), { ...props, kind: 'ink' }));
    notes.pngs.set(n.id, await upFile(notes.pngs.get(n.id), b + '.png', 'image/png', pngBlob, { ...props, kind: 'png' }));
  } else {
    for (const m of [notes.inks, notes.pngs]) { const id = m.get(n.id); if (id) { await g(`${API}/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ trashed: true }) }); m.delete(n.id); } }
  }
  return save(n);
}
/** R143: a deleted note goes to Drive's trash (the phone treats a missing file as deleted on another device). */
export async function trash(n) {
  if (!n.fileId) return;
  await g(`${API}/${n.fileId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ trashed: true }) });
}
