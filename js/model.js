// Life-Inator data in the browser: the same pages and tasks as the Android app (same JSON fields).
export const STATE_PCT = [0, 25, 50, 75, 100];
export const STATES = ['Not started', 'Started', 'Working on it', 'Almost done', 'Done'];
export const WHEN = ['Now', 'Week', 'Month', 'Stand-by'];

export const db = { pages: new Map(), tasks: new Map(), cards: null };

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
    const ad = a.pct >= 100, bd = b.pct >= 100;
    if (ad !== bd) return ad ? 1 : -1;
    if (key(a) !== key(b)) return key(a) - key(b);
    return (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' });
  });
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
    const all = [...tasks];
    for (const ch of children(n.id)) if (isProject(ch)) for (const t of tasksIn(ch)) if (!all.includes(t)) all.push(t);
    const p = progressOf(all);
    return { big: p < 0 ? '' : p + '%', label: 'progress', icon: p < 0 ? 'infinity' : null, pct: p < 0 ? null : p };
  }
  if (w === 'project') {
    const pn = h.arg && db.pages.get(h.arg);
    if (!pn) return { big: '', label: 'project' };
    const p = progressOf(tasksIn(pn));
    return { big: p < 0 ? '' : p + '%', label: pn.name, icon: p < 0 ? 'infinity' : null, pct: p < 0 ? null : p };
  }
  if (w === 'open') {
    const all = tasks.length, k = tasks.filter(t => t.pct < 100).length;
    return { big: String(k), label: 'open tasks', pct: all ? Math.round(100 * (all - k) / all) : null };
  }
  if (w === 'projects' || w === 'pages') {
    const k = children(n.id).filter(c => isProject(c) === (w === 'projects') && c.is !== 'day').length;
    return { big: String(k), label: w };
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
export function touchTask(t) { t.updated = Date.now(); changed('t', t.id); }
export function setPct(t, p) { t.pct = Math.max(0, Math.min(100, p)); t.doneOn = t.pct >= 100 ? new Date().toLocaleDateString('sv') : null; touchTask(t); }
export function addTask(name, parent, place) {
  const t = { id: uid(), name: name.trim(), parent: parent || null, pct: 0, tags: [], sections: [], places: place ? [place] : [], created: Date.now(), updated: Date.now(), archived: false, pinned: false, order: 0 };
  db.tasks.set(t.id, t); changed('t', t.id); return t;
}
export function deleteTask(t) { for (const k of [...db.tasks.values()].filter(x => x.parent === t.id)) deleteTask(k); db.tasks.delete(t.id); changed('t', t.id); }
export function addPage(name, is, parent) {
  const n = { id: 'a-' + uid(), name: name.trim(), is, parents: parent ? [parent] : [], blocks: [], notes: [], resources: [], highlights: [], order: {}, tags: [], updated: Date.now() };
  db.pages.set(n.id, n); reindex(); changed('p', n.id); return n;
}

/** The page's own text (first text block of a part). */
export function textOf(list) { const b = (list || []).find(x => x.kind === 'text'); return b ? b.text || '' : ''; }
export function setText(n, part, s) {
  n[part] = n[part] || [];
  let b = n[part].find(x => x.kind === 'text');
  if (!b) { b = { id: uid(), kind: 'text', text: '', checked: false, open: false, chips: [], children: [] }; n[part].unshift(b); }
  b.text = s; touchPage(n);
}
