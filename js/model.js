// Life-Inator data in the browser: the same pages and tasks as the Android app (same JSON fields).
export const STATE_PCT = [0, 25, 50, 75, 100];
export const STATES = ['Not started', 'Started', 'Working on it', 'Almost done', 'Done'];
export const WHEN = ['Now', 'Week', 'Month', 'Semester', 'Year', 'Pool', 'Whenever', 'Stand-by'];
export const CATS = ['Soul', 'Brain', 'Body', 'Mental', 'Activism', 'Home', 'Work', 'Bureaucracy', 'Family', 'Life management'];
export const CAT_ICON = { Soul: 'flower-2', Brain: 'brain', Body: 'person-standing', Mental: 'heart', Activism: 'megaphone', Home: 'house', Work: 'paintbrush', Bureaucracy: 'file-text', Family: 'users', 'Life management': 'list-checks' };
export const WHERE = ['Lounge', 'Active', 'Outside'];
export const IMPORTANCE = ['Urgent', 'Someday', 'Whenever'];

export const db = { pages: new Map(), tasks: new Map(), cards: null, cardsAt: 0 };

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'w-' + Date.now() + '-' + Math.random().toString(36).slice(2));

export function isDatabase(n) { return n.is === 'database' || (n.name || '').startsWith('DB '); }
export function isProject(n) {
  const is = n.is;
  if (!is || is === 'page' || is === 'day' || is === 'journal' || is === 'database') return false;
  if (isDatabase(n)) return false;
  if (['Brain dump', 'Inbox', 'Journal'].includes(n.name)) return false;
  return !(is === 'top' && n.name === 'Home');
}
export function plain(n) { return ['Brain dump', 'Inbox', 'Task inbox', 'Journal'].includes((n.name || '').trim()); }

let orderIndex = new Map();
export function reindex() { orderIndex = new Map([...db.pages.keys()].map((k, i) => [k, i])); }

function sortIn(list, parent) {
  return list.sort((a, b) => {
    if (!!a.star !== !!b.star) return a.star ? -1 : 1;
    const oa = a.order && parent in a.order ? a.order[parent] : 100000 + (orderIndex.get(a.id) || 0);
    const ob = b.order && parent in b.order ? b.order[parent] : 100000 + (orderIndex.get(b.id) || 0);
    return oa - ob;
  });
}
export function tops() { return sortIn([...db.pages.values()].filter(n => !(n.parents || []).length && !isDatabase(n) && n.is !== 'day'), ''); }
export function children(id) { return sortIn([...db.pages.values()].filter(n => (n.parents || []).includes(id) && !isDatabase(n)), id); }
export function below(id) {
  const out = [], seen = new Set([id]), q = [id];
  while (q.length) { const x = q.shift(); for (const n of db.pages.values()) if ((n.parents || []).includes(x) && !seen.has(n.id)) { seen.add(n.id); out.push(n); q.push(n.id); } }
  return out;
}
export function path(n) {
  const out = [], seen = new Set();
  let p = n && n.parents && n.parents[0] ? db.pages.get(n.parents[0]) : null;
  while (p && !seen.has(p.id)) { seen.add(p.id); out.unshift(p); p = p.parents && p.parents[0] ? db.pages.get(p.parents[0]) : null; }
  return out;
}

export function key(t) { return t.order ? t.order : (t.created || 0); }
export function sortTasks(l) {
  return l.sort((a, b) => {
    if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
    // R153: a task ticked done stays where it is. 2.8.1 / R187: newest first.
    if (key(a) !== key(b)) return key(b) - key(a);
    return (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' });
  });
}
/** Puts t right before or after target, at target's level (the phone's placeNear). */
export function placeNear(t, target, after) {
  if (t === target) return false;
  for (let x = target.parent; x; x = (db.tasks.get(x) || {}).parent) if (x === t.id) return false;
  const p = target.parent || null;
  const sib = sortTasks([...db.tasks.values()].filter(x => x !== t && (x.parent || null) === p));
  const i = sib.indexOf(target), a0 = key(target);
  const b0 = after ? (i + 1 < sib.length ? key(sib[i + 1]) : a0 - 60000) : (i > 0 ? key(sib[i - 1]) : a0 + 60000);
  t.parent = p; t.order = (a0 + b0) / 2;
  t.pinned = !!target.pinned && (after ? i + 1 < sib.length && !!sib[i + 1].pinned : true);
  touchTask(t);
  return true;
}
export function kids(id) { return sortTasks([...db.tasks.values()].filter(t => t.parent === id && !t.archived)); }
export function progress(t) {
  const k = [...db.tasks.values()].filter(x => x.parent === t.id);
  if (!k.length) return t.pct || 0;
  return Math.round(k.reduce((s, x) => s + progress(x), 0) / k.length);
}
export function progressOf(list) { return list.length ? Math.round(list.reduce((s, t) => s + progress(t), 0) / list.length) : -1; }

function rules(n) {
  const out = [];
  for (const r of n.taskRules || []) { try { out.push(new RegExp(r, 'i')); } catch (e) {} }
  return out;
}
/** Every place's Tasks: its own and every task in the places below it, plus tasks its filters match. */
export function tasksIn(n, deep = true) {
  const ids = new Set([n.id]);
  if (deep) for (const x of below(n.id)) ids.add(x.id);
  const rs = rules(n);
  return sortTasks([...db.tasks.values()].filter(t => !t.parent && !t.archived && ((t.places || []).some(p => ids.has(p)) || rs.some(r => r.test(t.name || '')))));
}

export function category(n) {
  const seen = new Set();
  while (n && !seen.has(n.id)) {
    seen.add(n.id);
    if (n.cat) return n.cat === 'No category' ? null : n.cat;
    n = n.parents && n.parents[0] ? db.pages.get(n.parents[0]) : null;
  }
  return null;
}

/** Highlight values: {big, label, icon, pct}. */
export function hlValue(n, h) {
  const tasks = tasksIn(n);
  const w = h.what || 'open';
  if (w === 'progress') {
    const p = progressOfPage(n);
    return { big: p < 0 ? '' : p + '%', label: progressLabel(n), icon: p < 0 ? 'infinity' : null, pct: p < 0 ? null : p };
  }
  if (w === 'countdown') return countdown(h);
  if (w === 'project') {
    const pn = h.arg && db.pages.get(h.arg);
    if (!pn) return { big: '', label: 'project' };
    const p = progressOfPage(pn);
    return { big: p < 0 ? '' : p + '%', label: pn.name, icon: p < 0 ? 'infinity' : null, pct: p < 0 ? null : p };
  }
  if (w === 'open') {
    const all = tasks.length, k = tasks.filter(t => t.pct < 100).length;
    return { big: String(k), label: 'open tasks', pct: all ? Math.round(100 * (all - k) / all) : null };
  }
  if (w === 'projects' || w === 'pages') {
    const l = children(n.id).filter(c => isProject(c) === (w === 'projects') && c.is !== 'day');
    const ps = w === 'projects' ? l.map(c => progressOfPage(c)).filter(p => p >= 0) : [];
    return { big: String(l.length), label: w, pct: ps.length ? Math.round(ps.reduce((a, b) => a + b, 0) / ps.length) : null };
  }
  if (w === 'resources') return { big: String((n.resources || []).length), label: 'resources' };
  if (w === 'mostTasks') {
    let best = null, bn = 0;
    for (const ch of children(n.id)) { const k = tasksIn(ch).filter(t => t.pct < 100).length; if (k > bn) { bn = k; best = ch; } }
    return { big: best ? best.name : '', label: 'most tasks' };
  }
  if (w === 'countList') {
    const tag = h.arg || 'buy';
    const l = tasks.filter(t => (t.tags || []).includes(tag)), k = l.filter(t => t.pct < 100).length;
    return { big: String(k), label: tag + ' list', pct: l.length ? Math.round(100 * (l.length - k) / l.length) : null };
  }
  if (w === 'now') {
    const l = tasks.filter(t => t.when === 'Now'), k = l.filter(t => t.pct < 100).length;
    return { big: String(k), label: 'for now', pct: l.length ? Math.round(100 * (l.length - k) / l.length) : null };
  }
  if (w === 'text') return { big: h.arg || '', label: h.arg2 || '' };
  return { big: '', label: w };
}
export function highlightsOf(n) {
  let hs = (n.highlights || []).slice(0, 4);
  if (!hs.length) hs = isProject(n) || children(n.id).some(isProject)
    ? [{ what: 'progress', ring: true }, { what: 'open' }, { what: 'projects' }, { what: 'resources' }]
    : [{ what: 'progress', ring: true }, { what: 'open' }, { what: 'mostTasks' }, { what: 'now' }];
  return hs;
}

// ---------- changes (each one marks the item changed for the cloud) ----------
export const dirty = new Set();
const listeners = [];
export function onChange(f) { listeners.push(f); }
export function changed(kind, id) { dirty.add(kind + ':' + id); for (const f of listeners) f(); }

export function touchPage(n) { n.updated = Date.now(); changed('p', n.id); }
export function touchCards() { db.cardsAt = Date.now(); changed('c', 'today'); }
export function touchShares() { db.sharesAt = Date.now(); changed('s', 'share'); }
export function touchTask(t) { t.updated = Date.now(); changed('t', t.id); }
export function setPct(t, p) {
  t.pct = Math.max(0, Math.min(100, p)); t.doneOn = t.pct >= 100 ? new Date().toLocaleDateString('sv') : null;
  if (t.pct >= 100 && repeats(t)) { repeatDone(t); return; }
  touchTask(t);
}

// ---------- R222 repeating tasks (the phone's LifeStore): the task waits in Repeating until repLead days before it's due ----------
const today = () => new Date().toLocaleDateString('sv');
const ymdOf = d => d.toLocaleDateString('sv');
const dayOf = s => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
export const repeats = t => !!(t && t.repFreq);
export function waiting(t) {
  if (!t || !repeats(t) || !t.due || t.due.length < 10) return false;
  const show = dayOf(t.due); show.setDate(show.getDate() - (t.repLead == null ? 3 : t.repLead));
  return today() < ymdOf(show);
}
/** The next due day after from, by the task's rule (every N days, weeks on some weekdays, months, years). */
export function nextDue(t, from) {
  const c = dayOf(from), n = Math.max(1, t.repEvery || 1);
  if (t.repFreq === 'day') c.setDate(c.getDate() + n);
  else if (t.repFreq === 'week') {
    const days = new Set(String(t.repDays || '').split(',').map(x => parseInt(x, 10)).filter(x => x >= 1 && x <= 7));
    if (!days.size) c.setDate(c.getDate() + 7 * n);
    else {
      const ws = new Date(c); ws.setDate(ws.getDate() - c.getDay());
      for (let i = 1; i < 7 * (n + 1); i++) {
        const d = new Date(c); d.setDate(d.getDate() + i);
        const weeks = Math.floor(Math.round((d - ws) / 864e5) / 7);
        if (weeks !== 0 && weeks % n !== 0) continue;
        if (days.has(d.getDay() + 1)) return ymdOf(d);
      }
      c.setDate(c.getDate() + 7 * n);
    }
  } else if (t.repFreq === 'month') c.setMonth(c.getMonth() + n);
  else c.setFullYear(c.getFullYear() + n);
  return ymdOf(c);
}
function resetTree(t) { t.pct = 0; t.doneOn = null; touchTask(t); for (const k of [...db.tasks.values()].filter(x => x.parent === t.id)) resetTree(k); }
/** Done: the day is kept, the next due day is set, it and its subtasks start again. */
export function repeatDone(t) {
  const td = today();
  t.repDone = [td, ...(t.repDone || [])].slice(0, 60);
  const base = t.repFrom === 'done' || !t.due ? td : t.due.slice(0, 10);
  let nx = nextDue(t, base);
  while (nx <= td && t.repFrom !== 'done') nx = nextDue(t, nx);
  t.due = nx; t.pct = 0; t.doneOn = null;
  for (const k of [...db.tasks.values()].filter(x => x.parent === t.id)) resetTree(k);
  touchTask(t);
}
/** Skip one: the next due day, nothing marked done. */
export function skip(t) { if (!repeats(t)) return; t.due = nextDue(t, t.due ? t.due.slice(0, 10) : today()); touchTask(t); }
/** R206: a full copy with everything in it; "Copy " in front; right above the original. */
export function duplicateTask(t, parent = t.parent, top = true) {
  const c = JSON.parse(JSON.stringify(t));
  c.id = uid(); c.parent = parent || null; if (top) c.name = 'Copy ' + c.name;
  c.created = c.updated = Date.now(); if (top) c.order = (t.order || t.created || 0) + 1;
  db.tasks.set(c.id, c); changed('t', c.id);
  for (const k of [...db.tasks.values()].filter(x => x.parent === t.id)) duplicateTask(k, c.id, false);
  return c;
}
/** R207: a full copy of a page or project with everything inside it (pages, tasks), "Copy " in front. */
export function duplicatePage(n, parents = n.parents, top = true) {
  const c = JSON.parse(JSON.stringify(n));
  c.id = 'a-' + uid(); c.parents = [...(parents || [])]; if (top) c.name = 'Copy ' + c.name;
  c.created = c.updated = Date.now();
  db.pages.set(c.id, c); changed('p', c.id);
  for (const t of [...db.tasks.values()].filter(x => !x.parent && (x.places || []).includes(n.id))) { const k = duplicateTask(t, null, false); k.places = k.places.map(p => p === n.id ? c.id : p); touchTask(k); }
  for (const k of [...db.pages.values()].filter(x => (x.parents || [])[0] === n.id)) duplicatePage(k, [c.id], false);
  reindex();
  return c;
}
export function addTask(name, parent, place) {
  const t = { id: uid(), name: name.trim(), parent: parent || null, pct: 0, tags: [], sections: [], places: place ? [place] : [], created: Date.now(), updated: Date.now(), archived: false, pinned: false, order: 0 };
  db.tasks.set(t.id, t);
  if (!db.me.owner) { const a = db.acc.get(place ? 'p:' + place : 't:' + parent); if (a) db.acc.set('t:' + t.id, a); }
  changed('t', t.id); return t;
}
export function deleteTask(t) { for (const k of [...db.tasks.values()].filter(x => x.parent === t.id)) deleteTask(k); db.tasks.delete(t.id); changed('t', t.id); }
export function addPage(name, is, parent) {
  const n = { id: 'a-' + uid(), name: name.trim(), is, parents: parent ? [parent] : [], blocks: [], notes: [], resources: [], highlights: [], order: {}, tags: [], updated: Date.now(), created: Date.now() };
  if (is === 'project') n.small = true;
  db.pages.set(n.id, n); reindex();
  if (!db.me.owner && parent) { const a = db.acc.get('p:' + parent); if (a) db.acc.set('p:' + n.id, a); }
  changed('p', n.id); return n;
}

/** The page's own text (first text block of a part). */
export function textOf(list) { const b = (list || []).find(x => x.kind === 'text'); return b ? b.text || '' : ''; }
export function setText(n, part, s) {
  n[part] = n[part] || [];
  let b = n[part].find(x => x.kind === 'text');
  if (!b) { b = { id: uid(), kind: 'text', text: '', checked: false, open: false, chips: [], children: [] }; n[part].unshift(b); }
  b.text = s; touchPage(n);
}

// ---------- 2.6: sharing, chat, recents, progress method, countdown ----------
db.shares = {};      // nodeId -> [{e, m:'r'|'w'}] (owner's c_share document)
db.sharesAt = 0;
db.chat = new Map(); // id -> {id, page, from, name, text, at}
db.recent = [];      // [{id, at}] places opened lately, newest first (c_recent)
db.recentAt = 0;
db.acc = new Map();  // 'p:id' / 't:id' / 'm:id' -> {r, w, sr} as the cloud document has it (guests keep these)
db.me = { email: '', name: '', owner: true };
db.settings = { app: {}, cal: {} }; // R155: the phone's synced settings (c_settings), each value as {t, v}
db.settingsAt = 0;

/** A synced setting (Cacu, mail rules, calendar profiles): its value, or def. */
export function setting(k, def, part = 'app') { const x = (db.settings[part] || {})[k]; return x == null ? def : x.v; }
export function setSetting(k, v, part = 'app') {
  db.settings[part] = db.settings[part] || {};
  if (v == null) delete db.settings[part][k];
  // The phone reads each key as the type it was saved with, so an existing key keeps its type.
  else if (db.settings[part][k]) db.settings[part][k] = { t: db.settings[part][k].t, v: db.settings[part][k].t === 'set' ? [...v] : v };
  else db.settings[part][k] = { t: typeof v === 'boolean' ? 'b' : typeof v === 'number' ? (Number.isInteger(v) ? (Math.abs(v) > 2147483647 ? 'l' : 'i') : 'f') : Array.isArray(v) ? 'set' : 's', v };
  db.settingsAt = Date.now(); changed('g', 'settings');
}

/** Who each place and task is shared with: same rules as the phone (Shares.compute). */
export function access() {
  const nodes = new Map(), tasks = new Map();
  if (!Object.keys(db.shares).length) return { nodes, tasks };
  for (const n of db.pages.values()) {
    const r = new Set(), w = new Set(); let sr = null;
    const q = [n.id], seen = new Set();
    while (q.length) {
      const id = q.shift(); if (seen.has(id)) continue; seen.add(id);
      const ps = db.shares[id] || [];
      if (ps.length && !sr) sr = 'p_' + safeId(id);
      for (const p of ps) { r.add(p.e); if (p.m === 'w') w.add(p.e); }
      const x = db.pages.get(id); if (x) q.push(...(x.parents || []));
    }
    if (r.size) nodes.set(n.id, { r: [...r].sort(), w: [...w].sort(), sr });
  }
  for (const t of db.tasks.values()) {
    const r = new Set(), w = new Set(); let sr = null, x = t, guard = 0;
    while (x && guard++ < 30) {
      for (const p of x.places || []) { const a = nodes.get(p); if (!a) continue; a.r.forEach(v => r.add(v)); a.w.forEach(v => w.add(v)); if (!sr) sr = a.sr; }
      x = x.parent ? db.tasks.get(x.parent) : null;
    }
    if (r.size) tasks.set(t.id, { r: [...r].sort(), w: [...w].sort(), sr });
  }
  return { nodes, tasks };
}
export const safeId = id => String(id).replace(/\//g, '_');

/** Access of a page for the screen: the owner's own map, or (guest) what the cloud document says. */
export function accessOf(n) {
  if (!n) return null;
  if (db.me.owner) return access().nodes.get(n.id) || null;
  return db.acc.get('p:' + n.id) || null;
}
export function canWrite(n) {
  if (db.me.owner) return true;
  const a = accessOf(n);
  return !!(a && a.w.includes(db.me.email));
}
/** Guests: the shared places at the top (their own sr), i.e. what they can open. */
export function sharedRoots() {
  return [...db.pages.values()].filter(n => { const a = db.acc.get('p:' + n.id); return a && a.sr === 'p_' + safeId(n.id); });
}

export function setShares(nodeId, people) {
  if (people.length) db.shares[nodeId] = people; else delete db.shares[nodeId];
  db.sharesAt = Date.now();
  changed('s', 'share');
  // Every document under the place gets new r/w lists.
  const ids = new Set([nodeId, ...below(nodeId).map(x => x.id)]);
  for (const id of ids) dirty.add('p:' + id);
  for (const t of db.tasks.values()) if ((t.places || []).some(p => ids.has(p))) dirty.add('t:' + t.id);
  for (const m of db.chat.values()) if (ids.has(m.page)) dirty.add('m:' + m.id);
}

export function chatOf(pageId) { return [...db.chat.values()].filter(m => m.page === pageId).sort((a, b) => a.at - b.at); }
export function sendChat(n, text) {
  const m = { id: uid(), page: n.id, from: db.me.email, name: db.me.name || db.me.email, text: text.trim(), at: Date.now() };
  db.chat.set(m.id, m);
  if (!db.me.owner) { const a = accessOf(n); if (a) db.acc.set('m:' + m.id, a); }
  changed('m', m.id);
  return m;
}

export function opened(id) {
  db.recent = [{ id, at: Date.now() }, ...db.recent.filter(x => x.id !== id)].slice(0, 30);
  db.recentAt = Date.now();
  if (db.me.owner) changed('o', 'recent');
}
export function mergeRecent(list) {
  const m = new Map(db.recent.map(x => [x.id, x.at]));
  for (const x of list) if (!m.has(x.id) || m.get(x.id) < x.at) m.set(x.id, x.at);
  db.recent = [...m.entries()].map(([id, at]) => ({ id, at })).sort((a, b) => b.at - a.at).slice(0, 30);
}
export function recents() {
  const ok = n => n && n.is !== 'day' && !isDatabase(n) && !(!(n.parents || []).length && n.name === 'Home');
  const openedL = db.recent.map(x => db.pages.get(x.id)).filter(ok).slice(0, 5);
  const all = [...db.pages.values()].filter(ok);
  const edited = [...all].sort((a, b) => (b.updated || 0) - (a.updated || 0)).slice(0, 5);
  const created = all.filter(n => n.created).sort((a, b) => b.created - a.created).slice(0, 5);
  return { opened: openedL, edited, created };
}

/** A project's own progress, the way picked for it (phone: Progress.java). -1 = nothing to count. */
export function progressOfPage(n, seen = new Set()) {
  if (!n || seen.has(n.id)) return -1;
  seen.add(n.id);
  const m = n.progMode || 'tasks';
  if (m === 'manual') return Math.max(0, Math.min(100, n.progPct || 0));
  if (m === 'project') return progressOfPage(db.pages.get(n.progArg), seen);
  if (m === 'projects') {
    const l = children(n.id).filter(isProject).map(c => progressOfPage(c, new Set(seen))).filter(p => p >= 0);
    return l.length ? Math.round(l.reduce((s, p) => s + p, 0) / l.length) : -1;
  }
  if (m === 'stages') {
    // R25: every project inside (each by its own progress) together with this project's own tasks as one more.
    const l = children(n.id).filter(isProject).map(c => progressOfPage(c, new Set(seen))).filter(p => p >= 0);
    const own = tasksIn(n, false).filter(t => !t.archived);
    if (own.length) l.push(progressOf(own));
    return l.length ? Math.round(l.reduce((s, p) => s + p, 0) / l.length) : -1;
  }
  if (m === 'date') {
    const [s, e] = String(n.progArg || '').split('|').map(Number);
    if (!e) return -1;
    const now = Date.now();
    if (now >= e) return 100;
    return e <= s ? 0 : Math.max(0, Math.min(100, Math.floor(100 * (now - s) / (e - s))));
  }
  const l = tasksIn(n);
  if (!l.length || !l.some(t => t.pct < 100)) return -1;
  return progressOf(l);
}
export function progressLabel(n) {
  const m = n.progMode || 'tasks';
  if (m === 'projects') return 'projects inside';
  if (m === 'stages') return 'project stages';
  if (m === 'project') { const p = db.pages.get(n.progArg); return p ? p.name : ''; }
  if (m === 'date') { const e = Number(String(n.progArg || '').split('|')[1]); return e ? 'to ' + new Date(e).toLocaleDateString('en-GB', { day: 'numeric', month: 'numeric' }) : ''; }
  if (m === 'manual') return 'by hand';
  return 'tasks';
}

/** 532B countdown: {big, label, icon, warn}. */
export function countdown(h) {
  if (!h.arg) return { big: '', label: h.arg2 || 'countdown', icon: 'hourglass' };
  const target = new Date(h.arg.length > 10 ? h.arg.replace(' ', 'T') : h.arg + 'T00:00').getTime();
  const now = Date.now(), past = now > target, d = Math.abs(target - now), days = Math.floor(d / 864e5);
  const mode = h.mode || 'days';
  let big;
  if (mode === 'weeks') { const wk = Math.floor(days / 7), rest = days % 7; big = wk > 0 ? wk + 'w' + (rest ? ' ' + rest + 'd' : '') : rest + 'd'; }
  else if (mode === 'time') { const hh = Math.floor(d / 36e5), mm = Math.floor(d / 6e4) % 60; big = hh >= 48 ? days + 'd ' + (hh % 24) + 'h' : hh + 'h ' + mm + 'm'; }
  else big = String(past ? days : Math.ceil(d / 864e5));
  const words = !h.arg2 ? (past ? 'since' : 'to go') : (past ? 'since ' : 'to ') + h.arg2;
  return { big: (past ? '+' : '') + big, label: words, icon: 'hourglass', warn: past };
}

/** 529: shared text: Brain dump top; Journal -> today's entry; anywhere else top of Notes. */
export function addShared(n, text) {
  const part = 'notes';
  const was = textOf(n[part]);
  setText(n, part, text.trim() + (was.trim() ? '\n\n' + was.replace(/^\s+/, '') : ''));
}
