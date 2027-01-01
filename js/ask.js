// Ask Claude on the website: the same shared note the phones use ("ask-claude" in the Note-Inator folder),
// Claude's answers from "Ask Claude answers.md" plus one file per bot run, read marks shared in "note-inator-read".
import { g, folderId, parse as parseNote, toFile, multipart } from './notes.js';

const API = 'https://www.googleapis.com/drive/v3/files';
const UP = 'https://www.googleapis.com/upload/drive/v3/files';
export const ask = { loaded: false, error: null, notes: {}, answers: {}, read: new Set() };

const pad = n => String(n).padStart(2, '0');
const local = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const parseLocal = s => { const m = /(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d)/.exec(s || ''); return m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]).getTime() : 0; };
const clean = s => String(s || '').replace(/\n/g, ' ').trim();
const norm = s => s.trim().replace(/\s+/g, ' ').toLowerCase();
// Java's String.hashCode, written the way Integer.toHexString prints it, so keys match the phones'.
const jhash = s => { let h = 0; for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0; return (h >>> 0).toString(16); };
export function newId() { const a = 'abcdefghjkmnpqrstuvwxyz23456789'; let s = ''; for (let i = 0; i < 6; i++) s += a[Math.floor(Math.random() * a.length)]; return s; }

export function parseItems(md) {
  const out = []; let cur = null, inAns = false;
  for (const line of String(md || '').replace(/\r\n/g, '\n').split('\n')) {
    const m = /^- \[([ xX])\] (.*)$/.exec(line);
    if (m) {
      let rest = m[2].trim(); cur = { done: m[1] !== ' ', id: null, text: '', device: '', at: 0, note: null, part: null, quote: [], answer: null, answerAt: 0, archivedAt: 0 };
      const c = rest.lastIndexOf(' ^');
      if (c >= 0 && /^[A-Za-z0-9]+$/.test(rest.slice(c + 2))) { cur.id = rest.slice(c + 2); rest = rest.slice(0, c).trim(); }
      else if (/^\^[A-Za-z0-9]+$/.test(rest)) { cur.id = rest.slice(1); rest = ''; }
      else cur.id = newId();
      cur.text = rest; out.push(cur); inAns = false; continue;
    }
    if (!cur) continue;
    const t = line.trim();
    if (line.startsWith('    ') && inAns && cur.answer != null) cur.answer += '\n' + t;
    else if (t.startsWith('from:')) { const v = t.slice(5).trim(), d = v.lastIndexOf(' · '); if (d >= 0) { cur.device = v.slice(0, d).trim(); cur.at = parseLocal(v.slice(d + 3)); } else cur.device = v; inAns = false; }
    else if (t.startsWith('note:')) { const v = t.slice(5).trim(), p = v.lastIndexOf(' ('); if (p >= 0 && v.endsWith(')')) { cur.note = v.slice(0, p); cur.part = v.slice(p + 2, -1); } else cur.note = v; inAns = false; }
    else if (t.startsWith('archived:')) cur.archivedAt = parseLocal(t.slice(9));
    else if (t.startsWith('>')) { cur.quote.push(t.slice(1).startsWith(' ') ? t.slice(2) : t.slice(1)); inAns = false; }
    else if (t.startsWith('answer')) { const c = t.indexOf('):'); if (t.startsWith('answer (') && c > 0) { cur.answerAt = parseLocal(t.slice(8, c)); cur.answer = t.slice(c + 2).trim(); } else { const k = t.indexOf(':'); cur.answer = k >= 0 ? t.slice(k + 1).trim() : ''; } inAns = true; }
  }
  return out;
}
const HEADER = '# Ask Claude\n\nOne note on every device. Each line is an ask for Claude; answers go in "Ask Claude answers.md" under the line\'s ^id.\n';
const HEADER_ARCHIVE = '# Ask Claude archive\n\nTicked asks with their answers, newest first.\n';
export function serialize(items, archive) {
  let s = (archive ? HEADER_ARCHIVE : HEADER) + '\n';
  for (const it of items) {
    s += (it.done ? '- [x] ' : '- [ ] ') + clean(it.text) + ' ^' + it.id + '\n';
    s += '  from: ' + clean(it.device) + (it.at > 0 ? ' · ' + local(it.at) : '') + '\n';
    if (it.note != null) s += '  note: ' + clean(it.note) + (it.part != null ? ' (' + it.part + ')' : '') + '\n';
    for (const q of it.quote) s += '  > ' + q + '\n';
    if (archive && it.archivedAt > 0) s += '  archived: ' + local(it.archivedAt) + '\n';
    if (archive && it.answer != null) { const l = it.answer.split('\n'); s += '  answer' + (it.answerAt > 0 ? ' (' + local(it.answerAt) + ')' : '') + ': ' + l[0] + '\n'; for (const x of l.slice(1)) s += '    ' + x + '\n'; }
  }
  return s;
}
export function parseAnswers(md) {
  const out = {}; let id = null, cur = null, text = [];
  const end = () => { if (cur) { cur.text = text.join('\n').trim(); out[id] = cur; } };
  for (const line of String(md || '').replace(/\r\n/g, '\n').split('\n')) {
    if (line.startsWith('## ')) {
      end();
      let h = line.slice(3).trim(); if (h.startsWith('^')) h = h.slice(1);
      const sp = h.indexOf(' '); id = sp < 0 ? h : h.slice(0, sp);
      cur = { at: 0 }; const dot = h.indexOf('·'); if (dot >= 0) cur.at = parseLocal(h.slice(dot + 1)); text = [];
    } else if (cur) text.push(line);
  }
  end(); delete out.note;
  for (const [k, a] of Object.entries(out)) {
    if (a.text.startsWith('> asked:')) { const nl = a.text.indexOf('\n'); a.asked = (nl < 0 ? a.text.slice(8) : a.text.slice(8, nl)).trim(); a.text = nl < 0 ? '' : a.text.slice(nl + 1).trim(); }
    a.key = 'ask:' + k + (a.asked == null ? '' : ':' + jhash(norm(a.asked)));
  }
  return out;
}
export const stale = (a, now) => a && a.asked != null && now != null && norm(a.asked) !== norm(now);
const parseRead = b => new Set(String(b || '').split('\n').map(x => x.trim()).filter(x => x.startsWith('- ')).map(x => x.slice(2).trim()).filter(Boolean));
const readBody = keys => 'Answers from Claude that were opened on any phone.\n\n' + [...keys].map(k => '- ' + k + '\n').join('');

async function files() {
  const f = await folderId();
  const q = encodeURIComponent(`'${f}' in parents and trashed=false`);
  let all = [], page = '';
  do {
    const r = await (await g(`${API}?q=${q}&pageSize=1000&fields=nextPageToken,files(id,name,version,appProperties)${page ? '&pageToken=' + page : ''}`)).json();
    all = all.concat(r.files || []); page = r.nextPageToken || '';
  } while (page);
  return all;
}
const SPEC = { ask: 'ask-claude', archive: 'ask-claude-archive', read: 'note-inator-read' };
export async function load() {
  try {
    const all = await files();
    const runs = all.filter(x => x.name && x.name.startsWith('Ask Claude answers ') && x.name.endsWith('.md')).sort((a, b) => a.name < b.name ? -1 : 1);
    const old = all.find(x => x.name === 'Ask Claude answers.md');
    let text = '';
    for (const f of [old, ...runs].filter(Boolean)) text += await (await g(`${API}/${f.id}?alt=media`)).text() + '\n';
    ask.answers = parseAnswers(text);
    for (const [k, id] of Object.entries(SPEC)) {
      const f = all.find(x => (x.appProperties || {}).kind === 'note' && (x.appProperties || {}).noteId === id);
      ask.notes[k] = f ? Object.assign(parseNote(await (await g(`${API}/${f.id}?alt=media`)).text()), { id, fileId: f.id, version: f.version }) : null;
    }
    ask.read = parseRead(ask.notes.read && ask.notes.read.body);
    ask.loaded = true; ask.error = null;
  } catch (e) { ask.error = e.message; }
}
export const items = () => parseItems(ask.notes.ask && ask.notes.ask.body);
export const archived = () => parseItems(ask.notes.archive && ask.notes.archive.body);
export function unread() { return items().filter(it => { const a = ask.answers[it.id]; return a && !ask.read.has(a.key); }).length; }

// Every change re-reads the note first, so an ask added on a phone a moment ago is kept.
async function fresh(k) {
  const n = ask.notes[k]; if (!n || !n.fileId) return n;
  const r = await (await g(`${API}/${n.fileId}?fields=version`)).json();
  if (r.version !== n.version) Object.assign(n, parseNote(await (await g(`${API}/${n.fileId}?alt=media`)).text()), { version: r.version });
  return n;
}
async function put(k, body, title) {
  let n = ask.notes[k];
  const iso = t => new Date(t).toISOString().replace(/\.\d{3}Z$/, 'Z');
  if (!n) n = ask.notes[k] = { id: SPEC[k], fileId: null, title, tags: [], pinned: k === 'ask', type: 'text', head: { created: iso(Date.now()) } };
  n.body = body; n.edited = Date.now();
  const props = { noteId: n.id, kind: 'note', device: 'iPad', edited: iso(n.edited) };
  if (n.fileId) {
    const m = multipart({ name: title + '.md', appProperties: props }, toFile(n));
    n.version = (await (await g(`${UP}/${n.fileId}?uploadType=multipart&fields=id,version`, { method: 'PATCH', headers: { 'Content-Type': m.type }, body: m.body })).json()).version;
  } else {
    const m = multipart({ name: title + '.md', parents: [await folderId()], mimeType: 'text/markdown', appProperties: props }, toFile(n));
    const r = await (await g(`${UP}?uploadType=multipart&fields=id,version`, { method: 'POST', headers: { 'Content-Type': m.type }, body: m.body })).json();
    n.fileId = r.id; n.version = r.version;
  }
}
export async function add(text, note = null, part = null, quote = null) {
  await fresh('ask');
  const l = items();
  l.push({ id: newId(), done: false, text: clean(text), device: 'Website', at: Date.now(), note, part, quote: quote ? String(quote).split('\n').map(x => x.trim()).filter(Boolean) : [], answer: null, answerAt: 0, archivedAt: 0 });
  await put('ask', serialize(l, false), 'Ask Claude');
}
export async function edit(id, text) {
  await fresh('ask');
  const l = items(); const it = l.find(x => x.id === id); if (!it) return;
  it.text = clean(text);
  await put('ask', serialize(l, false), 'Ask Claude');
}
/** Ticked asks move, with their answer, to the top of the archive. */
export async function tick(ids) {
  await fresh('ask'); await fresh('archive');
  const l = items(), done = archived(), now = Date.now();
  for (const it of l.filter(x => ids.includes(x.id))) {
    it.done = true; it.archivedAt = now;
    const a = ask.answers[it.id]; if (it.answer == null && a) { it.answer = a.text; it.answerAt = a.at; }
    done.unshift(it);
  }
  await put('archive', serialize(done, true), 'Ask Claude archive');
  await put('ask', serialize(l.filter(x => !ids.includes(x.id)), false), 'Ask Claude');
}
export async function restore(ids) {
  await fresh('ask'); await fresh('archive');
  const l = items(), done = archived();
  for (const it of done.filter(x => ids.includes(x.id))) { it.done = false; it.archivedAt = 0; l.push(it); }
  await put('ask', serialize(l, false), 'Ask Claude');
  await put('archive', serialize(done.filter(x => !ids.includes(x.id)), true), 'Ask Claude archive');
}
export async function remove(ids, fromArchive) {
  const k = fromArchive ? 'archive' : 'ask';
  await fresh(k);
  const l = (fromArchive ? archived() : items()).filter(x => !ids.includes(x.id));
  await put(k, serialize(l, fromArchive), fromArchive ? 'Ask Claude archive' : 'Ask Claude');
}
export async function markRead(keys) {
  await fresh('read');
  const have = parseRead(ask.notes.read && ask.notes.read.body);
  let changed = false; for (const k of keys) if (k && !have.has(k)) { have.add(k); changed = true; }
  ask.read = have;
  if (changed) await put('read', readBody(have), 'Note-Inator read answers');
}
