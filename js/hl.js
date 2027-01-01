// Highlights she builds herself (the phone's Hl.java, 2.9 / 710, 705): the cards on every page and Today's cards.
// A card: number top-left, words under, icon top-right; a ring shows only its icon; a bar (a slider with a dot) under the words.
import * as M from './model.js';
import * as F from './feeds.js';
import * as K from './calendar.js';
import { esc, ic } from './ui.js';

export const KINDS = ['count', 'progress', 'countdown', 'date', 'text', 'weather'];
export const KIND_NAMES = ['Count', 'Progress', 'Countdown', 'Date', 'My own text', 'Weather'];
export const KIND_ICONS = ['hash', 'circle-gauge', 'hourglass', 'calendar-days', 'pen-line', 'cloud-sun'];
export const KIND_SUBS = ['how many of anything', 'ring or bar', 'to a date or time', 'next due, next event, last done', '', ''];
export const OF = ['tasks', 'pages', 'projects', 'resources', 'rows', 'notes', 'journal', 'days'];
export const OF_NAMES = ['Tasks', 'Pages', 'Projects', 'Resources', 'Database rows', 'Notes', 'Journal days', 'Days between two dates'];
export const OF_ICONS = ['square-check', 'file-text', 'folder-kanban', 'book', 'table-2', 'notebook-pen', 'book-open-text', 'calendar-range'];
export const AVG = ['tasks', 'pages', 'projects', 'rows'];
export const WHICH = ['all', 'notStarted', 'started', 'notDone', 'done'];
export const WHICH_NAMES = ['All', 'Not started', 'Started', 'Not done', 'Done'];
export const FROM = ['here', 'inside', 'places', 'everywhere'];
export const FROM_NAMES = ['This page', 'This page and inside', 'Places I pick', 'Everywhere'];
export const SHOW = ['num', 'of', 'goal'];
export const SHOW_NAMES = ['3', '3 of 10', '3 toward a goal'];
export const SRC = ['avg', 'goal', 'dates', 'manual'];
export const SRC_NAMES = ['Average', 'Toward a goal', 'Between two dates', 'Manual'];
export const TAP = ['counts', 'page', 'link', 'nothing'];
export const TAP_NAMES = ['What it counts', 'A page I pick', 'A link', 'Nothing'];
export const TAP_ICONS = ['list', 'file-text', 'link', 'ban'];
export const DATE = ['nextDue', 'nextEvent', 'lastDone'];
export const DATE_NAMES = ['Next due', 'Next event', 'Last done'];
export const AFTER = ['up', 'hide', 'again'];
export const AFTER_NAMES = ['Count up in orange', 'Hide it', 'Next year again'];
export const OPS = ['is', 'isnot', 'contains', 'matches'];
export const OP_NAMES = ['is', 'is not', 'contains', 'matches'];
export const TASK_FIELDS = ['Name', 'Tag', 'When', 'State', 'Where', 'Due'];
export const NODE_FIELDS = ['Name', 'Tag', 'Phase'];
const at = (a, v) => Math.max(0, a.indexOf(v));

// Older highlights (before 2.9): "what".
export const WHAT = ['progress', 'project', 'open', 'projects', 'pages', 'resources', 'mostTasks', 'countList', 'now', 'doneWeek', 'nextDue', 'countdown', 'text', 'weather'];
export const WHAT_ICONS = ['circle-gauge', 'folder-kanban', 'square-check', 'folder', 'file-text', 'book', 'folder-open', 'list', 'alarm-clock', 'check', 'calendar-days', 'hourglass', 'pen-line', 'cloud-sun'];
export const whatIcon = w => WHAT.includes(w) ? WHAT_ICONS[WHAT.indexOf(w)] : null;
const h = what => ({ what });

/** The stored shape (phone's toJson / fromJson): the new choices live under "c". */
export function norm(y) {
  const z = { what: y.what || null, arg: y.arg || null, arg2: y.arg2 || null, mode: y.mode || null, icon: y.icon || null, ring: !!y.ring };
  const c = y.c;
  if (c) Object.assign(z, { kind: c.kind || null, words: c.words == null ? null : c.words, of: c.of || 'tasks', which: c.which || 'all', from: c.from || 'inside', show: c.show || 'num', src: c.src || 'avg', start: c.start || null, end: c.end || null, after: c.after || null, tap: c.tap || null, tapArg: c.tapArg || null, db: c.db || null, dateWhat: c.dateWhat || null, goal: c.goal || 0, manual: c.manual || 0, places: [...(c.places || [])], rules: (c.rules || []).filter(r => Array.isArray(r) && r.length === 3).map(r => [...r]) });
  else if (y.kind) Object.assign(z, y); // already in the working shape
  return z;
}
export function toJson(x) {
  const o = { what: x.what || null, arg: x.arg || null, arg2: x.arg2 || null, mode: x.mode || null, icon: x.icon || null, ring: !!x.ring };
  if (x.kind) o.c = { kind: x.kind, words: x.words == null ? null : x.words, of: x.of || 'tasks', which: x.which || 'all', from: x.from || 'inside', show: x.show || 'num', src: x.src || 'avg', start: x.start || null, end: x.end || null, after: x.after || null, tap: x.tap || null, tapArg: x.tapArg || null, db: x.db || null, dateWhat: x.dateWhat || null, goal: x.goal || 0, manual: x.manual || 0, places: [...(x.places || [])], rules: (x.rules || []).map(r => [...r]) };
  return o;
}
export const copy = x => norm(toJson(x));

/** An older highlight as one she can edit in the new editor, keeping what it showed. */
export function upgrade(hh) {
  const x = copy(hh);
  x.places = x.places || []; x.rules = x.rules || [];
  if (x.kind) return x;
  Object.assign(x, { of: 'tasks', which: 'all', from: 'inside', show: 'num', src: 'avg', goal: 0, manual: 0 });
  const w = x.what || 'open';
  x.kind = 'count';
  if (w === 'progress') { x.kind = 'progress'; x.src = 'own'; }
  else if (w === 'project') { x.kind = 'progress'; x.src = 'place'; x.from = 'places'; if (x.arg) x.places.push(x.arg); }
  else if (w === 'open') { x.which = 'notDone'; x.words = 'open tasks'; }
  else if (w === 'now') { x.which = 'notDone'; x.rules.push(['When', 'is', 'Now']); x.words = 'for Now'; x.icon = x.icon || 'alarm-clock'; }
  else if (w === 'doneWeek') { x.which = 'done'; x.rules.push(['Done', 'is', 'this week']); x.words = 'done this week'; }
  else if (w === 'countList') { x.which = 'notDone'; x.rules.push(['Tag', 'is', x.arg || 'buy']); x.words = (x.arg || 'buy') + ' list'; }
  else if (w === 'projects' || w === 'pages' || w === 'resources') { x.of = w; x.from = 'here'; x.words = w; }
  else if (w === 'nextDue') { x.kind = 'date'; x.dateWhat = 'nextDue'; }
  else if (w === 'countdown') { x.kind = 'countdown'; x.words = x.arg2; }
  else if (w === 'text') x.kind = 'text';
  else if (w === 'weather') x.kind = 'weather';
  else if (w === 'mostTasks') { x.which = 'notDone'; x.words = 'open tasks'; }
  if (!x.icon && x.kind !== 'progress') x.icon = whatIcon(w);
  if (!x.icon && x.kind === 'progress' && x.ring) x.icon = x.src === 'own' ? 'square-check' : 'folder-kanban';
  return x;
}

/** The highlights a page shows (phone's Highlights.forNode). */
export function forNode(n) {
  const hs = (n && n.highlights) || [];
  let legacy3 = hs.length === 3 && hs.every(y => !(y.c || y.kind));
  if (hs.length && !legacy3) return hs.map(norm);
  const main = h('progress'); main.ring = true;
  const l = [main];
  if (hs.length === 3) return [...l, ...hs.map(norm)];
  if (n && M.isProject(n)) l.push(h('open'), h('projects'), h('resources'));
  else l.push(h('pages'), h('projects'), h('resources'));
  return l;
}
export function todayCards() {
  const l = Array.isArray(M.db.cards) ? M.db.cards.map(norm) : [];
  return l.length ? l : [h('weather'), h('now'), h('nextDue')];
}
/** 2.8: every page can have highlights, except Brain dump, the Task inbox, journals, News and Emails. */
export function allowed(n) {
  if (!n) return false;
  const nm = n.name || '';
  if (['Brain dump', 'Inbox', 'Task inbox'].includes(nm) || n.is === 'day' || n.is === 'journal') return false;
  if (n.id && (n.id.startsWith('h-news-') || n.id.startsWith('h-email-') || n.id === 'h-db-the-news-inator' || n.id === 'h-db-the-email-inator')) return false;
  return !(n.parents || []).some(p => p === 'h-db-the-news-inator' || p === 'h-db-the-email-inator');
}

// ---------- values ----------
const shortDate = s => { if (!s || s.length < 10) return s || ''; const d = new Date(s.slice(0, 10) + 'T12:00'); return d.getDate() + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()]; };
function nextYear(date) {
  const t = date.length > 10, d = new Date(t ? date.replace(' ', 'T') : date + 'T00:00');
  let g = 0; while (d.getTime() + (t ? 0 : 86399999) < Date.now() && g++ < 200) d.setFullYear(d.getFullYear() + 1);
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}` + (t ? ` ${p(d.getHours())}:${p(d.getMinutes())}` : '');
}
/** 532B: [big, words, icon, pct, warn]. */
export function countdown(x) {
  if (!x.arg) return ['', x.arg2 || 'countdown', 'hourglass'];
  const target = new Date(x.arg.length > 10 ? x.arg.replace(' ', 'T') : x.arg + 'T00:00').getTime();
  if (isNaN(target)) return ['', x.arg2 || '', 'hourglass'];
  const now = Date.now(), past = now > target, d = Math.abs(target - now), days = Math.floor(d / 864e5), mode = x.mode || 'days';
  let big;
  if (mode === 'weeks') { const wk = Math.floor(days / 7), rest = days % 7; big = wk > 0 ? wk + 'w' + (rest ? ' ' + rest + 'd' : '') : rest + 'd'; }
  else if (mode === 'time') { const hh = Math.floor(d / 36e5), mm = Math.floor(d / 6e4) % 60; big = hh >= 48 ? days + 'd ' + (hh % 24) + 'h' : hh + 'h ' + mm + 'm'; }
  else big = String(past ? days : Math.floor((d + 86399999) / 864e5));
  const words = !x.arg2 ? (past ? 'since' : 'to go') : (past ? 'since ' : 'to ') + x.arg2;
  return [(past ? '+' : '') + big, words, 'hourglass', null, past ? 'warn' : null];
}
function scope(n, x, withSelf) {
  const from = !n && (x.from === 'here' || x.from === 'inside') ? 'everywhere' : x.from;
  if (from === 'everywhere') return [...M.db.pages.values()].filter(p => !p.archived);
  const roots = from === 'places' ? (x.places || []).map(id => M.db.pages.get(id)).filter(Boolean) : [n];
  const out = new Set();
  for (const r of roots) { if (withSelf) out.add(r); (from === 'here' ? M.children(r.id) : M.below(r.id)).forEach(p => out.add(p)); }
  return [...out];
}
function tasks(n, x) {
  const from = !n && (x.from === 'here' || x.from === 'inside') ? 'everywhere' : x.from;
  const set = new Set();
  if (from === 'everywhere') M.db.tasks.forEach(t => { if (!t.parent) set.add(t); });
  else if (from === 'places') for (const id of x.places || []) { const p = M.db.pages.get(id); if (p) M.tasksIn(p, true).forEach(t => set.add(t)); }
  else M.tasksIn(n, from !== 'here').forEach(t => set.add(t));
  return [...set].filter(t => !t.archived && rulesOk(t, x.rules || []));
}
const whichOk = (w, p) => w === 'notStarted' ? p <= 0 : w === 'started' ? p > 0 && p < 100 : w === 'notDone' ? p < 100 : w === 'done' ? p >= 100 : true;
function span(x) { if (!x.start || !x.end) return null; const a = new Date(x.start + 'T00:00').getTime(), b = new Date(x.end + 'T00:00').getTime() + 86399999; return isNaN(a) || isNaN(b) ? null : [a, b]; }
function count(n, x) {
  let k = 0, total = 0;
  const of = x.of;
  if (of === 'tasks') for (const t of tasks(n, x)) { total++; if (whichOk(x.which, t.pct || 0)) k++; }
  else if (of === 'pages' || of === 'projects') {
    const proj = of === 'projects';
    for (const p of scope(n, x, false)) {
      if (p === n || M.isDatabase(p) || p.is === 'day' || M.isProject(p) !== proj || !nodeOk(p, x.rules || [])) continue;
      total++; if (!proj || x.which === 'all' || whichOk(x.which, Math.max(0, M.progressOfPage(p)))) k++;
    }
  } else if (of === 'resources') { for (const p of scope(n, x, true)) for (const r of p.resources || []) if (textOk(r.name, x.rules || [])) k++; total = k; }
  else if (of === 'notes') { for (const p of scope(n, x, true)) for (const b of p.notes || []) if (textOk(b.text, x.rules || [])) k++; total = k; }
  else if (of === 'journal') { for (const p of scope(n, x, true)) if (p.is === 'day' && nodeOk(p, x.rules || [])) k++; total = k; }
  else if (of === 'rows') { const db = x.db && M.db.pages.get(x.db); if (db) for (const row of db.rows || []) { total++; if (rowOk(db, row, x.rules || [])) k++; } }
  else if (of === 'days') { const se = span(x); if (se) k = total = Math.max(0, Math.round((se[1] - se[0]) / 864e5)); }
  return { k, total };
}
function progress(n, x) {
  const s = x.src;
  if (s === 'own') return n ? M.progressOfPage(n) : -1;
  if (s === 'place') return (x.places || []).length ? M.progressOfPage(M.db.pages.get(x.places[0])) : -1;
  if (s === 'manual') return Math.max(0, Math.min(100, x.manual || 0));
  if (s === 'dates') { const se = span(x); if (!se) return -1; const now = Date.now(); if (now >= se[1]) return 100; if (now <= se[0] || se[1] <= se[0]) return 0; return Math.floor(100 * (now - se[0]) / (se[1] - se[0])); }
  if (s === 'goal') return x.goal > 0 ? Math.min(100, Math.floor(100 * count(n, x).k / x.goal)) : -1;
  if (x.of === 'tasks') { const l = tasks(n, x).filter(t => whichOk(x.which, t.pct || 0)); return l.length ? M.progressOf(l) : -1; }
  if (x.of === 'pages' || x.of === 'projects') {
    const proj = x.of === 'projects'; let sum = 0, k = 0;
    for (const p of scope(n, x, false)) { if (p === n || M.isDatabase(p) || p.is === 'day' || M.isProject(p) !== proj || !nodeOk(p, x.rules || [])) continue; const v = M.progressOfPage(p); if (v >= 0) { sum += v; k++; } }
    return k ? Math.round(sum / k) : -1;
  }
  if (x.of === 'rows') { const c = count(n, x); return c.total ? Math.floor(100 * c.k / c.total) : -1; }
  return -1;
}
function nextEvent() {
  const now = new Date(), l = [];
  for (const [, evs] of K.cal.events || []) for (const e of evs) if (e.start >= now) l.push(e);
  l.sort((a, b) => a.start - b.start);
  return l.length ? [shortDate(l[0].start.toLocaleDateString('sv')), l[0].title || ''] : null;
}
function date(n, x) {
  const w = x.dateWhat || 'nextDue';
  const icn = x.icon || (w === 'nextEvent' ? 'calendar-days' : w === 'lastDone' ? 'check' : 'calendar-clock');
  if (w === 'nextEvent') { const ev = nextEvent(); return ev ? [ev[0], x.words == null ? ev[1] : x.words, icn] : ['', x.words == null ? 'next event' : x.words, icn]; }
  let best = null;
  for (const t of tasks(n, { ...x, which: 'all' })) {
    if (w === 'lastDone') { if ((t.pct || 0) >= 100 && t.doneOn && (!best || t.doneOn > best)) best = t.doneOn; }
    else if ((t.pct || 0) < 100 && t.due && (!best || t.due < best)) best = t.due;
  }
  return [best ? shortDate(best) : '', x.words != null ? x.words : w === 'lastDone' ? 'last done' : 'next due', icn];
}
const words = x => x.words != null ? x.words : x.kind === 'progress' ? '' : OF_NAMES[at(OF, x.of)].toLowerCase();
const kindIcon = x => x.icon || OF_ICONS[at(OF, x.of)];
function weatherValue(x) {
  const now = F.weather.now;
  if (!now) return ['', '', x.icon || 'cloud-sun'];
  const icn = x.icon || now.icon, sky = now.sky ? now.sky + '\n' : '';
  if ((now.alerts || []).length) return [now.temp + '°', now.alerts.join('\n') + '\n' + sky + now.high + '° / ' + now.low + '°', icn, null, 'warn'];
  return [now.temp + '°', sky + now.high + '° / ' + now.low + '°', icn];
}
/** The phone's Highlights.value for an older one (what). */
function legacy(n, x) {
  const w = x.what || 'open';
  const tl = n ? M.tasksIn(n) : [...M.db.tasks.values()].filter(t => !t.parent);
  if (w === 'progress') { const p = n ? M.progressOfPage(n) : -1; return [p < 0 ? '' : p + '%', n ? M.progressLabel(n) : 'progress', p < 0 ? 'infinity' : null, p < 0 ? null : String(p)]; }
  if (w === 'project') { const pn = x.arg && M.db.pages.get(x.arg); if (!pn) return ['', 'project', null, null]; const p = M.progressOfPage(pn); return [p < 0 ? '' : p + '%', pn.name, p < 0 ? 'infinity' : null, p < 0 ? null : String(p)]; }
  if (w === 'countdown') return countdown(x);
  if (w === 'open') { const all = tl.filter(t => !t.archived), k = all.filter(t => t.pct < 100).length; return [String(k), 'open tasks', null, all.length ? String(Math.floor(100 * (all.length - k) / all.length)) : null]; }
  if (w === 'projects' || w === 'pages') {
    let k = 0, sum = 0, wp = 0;
    if (n) for (const ch of M.children(n.id)) if (M.isProject(ch) === (w === 'projects')) { k++; if (M.isProject(ch)) { const p = M.progressOfPage(ch); if (p >= 0) { sum += p; wp++; } } }
    return [String(k), w, null, w === 'projects' && wp ? String(Math.round(sum / wp)) : null];
  }
  if (w === 'resources') return [String(n ? (n.resources || []).length : 0), 'resources', null];
  if (w === 'mostTasks') { let best = null, bn = 0; if (n) for (const ch of M.children(n.id)) { const k = M.tasksIn(ch).filter(t => t.pct < 100).length; if (k > bn) { bn = k; best = ch; } } return [best ? best.name : '', 'most tasks', null]; }
  if (w === 'countList') { const tag = x.arg || 'buy', l = tl.filter(t => !t.archived && (t.tags || []).includes(tag)), k = l.filter(t => t.pct < 100).length; return [String(k), tag + ' list', null, l.length ? String(Math.floor(100 * (l.length - k) / l.length)) : null]; }
  if (w === 'now') { const l = tl.filter(t => !t.archived && t.when === 'Now'), k = l.filter(t => t.pct < 100).length; return [String(k), 'for now', null, l.length ? String(Math.floor(100 * (l.length - k) / l.length)) : null]; }
  if (w === 'doneWeek') { const s = new Date(Date.now() - 7 * 864e5).toLocaleDateString('sv'); return [String(tl.filter(t => t.pct >= 100 && t.doneOn && t.doneOn >= s).length), 'done this week', null]; }
  if (w === 'nextDue') { let b = null; for (const t of tl) if (t.pct < 100 && t.due && (!b || t.due < b)) b = t.due; return [b ? shortDate(b) : '', 'next due', null]; }
  if (w === 'text') { let big = x.arg || '', sm = x.arg2 || ''; if (x.mode === 'big') sm = ''; else if (x.mode === 'small') big = ''; return [big, sm, x.icon]; }
  if (w === 'weather') return weatherValue(x);
  return ['', '', null];
}
/** [big, words, icon, pct or null, 'warn' or null]; null = hidden (a countdown set to hide once past). */
export function value(n, x) {
  if (!x.kind) return legacy(n, x);
  const k = x.kind;
  if (k === 'count') {
    const c = count(n, x); let big = String(c.k), pct = null;
    if (x.show === 'of') { big = c.k + ' of ' + c.total; if (c.total) pct = String(Math.floor(100 * c.k / c.total)); }
    else if (x.show === 'goal' && x.goal > 0) { big = c.k + ' of ' + x.goal; pct = String(Math.min(100, Math.floor(100 * c.k / x.goal))); }
    return [big, words(x), kindIcon(x), pct, null];
  }
  if (k === 'progress') {
    const p = progress(n, x); let w = words(x);
    if (x.words == null && x.src === 'place' && (x.places || []).length && M.db.pages.get(x.places[0])) w = M.db.pages.get(x.places[0]).name;
    return ['', w, x.icon, p < 0 ? null : String(p), null];
  }
  if (k === 'countdown') {
    const y = copy(x); y.arg2 = x.words; if (x.arg && x.after === 'again') y.arg = nextYear(x.arg);
    const v = countdown(y);
    if (v[4] === 'warn' && x.after === 'hide') return null;
    if (x.icon) v[2] = x.icon;
    return v;
  }
  if (k === 'date') return date(n, x);
  if (k === 'text') { let big = x.arg || '', sm = x.arg2 || ''; if (x.mode === 'big') sm = ''; else if (x.mode === 'small') big = ''; return [big, sm, x.icon]; }
  if (k === 'weather') return weatherValue(x);
  return ['', '', null];
}

// ---------- rules ----------
function match(have, op, v) {
  const hv = String(have == null ? '' : have).trim(), w = String(v == null ? '' : v).trim();
  let r;
  if (op === 'contains') r = hv.toLowerCase().includes(w.toLowerCase());
  else if (op === 'matches') { let re; try { re = new RegExp(w, 'i'); } catch (e) { re = new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); } r = re.test(hv); }
  else if (w.toLowerCase() === 'ticked') r = ['true', 'yes', 'x', '1', '✓', '✔', 'checked', 'done'].includes(hv.toLowerCase());
  else r = hv.toLowerCase() === w.toLowerCase();
  return op === 'isnot' ? !r : r;
}
function any(have, op, v) { if (op === 'isnot') return have.every(x => match(x, op, v)); return have.some(x => match(x, op, v)) || (!have.length && match('', op, v)); }
export function rulesOk(t, rules) {
  for (const [f, op, v] of rules) {
    if (!v || !String(v).trim()) continue;
    let ok;
    if (f === 'Tag') ok = any(t.tags || [], op, v);
    else if (f === 'When') ok = match(t.when, op, v);
    else if (f === 'State') ok = match(M.STATES[Math.min(4, Math.round(M.progress(t) / 25))], op, v);
    else if (f === 'Due') ok = match(t.due, op, v);
    else if (f === 'Where') ok = match(t.where, op, v);
    else if (f === 'Done' && String(v).trim().toLowerCase() === 'this week') { const s = new Date(Date.now() - 7 * 864e5).toLocaleDateString('sv'); const inn = !!(t.doneOn && t.doneOn >= s); ok = op === 'isnot' ? !inn : inn; }
    else ok = match(t.name, op, v);
    if (!ok) return false;
  }
  return true;
}
function nodeOk(p, rules) {
  for (const [f, op, v] of rules) {
    if (!v || !String(v).trim()) continue;
    const ok = f === 'Tag' ? any(p.tags || [], op, v) : f === 'Phase' ? match(p.phase || 'Warm', op, v) : match(p.name, op, v);
    if (!ok) return false;
  }
  return true;
}
const textOk = (text, rules) => rules.every(r => !r[2] || !String(r[2]).trim() || match(text, r[1], r[2]));
function rowOk(db, row, rules) {
  for (const [f, op, v] of rules) {
    if (!v || !String(v).trim()) continue;
    const col = (db.cols || []).indexOf(f);
    if (!match(col >= 0 ? row[col] || '' : row.join(' '), op, v)) return false;
  }
  return true;
}

// ---------- drawing ----------
export function ring(pct, icon, size = 46) {
  const w = size < 80 ? 4.5 : 6.5, r = (size - w) / 2, c = 2 * Math.PI * r, d = Math.max(0, Math.min(100, pct)) / 100 * c, is = Math.round(size * 0.42);
  return `<span class="hring" style="width:${size}px;height:${size}px"><svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--track)" stroke-width="${w}"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--o)" stroke-width="${w}" stroke-linecap="round" stroke-dasharray="${d} ${c}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg>${icon ? `<span class="hri" style="width:${is}px;height:${is}px">${ic(icon)}</span>` : ''}</span>`;
}
/** The slider-with-a-dot bar (Ux.Bar). No number beside it. */
export const bar = p => `<span class="hbar3"><i style="width:${Math.max(0, Math.min(100, p))}%"></i><b style="left:${Math.max(0, Math.min(100, p))}%"></b></span>`;
function ringIconLegacy(n, x) {
  if (x.what === 'progress' && n) { const m = n.progMode || 'tasks'; return { tasks: 'square-check', projects: 'folder', stages: 'layers', project: 'folder-kanban', date: 'hourglass', manual: 'sliders-horizontal' }[m] || 'square-check'; }
  return whatIcon(x.what) || 'circle-gauge';
}
/** One card (710A). '' when it is hidden. */
export function tile(n, x, v, attrs = '') {
  if (!v) return '';
  const progressKind = x.kind === 'progress' || (!x.kind && (x.what === 'progress' || x.what === 'project'));
  const pct = v[3] != null ? v[3] : null, warn = v[4] === 'warn';
  const home = n && !(n.parents || []).length && n.name === 'Home';
  const cls = `hcard${warn ? ' warn' : ''}${home ? ' home' : ''}`;
  if (x.ring && (progressKind || pct != null)) {
    const ri = !x.kind ? ringIconLegacy(n, x) : x.icon;
    return `<div class="${cls} isring" ${attrs}>${pct == null ? ic('infinity', 'big') : ring(Number(pct), ri)}</div>`;
  }
  const icn = v[2] != null ? v[2] : !x.kind ? whatIcon(x.what) : null;
  if (progressKind) return `<div class="${cls}" ${attrs}><div class="ht"><span class="hw2">${esc(v[1] || '')}</span>${icn ? ic(icn, 'or') : ''}</div>${pct != null ? bar(Number(pct)) : ic('infinity')}</div>`;
  return `<div class="${cls}" ${attrs}><div class="ht"><b class="hbig">${esc(v[0] || '')}</b>${icn ? ic(icn, 'or') : ''}</div>${v[1] ? `<span class="hw">${esc(v[1]).replace(/\n/g, '<br>')}</span>` : ''}</div>`;
}
export const cols = n => { const k = n ? n.hlCols : Number(localStorage.getItem('li.todayCols') || 3); return k >= 2 && k <= 4 ? k : 3; };
/** The cards in rows; tap = what it opens (705I), hold = the Highlights list (705B). */
export function grid(n, hs) {
  const cells = hs.map((x, i) => tile(n, x, value(n, x), `data-hl="${i}" data-hlpage="${esc(n ? n.id : '')}"`)).filter(Boolean);
  return cells.length ? `<div class="hgrid" style="--hc:${cols(n)}">${cells.join('')}</div>` : '';
}
export function title(x0) {
  const x = upgrade(x0);
  if (x.kind === 'text') return x.arg || x.arg2 || 'My own text';
  if (x.kind === 'weather') return 'Weather';
  if (x.kind === 'progress' && x.src === 'own' && x.words == null) return 'Its own progress';
  if (x.kind === 'progress' && x.src === 'place' && x.words == null && (x.places || []).length && M.db.pages.get(x.places[0])) return M.db.pages.get(x.places[0]).name;
  return x.words || KIND_NAMES[at(KINDS, x.kind)];
}
export function sub(x0) {
  const x = upgrade(x0), k = KIND_NAMES[at(KINDS, x.kind)];
  if (x.kind === 'count') return k + ' · ' + OF_NAMES[at(OF, x.of)].toLowerCase() + (x.rules.length ? ' · ' + x.rules.length + (x.rules.length === 1 ? ' rule' : ' rules') : '');
  if (x.kind === 'progress') return k + ' · ' + (x.ring ? 'ring' : 'bar') + ' · ' + (x.src === 'own' ? 'its own progress' : x.src === 'place' ? "a project's progress" : SRC_NAMES[at(SRC, x.src)].toLowerCase());
  if (x.kind === 'countdown') return k + (x.arg ? ' · ' + shortDate(x.arg) : '');
  if (x.kind === 'date') return DATE_NAMES[at(DATE, x.dateWhat || 'nextDue')];
  return k;
}
export function ruleFields(x) {
  if (x.of === 'rows') { const db = x.db && M.db.pages.get(x.db); return db && (db.cols || []).length ? db.cols : ['Any column']; }
  if (x.of === 'tasks') return TASK_FIELDS;
  if (['pages', 'projects', 'journal'].includes(x.of)) return NODE_FIELDS;
  return ['Text'];
}
/** What a tap counts: the tasks / places list for the phone's "What it counts". */
export function counted(n, x) {
  if (x.kind === 'date' || x.of === 'tasks') return { tasks: tasks(n, { ...x, which: x.kind === 'date' ? 'all' : x.which }).filter(t => x.kind === 'date' || whichOk(x.which, t.pct || 0)) };
  const proj = x.of === 'projects', day = x.of === 'journal';
  return { pages: scope(n, x, day).filter(p => (day ? p.is === 'day' : !(p === n) && !M.isDatabase(p) && p.is !== 'day' && M.isProject(p) === proj) && nodeOk(p, x.rules || []) && (!proj || x.which === 'all' || whichOk(x.which, Math.max(0, M.progressOfPage(p))))) };
}
