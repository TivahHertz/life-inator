// Life-Inator web (iPad): places on the left (can fold away), the page on the right. Same data as the phone.
import * as M from './model.js';
import * as C from './cloud.js';
import { render as md, toggleLine } from './md.js';
import * as N from './notes.js';
import * as K from './calendar.js';
import * as F from './feeds.js';
import { ICONS } from './icons.js';
import * as LK from './looks.js';
import * as A from './ask.js';
import * as IC from './iconlib.js';
import * as CA from './cacu.js';

const $ = s => document.querySelector(s);
const $$all = s => [...document.querySelectorAll(s)];
import { esc, ic, sheet, toast, lastUndoRef, popup, ask } from './ui.js';
import * as HL from './hl.js';
import * as Z from './zip.js';
import * as P from './pics.js';
import * as MD from './md.js';
const iconOf = n => IC.nodeIcon(n, M.isProject(n));

let view = { name: 'home', id: null };
let paneOpen = localStorage.getItem('li.pane') !== '0';
let paneQ = '';
let taskQ = '', quick = 'All';
const openToggles = JSON.parse(localStorage.getItem('li.toggles') || '{}');
const collapsed = JSON.parse(localStorage.getItem('li.collapsed') || '{}');
let editing = null; // {id, part}

// Task names: her markdown marks shown as marks (bold, italic, strike), never as raw stars.
function md1(t) { return esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/~~(.+?)~~/g, '<s>$1</s>').replace(/(^|[^*])\*([^*\s][^*]*?)\*/g, '$1<i>$2</i>'); }
function icons() {}

// ---------- routing ----------
const TABS = ['today', 'home', 'tasks', 'cacu', 'notes', 'journal', 'calendar'];
const MORE = ['settings', 'dbs', 'feed-news', 'feed-today', 'saved', 'event', 'ask', 'claudinei', 'search', 'archive', 'newssettings', 'calsettings', 'themes', 'textsize', 'drivedata', 'taskoptions', 'repeating', 'chat', 'icons'];
const GUEST_OK = ['home', 'tasks', 'settings', 'chat', 'search'];
function firstTab() { return M.db.me.owner ? 'today' : 'home'; }
function go(name, id) { location.hash = name === 'page' ? 'p-' + id : name === 'note' ? 'n-' + id : name === 'task' ? 't-' + id : name === 'chat' && id ? 'chat-' + id : name; }
function readHash() {
  LK.pageTurn();
  const h = decodeURIComponent(location.hash.slice(1));
  // "#p=<id>" is the link the phone's Share sends.
  if (h.startsWith('p-') || h.startsWith('p=')) {
    const id = h.slice(2), n = M.db.pages.get(id);
    // A journal opens the Journal tab with that journal picked (same as the phone).
    if (n && n.is === 'journal') { jFilter = id; view = { name: 'journal', id: null }; return; }
    view = { name: 'page', id }; if (n) { M.opened(id); localStorage.setItem('li.homePage', id); }
  }
  else if (h.startsWith('n-')) view = { name: 'note', id: h.slice(2) };
  else if (h.startsWith('t-')) view = { name: 'task', id: h.slice(2) };
  else if (h.startsWith('chat-')) view = { name: 'chat', id: h.slice(5) };
  else view = { name: (TABS.includes(h) || MORE.includes(h)) && (M.db.me.owner || GUEST_OK.includes(h)) ? h : firstTab(), id: null };
  if (view.name === 'home') localStorage.removeItem('li.homePage');
}
addEventListener('hashchange', () => { readHash(); editing = null; if (inkEd && (view.name !== 'note' || view.id !== inkEd.id)) inkAct('done'); draw(); after(); });

// ---------- shell ----------
// The phone's bottom bar (R111): icons only, her order and icons (Settings > Icons, per device), More = Settings (R178).
// On a phone it sits at the bottom; on the iPad it stands on the left, with Aa, the places list and the cloud under it.
const NAV = { today: ['sun', 'Today'], home: ['house', 'Home'], tasks: ['square-check', 'Tasks'], cacu: ['glasses', 'Cacu'], notes: ['sparkle', 'Notes'], journal: ['book-open-text', 'Journal'], calendar: ['calendar', 'Calendar'] };
function navOrder() {
  const saved = JSON.parse(localStorage.getItem('li.navOrder') || '[]').filter(k => TABS.includes(k));
  const out = [...saved];
  for (const k of TABS) if (!out.includes(k)) out.splice(k === 'cacu' ? Math.max(0, out.indexOf('tasks') + 1) : out.length, 0, k);
  return out;
}
const navIcon = k => localStorage.getItem('li.navIcon.' + k) || NAV[k][0];
function curTab() {
  const pg = view.name === 'page' && M.db.pages.get(view.id);
  if (pg && pg.is === 'day') return 'journal';
  if (view.name === 'page' || view.name === 'chat') return 'home';
  if (view.name === 'note' || view.name === 'ask' || view.name === 'claudinei') return 'notes';
  if (view.name.startsWith('feed') || view.name === 'saved' || view.name === 'newssettings') return 'today';
  if (view.name === 'event' || view.name === 'calsettings') return 'calendar';
  if (view.name === 'repeating' || view.name === 'taskoptions') return 'tasks';
  return view.name;
}
function rail() {
  const items = M.db.me.owner ? navOrder() : ['home', 'tasks'];
  const cur = curTab();
  const rc = needsReconnect();
  // R129/R130: Cacu turns orange when a check-in is due; the Notes spark when an answer waits.
  const warn = k => (k === 'cacu' && CA.due()) || (k === 'notes' && A.ask.loaded && A.unread() > 0);
  return `<nav class="rail">${items.map(k => `<button data-go="${k}" class="${cur === k ? 'on' : ''}${warn(k) ? ' or' : ''}" title="${NAV[k][1]}">${ic(navIcon(k))}</button>`).join('')}
    <button data-go="settings" class="more${['settings', 'dbs', 'themes', 'textsize', 'archive', 'drivedata', 'icons'].includes(cur) ? ' on' : ''}" title="Settings">${ic('ellipsis-vertical')}</button>
    <div class="grow"></div><button data-act="aa" class="side${LK.get().isBig ? ' or' : ''}" title="Big text">${ic('a-large-small')}</button>${paneHere() ? `<button class="side" data-act="pane" title="Places">${ic(paneOpen ? 'panel-left-close' : 'panel-left-open')}</button>` : ''}
    <button data-act="${rc ? 'reconnect' : 'sync'}" class="side${rc ? ' or' : ''}" title="${rc ? 'Reconnect' : 'Sync'}">${ic(rc ? 'cloud-alert' : C.state.status === 'error' ? 'cloud-alert' : C.state.status === 'syncing' ? 'refresh-cw' : 'cloud')}</button></nav>`;
}
const isPhone = () => matchMedia('(max-width: 760px)').matches;
// The places list shows on Home and on pages only (Tia 22 Dec).
function paneHere() { return !isPhone() && (view.name === 'home' || view.name === 'page'); }
// Her Google permission lasts an hour; Google opens its window only from a tap, so the cloud turns into Reconnect.
function needsReconnect() { return M.db.me && M.db.me.owner && (C.needsReconnect() || [K.cal.error, F.feed.error, N.notes.error].includes('reconnect')); }
async function reconnectNow() {
  try {
    await C.reconnect();
    C.state.error = null; K.cal.error = null; F.feed.error = null; N.notes.error = null; A.ask.error = null;
    draw(); await doSync(); draw();
  } catch (e) { toast(e.message); }
}
function errLine(e) {
  if (!e) return '';
  if (e === 'reconnect') return `<button class="rcb" data-act="reconnect">${ic('refresh-cw')}<span>Reconnect</span></button>`;
  return `<div class="status">${esc(e)}</div>`;
}

// Done tasks stay, faded, until Clear (decision 26, 21 Dec); kept per device like the phone.
const kept = new Set(JSON.parse(localStorage.getItem('li.kept') || '[]'));
const showTask = t => t.pct < 100 || kept.has(t.id);
function keepDone(t) { if (M.progress(t) >= 100) kept.add(t.id); else kept.delete(t.id); localStorage.setItem('li.kept', JSON.stringify([...kept])); }
function openCount(n) { return M.tasksIn(n).filter(t => t.pct < 100).length; }

// Places list: nested, each place with its own toggle to show what's inside it.
const treeOpen = JSON.parse(localStorage.getItem('li.tree') || '{}');
function treeKids(n) { return M.children(n.id).filter(c => c.is !== 'day' && !(M.isProject(c) && (c.phase === 'Cold' || c.phase === 'Done'))); }
function ancestors(id) {
  const out = new Set(), seen = new Set();
  let n = M.db.pages.get(id);
  while (n && (n.parents || []).length && !seen.has(n.id)) { seen.add(n.id); out.add(n.parents[0]); n = M.db.pages.get(n.parents[0]); }
  return out;
}
function pane() {
  let re = null;
  if (paneQ) { try { re = new RegExp(paneQ, 'i'); } catch (e) { re = null; } }
  let h = `<label class="sb${paneQ ? ' has' : ''}">${ic('search')}<input id="pq" placeholder="regex search" value="${esc(paneQ)}"><button class="x" data-act="pqx">${ic('x')}</button></label>`;
  if (re) {
    for (const n of M.db.pages.values()) if (n.is !== 'day' && !M.isDatabase(n) && re.test(n.name || '')) h += placeRow(n, '');
    return h;
  }
  const up = view.name === 'page' ? ancestors(view.id) : new Set();
  if (!M.db.me.owner) { for (const r of M.sharedRoots()) h += treeRow(r, 0, up, new Set()); return h; }
  for (const top of M.tops()) {
    h += `<div class="gh">${esc(top.name)}</div>`;
    for (const c of treeKids(top)) h += treeRow(c, 0, up, new Set([top.id]));
  }
  return h;
}
function treeRow(n, depth, up, seen) {
  if (seen.has(n.id)) return '';
  const s2 = new Set(seen); s2.add(n.id);
  const kids = treeKids(n);
  const open = kids.length && (treeOpen[n.id] || up.has(n.id));
  const k = M.plain(n) ? '' : openCount(n);
  const sel = view.name === 'page' && view.id === n.id;
  let h = `<div class="tr${sel ? ' sel' : ''}" style="padding-left:${depth * 16}px"><button class="tv2" ${kids.length ? `data-tree="${esc(n.id)}"` : 'tabindex="-1"'}>${kids.length ? ic(open ? 'chevron-down' : 'chevron-right') : ''}</button>`
    + `<button class="rb" data-page="${esc(n.id)}">${ic(iconOf(n), n.iconOrange ? 'or' : '')}<span class="rn">${esc(n.name)}</span><em>${k || ''}</em></button></div>`;
  if (open) for (const c of kids) h += treeRow(c, depth + 1, up, s2);
  return h;
}
function placeRow(n, cls) {
  const k = M.plain(n) ? '' : openCount(n);
  const sel = view.name === 'page' && view.id === n.id;
  return `<button class="rw ${cls}${sel ? ' sel' : ''}" data-page="${esc(n.id)}">${ic(iconOf(n), n.iconOrange ? 'or' : '')}<span class="rn">${esc(n.name)}</span><em>${k || ''}</em></button>`;
}
function title(t, right = '') { return `<header class="tt"><div class="tw"><h1>${t}</h1></div>${right}</header>`; }

// ---------- pieces ----------
function ring(p, size = 96, label = true) {
  const r = 42, c = 2 * Math.PI * r, d = (p / 100) * c;
  return `<svg class="ring" viewBox="0 0 100 100" width="${size}" height="${size}"><circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--track)" stroke-width="${label ? 6 : 10}"/>
    <circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--o)" stroke-width="${label ? 6 : 10}" stroke-linecap="round" stroke-dasharray="${d} ${c}" transform="rotate(-90 50 50)"/>
    </svg>`;
}
function bar(p) { return `<div class="bar"><i style="width:${Math.max(0, p)}%"></i></div>`; }
function taskWritable(t) { return M.db.me.owner || ((M.db.acc.get('t:' + t.id) || { w: [] }).w.includes(M.db.me.email)); }
function circle(t) {
  const p = M.progress(t);
  if (!taskWritable(t)) return `<span class="circ ro${p >= 100 ? ' full' : ''}" style="${p > 0 && p < 100 ? `background:conic-gradient(var(--o) 0 ${p}%,transparent ${p}% 100%)` : ''}">${p >= 100 ? ic('check') : ''}</span>`;
  if (p >= 100) return `<button class="circ full" data-tick="${esc(t.id)}">${ic('check')}</button>`;
  const bg = p > 0 ? `background:conic-gradient(var(--o) 0 ${p}%,transparent ${p}% 100%)` : '';
  return `<button class="circ" style="${bg}" data-tick="${esc(t.id)}"></button>`;
}
const WHEN_ICON = { Now: 'alarm-clock', Week: 'cal-w', Month: 'cal-m', Semester: 'cal-s', Year: 'cal-y', Pool: 'waves', Whenever: 'snail', 'Stand-by': 'circle-pause' };

// 294: the fields each view shows (eye row on Tasks), per device like the phone.
const FIELDS = [['when', 'alarm-clock', 'When'], ['where', 'map-pin', 'Where'], ['importance', 'siren', 'Importance'], ['category', 'shapes', 'Category'], ['project', 'folder', 'Project'], ['tags', 'tag', 'Tags'], ['due', 'calendar-clock', 'Due date']];
function viewFields() { return JSON.parse(localStorage.getItem('li.fields.' + (view.name === 'tasks' && tasksKanban ? 'kanban' : 'list')) || '["when","project"]'); }
// R133: her colour for a field value (Tasks view > Field colours).
function fcol(f, v) { const c = fieldColour(tvGet(view.name === 'page' ? 'page.' + view.id : 'tasks'), f, v); return c ? ` style="color:${c};border-color:${c}"` : ''; }
function metaOf(t, showPlace = true) {
  const meta = [];
  for (const f of viewFields()) {
    if (f === 'when' && t.when && !(view.name === 'tasks' && tGroup === 'when' && quick !== 'Task inbox')) meta.push(`<span class="chip"${fcol('when', t.when)}>${ic(WHEN_ICON[t.when] || 'clock')}${esc(t.when)}</span>`);
    else if (f === 'where' && t.where) meta.push(`<span class="chip" title="${esc(t.where)}"${fcol('where', t.where)}>${ic(WHERE_ICON[t.where] || 'map-pin')}</span>`);
    else if (f === 'importance' && t.importance) meta.push(`<span class="chip" title="${esc(t.importance)}"${fcol('importance', t.importance)}>${ic(IMP_ICON[t.importance] || 'siren')}</span>`);
    else if (f === 'category') { const c = taskCat(t); if (c) meta.push(`<span class="chip"${fcol('category', c)}>${ic(M.CAT_ICON[c] || 'shapes')}${esc(c)}</span>`); }
    else if (f === 'project' && showPlace) for (const p of (t.places || []).slice(0, 1)) { const n = M.db.pages.get(p); if (n) meta.push(`<span class="chip">${ic(iconOf(n))}${esc(n.name)}</span>`); }
    else if (f === 'tags') for (const g of t.tags || []) meta.push(`<span class="chip">${ic('tag')}${esc(g)}</span>`);
    else if (f === 'due' && t.due) meta.push(`<span class="chip${t.due.slice(0, 10) < isoDay() ? ' or' : ''}">${ic('calendar-clock')}${Number(t.due.slice(8, 10))}/${Number(t.due.slice(5, 7))}</span>`);
  }
  if (t.notes) meta.push(`<span class="chip">${ic('notebook-text')}</span>`);
  return meta;
}
function eyeRow() {
  const on = viewFields();
  const tv = tvGet(), setUp = quick === 'Task inbox' && [...inboxKept()].some(id => { const x = M.db.tasks.get(id); return x && x.when; });
  return `<div class="eye">${ic('eye', 'mu')}${FIELDS.map(([k, i, l]) => `<button class="${on.includes(k) ? 'on' : ''}" data-field="${k}" title="${l}">${ic(i)}</button>`).join('')}<span class="grow"></span>${quick !== 'Done' ? `<button class="${tv.done ? 'on' : ''}" data-x="tdone" title="${tv.done ? 'Hide done tasks' : 'Show done tasks'}">${ic('circle-check-big')}</button>` : ''}${kept.size || setUp ? `<button data-act="tclear" title="Clear done tasks">${ic('list-x')}</button>` : ''}</div>`;
}
function taskRow(t, depth = 0, showPlace = true) {
  const k = M.kids(t.id);
  const open = !collapsed[t.id];
  const meta = metaOf(t, showPlace);
  let h = `<div class="task${M.progress(t) >= 100 ? ' done' : ''}${fadeSet.has(t.id) ? ' fade' : ''}" data-droptask="${esc(t.id)}">
    <span class="tv">${k.length ? `<button data-fold="${esc(t.id)}">${ic(open ? 'chevron-down' : 'chevron-right')}</button>` : ''}</span>
    ${circle(t)}<span class="nm" data-task="${esc(t.id)}">${t.pinned ? ic('pin') + ' ' : ''}${md1(t.name)}</span><span class="meta">${meta.join('')}</span></div>`;
  if (k.length && open) h += `<div class="kids">${k.map(x => taskRow(x, depth + 1, false)).join('')}</div>`;
  return h;
}

function toggle(key, ttl, count, body, icon, extra = '') {
  const open = openToggles[key] !== false;
  if (extra) return `<div class="shw"><button class="sh" data-toggle="${esc(key)}">${ic(open ? 'chevron-down' : 'chevron-right', 'cv')}${icon ? ic(icon) : ''}<h2>${esc(ttl)}</h2><em>${count === '' || count == null || count < 0 ? '' : count}</em></button>${extra}</div>${open ? `<div class="sec">${body}</div>` : ''}`;
  return `<button class="sh" data-toggle="${esc(key)}">${ic(open ? 'chevron-down' : 'chevron-right', 'cv')}${icon ? ic(icon) : ''}<h2>${esc(ttl)}</h2><em>${count === '' || count == null || count < 0 ? '' : count}</em></button>${open ? `<div class="sec">${body}</div>` : ''}`;
}

function textArea(n, part, lined) {
  const src = M.textOf(n[part]);
  if (!M.canWrite(n)) return `<div class="txt">${src ? md(src) : '<p>&nbsp;</p>'}</div>`;
  if (editing && editing.id === n.id && editing.part === part) {
    lastEd = { id: n.id, part };
    return writeBar() + `<textarea class="ed${lined ? ' lined' : ''}" id="ed" data-id="${esc(n.id)}" data-part="${part}">${esc(src)}</textarea>`;
  }
  // R79: # shows every text as its codes until she switches back.
  if (mdRaw()) return `<div class="txt raw${lined ? ' lined' : ''}" data-edit="${esc(n.id)}" data-part="${part}">${esc(src) || '&nbsp;'}</div>`;
  return `<div class="txt${lined ? ' lined' : ''}" data-edit="${esc(n.id)}" data-part="${part}">${src ? md(src, n.id + part) : '<p>&nbsp;</p>'}</div>`;
}

// ---------- Writing tools (R218, R232, R233, R79, R230): the phone's text bar, on the text being written ----------
const WT = [['bold', 'Bold'], ['italic', 'Italic'], ['heading-1', 'Heading 1'], ['heading-2', 'Heading 2'], ['heading-3', 'Heading 3'], ['checklist', 'Checklist'], ['bullets', 'Bullets'], ['list-ordered', 'Numbered list'], ['indent-increase', 'Indent'], ['indent-decrease', 'Outdent'], ['quote', 'Quote'], ['underline', 'Underline'], ['dbl', 'Double underline: task'], ['highlighter', 'Highlighter'], ['baseline', 'Text colour'], ['minus', 'Divider line'], ['table', 'Table'], ['image', 'Picture'], ['undo', 'Undo'], ['redo', 'Redo'], ['remove-formatting', 'Clear formatting'], ['text-search', 'Find in this note'], ['hash', 'Markdown view'], ['check', 'Done']];
const mdRaw = () => localStorage.getItem('li.mdRaw') === '1';
let holdEd = false;
function writeBar() {
  return `<div class="wbar">${WT.map(([k, n]) => `<button class="wt${k === 'hash' && mdRaw() ? ' on' : ''}" data-wt="${k}" title="${n}">${k === 'dbl' ? '<span class="dblu">U</span>' : ic(k === 'checklist' ? 'list-checks' : k === 'bullets' ? 'list' : k)}</button>`).join('')}</div>`;
}
const edEl = () => $('#ed') || $('#ned');
function edSet(ta, text, s0, s1) { ta.value = text; ta.focus(); ta.setSelectionRange(s0, s1 == null ? s0 : s1); ta.dispatchEvent(new Event('input', { bubbles: true })); }
function edWrap(ta, a, b = a) {
  const { selectionStart: s, selectionEnd: e, value: v } = ta;
  if (s === e) { toast('Select text first'); return; }
  const sel = v.slice(s, e);
  if (sel.startsWith(a) && sel.endsWith(b) && sel.length >= a.length + b.length) return edSet(ta, v.slice(0, s) + sel.slice(a.length, sel.length - b.length) + v.slice(e), s, e - a.length - b.length);
  if (v.slice(s - a.length, s) === a && v.slice(e, e + b.length) === b) return edSet(ta, v.slice(0, s - a.length) + sel + v.slice(e + b.length), s - a.length, e - a.length);
  edSet(ta, v.slice(0, s) + a + sel + b + v.slice(e), s + a.length, e + a.length);
}
/** The whole lines the selection touches, changed one by one. */
function edLines(ta, f) {
  const { selectionStart: s, selectionEnd: e, value: v } = ta;
  const a = v.lastIndexOf('\n', s - 1) + 1, bi = v.indexOf('\n', e), b = bi < 0 ? v.length : bi;
  const lines = v.slice(a, b).split('\n'), out = lines.map((l, i) => f(l, i, lines)).join('\n');
  edSet(ta, v.slice(0, a) + out + v.slice(b), a, a + out.length);
}
const LEAD = /^(\s*)(#{1,3}\s+|[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+|>>\s?)?/;
function edPrefix(ta, p) {
  edLines(ta, (l, i, all) => {
    const m = l.match(LEAD), ind = m[1], had = m[2] || '', rest = l.slice(m[0].length);
    const want = p === '1. ' ? (i + 1) + '. ' : p;
    const same = p === '1. ' ? /^\d+[.)]\s+$/.test(had) : had.replace(/\s+$/, ' ') === p || (p === '- [ ] ' && /^[-*+]\s+\[[ xX]\]\s+$/.test(had));
    return same && all.every(x => (x.match(LEAD)[2] || '') !== '' ) ? ind + rest : ind + want + rest;
  });
}
function edClear(ta) {
  const { selectionStart: s, selectionEnd: e, value: v } = ta;
  if (s === e) { toast('Select text first'); return; }
  const c = v.slice(s, e).replace(/\*\*|__|~~|==|`|<\/?uu?>|<font color="#[0-9A-Fa-f]{6}">|<\/font>/g, '').replace(/(^|[^\w])[*_](?=\S)([^*_\n]+?)[*_](?!\w)/g, '$1$2');
  edSet(ta, v.slice(0, s) + c + v.slice(e), s, s + c.length);
}
function edInsert(ta, t) { const { selectionStart: s, value: v } = ta; const pre = s > 0 && v[s - 1] !== '\n' ? '\n' : ''; edSet(ta, v.slice(0, s) + pre + t + v.slice(s), s + pre.length + t.length); }
let findQ = '';
async function writeTool(k) {
  const ta = edEl(); if (!ta) return;
  if (k === 'bold') return edWrap(ta, '**');
  if (k === 'italic') return edWrap(ta, '*');
  if (k.startsWith('heading-')) { const lv = Number(k.slice(8)); return edLines(ta, l => { const m = l.match(/^(\s*)(#{1,3})\s+(.*)$/); return m ? (m[2].length === lv ? m[1] + m[3] : m[1] + '#'.repeat(lv) + ' ' + m[3]) : '#'.repeat(lv) + ' ' + l.trimStart(); }); }
  if (k === 'checklist') return edPrefix(ta, '- [ ] ');
  if (k === 'bullets') return edPrefix(ta, '- ');
  if (k === 'list-ordered') return edPrefix(ta, '1. ');
  if (k === 'quote') return edPrefix(ta, '>> ');
  if (k === 'indent-increase') return edLines(ta, l => '  ' + l);
  if (k === 'indent-decrease') return edLines(ta, l => l.replace(/^( {1,2}|\t)/, ''));
  if (k === 'underline') return edWrap(ta, '<u>', '</u>');
  if (k === 'dbl') return edWrap(ta, '<uu>', '</uu>');
  if (k === 'highlighter') return edWrap(ta, '==');
  if (k === 'minus') return edInsert(ta, '---\n');
  if (k === 'table') return edInsert(ta, '|  |  |\n|--|--|\n|  |  |\n');
  if (k === 'undo' || k === 'redo') { ta.focus(); document.execCommand(k); return; }
  if (k === 'remove-formatting') return edClear(ta);
  if (k === 'hash') { localStorage.setItem('li.mdRaw', mdRaw() ? '0' : '1'); ta.blur(); return; }
  if (k === 'check') { ta.blur(); return; }
  const s0 = ta.selectionStart, s1 = ta.selectionEnd;
  const back = fn => { holdEd = false; const t = edEl(); if (!t) return; t.focus(); t.setSelectionRange(s0, s1); fn(t); };
  if (k === 'baseline') {
    if (s0 === s1) { toast('Select text first'); return; }
    holdEd = true;
    colourPicker('Text colour', '#161616', false, c => back(t => { if (!c || c.toUpperCase() === '#161616') edClear(t); else edWrap(t, `<font color="${c.toUpperCase()}">`, '</font>'); }));
    return;
  }
  if (k === 'text-search') {
    holdEd = true;
    const q = prompt('Find (regex search)', findQ);
    holdEd = false;
    if (!q) { ta.focus(); return; }
    findQ = q;
    let rx; try { rx = new RegExp(q, 'gi'); } catch (e) { toast("That regex doesn't work."); return; }
    rx.lastIndex = s1; let m = rx.exec(ta.value); if (!m) { rx.lastIndex = 0; m = rx.exec(ta.value); }
    ta.focus(); if (m) ta.setSelectionRange(m.index, m.index + m[0].length); else toast('Not found');
    return;
  }
  if (k === 'image') {
    holdEd = true;
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
    inp.onchange = async () => {
      const f = inp.files[0]; if (!f) { holdEd = false; return; }
      const mark = '![](picture-' + Math.random().toString(36).slice(2, 10) + ')';
      back(t => edInsert(t, mark + '\n'));
      try { const ref = await P.upload(f); const t = edEl(); if (t) { t.value = t.value.replace(mark, '![](' + ref + ')'); t.dispatchEvent(new Event('input', { bubbles: true })); } else { const n = M.db.pages.get(lastEd.id); if (n) { M.setText(n, lastEd.part, M.textOf(n[lastEd.part]).replace(mark, '![](' + ref + ')')); after(); } } }
      catch (e) { toast("The picture couldn't be saved."); const t = edEl(); if (t) t.value = t.value.replace(mark + '\n', ''); }
    };
    inp.addEventListener('cancel', () => { holdEd = false; ta.focus(); });
    inp.click();
  }
}
let lastEd = {};

function header(n) {
  const path = M.path(n);
  return `<header class="tt"><button class="ib" data-act="back">${ic('chevron-left')}</button><span class="ib">${ic(iconOf(n), n.iconOrange ? 'or' : '')}</span>
    <div class="tw"><h1>${esc(n.name)}</h1>${path.length ? `<div class="pth">${path.map(p => `<button data-page="${esc(p.id)}">${esc(p.name)}</button>`).join('<span class="ps">›</span>')}</div>` : ''}</div>
    ${M.canWrite(n) ? `<button class="ib" data-menu="${esc(n.id)}">${ic('ellipsis-vertical')}</button>` : ''}</header>`;
}

// Highlights band: ring, bar or cards (her pick per place, the phone's hlStyle).
function stat(v) {
  return `<div class="stat${v.warn ? ' warn' : ''}">${v.icon && !v.big ? ic(v.icon) : ''}<b>${esc(v.big)}</b><small>${esc(v.label)}</small></div>`;
}
function highlights(n) {
  const hs = M.highlightsOf(n).map(h => ({ h, v: M.hlValue(n, h) }));
  const first = hs[0], style = n.hlStyle || 'ring';
  if (style === 'ring') {
    const main = (first.h.ring || first.v.pct != null) ? (first.v.pct != null ? ring(first.v.pct) : `<span class="inf">${ic('infinity')}</span>`) + `<small>${esc(first.v.label)}</small>` : stat(first.v);
    const rest = hs.slice(1).map(({ h, v }) => h.ring && v.pct != null ? `<div class="stat">${ring(v.pct, 60)}<small>${esc(v.label)}</small></div>` : stat(v)).join('');
    return `<div class="band" data-band="${esc(n.id)}"><div class="main">${main}</div>${rest}</div>`;
  }
  const top = first.v.pct != null ? `<div class="hbar">${bar(first.v.pct)}<b>${first.v.pct}%</b></div>`
    : first.v.big ? `<div class="hbar"><b>${esc(first.v.big)}</b><small>${esc(first.v.label)}</small></div>` : `<div class="hbar">${ic('infinity')}</div>`;
  return `<div class="band col" data-band="${esc(n.id)}">${top}<div class="hrow${style === 'cards' ? ' cards' : ''}">${hs.slice(1).map(({ v }) => stat(v)).join('')}</div></div>`;
}

// Project tiles: bar, or a ring when she picks rings (per device, like every look).
let rings = localStorage.getItem('li.rings') === '1';
function tile(c) {
  const open = M.tasksIn(c).filter(t => t.pct < 100).length;
  const p = M.progressOfPage(c);
  const prog = p < 0 ? ic('infinity') : rings ? `<span class="tring">${ring(p, 34, false)}</span>` : bar(p);
  return `<button class="tl${c.star ? ' star' : ''}" data-page="${esc(c.id)}"><span class="tc">${open || ''}</span>${ic(iconOf(c), c.iconOrange ? 'or' : '')}<b>${esc(c.name)}</b>${prog}</button>`;
}
function smallTile(c) {
  const open = M.tasksIn(c).filter(t => t.pct < 100).length;
  return `<button class="tl sm${c.star ? ' star' : ''}" data-page="${esc(c.id)}"><span class="tc">${open || ''}</span>${ic(iconOf(c), c.iconOrange ? 'or' : '')}<b>${esc(c.name)}</b></button>`;
}

// Same order as the phone: highlights, pinned note, the page's text, project tiles, Now tasks, then the toggles.
function pagePage(n) {
  let h = header(n);
  // R135 (381): Claudinei's page: a plus to start something with Claudinei, Main and Questions.
  if (isClaudinei(n)) {
    claudLoad();
    h = h.replace('<header class="tt">', '<header class="tt">').replace(/(<\/header>)$/, `<button class="ib" data-x="cnew" title="New with Claudinei">${ic('plus')}</button>$1`);
    h += claudTabs();
    if (claud.tab === 1) return h + claudQuestions();
  }
  if (M.isDatabase(n)) return h + table(n);
  if (n.name === 'Task inbox' || n.name === 'Inbox') return h + inbox();
  if (n.is === 'day') return h + textArea(n, 'blocks', true);
  if (M.plain(n)) return h + textArea(n, n.name === 'Brain dump' && M.textOf(n.notes) && !M.textOf(n.blocks) ? 'notes' : 'blocks');
  const kidsAll = M.children(n.id).filter(c => c.is !== 'day' && !M.isDatabase(c));
  let projects = kidsAll.filter(c => M.isProject(c) && c.phase !== 'Cold' && c.phase !== 'Done');
  projects = sortProjects(n, projects);
  projects = [...projects.filter(p => p.star), ...projects.filter(p => !p.star)];
  const pages = kidsAll.filter(c => !M.isProject(c));
  const tasks = M.tasksIn(n), open = tasks.filter(t => t.pct < 100);
  if (HL.allowed(n) && n.hlStyle !== 'off') { const g = HL.grid(n, HL.forNode(n)); if (g) h += g + '<hr class="hline">'; }
  if (n.pinnedNote) h += `<div class="pin">${ic('pin')}<div class="txt">${md(n.pinnedNote)}</div></div>`;
  if (isClaudinei(n)) h += claudMain(n);
  if (!M.isProject(n) || M.textOf(n.blocks)) h += textArea(n, 'blocks');
  if (projects.length) h += `<div class="tiles" id="ptiles">${projects.map(p => tile(p).replace('<button ', `<button data-tkey="${esc(p.id)}" `)).join('')}</div>`;
  const now = M.sortTasks(open.filter(t => t.when === 'Now'));
  if (now.length) h += toggle(n.id + ':now', 'Now', now.length, now.map(t => taskRow(t)).join(''), 'alarm-clock');
  if (pages.length) h += toggle(n.id + ':pages', 'Pages', pages.length, pages.map(p => placeRow(p, '')).join(''), 'file-text');
  h += toggle(n.id + ':tasks', 'Tasks', open.length,
    (M.canWrite(n) ? `<label class="add">${ic('plus')}<input data-addtask="${esc(n.id)}" placeholder=""></label>` : '') + M.sortTasks(tasks.filter(t => !t.archived && showTask(t))).map(t => taskRow(t)).join(''), 'square-check');
  if ((n.resources || []).length) h += toggle(n.id + ':res', 'Resources', n.resources.length,
    `<div class="res">${n.resources.map(r => r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener">${ic(r.icon || 'link')}<span>${esc(r.name)}</span></a>` : `<div class="rw">${ic(r.icon || 'file')}<span>${esc(r.name)}</span></div>`).join('')}</div>`, 'book');
  h += toggle(n.id + ':notes', 'Notes', '', (sumOn(n) ? summaryCallout(n) : '') + textArea(n, 'notes'), 'notebook-pen');
  // 2.6: shared places have a Chat with the people they're shared with.
  if (M.accessOf(n)) {
    const msgs = M.chatOf(n.id);
    h += toggle(n.id + ':chat', 'Chat', msgs.length || '', `<div class="chat">${msgs.map(m => `<div class="msg${m.from === M.db.me.email ? ' me' : ''}"><small>${esc(m.from === M.db.me.email ? 'You' : m.name || m.from)} · ${esc(new Date(m.at).toLocaleString('en-GB', { day: 'numeric', month: 'numeric', hour: 'numeric', minute: '2-digit' }))}</small><div>${esc(m.text)}</div></div>`).join('')}
      <label class="add">${ic('send-horizontal')}<input data-chat="${esc(n.id)}" placeholder=""></label></div>`, 'message-circle');
  }
  return h;
}

function table(n) {
  return `<div style="overflow-x:auto"><table class="dbt"><tr>${(n.cols || []).map(c => `<th>${esc(c)}</th>`).join('')}</tr>${(n.rows || []).map(r => `<tr>${r.map(x => `<td>${md(x)}</td>`).join('')}</tr>`).join('')}</table></div>`;
}

function inbox() {
  const l = M.sortTasks([...M.db.tasks.values()].filter(t => !t.parent && !t.archived && !(t.places || []).length));
  return `<label class="add">${ic('plus')}<input data-addtask="" placeholder=""></label>` + l.map(t => taskRow(t)).join('');
}

// ---------- Home (3.4: pins, highlights, line, pinned callout, Starred 3 a line, then her tops in her order) ----------
const HOME_VIEWS = [['list', 'List'], ['list-tree', 'Groups'], ['tag', 'Chips'], ['layout-grid', 'Tiles']];
let homeView = Number(localStorage.getItem('li.homeView') || 3);
const HOME_NUMS = [['square-check', 'Open tasks'], ['folder', 'Projects'], ['file-text', 'Pages inside'], ['book', 'Resources'], ['eye-off', 'No numbers']];
const homeNumKind = () => Number(localStorage.getItem('li.homeNumber') || 0);
const homeLocked = () => localStorage.getItem('li.homeLocked') === '1';
function homeNum(n) {
  const k = homeNumKind();
  if (k === 1) return M.below(n.id).filter(M.isProject).length;
  if (k === 2) return M.below(n.id).filter(x => !M.isProject(x) && x.is !== 'day').length;
  if (k === 3) return (n.resources || []).length + M.below(n.id).reduce((s, x) => s + (x.resources || []).length, 0);
  if (k === 4) return 0;
  return M.plain(n) ? 0 : openCount(n);
}
// R90: shared pages show the people icon after their name.
const shareMark = n => M.db.me.owner && (M.db.shares[n.id] || []).length ? ic('users', 'shm') : '';
const homeOpen = id => localStorage.getItem('li.homeOpen.' + id) !== '0';
function homeRow(n, depth, parent) {
  const kids = M.children(n.id).filter(c => c.is !== 'day');
  const k = homeNum(n);
  return `<div class="hrow" data-tkey="${esc(n.id)}" data-par="${esc(parent)}" style="padding-left:${depth * 22}px">${homeLocked() ? '' : `<span class="grip">${ic('grip-vertical', 'faint')}</span>`}<button class="rw" data-page="${esc(n.id)}">${ic(iconOf(n), n.iconOrange ? 'or' : '')}<span class="rn">${esc(n.name)}${shareMark(n)}</span>${kids.length && homeView === 1 ? '' : `<em>${k || ''}</em>`}</button>${kids.length && homeView === 1 ? `<button class="ib" data-x="hopen:${esc(n.id)}">${ic(homeOpen(n.id) ? 'chevron-down' : 'chevron-right')}</button>` : ''}</div>`
    + (kids.length && homeView === 1 && homeOpen(n.id) ? kids.map(c => homeRow(c, depth + 1, n.id)).join('') : '');
}
function homePage() {
  const vb = `<div class="vbar">${HOME_VIEWS.map(([i, l], k) => `<button class="${k === homeView ? 'on' : ''}" data-hview="${k}" title="${l}">${ic(i)}</button>`).join('')}<button class="gap" data-x="hnum" title="Numbers on Home">${ic('hash')}</button><button class="gap" data-x="hlock" title="${homeLocked() ? 'Layout locked (tap to unlock)' : 'Layout unlocked (tap to lock)'}">${ic(homeLocked() ? 'lock' : 'lock-open')}</button></div>`;
  const home = M.tops().find(t => t.name === 'Home');
  const right = M.db.me.owner ? `<button class="ib" data-go="search" title="Search">${ic('search')}</button><button class="ib" data-x="hnew" title="New">${ic('plus')}</button>${home ? `<button class="ib" data-menu="${esc(home.id)}" title="More">${ic('ellipsis')}</button>` : ''}` : '';
  let h = title('Home', right);
  if (!M.db.me.owner) return h + `<div class="tiles">${M.sharedRoots().map(tile).join('')}</div>`;
  h += vb;
  if (home) {
    const inboxCount = [...M.db.tasks.values()].filter(t => !t.parent && !t.archived && t.pct < 100 && !t.when).length;
    h += `<div class="pins">${M.children(home.id).filter(c => c.name !== 'Inbox').map(c => `<button class="pinb" data-page="${esc(c.id)}">${ic(iconOf(c))}<span>${esc(c.name)}</span><em>${openCount(c) || ''}</em></button>`).join('')}
      <button class="pinb" data-act="taskinbox">${ic('inbox')}<span>Task inbox</span><em>${inboxCount || ''}</em></button></div>`;
    // R26, 710F: Home's highlights, a line, her pinned callout, then Starred (3 a line, R31).
    if (home.hlStyle !== 'off') { const g = HL.grid(home, HL.forNode(home)); if (g) h += g; }
    h += '<hr class="hline">';
    if ((home.pinnedNote || '').trim()) h += `<button class="pin hpin" data-x="hpinned">${ic('pin', 'or')}<div class="txt">${MD.inline(home.pinnedNote)}</div></button>`;
    const starred = [...M.db.pages.values()].filter(n => n.star && !M.isDatabase(n) && !n.archived);
    if (starred.length) h += `<div class="gh sth">${ic('star', 'or')}Starred</div><div class="stars">${starred.map(n => `<button class="star1" data-page="${esc(n.id)}">${ic(iconOf(n), n.iconOrange ? 'or' : '')}<span>${esc(n.name)}${shareMark(n)}</span></button>`).join('')}</div>`;
  }
  h += `<div id="homedl">`;
  for (const top of M.tops()) {
    if (top === home || !(top.name || '').trim() || top.archived) continue;
    const kids = M.children(top.id).filter(c => c.is !== 'day' && !c.archived && !(M.isProject(c) && (c.phase === 'Cold' || c.phase === 'Done')));
    if (homeView === 0) { h += homeRow(top, 0, ''); continue; }
    const grip = homeLocked() ? '' : `<span class="grip">${ic('grip-vertical', 'faint')}</span>`;
    if (homeView === 1) {
      h += `<div class="hgroup" data-tkey="${esc(top.id)}" data-par=""><div class="sh hsh">${grip}<button class="grow2 hshb" data-x="hopen:${esc(top.id)}">${ic(homeOpen(top.id) ? 'chevron-down' : 'chevron-right', 'cv')}${ic(iconOf(top))}<h2>${esc(top.name)}</h2><em>${homeNum(top) || ''}</em></button></div>${homeOpen(top.id) ? `<div class="hkids" data-kids="${esc(top.id)}">${kids.map(c => homeRow(c, 1, top.id)).join('')}</div>` : ''}</div>`;
      continue;
    }
    h += `<div class="hgroup" data-tkey="${esc(top.id)}" data-par=""><div class="hgh">${grip}<button class="gh gb" data-page="${esc(top.id)}">${esc(top.name)}</button></div>`;
    if (homeView === 2) h += `<div class="chips">${kids.map(c => `<button class="chip" data-page="${esc(c.id)}">${ic(iconOf(c))}${esc(c.name)}${shareMark(c)}${homeNum(c) ? `<em>${homeNum(c)}</em>` : ''}</button>`).join('')}</div>`;
    else h += `<div class="tiles small" data-kids="${esc(top.id)}">${kids.map(c => smallTile(c).replace('<button ', `<button data-tkey="${esc(c.id)}" `)).join('')}</div>`;
    h += '</div>';
  }
  h += '</div>';
  const rc = M.recents();
  for (const [k, t, icon] of [['opened', 'Opened', 'history'], ['edited', 'Edited', 'pen-line'], ['created', 'Created', 'plus']])
    if (rc[k].length) h += toggle('home:' + k, t, rc[k].length, rc[k].map(p => placeRow(p, '')).join(''), icon);
  return h;
}
/** Her order of pages under one parent ('' = the top level), after a drag. */
function setOrder(parent, ids) { ids.forEach((id, i) => { const n = M.db.pages.get(id); if (!n) return; n.order = { ...(n.order || {}), [parent]: i }; M.touchPage(n); }); M.reindex(); }
function homeDrag() {
  if (homeLocked()) return;
  const box = $('#homedl'); if (!box) return;
  const sel = homeView === 0 ? '.hrow[data-par=""]' : '.hgroup';
  dragList(box, sel, (from, to) => { const ids = [...box.querySelectorAll(sel)].map(r => r.dataset.tkey); const x = ids.indexOf(from), y = ids.indexOf(to); ids.splice(x, 1); ids.splice(y, 0, from); setOrder('', ids); draw(); });
  box.querySelectorAll('[data-kids]').forEach(k => {
    const par = k.dataset.kids, rs = homeView === 1 ? `.hrow[data-par="${CSS.escape(par)}"]` : '[data-tkey]';
    dragList(k, rs, (from, to) => { const ids = [...k.querySelectorAll(rs)].map(r => r.dataset.tkey); const x = ids.indexOf(from), y = ids.indexOf(to); ids.splice(x, 1); ids.splice(y, 0, from); setOrder(par, ids); draw(); }, homeView === 3);
  });
}
// ---------- Summary of a page's notes (R2, 744) ----------
const SUM_LEVELS = [['short', 'Short'], ['detailed', 'Detailed'], ['deep', 'Deep']];
const sumCfg = n => { try { return n.sum ? JSON.parse(n.sum) : null; } catch (e) { return null; } };
const sumOn = n => { const c = sumCfg(n); return !!(c && c.on); };
function summaryCallout(n) {
  const c = sumCfg(n), open = localStorage.getItem('li.sumOpen.' + n.id) !== '0', fb = (c && c.feedback) || [];
  const lines = open && (n.sumText || '').trim() ? n.sumText.split(/\r?\n/).map(l => { l = l.trim(); if (!l) return '<div class="sp"></div>'; const b = /^[-*•] /.test(l), hd = l.startsWith('#'); if (b) l = l.slice(2).trim(); if (hd) l = l.replace(/^#+\s*/, ''); return `<div class="sml${hd ? ' hd' : ''}">${b ? '<span>•</span>' : ''}<span>${MD.inline(l)}</span></div>`; }).join('') + (n.sumAt ? `<div class="sma">${dayTime(n.sumAt)}</div>` : '') : '';
  return `<div class="sumbox"><div class="smh"><button class="grow2" data-x="sumopen:${esc(n.id)}">${ic('sparkle', 'or')}<b>Summary</b></button><span class="smlv">${esc((SUM_LEVELS.find(x => x[0] === ((c && c.level) || 'short')) || SUM_LEVELS[0])[1])}</span>${fb.length ? ic(fb.every(f => f.readAt) ? 'eye' : 'eye-closed', fb.every(f => f.readAt) ? 'or' : 'faint') : ''}<button class="ib" data-x="sumfb:${esc(n.id)}" title="Feedback on the summary">${ic('message-square-plus', 'g1')}</button><button class="ib" data-x="sumset:${esc(n.id)}" title="Summary settings">${ic('settings-2', 'g1')}</button><button class="ib" data-x="sumopen:${esc(n.id)}">${ic(open ? 'chevron-down' : 'chevron-right', 'g1')}</button></div>${lines}</div>`;
}
function summarySettings(n) {
  const c0 = sumCfg(n) || {};
  const x = { on: c0.on == null ? true : !!c0.on, level: c0.level || 'short', freq: c0.freq || 'times', times: (c0.times && c0.times.length ? [...c0.times] : ['08:00', '20:00']), every: c0.every || 4, from: c0.from || '08:00', until: c0.until || '22:00', instructions: c0.instructions || '' };
  const read = a => { x.instructions = a.root.querySelector('#sumins').value; a.root.querySelectorAll('[data-sumt]').forEach(i => { x.times[Number(i.dataset.sumt)] = i.value; }); const f = a.root.querySelector('#sumfrom'); if (f) { x.from = f.value; x.until = a.root.querySelector('#sumuntil').value; } };
  popup('Summary', {
    render: () => `<div class="tpills two">${[['on', 'On'], ['off', 'Off']].map(([k, l]) => `<button class="tpill${(k === 'on') === x.on ? ' on' : ''}" data-v="on:${k}">${l}</button>`).join('')}</div>
      <div class="plab">How long</div><div class="tpills">${SUM_LEVELS.map(([k, l]) => `<button class="tpill${x.level === k ? ' on' : ''}" data-v="lv:${k}">${l}</button>`).join('')}</div>
      <div class="plab">How often</div><div class="tpills two">${[['times', 'Times a day'], ['hours', 'Every few hours']].map(([k, l]) => `<button class="tpill${x.freq === k ? ' on' : ''}" data-v="fq:${k}">${l}</button>`).join('')}</div>
      ${x.freq === 'times' ? x.times.map((t, i) => `<div class="swr"><span>${['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth'][i] || ''}</span><input type="time" class="cdate" data-sumt="${i}" value="${esc(t)}"><button class="ib" data-v="tx:${i}">${ic('x', 'faint')}</button></div>`).join('') + `<button class="addb" data-v="tadd">${ic('plus', 'or')}<span>Add a time</span></button>`
        : `<div class="swr"><span>Every</span><button class="pm" data-v="ev:-1">${ic('minus')}</button><b>${x.every}</b><button class="pm" data-v="ev:1">${ic('plus')}</button><span>hours</span></div><div class="swr"><span>From</span><input type="time" class="cdate" id="sumfrom" value="${esc(x.from)}"></div><div class="swr"><span>Until</span><input type="time" class="cdate" id="sumuntil" value="${esc(x.until)}"></div>`}
      <div class="plab">How this summary should be done</div><textarea class="hin" id="sumins" rows="3">${esc(x.instructions)}</textarea>`,
    onClick: (v, el, a) => {
      read(a);
      const [k, w] = v.split(':');
      if (k === 'on') x.on = w === 'on'; else if (k === 'lv') x.level = w; else if (k === 'fq') x.freq = w;
      else if (k === 'tx') x.times.splice(Number(w), 1); else if (k === 'tadd') x.times.push('12:00');
      else if (k === 'ev') x.every = Math.max(1, Math.min(12, x.every + Number(w)));
      a.paint();
    },
    onOk: a => { read(a); const c = { ...x, instructions: x.instructions.trim() }; if (c0.feedback) c.feedback = c0.feedback; n.sum = JSON.stringify(c); M.touchPage(n); after(); },
  });
}
function summaryFeedback(n) {
  const c = sumCfg(n) || { on: true }, fb = c.feedback || [];
  popup('Feedback on the summary', {
    render: () => fb.map(f => `<div class="fbi">${ic(f.readAt ? 'eye' : 'eye-closed', f.readAt ? 'or' : 'faint')}<div><div>${esc(f.text)}</div>${f.reply ? `<div class="g1">${esc(f.reply)}</div>` : ''}</div></div>`).join('') + `<textarea class="hin" id="sumfbt" rows="3" placeholder="What to change"></textarea>`,
    onOk: a => { const t = a.root.querySelector('#sumfbt').value.trim(); if (!t) return; fb.push({ text: t, at: Date.now() }); c.feedback = fb; n.sum = JSON.stringify(c); M.touchPage(n); after(); },
  });
}

// ---------- Today (3.4, the phone's TodayActivity: 223C head, her sections in her order) ----------
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const isoDay = (d = new Date()) => d.toLocaleDateString('sv');
// R220: her day runs until 5 AM.
const pageNow = () => new Date(Date.now() - 5 * 36e5);
const pageToday = () => isoDay(pageNow());
// R226: an earlier day the daily runs wrote for (null = today).
let todayShowing = null;
const pastDay = { today: null, news: null };
function dayFile(kind) {
  if (!todayShowing) return kind === 'news' ? F.feed.news : F.feed.today;
  const l = F.days[kind];
  if (!l) { F.loadDays(kind).then(() => { if (view.name === 'today' && F.days[kind]) draw(); }); return null; }
  const it = l.find(x => x.date === todayShowing);
  if (!it) return {};
  if (!it.data) { F.loadDay(it).then(() => { if (view.name === 'today') draw(); }); return null; }
  return it.data;
}
function neboMissed() {
  if (todayShowing || new Date().getHours() < 11) return false;
  const t = F.feed.today, nb = t && t.nebo;
  const when = nb ? nb.checked || t.made : null;
  if (!when || when.length < 10) return true;
  if (when.startsWith(isoDay())) return false;
  const d = new Date(when);
  return isNaN(d) || isoDay(d) !== isoDay();
}
function isoWhen(iso) {
  if (!iso || iso.length < 10) return '';
  const d = new Date(iso.length < 16 ? iso.slice(0, 10) + 'T12:00' : iso);
  if (isNaN(d)) return iso.slice(0, 16).replace('T', ' ');
  return iso.length < 16 ? d.getDate() + ' ' + MON[d.getMonth()] : d.getDate() + ' ' + MON[d.getMonth()] + ' ' + compactTime(d, true);
}
function todayHead() {
  const d = todayShowing ? new Date(todayShowing + 'T12:00') : pageNow();
  const st = F.neboState(), bad = st === 'problem' || neboMissed();
  const col = bad ? 'or' : st === 'ok' ? '' : 'g4';
  let h = `<header class="tt thead"><button class="when" data-x="tday"><b class="${todayShowing ? 'or' : ''}">${d.toLocaleDateString('en-GB', { weekday: 'long' })}</b><span class="dm">${d.getDate()}/${d.getMonth() + 1}</span>${ic('chevron-down', 'g1 sm')}</button>
    <button class="ib" data-x="ttop" title="Jump to top">${ic('chevron-up')}</button><button class="ib" data-x="tbottom" title="Jump to bottom">${ic('chevron-down')}</button>
    <button class="ib aa${LK.get().isBig ? ' on' : ''}" data-act="aa" title="${LK.get().isBig ? 'Big text off' : 'Big text on'}">${ic('a-large-small')}</button>
    <button class="ib nebo ${col}" data-x="nebo" title="Nebo">${ic(bad ? 'nebo-problem' : 'nebo-ok')}</button>
    <button class="ib" data-act="todaylayout" title="Today's sections">${ic('sliders-horizontal')}</button></header>`;
  const nb = F.feed.today && F.feed.today.nebo;
  if (nb && st !== 'none') h += F.list(nb, 'items').map(x => `<div class="line ${col}">${ic(bad ? 'nebo-problem' : 'nebo-ok')}<span>${esc(x)}</span></div>`).join('');
  return h;
}
function neboInfo() {
  const t = F.feed.today || {}, nb = t.nebo || {};
  sheet(`<div class="gh">Nebo</div>
    <div class="row">${ic('refresh-cw')}<span>Last synced</span><em>${F.feed.at ? esc(isoWhen(new Date(F.feed.at).toISOString())) : ''}</em></div>
    <div class="row">${ic('eye')}<span>Last looked at</span><em>${esc(isoWhen(nb.checked || t.made))}</em></div>
    <div class="row">${ic('pen-line')}<span>Last changes</span><em>${esc(isoWhen(nb.noteEdited || nb.edited))}</em></div>`, () => {});
}
function pickDay() {
  const cur = todayShowing || pageToday();
  popup('Day', {
    top: `<div class="pad"><input type="date" id="tdaypick" value="${cur}" max="${isoDay()}"></div><div class="pad"><button class="chip" data-v="today">${ic('calendar-check')}Today</button></div>`,
    onClick: v => { if (v === 'today') { todayShowing = null; document.querySelector('.sheet.pop').remove(); draw(); } },
    onOk: api => { const v = api.root.querySelector('#tdaypick').value; todayShowing = !v || v === pageToday() ? null : v; draw(); },
  });
}

// Cards (710A): the same cards as every page; the orange Check in with Cacu under them when it's due (R96, R109, R219).
function todayCardsHtml() {
  let h = HL.grid(null, HL.todayCards());
  if (CA.due() && !todayShowing) h += `<button class="cacub" data-x="checkin">${ic('message-circle-heart')}<span>Check in with Cacu</span></button>`;
  return h;
}

// R168 (3.4, drawing 132): the week laid out like the calendar.
function weekItems(d0) {
  const until = new Date(d0); until.setDate(until.getDate() + 7);
  const wk = K.extraIds(), shown = K.shownIds(), seen = new Set(), out = [];
  const starts = []; for (let i = 0; i < 8; i++) { const x = new Date(d0); x.setDate(x.getDate() + i); starts.push(x.getTime()); }
  for (let i = 0; i < 7; i++) for (const e of K.cal.events.get(K.dayKey(new Date(starts[i]))) || []) {
    if (!(wk.length ? wk.includes(e.cal) : shown.includes(e.cal))) continue;
    const key = e.cal + '|' + e.id + '|' + e.start.getTime();
    if (seen.has(key)) continue; seen.add(key);
    const b = e.start.getTime(), en = e.end.getTime();
    if (en <= starts[0] || b >= starts[7]) continue;
    let from = 0, to = 6;
    for (let k = 0; k < 7; k++) if (b < starts[k + 1]) { from = k; break; }
    const last = Math.max(b, en - 1);
    for (let k = 6; k >= 0; k--) if (last >= starts[k]) { to = k; break; }
    out.push({ e, from, to: Math.max(from, to) });
  }
  return out;
}
function weekTime(w) {
  const e = w.e;
  if (e.allDay) return '';
  const s = compactTime(e.start, true), en = compactTime(e.end, true);
  if (w.from !== w.to) return WD[e.start.getDay()] + ' ' + s + '–' + WD[e.end.getDay()] + ' ' + en;
  if (e.end <= e.start) return s;
  const same = s.slice(-2) === en.slice(-2);
  return (same ? s.replace(/ [AP]M$/, '') : s) + '–' + en;
}
function weekEv(w, span) {
  const r = matchRule('cal', w.e);
  const css = r ? (r.keepCal ? lookCss(r) + ';background:var(--wk)' : lookCss(r)) : '';
  const t = weekTime(w);
  return `<div class="wev2${span ? ' span' : ''}" data-x="wkopen" style="${span ? `grid-column:${w.from + 1} / ${w.to + 2};` : ''}${css}"><b>${esc(w.e.title)}</b>${t ? `<small>${esc(t)}</small>` : ''}</div>`;
}
function weekHtml() {
  const d0 = pageNow(); d0.setHours(0, 0, 0, 0);
  const d7 = new Date(d0); d7.setDate(d7.getDate() + 8);
  if (!K.cal.error && !K.cal.loading && (!K.cal.from || K.cal.from > d0 || K.cal.to < d7)) K.load(d0, d7).then(() => { if (view.name === 'today') draw(); });
  let nums = '', cols = '';
  const items = weekItems(d0);
  for (let i = 0; i < 7; i++) {
    const d = new Date(d0); d.setDate(d.getDate() + i);
    const wkend = d.getDay() === 0 || d.getDay() === 6, nm = i > 0 && d.getDate() === 1;
    nums += `<div class="wn${nm ? ' nm' : ''}"><span>${i === 0 ? '<i class="tdot"></i>' : nm ? d.getDate() + ' ' + MON[d.getMonth()] : d.getDate()}</span><u class="${wkend ? 'we' : ''}"></u></div>`;
    cols += `<div class="wc${nm ? ' nm' : ''}">${items.filter(w => w.from === i && w.to === i).map(w => weekEv(w, false)).join('')}</div>`;
  }
  // Events over more than one day: lanes on top, each drawn once across its days.
  const lanes = [];
  for (const w of items.filter(w => w.from !== w.to)) {
    let fit = lanes.find(l => l.every(o => w.to < o.from || w.from > o.to));
    if (!fit) { fit = []; lanes.push(fit); }
    fit.push(w);
  }
  return `<div class="week2">${K.cal.error === 'reconnect' ? errLine('reconnect') : ''}<div class="wg">${nums}</div>${lanes.map(l => `<div class="wg lane">${l.map(w => weekEv(w, true)).join('')}</div>`).join('')}<div class="wg">${cols}</div></div>`;
}

// R227: notes pinned on Today, written right here.
const PINS = 'todaypins';
const pinnedNotes = () => [...M.db.pages.values()].filter(n => (n.parents || []).includes(PINS) && !n.archived);
function pinnedHtml() {
  return pinnedNotes().map(n => `<div class="pinbox"><div class="ph2">${ic('pin')}<span class="grow"></span><button class="ib sm" data-x="unpin:${esc(n.id)}" title="Unpin this note">${ic('x', 'g1')}</button></div>${textArea(n, 'blocks')}</div>`).join('');
}

// R212: pinned and Urgent tasks.
function topOf(list) { const ids = new Set(list.map(t => t.id)); return list.filter(t => !(t.parent && ids.has(t.parent))); }

// R217: new client appointments, from the calendars the website reads (BLOCK APT and Acuity bookings).
const clientKey = 'li.clients';
function clientState() { return JSON.parse(localStorage.getItem(clientKey) || '{"seen":[],"started":false,"pending":[]}'); }
function clientScan() {
  if (!K.cal.calendars.length || !K.cal.from) return;
  const st = clientState(), now = Date.now() - 36e5, names = new Map(K.cal.calendars.map(c => [c.id, (c.summaryOverride || c.summary || '').toLowerCase()]));
  const seen = new Set(st.seen), here = new Set();
  let ch = false;
  for (const l of K.cal.events.values()) for (const e of l) {
    if (e.start.getTime() < now) continue;
    const d = (e.note || '').toLowerCase(), cal = names.get(e.cal) || '';
    if (!((d.includes('acuity') && e.title.indexOf(':') > 0) || cal.includes('apt'))) continue;
    const id = e.cal + '|' + e.id;
    if (here.has(id)) continue; here.add(id);
    if (!st.started || seen.has(id)) continue;
    st.pending.push({ id, name: e.title.indexOf(':') > 0 ? e.title.slice(0, e.title.indexOf(':')).trim() : e.title.trim(), begin: e.start.getTime() });
    seen.add(id); ch = true;
  }
  if (!st.started || ch || [...here].some(x => !seen.has(x))) { here.forEach(x => seen.add(x)); st.seen = [...seen].slice(-3000); st.started = true; localStorage.setItem(clientKey, JSON.stringify(st)); }
}
const dayTime = ms => { const d = new Date(ms); return WD[d.getDay()] + ' ' + d.getDate() + '/' + (d.getMonth() + 1) + ' ' + compactTime(d, true); };
function clientsRows() {
  return clientState().pending.map(o => `<div class="frow">${ic('calendar-plus', 'or')}<span class="fc"><b>${esc(o.name)}</b><span>${esc(dayTime(o.begin))}</span></span><button class="ib" data-x="clientok:${esc(o.id)}" title="Seen">${ic('check')}</button></div>`);
}

// R180, R181, R224: Budget-Inator's summary (numbers only, no currency signs).
const MONEY_KINDS = ['bill-short', 'overspent', 'review', 'rta-negative', 'money-in', 'bills'];
const MONEY_NAMES = ['Bills not covered', 'Overspent envelopes', 'Transactions to review', 'Ready to assign below zero', 'Money that came in', 'Bills due this week'];
let moneyAsked = false;
const money = () => JSON.parse(localStorage.getItem('li.money') || '{}');
const moneyHidden = () => new Set(JSON.parse(localStorage.getItem('li.moneyHidden') || '[]'));
const moneySeen = () => new Set(JSON.parse(localStorage.getItem('li.moneySeen') || '[]'));
const amount = c => { const a = Math.abs(c || 0); return (c < 0 ? '-' : '') + (a % 100 === 0 ? (a / 100).toLocaleString('en-US') : (a / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })); };
const dueWords = s => { if (!s || s.length < 10) return s || ''; const d = new Date(s.slice(0, 10) + 'T12:00'); return 'Due ' + WD[d.getDay()] + ' ' + d.getDate() + '/' + (d.getMonth() + 1); };
function moneyRows() {
  if (!moneyAsked && M.db.me.owner) { moneyAsked = true; C.sharedJson('shared/budget-inator-summary').then(j => { if (j) { const s = JSON.stringify(j); if (s !== localStorage.getItem('li.money')) { localStorage.setItem('li.money', s); if (view.name === 'today') draw(); } } }).catch(() => {}); }
  const s = money(), hid = moneyHidden(), seen = moneySeen(), rows = [];
  const row = (icon, icol, t, sub, amt, acol, extra = '') => `<div class="frow">${ic(icon, icol)}<span class="fc"><b>${esc(t)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</span>${amt != null ? `<b class="amt ${acol}">${esc(amt)}</b>` : ''}${extra}</div>`;
  if (!hid.has('money-in')) for (const o of s.moneyIn || []) {
    const key = 'in' + (o.id || (o.from || '') + (o.amount || 0) + (o.date || ''));
    if (seen.has(key)) continue;
    let sub = o.account || '';
    if ((o.date || '').length >= 10) { const d = new Date(o.date.slice(0, 10) + 'T12:00'); sub = (sub ? sub + ' · ' : '') + WD[d.getDay()] + ' ' + d.getDate() + '/' + (d.getMonth() + 1); }
    rows.push(row('hand-coins', '', o.from || 'Money in', sub, amount(o.amount), '', `<button class="ib" data-x="moneyok:${esc(key)}" title="Seen">${ic('check')}</button>`));
  }
  for (const o of s.warnings || []) {
    if (hid.has(o.kind)) continue;
    const rv = o.kind === 'review';
    rows.push(row(rv ? 'list-checks' : 'triangle-alert', rv ? '' : 'or', o.text || '', dueWords(o.due), o.amount != null ? amount(o.amount) : null, 'or'));
  }
  if (!hid.has('bills')) for (const o of s.bills || []) rows.push(row(o.icon || 'receipt', '', o.name || '', dueWords(o.due), amount(o.amount), o.short > 0 ? 'or' : ''));
  return rows;
}

// Mail (2.7 icons Tia picked, R154 her rules' icons; packages: only passed customs, delivered and shipped).
const MAIL_ICON = { shipped: 'mail-shipped', out_for_delivery: 'truck', delivered: 'mail-delivered', customs: 'stamp', return: 'mail-return', bill: 'receipt', bill_due: 'mail-receipt-due', money_in: 'mail-coin', bank_alert: 'mail-piggy-broken', security: 'shield-alert', appointment: 'stethoscope', health: 'heart-pulse', service_outage: 'mail-globe-off', br_legislative: 'mail-br-paper', br_gov: 'mail-br-block' };
const MAIL_SEED = [{ f: 'From', m: 'carloscunhaf|Carlos (Alves da )?Cunha|Cacu', i: 'glasses', o: false }, { f: 'From', m: 'taorminaholding|Taormina|Oasis', i: 'siren', o: true }];
function mailRules() { return mailR.rules == null ? MAIL_SEED : mailR.rules; }
function mailRule(o) {
  for (const r of mailRules().concat(mailR.fromWords || [])) {
    const what = /^subject$/i.test(r.f || '') ? o.subject || o.gist || '' : o.from || '';
    try { if (new RegExp(r.m, 'i').test(what)) return r; } catch (e) { /* her rule isn't a valid regex */ }
  }
  return null;
}
function packageIcon(status) { const s = String(status || '').toLowerCase(); return s.includes('customs') ? 'stamp' : s.includes('delivered') && !s.includes('out for') ? 'mail-delivered' : s.includes('shipped') ? 'mail-shipped' : null; }
const packageCount = f => F.list(f, 'packages').filter(o => packageIcon(o.status)).length;
function mailRows(f) {
  const pk = F.list(f, 'packages').filter(o => packageIcon(o.status)).map(o => feedRow(packageIcon(o.status), o.item, o.status, o.link));
  const ml = F.list(f, 'mail').map(o => {
    let icon = MAIL_ICON[o.kind] || 'mail', or = o.kind === 'bill_due' || o.kind === 'bank_alert';
    const r = mailRule(o);
    if (r && r.i) { icon = r.i; or = !!r.o; }
    return feedRow(icon, o.from, o.gist, o.link, or ? 'or' : '');
  });
  return pk.join('') + ml.join('');
}

// People's Forum (R35 month under the day, R36 weeks, R37 Add / gray Remove).
function forumHave(o) {
  const l = K.cal.events.get((o.date || '').slice(0, 10)) || [];
  const want = String(o.title || '').trim().toLowerCase();
  return l.find(e => String(e.title || '').trim().toLowerCase() === want) || null;
}
function forumRow(o) {
  const ds = o.date || '', d = new Date(ds.slice(0, 10) + 'T12:00');
  const body = `<span class="fd"><small>${WD[d.getDay()] || ''}</small><b>${ds.length >= 10 ? Number(ds.slice(8, 10)) : ''}</b><small class="mo">${isNaN(d) ? '' : MONTH[d.getMonth()]}</small></span><span class="fc"><b>${esc(o.title)}</b><span>${esc((o.start || '') + (o.place ? ' · ' + o.place : ''))}</span></span>`;
  const have = forumHave(o);
  const data = esc(JSON.stringify({ t: o.title || '', d: ds.slice(0, 10), s: o.start || '', e: o.end || '', p: o.place || '', l: o.link || '', w: o.weeks || 1 }));
  const btn = !M.db.me.owner ? '' : have ? `<button class="chip gray" data-x="fremove" data-f="${data}">${ic('x')}Remove</button>` : `<button class="chip" data-fadd="${data}">${ic('plus')}Add</button>`;
  return `<div class="frow forum">${safeUrl(o.link) ? `<a href="${esc(o.link)}" target="_blank" rel="noopener">${body}</a>` : body}${btn}</div>`;
}

let weatherAsked = false;
function todayPage() {
  let h = todayHead();
  if (!F.feed.loaded && !F.feed.error && !F.feed.loading) F.load().then(() => { if (view.name === 'today') draw(); });
  if (!F.news.loaded && M.db.me.owner) { F.news.loaded = true; F.loadNews().then(() => { if (view.name === 'today') draw(); }); }
  if (F.feed.error === 'reconnect') h += errLine('reconnect');
  if (!weatherAsked) { weatherAsked = true; F.loadWeather().then(ch => { if (ch && view.name === 'today') draw(); }); }
  clientScan();
  const hid = todayHidden(), f = dayFile('today'), nf = dayFile('news'), ti = isoDay();
  const S = {
    cards: () => todayCardsHtml(),
    pinned: () => pinnedHtml(),
    claude: () => { if (!A.ask.loaded) { loadAsk(); return ''; } const n = A.unread(); return n ? `<button class="callout" data-go="ask"><span class="ah">${ic('sparkle', 'or')}<b>Claudinei</b></span><span>${n === 1 ? '1 new answer' : n + ' new answers'}</span></button>` : ''; },
    week: () => toggle('today:week', 'This week', '', weekHtml(), 'calendar'),
    urgent: () => {
      const l = M.sortTasks([...M.db.tasks.values()].filter(t => !t.archived && t.pct < 100 && t.pinned && t.importance === 'Urgent' && !M.waiting(t)));
      return l.length ? toggle('today:urgent', 'Pinned and urgent', l.length, topOf(l).map(t => taskRow(t)).join(''), 'pin') : '';
    },
    clients: () => { const r = clientsRows(); return r.length ? toggle('today:clients', 'New client appointments', r.length, r.join(''), 'calendar-plus') : ''; },
    money: () => { const r = moneyRows(); return r.length ? toggle('today:money', 'Money', r.length, r.join(''), 'wallet') : ''; },
    now: () => {
      const now = M.sortTasks([...M.db.tasks.values()].filter(t => !t.archived && t.pct < 100 && t.when === 'Now' && !M.waiting(t)));
      if (!now.length && !drag) return '';
      return `<div data-dropwhen="Now">${toggle('today:now', 'Now', now.length, topOf(now).map(t => taskRow(t)).join(''), 'alarm-clock', `<button class="ib" data-x="nownew" title="New task for Now">${ic('plus')}</button>`)}</div>`;
    },
    workingOn: () => { const st = [...M.db.pages.values()].filter(n => n.star && M.isProject(n)); return st.length ? toggle('today:working', 'Working on', st.length, `<div class="tiles">${st.map(tile).join('')}</div>`, 'star') : ''; },
    mail: () => { const n = F.list(f, 'mail').length + packageCount(f); return n ? `<div data-feedpage="today">${toggle('today:mail', 'New mail', n, mailRows(f), 'mail')}</div>` : ''; },
    forum: () => { const fo = F.list(f, 'forum').filter(o => (o.date || '') >= ti); return fo.length ? toggle('today:forum', "People's Forum", fo.length, fo.map(forumRow).join(''), 'users') : ''; },
    news: () => { const ns = F.list(nf, 'items'); return ns.length ? `<div data-feedpage="news">${toggle('today:news', 'News', ns.length, newsBlock(ns, 'today:'), 'newspaper')}</div>` : ''; },
    journal: () => {
      const j = generalJournal(); if (!j) return '';
      const iso = todayShowing || pageToday();
      const day = dayEntry(j, iso);
      return `<div class="jbox"><div class="jh">${ic('notebook-pen')}<b>Journal</b></div>${day ? textArea(day, 'blocks', true) : `<div class="txt lined" data-newday="${esc(j.id)}" data-iso="${iso}"><p>&nbsp;</p></div>`}</div>`;
    },
  };
  for (const k of todayOrder()) if (!hid.has(k) && S[k]) h += S[k]();
  return h;
}

function journalNodes() { return [...M.db.pages.values()].filter(n => n.is === 'journal'); }
function generalJournal() { const js = journalNodes(); return js.find(j => (j.name || '').startsWith('General')) || js[0]; }
function dayEntry(j, iso) { return j && M.children(j.id).concat([...M.db.pages.values()].filter(n => (n.parents || []).includes(j.id) && n.is === 'day')).find(d => d.is === 'day' && (d.name || '').startsWith(iso)); }
function newDay(j, iso) { const d = new Date(iso + 'T12:00'); return M.addPage(iso + ' ' + WD[d.getDay()], 'day', j.id); }
const safeUrl = u => typeof u === 'string' && u.startsWith('https://');
function feedRow(icon, t, sub, link, cls = '') {
  const inner = `${ic(icon, cls)}<span class="fc"><b>${esc(t)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</span>`;
  return safeUrl(link) ? `<a class="frow" href="${esc(link)}" target="_blank" rel="noopener">${inner}</a>` : `<div class="frow">${inner}</div>`;
}
// Add a People's Forum event to her calendar: the event screen opens filled in, she picks the calendar and saves.
function addForum(o) {
  newEvent(o.d);
  const at = (t, h) => { const d = new Date(o.d + 'T' + (t || h)); return isNaN(d) ? new Date(o.d + 'T' + h) : d; };
  evForm.title = o.t; evForm.where = o.p; evForm.note = safeUrl(o.l) ? o.l : '';
  evForm.start = at(o.s, '10:00'); evForm.end = o.e ? at(o.e, '12:00') : new Date(evForm.start.getTime() + 2 * 36e5);
  if (!o.s) evForm.allDay = true;
}

// ---------- Cacu (R109-R126, R210, drawing 884): last check-in, the month calendar, the things to pay back ----------
const CACU_CHIPS = ['Not asked', 'Asked', 'Paid', 'Future', 'All'];
const cacu = { chip: 0, ticked: new Set(), view: null, items: null, loading: false, error: null, at: 0 };
function cacuIds(kind) {
  const ids = new Set();
  const add = key => { const c = K.byKey(key); if (c) ids.add(c.id); };
  if (kind === 'view') {
    const pi = Number(M.setting('cacu.profile', -2)), profs = calProfiles();
    let p = pi >= 0 && pi < profs.length ? profs[pi] : pi === -1 ? null : profs.find(x => (x.name || '').trim().toLowerCase() === 'cacu');
    if (p) (p.cals || []).forEach(add); else K.shownIds().forEach(id => ids.add(id));
  } else {
    if (!CA.srcKey()) return cacuIds('view');
    add(CA.srcKey());
    if (CA.byCalendar()) { add(CA.askedKey()); add(CA.paidStatusKey()); }
  }
  return [...ids];
}
function calProfiles() { try { const v = M.setting('profiles', '[]', 'cal'); return (typeof v === 'string' ? JSON.parse(v) : v) || []; } catch (e) { return []; } }
async function cacuLoad() {
  if (cacu.loading) return;
  cacu.loading = true;
  try {
    const t0 = new Date(); t0.setHours(0, 0, 0, 0);
    const vs = new Date(t0.getFullYear(), t0.getMonth() - 6, 1), ve = new Date(t0.getFullYear(), t0.getMonth() + 13, 1);
    if (!K.cal.calendars.length) await K.fetchEvents([], t0, t0);
    cacu.view = await K.fetchEvents(cacuIds('view'), vs, ve);
    cacu.items = await K.fetchEvents(cacuIds('items'), new Date(t0.getTime() - 400 * 864e5), new Date(t0.getTime() + 400 * 864e5));
    cacu.error = null; cacu.at = Date.now();
  } catch (e) { cacu.error = e.message; }
  finally { cacu.loading = false; }
  if (view.name === 'cacu') draw();
}
function cacuStatus(e) {
  if (CA.byCalendar()) { const a = K.byKey(CA.askedKey()), p = K.byKey(CA.paidStatusKey()); return a && e.cal === a.id ? CA.ASKED : p && e.cal === p.id ? CA.PAID : CA.NOT_ASKED; }
  return null;
}
function cacuItems() {
  const t0 = new Date(); t0.setHours(0, 0, 0, 0);
  const cut = t0.getTime() + 32 * 864e5, st = CA.statuses(), c = CACU_CHIPS[cacu.chip];
  const out = [];
  for (const e of cacu.items || []) {
    const it = CA.item(e);
    const cs = cacuStatus(e);
    if (cs != null) { it.status = cs; const m = /(Asked|Paid) on (\d{4}-\d{2}-\d{2})/.exec(e.note || ''); if (m) it.statusAt = new Date(m[2] + 'T12:00').getTime(); }
    else { const o = st[it.key]; it.status = o ? o.s || '' : ''; it.statusAt = o ? o.at || 0 : 0; }
    const future = e.start.getTime() >= cut;
    if (c === 'Not asked' && (future || it.status !== CA.NOT_ASKED)) continue;
    if (c === 'Asked' && it.status !== CA.ASKED) continue;
    if (c === 'Paid' && it.status !== CA.PAID) continue;
    if (c === 'Future' && (!future || it.status === CA.PAID)) continue;
    out.push(it);
  }
  const up = cacu.chip === 0 || cacu.chip === 3;
  return out.sort((a, b) => (a.ev.start - b.ev.start) * (up ? 1 : -1));
}
function cacuMonths() {
  const t0 = new Date(); t0.setHours(0, 0, 0, 0);
  const by = new Map();
  for (const e of cacu.view || []) {
    const d = new Date(e.start.getFullYear(), e.start.getMonth(), e.start.getDate());
    const last = e.allDay ? new Date(e.end.getTime() - 1) : e.end;
    for (let k = 0; k < 62 && d <= last; k++, d.setDate(d.getDate() + 1)) { const key = K.dayKey(d); if (!by.has(key)) by.set(key, []); by.get(key).push(e); }
  }
  let h = '';
  for (let k = -6; k <= 12; k++) {
    const m = new Date(t0.getFullYear(), t0.getMonth() + k, 1), y = m.getFullYear(), mo = m.getMonth();
    h += `<div class="cmh"${k === 0 ? ' id="cacunow"' : ''}><span class="g1">${y} </span><b>${MONTH[mo]}</b></div>`;
    const lead = m.getDay(), len = new Date(y, mo + 1, 0).getDate(), cells = Math.ceil((lead + len) / 7) * 7;
    for (let i = 0; i < cells; i++) {
      if (i % 7 === 0) h += (i ? '</div>' : '') + '<div class="cmr">';
      const d = new Date(y, mo, 1 - lead + i), inn = i >= lead && i < lead + len, we = i % 7 === 0 || i % 7 === 6;
      const key = K.dayKey(d), today = inn && key === K.dayKey(t0);
      h += `<div class="cmc">${today ? '<i class="tdot sm"></i>' : `<span class="${!inn ? 'g4' : we ? 'g2' : ''}">${d.getDate()}</span>`}${inn ? (by.get(key) || []).map(e => { const r = matchRule('cal', e); const ik = e.id + '|' + e.start.getTime(); return `<span class="cev${cacu.ticked.has(ik) ? ' tk' : ''}" style="${r ? lookCss(r) : ''}" data-x="cacuev:${esc(e.cal)}|${esc(e.id)}">${esc(e.title)}</span>`; }).join('') : ''}</div>`;
    }
    h += '</div>';
  }
  return h;
}
function cacuPage() {
  if (!cacu.view && !cacu.loading && !cacu.error) cacuLoad();
  const d = CA.daysSince();
  let h = title('Cacu', `<button class="ib" data-x="cacuset" title="Cacu settings">${ic('settings')}</button>`);
  h += `<div class="cci"><div><small class="g1">Last check-in</small><b>${d < 0 ? 'Not yet' : d === 0 ? 'Today' : d === 1 ? 'Yesterday' : d + ' days ago'}</b></div><button class="pill" data-x="checkin">${ic('message-circle-heart')}<span>Check in</span></button></div>`;
  if (cacu.error) h += errLine(cacu.error === 'reconnect' || /^40[13]/.test(cacu.error) ? 'reconnect' : cacu.error);
  h += `<div class="cmonths" id="cmonths">${cacuMonths()}</div>`;
  const items = cacuItems(), asked = CACU_CHIPS[cacu.chip] === 'Asked';
  h += `<div class="sh2">${ic('receipt')}<h2>Reimbursements</h2></div><div class="chips">${CACU_CHIPS.map((c, i) => `<button class="chip${i === cacu.chip ? ' on' : ''}" data-x="cacuchip:${i}">${c}</button>`).join('')}</div>`;
  h += `<div class="clist">${items.map(it => {
    const paid = it.status === CA.PAID, on = cacu.ticked.has(it.key);
    const s = it.status === CA.NOT_ASKED ? 'Not asked' : (it.status === CA.ASKED ? 'Asked' : 'Paid') + (it.statusAt ? ' ' + new Date(it.statusAt).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit' }) : '');
    const overdue = it.status === CA.NOT_ASKED && it.ev.start.getTime() < Date.now();
    return `<div class="crow${paid ? ' paid' : ''}" data-x="cacutick:${esc(it.key)}"><span class="cbx${on ? ' on' : ''}">${on ? ic('check') : ''}</span><span class="fc"><b data-x="cacuopen:${esc(it.key)}">${esc(it.name)}</b><span class="${overdue ? 'or sb' : ''}" data-x="cacustat:${esc(it.key)}">${esc(CA.dayWords(it.ev))} · ${esc(s)}</span></span>${it.hasAmount ? `<b class="amt">${esc(CA.money(it.amount))}</b>` : ''}</div>`;
  }).join('')}</div>`;
  const tot = items.filter(it => cacu.ticked.has(it.key)).reduce((a, it) => a + it.amount, 0), n = items.filter(it => cacu.ticked.has(it.key)).length;
  h += `<button class="cacub" data-x="${asked ? 'cacupaid' : 'cacuemail'}">${ic(asked ? 'circle-check' : 'copy')}<span>${asked ? 'Set as paid' : 'Copy email'}${n ? '   ' + esc(CA.money(tot)) : ''}</span></button>`;
  cacu.shown = items;
  return h;
}
function cacuFind(key) { return (cacu.shown || []).find(it => it.key === key); }
function cacuPicked() { return (cacu.shown || []).filter(it => cacu.ticked.has(it.key)); }
async function cacuApply(its, to, paidDay) {
  const byCal = CA.byCalendar(), today = isoDay();
  let failed = 0, noPaid = false;
  for (const it of its) cacu.ticked.delete(it.key);
  for (const it of its) {
    try {
      if (byCal) {
        const target = K.byKey(to === CA.NOT_ASKED ? CA.srcKey() : to === CA.ASKED ? CA.askedKey() : CA.paidStatusKey());
        if (!target) { failed++; continue; }
        const note = to === CA.NOT_ASKED ? '' : to === CA.ASKED ? 'Asked on ' + today : 'Paid on ' + paidDay;
        let token = to === CA.PAID ? CA.newToken() : null;
        if (it.status === CA.PAID && to !== CA.PAID) await cacuRemovePaidDay(it);
        let desc = (it.ev.note || '').replace(/(Asked|Paid) on \d{4}-\d{2}-\d{2}/g, '').trim();
        if (!token) { const tm = CA.TOKEN.exec(desc); if (tm) token = tm[1]; }
        desc = desc.replace(/Cacu #[a-z0-9]{8}/g, '').trim();
        const parts = [desc, note, token ? 'Cacu #' + token : ''].filter(Boolean);
        const e = it.ev;
        await K.saveEvent({ cal: target.id, title: e.title, allDay: e.allDay, start: e.start, end: e.allDay ? new Date(e.end.getTime() - 864e5) : e.end, where: e.where, note: parts.join('\n') });
        await K.deleteEvent(e.cal, e.id);
        if (to === CA.PAID && !await cacuAddPaid(it, paidDay, token)) noPaid = true;
      } else {
        CA.setStatus(it.key, to, to === CA.NOT_ASKED ? 0 : paidDay ? new Date(paidDay + 'T12:00').getTime() : Date.now());
        if (to === CA.PAID && !await cacuAddPaid(it, paidDay, null)) noPaid = true;
      }
    } catch (err) { failed++; }
  }
  if (failed) toast(failed === 1 ? "One couldn't be moved" : failed + " couldn't be moved");
  else if (noPaid) toast(CA.paidKey() ? "The paid-day event couldn't be added" : 'Pick the Paid day calendar in Cacu settings');
  cacu.view = null; cacu.items = null; after(); cacuLoad();
}
async function cacuAddPaid(it, day, token) {
  const c = K.byKey(CA.paidKey()); if (!c) return false;
  const d = new Date(day + 'T00:00');
  await K.saveEvent({ cal: c.id, title: CA.paidTitle(it), allDay: true, start: d, end: d, note: token ? 'Cacu #' + token : '' });
  return true;
}
async function cacuRemovePaidDay(it) {
  const tm = CA.TOKEN.exec(it.ev.note || ''); if (!tm) return;
  const c = K.byKey(CA.paidKey()); if (!c) return;
  const l = await K.fetchEvents([c.id], new Date(it.ev.start.getTime() - 400 * 864e5), new Date(Date.now() + 400 * 864e5));
  for (const e of l) if ((e.note || '').includes('Cacu #' + tm[1])) await K.deleteEvent(e.cal, e.id);
}
function cacuPaidDay(its) {
  popup('Paid on', { top: `<div class="pad"><input type="date" id="cpaid" value="${isoDay()}"></div>`, onOk: a => { const v = a.root.querySelector('#cpaid').value; if (!v) return false; cacuApply(its, CA.PAID, v); } });
}
function cacuStatusMenu(it) {
  sheet(`<div class="gh">${esc(it.name)}</div>` + ['Not asked', 'Asked', 'Paid'].map((s, i) => `<button class="row" data-v="${i}"><span class="rad${(i === 0 && it.status === CA.NOT_ASKED) || (i === 1 && it.status === CA.ASKED) || (i === 2 && it.status === CA.PAID) ? ' on' : ''}"><i></i></span><span>${s}</span></button>`).join(''), async v => {
    const i = Number(v);
    if (i === 2) { if (it.status !== CA.PAID) cacuPaidDay([it]); return; }
    const to = i === 0 ? CA.NOT_ASKED : CA.ASKED;
    if (to === it.status) return;
    if (it.status === CA.PAID && CA.byCalendar() && !await ask('Undo Paid for ' + it.name + '?', 'Its paid-day event is removed too.', 'Undo Paid')) return;
    cacuApply([it], to, null);
  });
}
function cacuEmail() {
  const its = cacuPicked();
  if (!its.length) { toast('Tick what to ask for first'); return; }
  const text = CA.fill(its);
  const api = popup('Reimbursement email', { top: `<div class="cmail">${esc(text).replace(/\n/g, '<br>')}</div>`, onOk: () => {
    navigator.clipboard && navigator.clipboard.writeText(text);
    toast('Email copied');
    const notYet = its.filter(it => it.status === CA.NOT_ASKED);
    cacu.ticked.clear();
    if (notYet.length) cacuApply(notYet, CA.ASKED, null); else draw();
  } });
  const b = api.root.querySelector('[data-pok]'); b.classList.add('word'); b.innerHTML = ic('copy') + ' Copy';
}
function cacuSettings() {
  let every = CA.every();
  const calRow = (key, label, icon, none, v) => { const c = K.byKey(M.setting(key, '')); return `<button class="row" data-v="${v}">${ic(icon)}<span>${label}</span><em>${esc(c ? c.summaryOverride || c.summary : M.setting(key, '') ? M.setting(key, '').split('|')[0] + ' (not on this account)' : none)}</em></button>`; };
  const profs = calProfiles(), pi = Number(M.setting('cacu.profile', -2));
  const api = popup('Cacu settings', {
    top: `<div class="lbl">Check-in message</div><textarea class="hin" id="cmsg" rows="2">${esc(CA.msg())}</textarea>`,
    render: () => `<div class="lbl">Check in every</div><div class="stepper"><button class="ib" data-v="minus">${ic('minus')}</button><b>${every}</b><button class="ib" data-v="plus">${ic('plus')}</button><span class="g1">days</span></div>
      <div class="lbl">Calendars</div>
      <button class="row" data-v="profile">${ic('calendar')}<span>Calendar view (profile)</span><em>${esc(pi >= 0 && profs[pi] ? profs[pi].name : 'As in Calendar')}</em></button>
      ${calRow('cacu.src', 'Planning', 'receipt', "The view's calendars", 'c:cacu.src')}${calRow('cacu.askedCal', 'Asked', 'send', 'Pick a calendar', 'c:cacu.askedCal')}${calRow('cacu.paidStatusCal', 'Paid', 'circle-check', 'Pick a calendar', 'c:cacu.paidStatusCal')}${calRow('cacu.paidCal', 'Paid day', 'calendar-check', 'Pick a calendar', 'c:cacu.paidCal')}${calRow('cacu.checkinCal', 'Check-ins go to', 'message-circle-heart', 'None', 'c:cacu.checkinCal')}`,
    onClick: (v, el, a) => {
      if (v === 'minus') { if (every > 1) every--; a.paint(); return; }
      if (v === 'plus') { if (every < 90) every++; a.paint(); return; }
      if (v === 'profile') { sheet(`<div class="gh">Calendar view</div><button class="row" data-v="-1"><span>As in Calendar</span></button>` + profs.map((p, i) => `<button class="row" data-v="${i}"><span>${esc(p.name)}</span></button>`).join(''), w => { M.setSetting('cacu.profile', Number(w)); a.paint(); }); return; }
      if (v.startsWith('c:')) {
        const key = v.slice(2), cals = key === 'cacu.src' ? K.cal.calendars : K.writable();
        sheet(`<div class="gh">Calendar</div>${key === 'cacu.src' || key === 'cacu.checkinCal' ? `<button class="row" data-v="">${key === 'cacu.src' ? "The view's calendars" : 'None'}</button>` : ''}` + cals.map(c => `<button class="row" data-v="${esc(K.keyOf(c))}"><span>${esc(c.summaryOverride || c.summary)}</span></button>`).join(''), w => { M.setSetting(key, w); a.paint(); });
      }
    },
    onOk: a => {
      const get = id => a.root.querySelector(id).value;
      M.setSetting('cacu.every', every); M.setSetting('cacu.msg', get('#cmsg').trim());
      M.setSetting('cacu.checkinTitle', get('#cctitle').trim() || CA.DEFAULT_CHECKIN);
      M.setSetting('cacu.paidTitle', get('#cptitle').trim() || CA.DEFAULT_PAID);
      M.setSetting('cacu.currency', get('#ccur').trim()); M.setSetting('cacu.email', get('#cemail'));
      cacu.view = null; cacu.items = null; after();
    },
  });
  const tail = document.createElement('div');
  tail.innerHTML = `<div class="lbl">Check-in event title</div><input class="hin" id="cctitle" value="${esc(CA.checkinTitle())}">
    <div class="lbl">Paid event title</div><input class="hin" id="cptitle" value="${esc(CA.paidFormat())}"><div class="vars" data-for="cptitle">${['{name}', '{date}', '{amount}'].map(x => `<button data-var="${x}">${x}</button>`).join('')}</div>
    <div class="lbl">Email</div><div class="lbl">Currency</div><input class="hin" id="ccur" value="${esc(CA.currency())}">
    <div class="lbl">Reimbursement email</div><textarea class="hin" id="cemail" rows="6">${esc(CA.email())}</textarea><div class="vars" data-for="cemail">${['{full list}', '{list}', '{total}', '{count}'].map(x => `<button data-var="${x}">${x}</button>`).join('')}</div>`;
  api.root.querySelector('.pb').after(tail);
  tail.addEventListener('click', e => { const b = e.target.closest('[data-var]'); if (!b) return; const f = api.root.querySelector('#' + b.parentElement.dataset.for); const s = f.selectionStart || f.value.length; f.value = f.value.slice(0, s) + b.dataset.var + f.value.slice(f.selectionEnd || s); f.focus(); });
}

// ---------- Claudinei's page (R6, R7, R135 drawing 381): Main and Questions, Working with Claudinei, the requests list ----------
const CLAUDINEI_LIST = 'https://claude.ai/artifact/E4d7eYrfNUdkcHL1MfuwEd';
const isClaudinei = n => !!n && (n.id === 's-claude' || n.name === 'Claudinei' || (n.origName === 'Claude' && (n.parents || []).length <= 1));
const claud = { feed: JSON.parse(localStorage.getItem('li.claudinei') || '{}'), req: localStorage.getItem('li.requests') || '', paused: localStorage.getItem('li.askPaused') === '1', asked: false, tab: 0 };
function claudLoad() {
  if (claud.asked || !M.db.me.owner) return;
  claud.asked = true;
  Promise.all([F.readJson('Claudinei.json'), F.readNamed('Life-Inator requests.md'), F.readNamed('ask-bot-paused.txt')]).then(([f, r, p]) => {
    if (f) { claud.feed = f; localStorage.setItem('li.claudinei', JSON.stringify(f)); }
    if (r != null) { claud.req = r; localStorage.setItem('li.requests', r); }
    claud.paused = p != null; localStorage.setItem('li.askPaused', claud.paused ? '1' : '0');
    if (view.name === 'page' || view.name === 'ask') draw();
  }).catch(() => {});
}
const claudWaiting = () => (claud.feed.questions || []).length;
function claudTabs() { return `<div class="ctabs">${[['layout-list', 'Main'], ['circle-help', 'Questions']].map(([i, t], k) => `<button class="chip${claud.tab === k ? ' on' : ''}" data-x="ctab:${k}">${ic(i)}${t}${k === 1 && claudWaiting() ? `<em>${claudWaiting()}</em>` : ''}</button>`).join('')}</div>`; }
function claudQuestions() { return (claud.feed.questions || []).map(o => `<div class="cq"><b class="or">${esc(o.n)}</b><span class="fc"><b>${esc(o.q)}</b>${o.where ? `<span>${esc(o.where)}</span>` : ''}</span></div>`).join(''); }
function claudMain(n) {
  let h = '';
  const w = claudWaiting();
  if (w) h += `<button class="cwait" data-x="ctab:1">${ic(navIcon('notes'), 'or')}<span>${w === 1 ? '1 question waiting' : w + ' questions waiting'}</span>${ic('chevron-right', 'faint')}</button>`;
  const wk = claud.feed.working || [];
  if (wk.length) h += toggle(n.id + ':working', 'Working with Claudinei', wk.length, wk.map(o => `<div class="frow">${ic(ICONS[o.icon] ? o.icon : 'bot')}<span class="fc"><b>${esc(o.name)}</b></span>${o.state ? `<span class="pill sm">${esc(o.state)}</span>` : ''}</div>`).join(''), 'bot');
  h += toggle(n.id + ':requests', 'Life-Inator requests', '', claudRequests(), 'list-checks');
  return h;
}
function claudRequests() {
  let h = '';
  for (const line of claud.req.split(/\r?\n/)) {
    const l = line.trim();
    if (!l || l.startsWith('# ')) continue;
    if (l.startsWith('## ')) { h += `<div class="lbl">${esc(l.slice(3))}</div>`; continue; }
    const box = l.startsWith('- ['), tk = /^- \[[xX]\]/.test(l);
    const text = box && l.length > 5 ? l.slice(5).trim() : l.replace(/^[-*]\s*/, '');
    h += `<div class="rq${tk ? ' tk' : ''}">${box ? box2(tk) : ''}<span>${md1(text)}</span></div>`;
  }
  return h + `<a class="row" href="${CLAUDINEI_LIST}" target="_blank" rel="noopener">${ic('external-link')}<span>Open the full list</span></a>`;
}
const box2 = on => `<span class="bx3 ro${on ? ' on' : ''}">${on ? ic('check') : ''}</span>`;
function claudNew() {
  let place = null;
  popup('New with Claudinei', {
    top: `<textarea class="tbox" id="cnew" rows="4" placeholder="" autofocus></textarea>`,
    render: () => { const p = place && M.db.pages.get(place); return `<button class="row" data-v="in">${ic('folder')}<span>Inside</span><em>${esc(p ? p.name : 'Pick a project')}</em></button>`; },
    onClick: (v, el, a) => { pickPlace('Inside', id => { place = id; a.paint(); }, p => !M.isDatabase(p)); },
    onOk: a => {
      const t = a.root.querySelector('#cnew').value.trim(); if (!t) return false;
      const p = place && M.db.pages.get(place);
      askDo(() => A.add(t, p ? p.name : 'New with Claudinei', 'New with Claudinei'), () => toast('Sent to Claudinei'));
    },
  });
}

// ---------- Journal (all journals together, by day, newest first) ----------
let jFilter = null, jQ = '';
function journalPage() {
  let h = title('Journal', `<label class="ib" title="Jump to a date">${ic('calendar-search')}<input type="date" id="jdate" class="hid"></label><button class="ib" data-act="jtoday" title="Today's entry">${ic('plus')}</button>`);
  h += `<label class="sb${jQ ? ' has' : ''}">${ic('search')}<input id="jq" placeholder="regex search" value="${esc(jQ)}"><button class="x" data-act="jqx">${ic('x')}</button></label>`;
  const js = journalNodes();
  h += `<div class="chips"><button class="chip${!jFilter ? ' on' : ''}" data-jf="">All</button>${js.map(j => `<button class="chip${jFilter === j.id ? ' on' : ''}" data-jf="${esc(j.id)}">${ic(iconOf(j))}${esc(j.name.replace(/ [Jj]ournal$/, ''))}</button>`).join('')}</div>`;
  let re = null; if (jQ) { try { re = new RegExp(jQ, 'i'); } catch (e) {} }
  const byDay = new Map();
  for (const j of js) {
    if (jFilter && jFilter !== j.id) continue;
    for (const d of M.db.pages.values()) {
      if (d.is !== 'day' || !(d.parents || []).includes(j.id)) continue;
      const txt = M.textOf(d.blocks);
      if (!txt.trim() && !(editing && editing.id === d.id)) continue;
      if (re && !re.test(d.name + '\n' + txt)) continue;
      const k = (d.name || '').slice(0, 10);
      if (!byDay.has(k)) byDay.set(k, []);
      byDay.get(k).push([d, j]);
    }
  }
  let month = null;
  for (const day of [...byDay.keys()].sort().reverse()) {
    const m = day.slice(0, 7);
    if (m !== month) { month = m; h += `<div class="gh">${new Date(m + '-15T12:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</div>`; }
    const dt = new Date(day + 'T12:00');
    h += `<div class="jday" id="jd-${day}"><span class="fd"><b>${dt.getDate()}</b><small>${WD[dt.getDay()]}</small></span><div class="je">${byDay.get(day).map(([d, j]) => `<div class="jent"><small>${ic(iconOf(j))}${esc(j.name)}</small>${textArea(d, 'blocks', editing && editing.id === d.id)}</div>`).join('')}</div></div>`;
  }
  return h;
}

// ---------- Note-Inator notes (owner) ----------
let noteQ = '', noteEdit = false;
// ---------- Search (383, R137, R209): filter chips before typing, recent places, parents above and what's inside below ----------
const SK = [['All', null], ['Projects', 'folder'], ['Pages', 'file-text'], ['Tasks', 'square-check'], ['Journals', 'notebook-pen'], ['Notes', 'sparkle']];
let searchKind = 0, searchQ = '';
function rxOf(s) { try { return new RegExp(s, 'i'); } catch (e) { return new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); } }
const pathLine = l => l.length ? `<div class="spath">${l.map(x => esc(x)).join('  ›  ')}</div>` : '';
function searchPage() {
  let h = `<header class="tt"><button class="ib" data-act="back">${ic('chevron-left')}</button><div class="tw"><h1>Search</h1></div></header>`;
  h += `<label class="sb${searchQ ? ' has' : ''}">${ic('search')}<input id="sq" placeholder="regex search" value="${esc(searchQ)}"><button class="x" data-x="sqx">${ic('x')}</button></label>`;
  h += `<div class="chips nowrap">${SK.map(([l, i], k) => `<button class="chip${k === searchKind ? ' on' : ''}" data-x="skind:${k}">${i ? ic(i) : ''}${l}</button>`).join('')}</div>`;
  const kindOk = n => { const proj = M.isProject(n), jr = n.is === 'day' || n.is === 'journal'; return !(searchKind === 1 && !proj || searchKind === 2 && (proj || jr) || searchKind === 3 || searchKind === 4 && !jr || searchKind === 5); };
  const s = searchQ.trim();
  if (!s) {
    if (searchKind === 3 || searchKind === 5) return h;
    const rc = M.recents(), seen = new Set(), l = [];
    for (const n of [...rc.opened, ...rc.edited, ...rc.created]) if (n && !seen.has(n.id)) { seen.add(n.id); l.push(n); }
    const shown = l.filter(kindOk).slice(0, 12);
    return h + (shown.length ? `<div class="gh">Recent</div>` + shown.map(n => placeRow(n, '')).join('') : '');
  }
  const rx = rxOf(s);
  for (const n of M.db.pages.values()) {
    if (n.archived || n.is === 'day' || !kindOk(n)) continue;
    if (!rx.test(n.name || '') && !rx.test(M.textOf(n.blocks)) && !rx.test(M.textOf(n.notes)) && !rx.test(n.pinnedNote || '')) continue;
    h += pathLine(M.path(n).map(p => p.name)) + placeRow(n, '') + M.children(n.id).map(k => placeRow(k, 'sub')).join('');
  }
  if (searchKind === 0 || searchKind === 3) for (const t of M.db.tasks.values()) {
    if (t.archived || !rx.test(t.name || '')) continue;
    const path = []; for (let p = t.parent && M.db.tasks.get(t.parent); p; p = p.parent && M.db.tasks.get(p.parent)) path.unshift(p.name);
    h += pathLine(path) + taskRow(t) + M.kids(t.id).map(k => taskRow(k, 1)).join('');
  }
  if (searchKind === 0 || searchKind === 4) for (const d of M.db.pages.values()) if (d.is === 'day' && (rx.test(d.name || '') || rx.test(M.textOf(d.blocks)))) h += `<button class="rw" data-page="${esc(d.id)}">${ic('notebook-pen')}<span class="rn">${esc(d.name)}</span></button>`;
  if (searchKind === 0 || searchKind === 5) {
    if (!N.notes.loaded && M.db.me.owner) loadNotes();
    const nrx = s.startsWith('#') ? rxOf(s.slice(1)) : rx;
    for (const n of N.notes.list) if (n.head.archived !== 'true' && nrx.test(N.displayTitle(n) + '\n' + n.body + '\n' + n.tags.join(' '))) h += `<button class="rw" data-note="${esc(n.id)}">${ic('sparkle')}<span class="rn">${esc(N.displayTitle(n))}</span></button>`;
  }
  return h;
}
// ---------- Notes: hold a note to pick several, then archive or delete (R143) ----------
const noteSel = new Set();
function noteSelBar() {
  return `<div class="selbar"><button class="ib" data-x="nselx">${ic('x')}</button><b>${noteSel.size}</b><div class="grow"></div><button class="ib" data-x="nselarch" title="Archive">${ic('archive')}</button><button class="ib" data-x="nseldel" title="Delete">${ic('trash-2')}</button></div>`;
}
async function notesArchive(on) {
  const l = N.notes.list.filter(n => noteSel.has(n.id));
  if (!l.length) return;
  for (const n of l) { if (on) n.head.archived = 'true'; else delete n.head.archived; }
  noteSel.clear(); draw();
  try { for (const n of l) await N.save(n); toast(l.length + (l.length === 1 ? ' note archived' : ' notes archived')); } catch (e) { toast('Not saved: ' + e.message); }
}
async function notesDelete() {
  const l = N.notes.list.filter(n => noteSel.has(n.id));
  if (!l.length || !await ask(`Delete ${l.length} ${l.length === 1 ? 'note' : 'notes'}?`, 'They go to your Drive trash, where they stay for 30 days.', 'Delete')) return;
  noteSel.clear();
  try { for (const n of l) { await N.trash(n); N.notes.list.splice(N.notes.list.indexOf(n), 1); } } catch (e) { toast('Not deleted: ' + e.message); }
  draw();
}

function notesPage() {
  let h = title('Notes', `<button class="ib" data-act="newnote">${ic('plus')}</button>`);
  h += `<label class="sb${noteQ ? ' has' : ''}">${ic('search')}<input id="nq" placeholder="regex search" value="${esc(noteQ)}"><button class="x" data-act="nqx">${ic('x')}</button></label>`;
  if (!N.notes.loaded) { if (N.notes.error) return h + errLine(N.notes.error); loadNotes(); return h; }
  let re = null; if (noteQ) { try { re = new RegExp(noteQ, 'i'); } catch (e) {} }
  const l = N.notes.list.filter(n => n.head.archived !== 'true' && (!re || re.test(N.displayTitle(n) + '\n' + n.body + '\n' + n.tags.join(' '))));
  if (noteSel.size) h = noteSelBar() + h.slice(h.indexOf('</header>') + 9);
  if (!A.ask.loaded) loadAsk();
  const un = A.ask.loaded ? A.unread() : 0;
  h += `<button class="nrow" data-go="ask">${ic('pin', 'or')}<b>Ask Claudinei</b><span>${A.ask.loaded ? A.items().length : ''}</span>${un ? `<em class="or">${un} new</em>` : ''}</button>`;
  return h + l.map(n => `<button class="nrow${noteSel.has(n.id) ? ' sel' : ''}" data-note="${esc(n.id)}" data-nhold="${esc(n.id)}">${noteSel.size ? ic(noteSel.has(n.id) ? 'square-check' : 'square', noteSel.has(n.id) ? 'or' : 'faint') : ''}${n.pinned ? ic('pin', 'or') : ''}<b>${esc(N.displayTitle(n))}</b><span>${esc((n.body || '').replace(/\s+/g, ' ').slice(0, 120))}</span>${n.tags.length ? `<em>${n.tags.map(esc).join(' · ')}</em>` : ''}</button>`).join('');
}
let loadingNotes = false;
async function loadNotes() {
  if (loadingNotes) return; loadingNotes = true;
  try { await N.load(); } catch (e) { N.notes.error = e.message; if (e.message !== 'reconnect') toast('Notes: ' + e.message); }
  loadingNotes = false; if (view.name === 'notes' || view.name === 'note') draw();
}
const pngs = new Map();
function notePage(id) {
  const n = N.notes.list.find(x => x.id === id);
  let h = `<header class="tt"><button class="ib" data-act="back">${ic('chevron-left')}</button>`;
  if (!n) { if (!N.notes.loaded && !N.notes.error) loadNotes(); return h + '</header>'; }
  h += `<div class="tw"><input class="ntitle" id="ntitle" value="${esc(n.title)}" placeholder="${esc(N.displayTitle(n))}"></div>${inkEd && inkEd.id === n.id ? '' : `<button class="ib" data-act="inkstart" title="Handwriting">${ic('pencil-line')}</button>`}</header>`;
  if (inkEd && inkEd.id === n.id) {
    if (n.body) h += `<div class="txt">${md(n.body)}</div>`;
    return h + `<div class="inkbox"><canvas id="inkc"></canvas></div>` + inkBar();
  }
  if (N.notes.pngs.has(n.id)) {
    if (pngs.has(n.id)) h += `<img class="ink" src="${pngs.get(n.id)}" alt="">`;
    else N.png(n.id).then(u => { if (u) { pngs.set(n.id, u); draw(); } }).catch(() => {});
  }
  if (noteEdit) h += writeBar().replace(/<button class="wt" data-wt="image"[^]*?<\/button>/, '') + `<textarea class="ed" id="ned">${esc(n.body)}</textarea>`;
  else h += `<div class="txt" data-nedit="${esc(n.id)}">${n.body ? md(n.body) : '<p>&nbsp;</p>'}</div>`;
  return h;
}
async function saveNote(n) {
  try { const r = await N.save(n); toast(r === 'copy' ? 'Changed on another device: both kept' : 'Saved'); }
  catch (e) { toast('Not saved: ' + e.message); }
  draw();
}

// ---------- Handwriting with the pencil (same ink as the phones: 1000 units wide, lines every 120) ----------
let inkEd = null;
const PENS = ['#161616', '#F76E24', '#7D7D7D'];
const penCss = c => c >= 0 && c <= 2 ? PENS[c] : '#' + ((c >>> 0) & 0xffffff).toString(16).padStart(6, '0');
const penInt = hex => (0xFF000000 | parseInt(hex.slice(1), 16)) | 0;
const INK_W = [5, 8.5, 15];
async function startInk(n) {
  try { inkEd = { id: n.id, ink: await N.ink(n.id), undo: [], col: 0, size: 0, erase: false, pen: false, dirty: false }; draw(); }
  catch (e) { toast('Handwriting: ' + e.message); }
}
function inkBar() {
  const pal = LK.get().extras.filter(c => !PENS.includes(c.toUpperCase())).slice(0, 6);
  const cols = [0, 1, 2].map(i => `<button class="pc${!inkEd.erase && inkEd.col === i ? ' on' : ''}" data-ink="c:${i}"><i style="background:${PENS[i]}"></i></button>`).join('') + pal.map(c => `<button class="pc${!inkEd.erase && inkEd.col === penInt(c) ? ' on' : ''}" data-ink="h:${c}"><i style="background:${c}"></i></button>`).join('');
  const sizes = [0, 1, 2].map(i => `<button class="ps${!inkEd.erase && inkEd.size === i ? ' on' : ''}" data-ink="s:${i}"><i style="height:${[3, 5, 8][i]}px"></i></button>`).join('');
  const own = inkEd.col > 2 || inkEd.col < 0 ? penCss(inkEd.col) : null;
  const pick = `<label class="pc pick${own && !pal.includes(own.toUpperCase()) && !inkEd.erase ? ' on' : ''}" title="Any colour">${ic('pipette')}<input type="color" data-inkpick value="${own || '#161616'}"></label>`;
  return `<div class="inkbar">${cols}${pick}<span class="sep"></span>${sizes}<span class="sep"></span><button class="ib${inkEd.erase ? ' or' : ''}" data-ink="erase">${ic('eraser', inkEd.erase ? 'or' : '')}</button><button class="ib" data-ink="undo">${ic('undo-2')}</button><button class="okb" data-ink="done">${ic('check')}</button></div>`;
}
function inkHeight() { let b = 0; for (const s of inkEd.ink.strokes) for (let i = 1; i < s.p.length; i += 2) b = Math.max(b, s.p[i]); return Math.max(1400, b + 600); }
function paintInk(cv, strokes, lined = true, white = false) {
  const scale = cv.width / 1000, c = cv.getContext && cv.getContext('2d'); if (!c) return;
  c.clearRect(0, 0, cv.width, cv.height);
  if (white) { c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); }
  if (lined) { c.strokeStyle = '#DDDDDD'; c.lineWidth = Math.max(1, scale * 2); for (let y = 120; y * scale < cv.height; y += 120) { c.beginPath(); c.moveTo(0, y * scale); c.lineTo(cv.width, y * scale); c.stroke(); } }
  c.lineCap = 'round'; c.lineJoin = 'round';
  for (const s of strokes) {
    const p = s.p; c.strokeStyle = penCss(s.c); c.lineWidth = Math.max(1, INK_W[Math.max(0, Math.min(2, s.s))] * scale);
    c.beginPath(); c.moveTo(p[0] * scale, p[1] * scale);
    if (p.length === 2) c.lineTo(p[0] * scale + 0.1, p[1] * scale + 0.1);
    for (let i = 2; i + 1 < p.length; i += 2) { const px = p[i - 2] * scale, py = p[i - 1] * scale, x = p[i] * scale, y = p[i + 1] * scale; c.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2); }
    if (p.length > 2) c.lineTo(p[p.length - 2] * scale, p[p.length - 1] * scale);
    c.stroke();
  }
}
function setupInk() {
  const cv = $('#inkc'); if (!cv || !inkEd) return;
  const box = cv.parentElement, wpx = box.clientWidth || 800, dpr = window.devicePixelRatio || 1;
  const units = inkHeight();
  cv.style.height = (units * wpx / 1000) + 'px';
  cv.width = Math.round(wpx * dpr); cv.height = Math.round(units * wpx / 1000 * dpr);
  paintInk(cv, inkEd.ink.strokes);
  let cur = null;
  const pt = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * 1000 / r.width, (e.clientY - r.top) * 1000 / r.width]; };
  const near = (s, x, y, r) => { const rr = r + INK_W[s.s] / 2; for (let i = 0; i + 1 < s.p.length; i += 2) { const dx = s.p[i] - x, dy = s.p[i + 1] - y; if (dx * dx + dy * dy <= rr * rr) return true; } return false; };
  const eraseAt = (x, y) => { const before = inkEd.ink.strokes.length; const kept = inkEd.ink.strokes.filter(s => !near(s, x, y, 14)); if (kept.length !== before) { inkEd.undo.push(inkEd.ink.strokes); inkEd.ink.strokes = kept; inkEd.dirty = true; paintInk(cv, kept); } };
  cv.onpointerdown = e => {
    if (e.pointerType === 'pen') inkEd.pen = true;
    if (e.pointerType === 'touch' && inkEd.pen) return; // after the pencil is used, fingers scroll
    e.preventDefault(); cv.setPointerCapture(e.pointerId);
    const [x, y] = pt(e);
    if (inkEd.erase || e.button === 5) { cur = { erase: true }; eraseAt(x, y); return; }
    cur = { c: inkEd.col, s: inkEd.size, p: [x, y] };
  };
  cv.onpointermove = e => {
    if (!cur) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of evs.length ? evs : [e]) {
      const [x, y] = pt(ev);
      if (cur.erase) { eraseAt(x, y); continue; }
      const p = cur.p, lx = p[p.length - 2], ly = p[p.length - 1];
      if ((x - lx) ** 2 + (y - ly) ** 2 < 4) continue;
      p.push(x, y);
    }
    if (!cur.erase) paintInk(cv, inkEd.ink.strokes.concat([cur]));
  };
  cv.onpointerup = cv.onpointercancel = () => {
    if (cur && !cur.erase) { inkEd.undo.push(inkEd.ink.strokes); inkEd.ink.strokes = inkEd.ink.strokes.concat([cur]); inkEd.dirty = true; if (inkHeight() * cv.clientWidth / 1000 > cv.clientHeight + 10) setupInk(); }
    cur = null;
  };
  cv.style.touchAction = inkEd.pen ? 'pan-y' : 'none';
}
async function inkAct(v) {
  if (v.startsWith('c:')) { inkEd.col = Number(v.slice(2)); inkEd.erase = false; }
  else if (v.startsWith('h:')) { inkEd.col = penInt(v.slice(2)); inkEd.erase = false; }
  else if (v.startsWith('s:')) { inkEd.size = Number(v.slice(2)); inkEd.erase = false; }
  else if (v === 'erase') inkEd.erase = !inkEd.erase;
  else if (v === 'undo') { if (inkEd.undo.length) { inkEd.ink.strokes = inkEd.undo.pop(); inkEd.dirty = true; } }
  else if (v === 'done') {
    const n = N.notes.list.find(x => x.id === inkEd.id), ed = inkEd;
    if (!n || !ed.dirty) { inkEd = null; draw(); return; }
    const cv = document.createElement('canvas'); cv.width = 1200;
    let b = 0; for (const s of ed.ink.strokes) for (let i = 1; i < s.p.length; i += 2) b = Math.max(b, s.p[i] + INK_W[s.s]);
    cv.height = Math.max(100, Math.round((b + 60) * 1.2));
    paintInk(cv, ed.ink.strokes, (n.head || {}).paper !== 'blank', true);
    const blob = await new Promise(r => cv.toBlob ? cv.toBlob(r, 'image/png') : r(new Blob([], { type: 'image/png' })));
    inkEd = null; pngs.delete(n.id); draw();
    try { const r = await N.saveInk(n, ed.ink, blob); toast(r === 'copy' ? 'Changed on another device: both kept' : 'Saved'); }
    catch (e) { inkEd = ed; toast('Not saved: ' + e.message); }
    draw(); return;
  }
  draw();
}
// ---------- Calendar (owner): the Calendar-Inator board ----------
// Each week a rounded card: day numbers, one line across, a thick line under Saturday and Sunday, events stacked
// under their day as boxes (title, time under it). Today = a plain orange circle. No weekday letters. Scrolls on.
let calWeeks = 12;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function weekStart(d) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - x.getDay()); return x; }
function evStyle(e) {
  const c = K.cal.calendars.find(x => x.id === e.cal) || {};
  const n = (c.summaryOverride || c.summary || '').toLowerCase();
  if (/holiday/.test(n)) return 'hol';
  if (n.includes('block')) return 'blk';
  if (n.includes('appointment') && !n.includes('empty')) return 'apt';
  if (c.primary) return 'pri';
  const others = K.cal.calendars.filter(x => { const m = (x.summaryOverride || x.summary || '').toLowerCase(); return !x.primary && !/holiday/.test(m) && !m.includes('block') && !(m.includes('appointment') && !m.includes('empty')); });
  return 'o' + (Math.max(0, others.findIndex(x => x.id === e.cal)) % 3);
}
function compactTime(d, ampm) { const h = d.getHours(), m = d.getMinutes(); return (h % 12 || 12) + (m ? ':' + String(m).padStart(2, '0') : '') + (ampm ? (h < 12 ? ' AM' : ' PM') : ''); }
function evRange(e) {
  if (e.allDay) return '';
  if (e.end <= e.start) return compactTime(e.start, true);
  const same = (e.start.getHours() < 12) === (e.end.getHours() < 12) && K.dayKey(e.start) === K.dayKey(e.end);
  return compactTime(e.start, !same) + '–' + compactTime(e.end, true);
}
function calendarPage() {
  const first = weekStart(new Date()); first.setDate(first.getDate() - 7);
  const last = new Date(first); last.setDate(last.getDate() + calWeeks * 7);
  if (!K.cal.error && !K.cal.loading && (!K.cal.from || K.cal.from > first || K.cal.to < last)) K.load(first, last).then(() => { if (view.name === 'calendar') draw(); });
  const today = K.dayKey(new Date()), nd = new Date();
  let h = `<header class="tt calh"><div class="tw"><h1 id="calttl"><span class="yr">${nd.getFullYear()}</span> ${MONTHS[nd.getMonth()]}</h1></div>
    <button class="ib" data-act="calview" title="${calView === 'list' ? 'Board' : 'Day list'}">${ic(calView === 'list' ? 'layout-grid' : 'list')}</button><button class="ib" data-act="calsearch" title="Search">${ic('search')}</button><button class="ib" data-act="calnew" title="New event">${ic('plus')}</button>
    <button class="ib" data-act="caltoday" title="Today">${ic('calendar')}</button><button class="pill" data-act="calpick">${ic('layers')}<span>Calendars</span></button><button class="pill" data-x="profiles">${ic(activeProfile() === PROFILE_FORUM ? 'users' : 'user')}<span>${esc(activeProfile() === PROFILE_FORUM ? "People's Forum" : (calProfiles()[activeProfile()] || {}).name || 'All')}</span></button></header>`;
  h += errLine(K.cal.error);
  const shownSet = calShown();
  if (calView === 'list') return h + dayList(first, last, shownSet);
  h += '<div class="board">';
  const d = new Date(first);
  for (let w = 0; w < calWeeks; w++) {
    h += `<div class="row" data-m="${d.getFullYear()}-${d.getMonth()}"><div class="nums">`;
    const cells = [];
    let mline = -1;
    for (let i = 0; i < 7; i++) {
      const k = K.dayKey(d);
      const lab = d.getDate() === 1 ? '1 ' + MON[d.getMonth()] : String(d.getDate());
      h += `<div class="num${d.getDay() === 0 || d.getDay() === 6 ? ' wk' : ''}" ${k === today ? 'id="caltoday"' : ''}>${k === today ? '<i class="dot"></i>' : esc(lab)}</div>`;
      if (d.getDate() === 1 && i > 0) mline = i;
      cells.push((K.cal.events.get(k) || []).filter(shownSet.takes).map(e => evBtn(e, k)).join('') + (shownSet.forum ? forumCal(k) : ''));
      d.setDate(d.getDate() + 1);
    }
    // A new month starting mid-week: a line down the week, before its 1st.
    h += `</div><div class="evs">${cells.map(c => `<div class="col">${c}</div>`).join('')}</div>${mline > 0 ? `<i class="mline" style="--c:${mline}"></i>` : ''}</div>`;
  }
  return h + '</div>';
}
function eventSheet(v) {
  const e = findEvent(v), c = v.split('|')[0];
  if (!e) return;
  const canWrite = K.writable().some(x => x.id === c);
  const when = e.allDay ? e.start.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'numeric' }) : e.start.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'numeric' }) + ', ' + K.time(e.start) + ' – ' + K.time(e.end);
  const calName = (K.cal.calendars.find(x => x.id === c) || {}).summary || '';
  sheet(`<div class="gh">${esc(e.title)}</div><div class="row">${ic('clock')}<span>${esc(when)}</span></div>${e.where ? `<div class="row">${ic('map-pin')}<span>${esc(e.where)}</span></div>` : ''}<div class="row">${ic('calendar')}<span>${esc(calName)}</span></div>${e.note ? `<div class="txt">${md(e.note)}</div>` : ''}${e.link ? `<a class="row" href="${esc(e.link)}" target="_blank" rel="noopener">${ic('external-link')}<span>Open in Google Calendar</span></a>` : ''}${canWrite ? `<button class="row" data-v="edit">${ic('pencil')}<span>Change</span></button><button class="row" data-v="dup">${ic('copy-plus')}<span>Duplicate</span></button><button class="row" data-v="del">${ic('trash-2')}<span>Delete</span></button>` : ''}`, w => {
    if (w === 'edit') editEvent(e);
    else if (w === 'dup') editEvent(e, true);
    else if (w === 'del') delEvent(e);
  });
}
async function delEvent(e) {
  let how = 'this';
  if (e.rec) { const i = await choose('Delete repeating event', ['Delete this event', 'Delete this and following events', 'Delete all events']); if (i < 0) return; how = ['this', 'following', 'all'][i]; }
  else if (!await ask('Delete ' + e.title + '?', '', 'Delete')) return;
  try { await K.deleteRepeating({ ...e, start: e.start || evForm && evForm.origStart }, how); evForm = null; toast('Deleted'); if (view.name === 'event') go('calendar'); else draw(); }
  catch (x) { if (x.message === 'reconnect') { K.cal.error = 'reconnect'; draw(); } else toast('Not deleted: ' + x.message); }
}
function calendarsSheet() {
  const on = new Set(K.shownIds());
  popup('Calendars', {
    render: () => K.cal.calendars.map(c => { const lk = calLook(c.id); return `<div class="row"><button class="grow2" data-v="t:${esc(c.id)}">${box(on.has(c.id))}<span>${esc(c.summaryOverride || c.summary)}</span></button><button class="ib" data-v="l:${esc(c.id)}" title="Colour"><span class="ev mini ${lk ? '' : evStyle({ cal: c.id })}" style="${lk ? styleCss(lk) : ''}">Aa</span></button></div>`; }).join('') + `<button class="row" data-v="looks">${ic('paintbrush')}<span>Customize by filter</span></button>`,
    onClick: (v, el, a) => {
      if (v === 'looks') { outlineSheet('cal'); return; }
      const id = v.slice(2);
      if (v.startsWith('l:')) { lookEditor({ calId: id, onSave: () => { a.paint(); draw(); } }); return; }
      if (!on.delete(id)) on.add(id); K.setShown([...on]); a.paint(); after();
    },
  });
}
// People's Forum as a calendar profile: its events on their days.
function forumCal(k) { return F.list(F.feed.today, 'forum').filter(o => (o.date || '').slice(0, 10) === k).map(o => `<button class="ev forumev" data-x="tforum"><span>${esc(o.title)}</span>${o.start ? `<small>${esc(o.start)}</small>` : ''}</button>`).join(''); }
// ---------- Calendar: day list, search, looks by filter, adding and changing events ----------
let calView = localStorage.getItem('li.calview') || 'board';
const fmtDay = d => `${WD[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`;
function evBtn(e, k) {
  const r = matchRule('cal', e);
  return `<button class="ev ${evStyle(e)}" data-ev="${esc(e.cal)}|${esc(e.id)}|${k}"${r ? ` style="${lookCss(r)}"` : ''}><span>${esc(e.title)}</span>${e.allDay ? '' : `<small>${esc(evRange(e))}</small>`}</button>`;
}
function dayList(first, last, shownSet) {
  const today = K.dayKey(new Date());
  const forum = F.list(F.feed.today, 'forum');
  let h = '<div class="dlist">', month = null;
  for (const d = new Date(first); d < last; d.setDate(d.getDate() + 1)) {
    const k = K.dayKey(d);
    if (k.slice(0, 7) !== month) { month = k.slice(0, 7); h += `<div class="gh" data-m="${d.getFullYear()}-${d.getMonth()}">${MONTHS[d.getMonth()]} ${d.getFullYear()}</div>`; }
    const evs = (K.cal.events.get(k) || []).filter(shownSet.takes);
    const fo = forum.filter(o => o.date === k);
    h += `<div class="dday${d.getDay() === 6 ? ' wkb' : ''}" ${k === today ? 'id="caltoday"' : ''}><button class="fd" data-newev="${k}" title="New event">${k === today ? '<i class="dot"></i>' : `<b>${d.getDate()}</b>`}<small>${WD[d.getDay()]}</small></button><div class="col">${evs.map(e => evBtn(e, k)).join('')}${fo.map(o => `<div class="fev">${forumRow(o)}</div>`).join('')}</div></div>`;
  }
  return h + '</div>';
}
function calSearch() {
  let q = '', from = '', to = '';
  const on = new Set(K.shownIds());
  const s = document.createElement('div');
  s.className = 'sheet';
  const body = () => `<div class="bg"></div><div class="bd"><div class="hd"><i></i></div><div class="gh">Search</div>
    <label class="sb">${ic('search')}<input class="cq" placeholder="regex search" value="${esc(q)}"></label>
    <div class="row">${ic('calendar-range')}<input type="date" class="cf" value="${from}"><span>to</span><input type="date" class="ct" value="${to}"></div>
    <div class="lbl">Calendars</div>${K.cal.calendars.map(c => `<button class="row" data-cs="${esc(c.id)}">${ic(on.has(c.id) ? 'square-check' : 'square')}<span>${esc(c.summaryOverride || c.summary)}</span></button>`).join('')}
    <button class="okb" data-go2="1">${ic('search')}</button><div class="res2"></div></div>`;
  const render = () => { s.innerHTML = body(); icons(); };
  render(); document.body.appendChild(s);
  s.addEventListener('click', async e => {
    if (e.target.closest('.bg')) { s.remove(); return; }
    const cs = e.target.closest('[data-cs]'); if (cs) { q = s.querySelector('.cq').value; from = s.querySelector('.cf').value; to = s.querySelector('.ct').value; if (!on.delete(cs.dataset.cs)) on.add(cs.dataset.cs); render(); return; }
    const ev = e.target.closest('[data-ev]'); if (ev) { s.remove(); eventSheet(ev.dataset.ev, true); return; }
    if (!e.target.closest('[data-go2]')) return;
    q = s.querySelector('.cq').value; from = s.querySelector('.cf').value; to = s.querySelector('.ct').value;
    const f0 = from ? new Date(from + 'T00:00') : new Date(Date.now() - 365 * 864e5), t0 = to ? new Date(to + 'T23:59') : new Date(Date.now() + 365 * 864e5);
    const out = s.querySelector('.res2'); out.innerHTML = `<div class="status">…</div>`;
    try {
      found = await K.search(rx(q || '.'), [...on], f0, t0);
      out.innerHTML = found.map(x => `<div class="srow"><small>${fmtDay(x.start)}</small>${evBtn(x, 'found')}</div>`).join('');
      icons();
    } catch (x) { out.innerHTML = errLine(x.message === '401' ? 'reconnect' : x.message); icons(); }
  });
}
let found = [];
function findEvent(v) {
  const [c, id, k] = v.split('|');
  return k === 'found' ? found.find(x => x.id === id && x.cal === c) : (K.cal.events.get(k) || []).find(x => x.id === id && x.cal === c);
}

// The event screen copies Google Calendar's (approved): title, all day, starts, ends, repeat, calendar, place, notes.
let evForm = null;
function newEvent(day) {
  const cals = K.writable();
  const s = day ? new Date(day + 'T10:00') : new Date(); if (!day) { s.setMinutes(0, 0, 0); s.setHours(s.getHours() + 1); }
  evForm = { cal: (cals.find(c => c.id === localStorage.getItem('li.lastcal')) || cals[0] || {}).id, title: '', allDay: false, start: s, end: new Date(s.getTime() + 36e5), where: '', note: '', rrule: '' };
  go('event');
}
function editEvent(e, copy) {
  // R225: which dates a change covers is asked when she saves.
  evForm = { id: e.id, rec: copy ? null : e.rec, copy: !!copy, cal: e.cal, title: e.title, allDay: e.allDay, start: new Date(e.start), origStart: new Date(e.start), end: e.allDay ? new Date(e.end.getTime() - 864e5) : new Date(e.end), where: e.where, note: e.note, rrule: '', rems: null, guests: [], links: [] };
  const f = evForm;
  // R105: links are the URL lines at the end of the description.
  const lines = (f.note || '').split('\n'); while (lines.length && /^https?:\/\/\S+$/.test(lines[lines.length - 1].trim())) f.links.unshift(lines.pop().trim()); f.note = lines.join('\n').trimEnd();
  K.getEvent(e.cal, e.id).then(g => {
    if (evForm !== f) return;
    f.rems = g.reminders && !g.reminders.useDefault ? (g.reminders.overrides || []).map(o => [o.minutes, o.method === 'email' ? 2 : 1]) : null;
    f.guests = (g.attendees || []).filter(x => !x.self).map(x => x.email);
    if (view.name === 'event') draw();
  }).catch(() => {});
  go('event');
}
function choose(title, options) { return new Promise(res => { let done = false; const close = sheet(`<div class="gh">${esc(title)}</div>` + options.map((o, i) => `<button class="row" data-v="${i}"><span>${esc(o)}</span></button>`).join(''), v => { done = true; res(Number(v)); }); setTimeout(() => { const s = [...document.querySelectorAll('.sheet')].pop(); if (s) s.querySelector('.bg').addEventListener('click', () => { if (!done) res(-1); }); }, 0); return close; }); }
const REM_TEXT = ([m, k]) => (m === 0 ? 'At the time' : m % 10080 === 0 ? m / 10080 + (m === 10080 ? ' week' : ' weeks') + ' before' : m % 1440 === 0 ? m / 1440 + (m === 1440 ? ' day' : ' days') + ' before' : m % 60 === 0 ? m / 60 + (m === 60 ? ' hour' : ' hours') + ' before' : m + ' minutes before') + (k === 2 ? ' as email' : '');
function remSheet() {
  readForm();
  let n = 30, unit = 1, how = 1;
  popup('Notification', {
    render: () => `<div class="stepper"><input class="hin" id="remn" type="number" min="0" value="${n}" style="width:90px"></div>${hlChips('u', ['1', '60', '1440', '10080'], ['minutes', 'hours', 'days', 'weeks'], String(unit))}${hlChips('k', ['1', '2'], ['Notification', 'Email'], String(how))}`,
    onClick: (v, el, a) => { n = Number(a.root.querySelector('#remn').value) || 0; const [k, x] = v.split(':'); if (k === 'u') unit = Number(x); else how = Number(x); a.paint(); },
    onOk: a => { n = Math.max(0, Number(a.root.querySelector('#remn').value) || 0); evForm.rems = [...(evForm.rems || []), [n * unit, how]]; draw(); },
  });
}
const RFREQ = [['', 'Does not repeat'], ['FREQ=DAILY', 'Every day'], ['FREQ=WEEKLY', 'Every week'], ['FREQ=MONTHLY', 'Every month'], ['FREQ=YEARLY', 'Every year']];
function ruleName(r) {
  if (!r) return 'Does not repeat';
  const f = RFREQ.find(x => x[0] === r); if (f) return f[1];
  const m = Object.fromEntries(r.split(';').map(x => x.split('=')));
  const unit = { DAILY: 'day', WEEKLY: 'week', MONTHLY: 'month', YEARLY: 'year' }[m.FREQ] || '';
  const n = Number(m.INTERVAL || 1);
  return `Every ${n > 1 ? n + ' ' + unit + 's' : unit}${m.BYDAY ? ' on ' + m.BYDAY.split(',').map(x => ({ SU: 'Sun', MO: 'Mon', TU: 'Tue', WE: 'Wed', TH: 'Thu', FR: 'Fri', SA: 'Sat' })[x] || x).join(', ') : ''}${m.COUNT ? ', ' + m.COUNT + ' times' : m.UNTIL ? ', until ' + Number(m.UNTIL.slice(6, 8)) + '/' + Number(m.UNTIL.slice(4, 6)) : ''}`;
}
function eventPage() {
  const f = evForm;
  if (!f) { go('calendar'); return ''; }
  const cal = K.cal.calendars.find(c => c.id === f.cal) || {};
  const tm = d => compactTime(d, true);
  return `<header class="tt"><button class="ib" data-act="evclose">${ic('x')}</button><div class="tw"><input class="ntitle" id="evtitle" placeholder="Title" value="${esc(f.title)}"></div></header>
    <div class="evf">
    <button class="row" data-act="evallday">${ic('clock')}<span>All day</span><span class="grow"></span>${ic(f.allDay ? 'toggle-right' : 'toggle-left', f.allDay ? 'or' : '')}</button>
    <div class="row"><span class="ico"></span><button class="lk2" data-evwhen="start">${fmtDay(f.start)}</button><span class="grow"></span>${f.allDay ? '' : `<button class="lk2" data-evwhen="start">${tm(f.start)}</button>`}</div>
    <div class="row"><span class="ico"></span><button class="lk2" data-evwhen="end">${fmtDay(f.end)}</button><span class="grow"></span>${f.allDay ? '' : `<button class="lk2" data-evwhen="end">${tm(f.end)}</button>`}</div>
    ${f.rec ? '' : `<button class="row" data-act="evrepeat">${ic('repeat')}<span>${esc(ruleName(f.rrule))}</span></button>`}
    <button class="row" data-act="evcal">${ic('calendar')}<span>${esc(cal.summaryOverride || cal.summary || '')}</span></button>
    <div class="row">${ic('map-pin')}<input id="evwhere" placeholder="Place" value="${esc(f.where)}"></div>
    <div class="row top">${ic('notebook-text')}<textarea id="evnote" placeholder="Notes">${esc(f.note)}</textarea></div>
    ${(f.rems || []).map((r, i) => `<div class="row">${ic('bell')}<span>${esc(REM_TEXT(r))}</span><span class="grow"></span><button class="ib sm" data-x="evremx:${i}">${ic('x', 'faint')}</button></div>`).join('')}<button class="row" data-x="evrem">${ic('bell-plus')}<span class="g1">Add notification</span></button>
    ${(f.guests || []).map((g, i) => `<div class="row">${ic('users')}<span>${esc(g)}</span><span class="grow"></span><button class="ib sm" data-x="evguestx:${i}">${ic('x', 'faint')}</button></div>`).join('')}<div class="row">${ic('user-plus')}<input id="evguest" type="email" placeholder="Add guests"></div>
    ${(f.links || []).map((g, i) => `<div class="row">${ic('link')}<a href="${esc(g)}" target="_blank" rel="noopener">${esc(g)}</a><span class="grow"></span><button class="ib sm" data-x="evlinkx:${i}">${ic('x', 'faint')}</button></div>`).join('')}<div class="row">${ic('link')}<input id="evlink" type="url" placeholder="Add link"></div>
    ${f.id && !f.copy ? `<button class="row" data-x="evdup">${ic('copy-plus')}<span>Duplicate</span></button><button class="row" data-act="evdel">${ic('trash-2')}<span>Delete</span></button>` : ''}
    <button class="okb" data-act="evsave">${ic('check')}</button></div>`;
}
function readForm() {
  const f = evForm; if (!f) return;
  const t = $('#evtitle'), w = $('#evwhere'), n = $('#evnote'), g = $('#evguest'), l = $('#evlink');
  if (t) f.title = t.value; if (w) f.where = w.value; if (n) f.note = n.value;
  if (g && g.value.trim()) { if (g.value.includes('@')) { f.guests.push(g.value.trim()); g.value = ''; } else toast('Add an email address'); }
  if (l && l.value.trim()) { f.links.push(/^https?:\/\//.test(l.value.trim()) ? l.value.trim() : 'https://' + l.value.trim()); l.value = ''; }
}
// 256: one picker: the month grid beside hour and minute, AM/PM, any minute, check mark to finish.
function pickWhen(which) {
  readForm();
  const f = evForm, d = new Date(f[which]);
  let shown = new Date(d.getFullYear(), d.getMonth(), 1);
  const s = document.createElement('div'); s.className = 'sheet';
  const render = () => {
    const first = new Date(shown); first.setDate(1 - first.getDay());
    let grid = '';
    for (let i = 0; i < 42; i++) { const x = new Date(first); x.setDate(first.getDate() + i); const on = K.dayKey(x) === K.dayKey(d); grid += `<button class="gd${x.getMonth() !== shown.getMonth() ? ' mu' : ''}${on ? ' on' : ''}" data-gd="${K.dayKey(x)}">${x.getDate()}</button>`; }
    const h12 = d.getHours() % 12 || 12, pm = d.getHours() >= 12;
    s.innerHTML = `<div class="bg"></div><div class="bd wide"><div class="hd"><i></i></div><div class="pk2"><div class="mg"><div class="mh"><button data-mv="-1">${ic('chevron-left')}</button><b>${MONTHS[shown.getMonth()]} ${shown.getFullYear()}</b><button data-mv="1">${ic('chevron-right')}</button></div><div class="grid7">${grid}</div></div>
      ${f.allDay ? '' : `<div class="dials"><div class="dcol">${[...Array(12)].map((_, i) => `<button class="${h12 === i + 1 ? 'on' : ''}" data-hh="${i + 1}">${i + 1}</button>`).join('')}</div><div class="dcol">${[0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55].map(m => `<button class="${d.getMinutes() === m ? 'on' : ''}" data-mm="${m}">${String(m).padStart(2, '0')}</button>`).join('')}<input class="mmx" type="number" min="0" max="59" value="${d.getMinutes()}"></div><div class="dcol ap"><button class="${pm ? '' : 'on'}" data-ap="am">AM</button><button class="${pm ? 'on' : ''}" data-ap="pm">PM</button></div></div>`}</div>
      <button class="okb" data-ok="1">${ic('check')}</button></div>`;
    icons();
  };
  render(); document.body.appendChild(s);
  s.addEventListener('input', e => { if (e.target.classList.contains('mmx')) { const m = Math.max(0, Math.min(59, Number(e.target.value) || 0)); d.setMinutes(m); } });
  s.addEventListener('click', e => {
    const t = e.target;
    if (t.closest('.bg')) { s.remove(); return; }
    const mv = t.closest('[data-mv]'); if (mv) { shown.setMonth(shown.getMonth() + Number(mv.dataset.mv)); render(); return; }
    const gd = t.closest('[data-gd]'); if (gd) { const [y, m, dd] = gd.dataset.gd.split('-').map(Number); d.setFullYear(y, m - 1, dd); render(); return; }
    const hh = t.closest('[data-hh]'); if (hh) { const pm = d.getHours() >= 12; d.setHours((Number(hh.dataset.hh) % 12) + (pm ? 12 : 0)); render(); return; }
    const mm = t.closest('[data-mm]'); if (mm) { d.setMinutes(Number(mm.dataset.mm)); render(); return; }
    const ap = t.closest('[data-ap]'); if (ap) { const h = d.getHours() % 12; d.setHours(h + (ap.dataset.ap === 'pm' ? 12 : 0)); render(); return; }
    if (t.closest('[data-ok]')) {
      const len = f.end - f.start;
      f[which] = new Date(d);
      if (which === 'start') f.end = new Date(f.start.getTime() + Math.max(len, f.allDay ? 0 : 15 * 6e4));
      if (f.end < f.start) f.end = new Date(f.start.getTime() + (f.allDay ? 0 : 36e5));
      s.remove(); draw();
    }
  });
}
// 268 A: custom repeat like Google's: a typed number, then day/week/month/year, the week days, and when it ends.
function repeatSheet() {
  readForm();
  sheet('<div class="gh">Repeat</div>' + RFREQ.map(([k, l]) => `<button class="row${evForm.rrule === k ? ' on' : ''}" data-v="r:${k}">${ic(k ? 'repeat' : 'x')}<span>${l}</span></button>`).join('') + `<button class="row" data-v="custom">${ic('settings-2')}<span>Custom</span></button>`, v => {
    if (v === 'custom') { customRepeat(); return; }
    evForm.rrule = v.slice(2); draw();
  });
}
function customRepeat() {
  const m = Object.fromEntries((evForm.rrule || 'FREQ=WEEKLY').split(';').map(x => x.split('=')));
  let n = Number(m.INTERVAL || 1), unit = m.FREQ || 'WEEKLY', days = new Set((m.BYDAY || ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][evForm.start.getDay()]).split(',')), end = m.COUNT ? 'count' : m.UNTIL ? 'until' : 'never', count = Number(m.COUNT || 10), until = m.UNTIL ? `${m.UNTIL.slice(0, 4)}-${m.UNTIL.slice(4, 6)}-${m.UNTIL.slice(6, 8)}` : '';
  const s = document.createElement('div'); s.className = 'sheet';
  const DAYS = [['SU', 'S'], ['MO', 'M'], ['TU', 'T'], ['WE', 'W'], ['TH', 'T'], ['FR', 'F'], ['SA', 'S']];
  const render = () => {
    s.innerHTML = `<div class="bg"></div><div class="bd"><div class="hd"><i></i></div><div class="gh">Custom repeat</div>
      <div class="row"><span>Every</span><input class="rn" type="number" min="1" value="${n}"><select class="ru">${[['DAILY', 'day'], ['WEEKLY', 'week'], ['MONTHLY', 'month'], ['YEARLY', 'year']].map(([k, l]) => `<option value="${k}"${unit === k ? ' selected' : ''}>${l}${n > 1 ? 's' : ''}</option>`).join('')}</select></div>
      ${unit === 'WEEKLY' ? `<div class="wdays">${DAYS.map(([k, l]) => `<button class="${days.has(k) ? 'on' : ''}" data-wd="${k}">${l}</button>`).join('')}</div>` : ''}
      <div class="lbl">Ends</div>
      <button class="row" data-end="never"><span class="rad${end === 'never' ? ' on' : ''}"><i></i></span><span>Never</span></button>
      <div class="row"><button class="rad${end === 'until' ? ' on' : ''}" data-end="until"><i></i>On</button><input type="date" class="ruu" value="${until}"></div>
      <div class="row"><button class="rad${end === 'count' ? ' on' : ''}" data-end="count"><i></i>After</button><input type="number" class="ruc" min="1" value="${count}"><span>times</span></div>
      <button class="okb" data-ok="1">${ic('check')}</button></div>`;
    icons();
  };
  const read = () => { n = Math.max(1, Number(s.querySelector('.rn').value) || 1); unit = s.querySelector('.ru').value; until = s.querySelector('.ruu').value; count = Math.max(1, Number(s.querySelector('.ruc').value) || 1); };
  render(); document.body.appendChild(s);
  s.addEventListener('change', e => { if (e.target.classList.contains('ru') || e.target.classList.contains('rn')) { read(); render(); } });
  s.addEventListener('click', e => {
    const t = e.target;
    if (t.closest('.bg')) { s.remove(); return; }
    const wd = t.closest('[data-wd]'); if (wd) { read(); if (!days.delete(wd.dataset.wd)) days.add(wd.dataset.wd); render(); return; }
    const en = t.closest('[data-end]'); if (en) { read(); end = en.dataset.end; render(); return; }
    if (t.closest('[data-ok]')) {
      read();
      let r = `FREQ=${unit}` + (n > 1 ? `;INTERVAL=${n}` : '') + (unit === 'WEEKLY' && days.size ? `;BYDAY=${[...days].join(',')}` : '');
      if (end === 'count') r += `;COUNT=${count}`; else if (end === 'until' && until) r += `;UNTIL=${until.replace(/-/g, '')}T235959Z`;
      evForm.rrule = r; s.remove(); draw();
    }
  });
}
async function saveEventForm() {
  readForm();
  const f = evForm;
  if (!f.title.trim()) { toast('Title'); return; }
  if (f.rec && !f.copy) { const i = await choose('Save changes to', ['This event', 'This and following events', 'All events']); if (i < 0) return; f.how = ['this', 'following', 'all'][i]; }
  try { await K.saveEvent(f); localStorage.setItem('li.lastcal', f.cal); evForm = null; toast('Saved'); go('calendar'); }
  catch (e) { if (e.message === 'reconnect') { K.cal.error = 'reconnect'; draw(); } else toast('Not saved: ' + e.message); }
}

// ---------- Ask Claude (the shared note every device uses; answers as orange boxes) ----------
let askArchive = false, askLoading = false, askEdit = null;
async function loadAsk(force) {
  if (askLoading || ((A.ask.loaded || A.ask.error) && !force)) return;
  askLoading = true; await A.load(); askLoading = false;
  if (['ask', 'today', 'notes'].includes(view.name)) draw();
}
function answerBox(a, it) {
  const isNew = !A.ask.read.has(a.key), st = A.stale(a, it.text);
  return `<button class="abox${isNew ? ' new' : ''}${st ? ' stale' : ''}" data-ans="${esc(it.id)}"><span class="ah">${ic('sparkle', 'or')}<b>Claude${a.at ? ' · ' + esc(fmtWhen(a.at)) : ''}</b>${isNew ? '<em>New</em>' : ''}</span><span class="at">${md(a.text)}</span></button>`;
}
const fmtWhen = t => { const d = new Date(t); return `${d.getDate()}/${d.getMonth() + 1} ${compactTime(d, true)}`; };
function askPage() {
  claudLoad();
  let h = title(askArchive ? 'Ask Claudinei archive' : 'Ask Claudinei', `<button class="ib${askArchive ? ' or' : ''}" data-act="askarch" title="Archive">${ic('archive', askArchive ? 'or' : '')}</button>`);
  if (!A.ask.loaded) { if (A.ask.error) return h + errLine(A.ask.error === '401' ? 'reconnect' : A.ask.error); loadAsk(); return h; }
  const l = askArchive ? A.archived() : A.items();
  // R182: while the Ask Claude-Inator Bot is paused.
  if (!askArchive && claud.paused) h += `<div class="callout">${`<span class="ah">${ic('circle-pause', 'or')}<span>Claudinei's answers are paused</span></span>`}</div>`;
  h += '<div class="asks">' + l.map(it => {
    const a = askArchive ? (it.answer != null ? { text: it.answer, at: it.answerAt, key: 'arch:' + it.id } : null) : A.ask.answers[it.id];
    const meta = [it.device, it.at ? fmtWhen(it.at) : ''].filter(Boolean).join(' · ');
    const txt = askEdit === it.id ? `<textarea class="aed" data-aed="${esc(it.id)}">${esc(it.text)}</textarea>` : `<span class="aq" data-aq="${esc(it.id)}">${esc(it.text)}</span>`;
    return `<div class="ask" data-askrow="${esc(it.id)}"><button class="ck2${askArchive ? ' on' : ''}" data-atick="${esc(it.id)}">${ic(askArchive ? 'circle-check' : 'circle')}</button><div class="ab">${txt}${it.note ? `<small>${ic('file-text')}${esc(it.note)}</small>` : ''}${it.quote.map(q => `<blockquote>${esc(q)}</blockquote>`).join('')}<small class="am">${esc(meta)}</small>${a ? (askArchive ? `<div class="abox"><span class="ah">${ic('sparkle', 'or')}<b>Claude${a.at ? ' · ' + esc(fmtWhen(a.at)) : ''}</b></span><span class="at">${md(a.text)}</span></div>` : answerBox(a, it)) : askArchive ? '' : `<span class="wait">${ic('hourglass')}Waiting</span>`}</div></div>`;
  }).join('') + '</div>';
  if (!askArchive) h += `<div class="askin"><textarea id="askq" placeholder="Ask Claudinei something"></textarea><button class="okb" data-act="asksend">${ic('arrow-up')}</button></div>`;
  return h;
}
async function askDo(f, ok) {
  try { await f(); if (ok) toast(ok); } catch (e) { if (/reconnect|401/.test(e.message)) { A.ask.error = 'reconnect'; } else toast('Not saved: ' + e.message); }
  draw();
}
function openAnswer(id) {
  const it = A.items().find(x => x.id === id), a = A.ask.answers[id]; if (!a) return;
  sheet(`<div class="gh">${esc(it ? it.text : '')}</div><div class="abig">${md(a.text)}</div>`, () => {});
  if (!A.ask.read.has(a.key)) A.markRead([a.key]).then(draw, () => {});
}
// ---------- More, Settings, Databases (the phone's More button: Databases, Settings) ----------
const siteLink = () => location.origin + location.pathname;
function moreSheet() {
  const rows = [];
  if (M.db.me.owner) rows.push(['database', 'Databases', 'dbs']);
  rows.push(['settings', 'Settings', 'settings']);
  sheet(rows.map(([i, l, v]) => `<button class="row" data-v="${v}">${ic(i)}<span>${l}</span></button>`).join(''), v => go(v));
}
// ---------- Settings (3.4, toolkit order R177: section name above each card, no row lines) ----------
function setRow(icon, label, value, attrs) { return `<button class="row" ${attrs}>${ic(icon)}<span>${esc(label)}</span>${value != null && value !== '' ? `<em>${esc(value)}</em>` : ''}</button>`; }
function freePlanCard() {
  if (M.db.me.owner) C.fpShare();
  const t = C.fpTotal(), m = C.fpMine(), near = t.r >= C.FP.READS * 0.8 || t.w >= C.FP.WRITES * 0.8;
  const line = (n, u, max) => `<div class="fpl"><div class="fpt"><span>${n}</span><span class="g1">${u.toLocaleString('en-US')} / ${max.toLocaleString('en-US')}</span></div>${HL.bar(Math.round(100 * u / max))}</div>`;
  return `<div class="fpcard${near ? ' near' : ''}"><div class="fph">${ic('gauge', near ? 'or' : '')}<b>Free plan</b></div>${line('Reads today, all Inator apps', t.r, C.FP.READS)}${line('Writes today, all Inator apps', t.w, C.FP.WRITES)}<div class="g1 fpme">This website: ${m.r.toLocaleString('en-US')} reads, ${m.w.toLocaleString('en-US')} writes</div></div>`;
}
const card = (head, body) => `${head ? `<div class="sgh">${esc(head)}</div>` : ''}<div class="scard">${body}</div>`;
function settingsPage() {
  let h = title('Settings');
  if (!M.db.me.owner) {
    h += card('Account', `<div class="row">${ic('user-round')}<span>${esc(M.db.me.email || '')}</span></div><button class="row" data-act="signout">${ic('log-out')}<span>Sign out</span></button>`);
    return h + card('Screen', setRow('type', 'Text size', (LK.get().isBig ? LK.get().big : LK.get().size) + '%', 'data-go="textsize"') + setRow('swatch-book', 'Themes', LK.theme().name, 'data-go="themes"'));
  }
  h += freePlanCard();
  const cp = [...M.db.pages.values()].find(isClaudinei);
  if (cp) h += card('Claudinei', setRow('sparkle', cp.name, '', `data-page="${esc(cp.id)}"`));
  const last = C.state.last ? dayTime(C.state.last) : '';
  const err = C.state.error && C.state.error !== 'reconnect' ? C.state.error : '';
  h += card('Sync', `<div class="srow${err ? ' bad' : ''}">${esc(C.state.status === 'syncing' ? 'Syncing now.' : err ? 'Last try: ' + err : last ? 'Last synced ' + last + '.' : 'Not synced yet.')}</div>`
    + (needsReconnect() ? `<button class="row" data-act="reconnect">${ic('refresh-cw', 'or')}<span>Reconnect</span></button>` : `<button class="row" data-act="sync">${ic('refresh-cw')}<span>Sync now</span></button>`));
  const lk = LK.get();
  h += card('Screen', setRow('type', 'Text size', (lk.isBig ? lk.big : lk.size) + '%', 'data-go="textsize"') + setRow('folder', 'Drive folders', '', 'data-go="drivedata"') + setRow('database', 'Databases', '', 'data-go="dbs"') + setRow('list-checks', 'Task choices', '', 'data-go="taskoptions"') + setRow('palette', 'Extra colours', lk.extras.length || '', 'data-x="extras"') + setRow('swatch-book', 'Themes', LK.theme().name, 'data-go="themes"') + setRow('shapes', 'Icons', '', 'data-go="icons"'));
  h += card('E-ink', `<button class="row" data-x="eink">${ic('tablet-smartphone')}<span>E-ink look</span>${onoff(lk.einkLook)}</button><div class="frr${lk.einkLook ? '' : ' off'}"><div class="fpt"><span>Full refresh on page turns</span><b>${lk.fullRefresh ? 'every ' + lk.fullRefresh : 'Off'}</b></div><input type="range" min="0" max="30" step="1" value="${lk.fullRefresh}" data-lookr="fullRefresh"${lk.einkLook ? '' : ' disabled'}></div>`);
  h += card('Account', `<div class="row">${ic('user-round')}<span>${esc(M.db.me.email || '')}</span></div><button class="row" data-act="signout">${ic('log-out')}<span>Sign out of this website</span></button>`);
  h += card('Your data', setRow('download', 'Export everything', '.md + .csv', 'data-x="export"') + setRow('archive', 'Archive', '', 'data-go="archive"') + setRow('rotate-ccw', 'Import a backup', 'from Export everything', 'data-x="import"'));
  h += card('Website', `<div class="row">${ic('globe')}<span class="lk">${esc(siteLink())}</span></div><button class="row" data-act="copylink">${ic('copy')}<span>Copy the link</span></button><button class="row" data-act="sharelink">${ic('send')}<span>Send the link</span></button>`);
  h += card('', `<div class="row">${ic('sparkle')}<span>Life-Inator website</span><em>3.4</em></div>`);
  return h;
}
// R170, R144: normal and big text sizes, with a preview; Aa switches; big goes back to normal as she chose.
function textSizePage() {
  const x = LK.get();
  const back = x.backAt ? 'at' : x.backAfter ? String(x.backAfter) : 'aa';
  return `<header class="tt"><button class="ib" data-act="back">${ic('chevron-left')}</button><div class="tw"><h1>Text size</h1></div></header>
    ${card('Normal', `<div class="frr"><div class="fpt"><span>Normal</span><b>${x.size}%</b></div><input type="range" min="60" max="300" step="5" value="${x.size}" data-lookr="size"></div>`)}
    ${card('Big', `<div class="frr"><div class="fpt"><span>Big (Aa)</span><b>${x.big}%</b></div><input type="range" min="60" max="300" step="5" value="${x.big}" data-lookr="big"></div>`)}
    ${card('Big text back to normal', [['aa', 'Only when I tap Aa'], ['2', 'After 2 hours'], ['4', 'After 4 hours'], ['8', 'After 8 hours'], ['at', 'At a time']].map(([k, l]) => `<button class="row" data-x="tsback:${k}"><span class="rad${back === k ? ' on' : ''}"><i></i></span><span>${l}</span>${k === 'at' && back === 'at' ? `<input type="time" class="cdate" data-tsat="1" value="${esc(x.backAt)}">` : ''}</button>`).join(''))}
    <div class="tsprev" style="font-size:${(x.isBig ? x.big : x.size) / 100 * 16}px">The quick brown fox jumps over the lazy dog.</div>`;
}
// 686, R57: themes on this device: nine colours each, light or dark inside each theme.
function themesPage() {
  const x = LK.get();
  return `<header class="tt"><button class="ib" data-act="back">${ic('chevron-left')}</button><div class="tw"><h1>Themes</h1></div><button class="ib" data-x="thimport" title="Import">${ic('file-up')}</button></header>`
    + x.themes.map((t, i) => `<div class="scard thcard"><div class="row"><button class="grow2" data-x="thuse:${i}"><span class="rad${i === x.on ? ' on' : ''}"><i></i></span><b>${esc(t.name)}</b></button><button class="ib" data-x="thmenu:${i}">${ic('ellipsis-vertical')}</button></div>
      <div class="thsw">${LK.SLOTS.map((s, k) => `<button class="sw one" title="${esc(s)}" data-x="thcol:${i}:${k}" style="background:${t.c[k]}"></button>`).join('')}</div>
      <button class="row" data-x="thdark:${i}">${ic('moon')}<span>Dark</span>${onoff(t.dark)}</button></div>`).join('')
    + `<button class="row" data-x="thnew">${ic('plus')}<span>New theme</span></button>`;
}
// R162: one list of extra colours; every colour picker offers them after the app's own.
function extrasSheet() {
  const x = LK.get(), l = [...x.extras];
  popup('Extra colours', {
    render: () => `<div class="sws">${l.map((c, i) => `<button class="sw" data-v="x:${i}" style="background:${c}" title="${c}"></button>`).join('')}<button class="sw" data-v="add">${ic('plus')}</button></div>`,
    onClick: async (v, el, a) => {
      if (v === 'add') { colourPicker('New colour', '#F76E24', false, c => { if (c && !l.includes(c)) l.push(c); a.paint(); }); return; }
      const i = Number(v.slice(2)); if (await ask('Take ' + l[i] + ' off?', '', 'Remove')) { l.splice(i, 1); a.paint(); }
    },
    onOk: () => { LK.set({ extras: l }); draw(); },
  });
}
// R111: every icon: the bottom bar's (and their order), Ask Claudinei's.
function iconsPage() {
  const order = navOrder();
  return `<header class="tt"><button class="ib" data-act="back">${ic('chevron-left')}</button><div class="tw"><h1>Icons</h1></div></header>`
    + card('Bottom bar', `<div class="dl" id="navdl">${order.map(k => `<div class="row" data-tkey="${k}"><span class="grip" data-grip="${k}">${ic('grip-vertical', 'faint')}</span><button class="grow2" data-x="navic:${k}">${ic(navIcon(k))}<span>${esc(NAV[k][1])}</span></button></div>`).join('')}</div>`)
    + card('Mine', `<div class="icg">${(IC.lib.mine || []).map(i => `<span class="sw">${ic(i)}</span>`).join('')}</div>`);
}
// R203: the Drive folders and files the app made, and clearing this website's own data.
const driveData = { files: null, loading: false };
function driveDataPage() {
  let h = `<header class="tt"><button class="ib" data-act="back">${ic('chevron-left')}</button><div class="tw"><h1>Drive folders</h1></div></header>`;
  if (!driveData.files && !driveData.loading) { driveData.loading = true; F.listFolder().then(l => { driveData.files = l; driveData.loading = false; if (view.name === 'drivedata') draw(); }).catch(e => { driveData.files = []; driveData.error = e.message; driveData.loading = false; draw(); }); }
  h += card('Life-Inator feeds', `<div class="row">${ic('folder')}<span>Inator Apps › Life-Inator › Life-Inator feeds</span></div>` + (driveData.files || []).map(f => `<div class="row">${ic('file')}<span>${esc(f.name)}</span><em>${esc((f.modifiedTime || '').slice(0, 10))}</em></div>`).join(''));
  h += card('This website', `<div class="srow g1">This browser keeps a copy of your pages and tasks and its own settings.</div><button class="row" data-x="cleardata">${ic('trash-2')}<span>Clear this website's data in this browser</span></button>`);
  return h;
}
// R136: archived tasks and pages, brought back with a tap.
function archivePage() {
  const ts = [...M.db.tasks.values()].filter(t => t.archived), ps = [...M.db.pages.values()].filter(n => n.archived);
  return `<header class="tt"><button class="ib" data-act="back">${ic('chevron-left')}</button><div class="tw"><h1>Archive</h1></div></header>`
    + card('Pages', ps.map(n => `<div class="row">${ic(iconOf(n))}<span class="grow2">${esc(n.name)}</span><button class="chip" data-x="unarch:p:${esc(n.id)}">${ic('archive-restore')}Bring back</button></div>`).join(''))
    + card('Tasks', ts.map(t => `<div class="row">${ic('square-check')}<span class="grow2">${md1(t.name)}</span><button class="chip" data-x="unarch:t:${esc(t.id)}">${ic('archive-restore')}Bring back</button></div>`).join(''))
    + (N.notes.loaded ? card('Notes', N.notes.list.filter(n => n.head.archived === 'true').map(n => `<div class="row">${ic('sparkle')}<span class="grow2">${esc(N.displayTitle(n))}</span><button class="chip" data-x="unarchn:${esc(n.id)}">${ic('archive-restore')}Bring back</button></div>`).join('')) : (loadNotes(), ''));
}

// ---------- Export everything and Import a backup (R136): the same zip as the phone's ----------
const safeName = s => String(s || '').replace(/[\\/:*?"<>|]/g, ' ').trim() || 'Untitled';
function pagePath(n) { const l = [safeName(n.name)], seen = new Set(); let c = n; while ((c.parents || []).length && !seen.has(c.id)) { seen.add(c.id); c = M.db.pages.get(c.parents[0]); if (!c) break; l.unshift(safeName(c.name)); } return l.join('/'); }
function mdBlocks(l, ind = '') {
  let s = '';
  for (const b of l || []) {
    const t = b.text || '';
    if (b.kind === 'heading') s += `${ind}## ${t}\n\n`;
    else if (b.kind === 'checkbox') s += `${ind}- [${b.checked ? 'x' : ' '}] ${t}\n`;
    else if (b.kind === 'callout') s += `${ind}> ${t}\n\n`;
    else if (b.kind === 'chips') s += `${ind}${(b.chips || []).join(' · ')}\n\n`;
    else if (b.kind === 'toggle') s += `${ind}- ${t}\n` + mdBlocks(b.children, ind + '  ');
    else s += `${ind}${t}\n\n`;
  }
  return s;
}
function pageMd(n) {
  let s = `# ${n.name}\n\n` + (n.pinnedNote ? `> ${n.pinnedNote}\n\n` : '') + mdBlocks(n.blocks);
  if ((n.resources || []).length) s += '\n## Resources\n\n' + n.resources.map(r => `- ${r.url ? `[${r.name}](${r.url})` : r.name}`).join('\n') + '\n';
  if ((n.notes || []).length) s += '\n## Notes\n\n' + mdBlocks(n.notes);
  return s;
}
const csvCell = s => s == null ? '' : '"' + String(s).replace(/"/g, '""') + '"';
async function exportAll() {
  toast('Making the export');
  const files = [], used = new Set();
  for (const n of M.db.pages.values()) { let f = pagePath(n) + '.md'; for (let i = 2; used.has(f); i++) f = pagePath(n) + ' ' + i + '.md'; used.add(f); files.push({ name: 'Pages/' + f, text: pageMd(n) }); }
  let csv = 'Task,Progress,Done on,Due,When,Where,Importance,Category,Projects,Tags,Parent,Notes\n';
  for (const t of M.db.tasks.values()) {
    const places = (t.places || []).map(p => (M.db.pages.get(p) || {}).name).filter(Boolean).join('; '), par = t.parent ? M.db.tasks.get(t.parent) : null;
    csv += [csvCell(t.name), t.pct || 0, csvCell(t.doneOn), csvCell(t.due), csvCell(t.when), csvCell(t.where), csvCell(t.importance), csvCell(t.category), csvCell(places), csvCell((t.tags || []).join('; ')), csvCell(par && par.name), csvCell(t.notes)].join(',') + '\n';
  }
  files.push({ name: 'Tasks.csv', text: csv });
  let notes = [];
  try { if (!N.notes.loaded) await N.load(); notes = N.notes.list.filter(n => !n.special); } catch (e) { toast('Notes left out: ' + e.message); }
  for (const n of notes) files.push({ name: `Notes/${safeName(N.displayTitle(n))} ${n.id}.md`, text: `# ${N.displayTitle(n)}\n\n${n.body || ''}\n` });
  files.push({ name: 'Life-Inator backup.json', text: JSON.stringify({ v: 1, at: Date.now(), pages: { nodes: [...M.db.pages.values()] }, life: { tasks: [...M.db.tasks.values()] }, notes: notes.map(n => N.toFile(n)) }) });
  const d = new Date(), p = x => String(x).padStart(2, '0');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(Z.make(files)); a.download = `Life-Inator ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}${p(d.getMinutes())}.zip`;
  document.body.appendChild(a); a.click(); a.remove();
}
function importBackup() {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.zip,application/zip';
  inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    let b = null;
    try { const t = await Z.read(await f.arrayBuffer(), 'Life-Inator backup.json'); b = t && JSON.parse(t); } catch (e) { b = null; }
    if (!b) { toast("That file isn't a Life-Inator backup (made by Export everything since 3.2)"); return; }
    const pn = (b.pages && b.pages.nodes) || [], tn = (b.life && b.life.tasks) || [], nn = b.notes || [];
    let missing = 0, changed = 0;
    for (const x of pn) { const h = M.db.pages.get(x.id); if (!h) missing++; else if (h.updated !== x.updated) changed++; }
    for (const x of tn) { const h = M.db.tasks.get(x.id); if (!h) missing++; else if (h.updated !== x.updated) changed++; }
    const d = new Date(b.at || 0), when = d.toISOString().slice(0, 10) + ' ' + d.toTimeString().slice(0, 5);
    const opts = changed ? ['Bring back missing ones only', 'Also undo changes made since'] : ['Bring them back'];
    sheet(`<div class="gh">Backup from ${esc(when)}: ${missing} missing here, ${changed} changed since</div>` + opts.map((o, i) => `<button class="row" data-v="${i}"><span>${o}</span></button>`).join(''), async v => {
      const over = v === '1';
      let np = 0, nt = 0, nk = 0;
      for (const x of pn) { const h = M.db.pages.get(x.id); if (h && (!over || h.updated === x.updated)) continue; M.db.pages.set(x.id, x); M.touchPage(x); np++; }
      for (const x of tn) { const h = M.db.tasks.get(x.id); if (h && (!over || h.updated === x.updated)) continue; M.db.tasks.set(x.id, x); M.touchTask(x); nt++; }
      try {
        if (nn.length && !N.notes.loaded) await N.load();
        for (const s of nn) { const x = N.parse(s); if (!x || !x.id) continue; const h = N.notes.list.find(y => y.id === x.id); if (h && !over) continue; if (h) { x.fileId = h.fileId; x.version = h.version; } await N.save(x); nk++; }
      } catch (e) { toast('Notes not brought back: ' + e.message); }
      M.reindex(); after();
      toast(`${np} pages, ${nt} tasks and ${nk} notes brought back`);
    });
  };
  inp.click();
}

// ---------- News settings (R191, R193, R197, R201, R202; drawings 157A, 172A/B) ----------
const NTYPES = [['keyword', 'Keyword', 'hash'], ['subject', 'Subject', 'tag'], ['person', 'Person', 'user'], ['source', 'Source', 'newspaper'], ['rss', 'RSS', 'rss']];
const ROLES = [['narrative', 'Narrative'], ['fast', 'Fast news']];
const ntype = t => NTYPES.find(x => x[0] === t) || NTYPES[0];
const trustDots = (n, big) => `<span class="tdots${big ? ' big' : ''}">${[1, 2, 3].map(i => big ? `<button data-v="trust:${i}" class="${i <= n ? 'on' : ''}"></button>` : `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;
function followTerms(g) {
  const t = g.follow.map(f => `<span>${ic(ntype(f.type)[2])}${esc(f.value)}</span>`);
  if ((g.ask || '').trim()) t.push(`<span class="ask">${ic('message-square-text')}${esc(g.ask.trim())}</span>`);
  return t.length ? `<div class="nterms">${t.join('')}</div>` : '';
}
function wordChips(words, key, page) {
  const a = v => page ? `data-x="${key}:${v}"` : `data-v="${key}${v}"`;
  return `${words.length ? `<div class="wchips">${words.map((w, i) => `<button class="chip" ${a('x:' + i)}>${esc(w)}${ic('x')}</button>`).join('')}</div>` : ''}<div class="addr"><input class="hin" data-add="${key}" placeholder="add a word"><button class="pb" ${a('add')}>${ic('plus', 'or')}</button></div>`;
}
const cleanWord = s => String(s || '').trim().replace(/\s{2,}/g, ' ').toLowerCase();
function newsSettingsPage() {
  if (!F.news.loaded) F.loadNews().then(() => { if (view.name === 'newssettings') draw(); });
  const d = F.news.data;
  let h = `<header class="tt"><button class="ib" data-act="back">${ic('chevron-left')}</button><div class="tw"><h1>News settings</h1></div></header>`;
  h += card('Groups', `<div class="dl" id="ngdl">${d.groups.map((g, i) => `<div class="ngr${g.on ? '' : ' off'}" data-tkey="${i}"><span class="grip" data-grip="${i}">${ic('grip-vertical', 'faint')}</span><button class="grow2" data-x="ngroup:${i}">${ic(g.icon || 'newspaper')}<span class="ngn"><span>${esc(g.name)}</span>${followTerms(g)}</span></button><em>${g.articles}</em><button data-x="nghl:${i}">${onoff(g.highlight)}</button></div>`).join('')}</div><button class="addb" data-x="ngroup:new">${ic('plus', 'or')}<span>Add group</span></button>`);
  h += card('Trusted sources', d.trusted.map((s, i) => `<button class="row" data-x="nsrc:${i}"><span class="grow2"><span>${esc(s.name)}</span><span class="g1 small">${esc((ROLES.find(r => r[0] === s.role) || ROLES[0])[1])}</span></span>${trustDots(s.trust)}${ic('chevron-right', 'g1')}</button>`).join('') + `<button class="addb" data-x="nsrc:new">${ic('plus', 'or')}<span>Add source</span></button>`);
  h += card('Muted words', `<div class="wbox">${wordChips(d.muted, 'nmw', true)}</div>`);
  return h;
}
const newsSave = () => F.saveNews().catch(e => toast('Not saved on Drive: ' + e.message));
function newsGroupSheet(i) {
  const d = F.news.data, old = i === 'new' ? null : d.groups[Number(i)], breaking = !!old && old.name.toLowerCase() === F.BREAKING.toLowerCase();
  const g = old ? JSON.parse(JSON.stringify(old)) : { id: 'g' + Date.now(), name: '', icon: null, on: true, highlight: false, notify: false, articles: 5, ask: '', follow: [], muted: [] };
  let type = 0;
  const read = a => { const n = a.root.querySelector('#ngname'), k = a.root.querySelector('#ngask'); if (n && !breaking) g.name = n.value.trim(); if (k) g.ask = k.value.trim(); };
  const p = popup(old ? 'Edit group' : 'New group', {
    render: () => `<div class="ngtop">${old && !breaking ? `<button class="ib" data-v="del" title="Delete group">${ic('trash-2')}</button>` : ''}</div>
      <div class="icrow"><button class="ibx" data-v="icon">${ic(g.icon || 'newspaper')}</button><input class="hin" id="ngname" placeholder="Name" value="${esc(g.name)}"${breaking ? ' disabled' : ''}></div>
      ${breaking ? '' : `<div class="plab">Follow</div>${g.follow.length ? `<div class="wchips">${g.follow.map((f, k) => `<button class="chip" data-v="fx:${k}">${ic(ntype(f.type)[2])}${esc(f.value)}${ic('x')}</button>`).join('')}</div><div class="psep"></div>` : ''}
      <div class="tpills">${NTYPES.map((t, k) => `<button class="tpill${k === type ? ' on' : ''}" data-v="ft:${k}">${ic(t[2])}${t[1]}</button>`).join('')}</div>
      <div class="addr"><input class="hin" data-add="f" placeholder="${type === 4 ? 'RSS link' : type === 3 ? 'Source name' : 'add a word'}"><button class="pb" data-v="fadd">${ic('plus', 'or')}</button></div>
      <div class="plab">Ask</div><textarea class="hin" id="ngask" rows="2" placeholder="What to look for, in your words">${esc(g.ask)}</textarea>
      <div class="plab">Muted words</div><div class="wbox">${wordChips(g.muted, 'g')}</div>`}
      <div class="swr"><span>Articles</span><button class="pm" data-v="minus">${ic('minus')}</button><b>${g.articles}</b><button class="pm" data-v="plus">${ic('plus')}</button></div>
      <button class="swr" data-v="hl"><span>Highlight</span>${onoff(g.highlight)}</button><button class="swr" data-v="notify"><span>Notify</span>${onoff(g.notify)}</button><button class="swr" data-v="on"><span>On</span>${onoff(g.on)}</button>`,
    onClick: async (v, el, a) => {
      read(a);
      if (v === 'del') { if (await ask('Delete the group ' + old.name + '?', '', 'Delete')) { d.groups.splice(d.groups.indexOf(old), 1); newsSave(); a.close(); draw(); } return; }
      if (v === 'icon') { iconSheet(g.icon, c => { g.icon = c; a.paint(); }); return; }
      if (v.startsWith('fx:')) g.follow.splice(Number(v.slice(3)), 1);
      else if (v.startsWith('ft:')) type = Number(v.slice(3));
      else if (v === 'fadd') { const w = a.root.querySelector('[data-add=f]').value.trim().replace(/\s+/g, ' '); if (!w) return; g.follow.push({ type: NTYPES[type][0], value: w }); }
      else if (v.startsWith('gx:')) g.muted.splice(Number(v.slice(3)), 1);
      else if (v === 'gadd') { const w = cleanWord(a.root.querySelector('[data-add=g]').value); if (!w || g.muted.includes(w)) return; g.muted.push(w); }
      else if (v === 'minus') { if (g.articles > 1) g.articles--; }
      else if (v === 'plus') { if (g.articles < 30) g.articles++; }
      else if (v === 'hl') g.highlight = !g.highlight;
      else if (v === 'notify') g.notify = !g.notify;
      else if (v === 'on') g.on = !g.on;
      a.paint();
    },
    onOk: a => {
      read(a);
      if (!g.name) { const n = a.root.querySelector('#ngname'); if (n) n.focus(); return false; }
      if (old) d.groups[d.groups.indexOf(old)] = g; else d.groups.push(g);
      newsSave(); draw();
    },
  });
  p.root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.add) { e.preventDefault(); const b = p.root.querySelector(`[data-v=${e.target.dataset.add}add]`); if (b) b.click(); } });
}
function sourceSheet(i) {
  const d = F.news.data, old = i === 'new' ? null : d.trusted[Number(i)];
  const s = old ? { ...old } : { name: '', role: 'narrative', trust: 2 };
  const read = a => { s.name = a.root.querySelector('#nsname').value.trim(); };
  popup(old ? 'Source' : 'New source', {
    render: () => `<input class="hin" id="nsname" placeholder="Name, like Brasil de Fato" value="${esc(s.name)}"><div class="plab">Role</div><div class="tpills two">${ROLES.map(r => `<button class="tpill${s.role === r[0] ? ' on' : ''}" data-v="role:${r[0]}">${r[1]}</button>`).join('')}</div><div class="plab">Trust</div>${trustDots(s.trust, true)}${old ? `<button class="row" data-v="rm">${ic('trash-2')}<span>Remove from trusted sources</span></button>` : ''}`,
    onClick: async (v, el, a) => {
      read(a);
      if (v.startsWith('role:')) s.role = v.slice(5);
      else if (v.startsWith('trust:')) s.trust = Number(v.slice(6));
      else if (v === 'rm') { if (await ask('Take ' + old.name + ' off trusted sources?', '', 'Remove')) { d.trusted.splice(d.trusted.indexOf(old), 1); newsSave(); a.close(); draw(); } return; }
      a.paint();
    },
    onOk: a => { read(a); if (!s.name) return false; if (old) d.trusted[d.trusted.indexOf(old)] = s; else d.trusted.push(s); newsSave(); draw(); },
  });
}
// R198: ask the News-Inator for the newer articles it already found today.
async function bringNewer() {
  try { await F.writeNamed('news-request.json', JSON.stringify({ ask: 'newer', date: isoDay(), at: Date.now(), device: 'Website' }, null, 1)); localStorage.setItem('li.newsAskedAt', String(Date.now())); toast('Asked for newer news'); draw(); }
  catch (e) { toast('Not asked: ' + e.message); }
}
// ---------- Important mail rules (R154) and In my words (R13), shared with the phone through mail-rules.json ----------
const mailR = { rules: JSON.parse(localStorage.getItem('li.mailRules') || 'null'), words: localStorage.getItem('li.mailWords') || '', fromWords: JSON.parse(localStorage.getItem('li.mailFromWords') || '[]'), loaded: false };
async function loadMailRules() {
  if (mailR.loaded || !M.db.me.owner) return; mailR.loaded = true;
  try { const o = await F.readJson('mail-rules.json'); if (o) { mailR.rules = o.rules || []; mailR.words = o.words || ''; mailR.fromWords = o.fromWords || []; keepMail(); draw(); } } catch (e) { /* keeps this browser's copy */ }
}
function keepMail() { localStorage.setItem('li.mailRules', JSON.stringify(mailR.rules)); localStorage.setItem('li.mailWords', mailR.words); localStorage.setItem('li.mailFromWords', JSON.stringify(mailR.fromWords)); }
async function saveMailRules() { keepMail(); try { await F.writeNamed('mail-rules.json', JSON.stringify({ rules: mailR.rules, words: mailR.words, fromWords: mailR.fromWords, updated: Date.now() }, null, 1)); } catch (e) { toast('Not saved on Drive: ' + e.message); } }
function mailSection() {
  loadMailRules();
  const rs = mailRules();
  return `<div class="sgh">${ic('bell-ring')} Important mail</div>${rs.map((r, i) => `<div class="mrule"><button class="grow2" data-x="mrule:${i}">${ic(r.i || 'mail', r.o ? 'or' : '')}<span>${esc(r.f || 'From')}</span><span class="g1">matches</span><b>${esc(r.m)}</b></button><button class="ib" data-x="mrulex:${i}">${ic('x', 'faint')}</button></div>`).join('')}
    <button class="addb" data-x="mrule:new">${ic('plus', 'or')}<span>Add a rule</span></button>
    <div class="sgh">${ic('sparkle')} In my words</div><textarea class="hin mwords" id="mwords" rows="3">${esc(mailR.words)}</textarea>`;
}
function mailRuleSheet(i) {
  const rs = [...mailRules()], old = i === 'new' ? null : rs[Number(i)];
  const r = old ? { ...old } : { f: 'From', m: '', i: 'mail', o: false };
  popup(old ? 'Rule' : 'New rule', {
    render: () => `<div class="tpills two">${['From', 'Subject'].map(f => `<button class="tpill${r.f === f ? ' on' : ''}" data-v="f:${f}">${f}</button>`).join('')}</div><div class="icrow"><button class="ibx" data-v="icon">${ic(r.i, r.o ? 'or' : '')}</button><input class="hin" id="mre" placeholder="regex" value="${esc(r.m)}"></div>`,
    onClick: (v, el, a) => { r.m = a.root.querySelector('#mre').value; if (v.startsWith('f:')) r.f = v.slice(2); else if (v === 'icon') { iconSheet(r.i, (c, or) => { r.i = c; r.o = !!or; a.paint(); }); return; } a.paint(); },
    onOk: a => {
      r.m = a.root.querySelector('#mre').value.trim();
      if (!r.m) return;
      try { new RegExp(r.m); } catch (e) { toast("That regex doesn't work."); return false; }
      if (old) rs[Number(i)] = r; else rs.push(r);
      mailR.rules = rs; saveMailRules(); draw();
    },
  });
}

function dbsPage() {
  const l = [...M.db.pages.values()].filter(M.isDatabase).sort((a, b) => a.name.localeCompare(b.name));
  return title('Databases') + l.map(n => placeRow(n, '')).join('');
}

// Small actions by name (data-x="name:arg"), so a new button needs one line here.
const X = {
  tday: () => pickDay(),
  ttop: () => { (document.querySelector('main') || document.scrollingElement).scrollTo({ top: 0 }); window.scrollTo({ top: 0 }); },
  tbottom: () => { const m = document.querySelector('main'); if (m) m.scrollTo({ top: m.scrollHeight }); window.scrollTo({ top: document.body.scrollHeight }); },
  nebo: () => neboInfo(),
  checkin: () => {
    CA.checkIn(); toast('Message copied. Paste it in Signal.');
    // R118: the check-in also goes on the calendar she chose in Cacu settings.
    const c = K.byKey(M.setting('cacu.checkinCal', '')); if (c) { const s2 = new Date(); s2.setSeconds(0, 0); K.saveEvent({ cal: c.id, title: CA.checkinTitle(), allDay: false, start: s2, end: new Date(s2.getTime() + 15 * 6e4) }).catch(() => {}); }
    after();
  },
  cacuset: () => cacuSettings(),
  extras: () => extrasSheet(),
  skind: v => { searchKind = Number(v); draw(); },
  sqx: () => { searchQ = ''; draw(); const q = $('#sq'); if (q) q.focus(); },
  nselx: () => { noteSel.clear(); draw(); },
  unarchn: id => { const n = N.notes.list.find(x => x.id === id); if (!n) return; delete n.head.archived; draw(); N.save(n).catch(e => toast('Not saved: ' + e.message)); },
  nselarch: () => notesArchive(true),
  nseldel: () => notesDelete(),
  hnum: () => sheet(`<div class="gh">Numbers on Home</div>` + HOME_NUMS.map(([i, l], k) => `<button class="row" data-v="${k}">${ic(i, k === homeNumKind() ? 'or' : '')}<span>${l}</span></button>`).join(''), v => { localStorage.setItem('li.homeNumber', v); draw(); }),
  hlock: () => { localStorage.setItem('li.homeLocked', homeLocked() ? '0' : '1'); draw(); },
  hopen: id => { localStorage.setItem('li.homeOpen.' + id, homeOpen(id) ? '0' : '1'); draw(); },
  hnew: () => sheet(`<div class="gh">New</div><button class="row" data-v="task">${ic('square-check')}<span>Task</span></button><button class="row" data-v="project">${ic('folder-plus')}<span>Project</span></button><button class="row" data-v="page">${ic('file-plus')}<span>Page</span></button>`, w => { if (w === 'task') { newTaskSheet({}); return; } pickPlace('Put it in', pid => { const s2 = prompt(w === 'project' ? 'New project' : 'New page', ''); if (s2 && s2.trim()) { const k = M.addPage(s2, w, pid || null); go('page', k.id); } }); }),
  hpinned: () => { const home = M.tops().find(t => t.name === 'Home'); if (!home) return; const s2 = prompt('Pinned note', home.pinnedNote || ''); if (s2 != null) { home.pinnedNote = s2.trim() || null; M.touchPage(home); after(); } },
  sumopen: id => { localStorage.setItem('li.sumOpen.' + id, localStorage.getItem('li.sumOpen.' + id) === '0' ? '1' : '0'); draw(); },
  sumset: id => { const n = M.db.pages.get(id); if (n) summarySettings(n); },
  sumfb: id => { const n = M.db.pages.get(id); if (n) summaryFeedback(n); },
  newer: () => bringNewer(),
  nmw: v => { const l = F.news.data.muted; if (v === 'add') { const w = cleanWord(($('[data-add=nmw]') || {}).value); if (!w || l.includes(w)) return; l.push(w); } else l.splice(Number(v.slice(2)), 1); newsSave(); draw(); },
  nset: () => go('newssettings'),
  ngroup: v => newsGroupSheet(v),
  nghl: v => { const g = F.news.data.groups[Number(v)]; g.highlight = !g.highlight; newsSave(); draw(); },
  nsrc: v => sourceSheet(v),
  mrule: v => mailRuleSheet(v),
  mrulex: async v => { if (!await ask('Remove this rule?', '', 'Remove')) return; mailR.rules = mailRules().filter((r, i) => i !== Number(v)); saveMailRules(); draw(); },
  eink: () => { LK.set({ einkLook: !LK.get().einkLook }); draw(); },
  tsback: v => { if (v === 'at') LK.set({ backAt: LK.get().backAt || '07:00', backAfter: 0 }); else LK.set({ backAt: '', backAfter: v === 'aa' ? 0 : Number(v) }); draw(); },
  thuse: v => { LK.set({ on: Number(v) }); draw(); },
  thdark: v => { const x = LK.get(); x.themes[Number(v)].dark = !x.themes[Number(v)].dark; LK.set({ themes: x.themes }); draw(); },
  thcol: v => { const [i, k] = v.split(':').map(Number); const x = LK.get(); colourPicker(LK.SLOTS[k], x.themes[i].c[k], false, c => { x.themes[i].c[k] = c; LK.set({ themes: x.themes }); draw(); }); },
  thnew: () => { const x = LK.get(); sheet(`<div class="gh">Start from</div>` + x.themes.map((t, i) => `<button class="row" data-v="${i}"><span>${esc(t.name)}</span></button>`).join(''), v => { const n = prompt('Theme name', 'New theme'); if (!n || !n.trim()) return; const t = JSON.parse(JSON.stringify(x.themes[Number(v)])); t.name = n.trim(); x.themes.push(t); LK.set({ themes: x.themes }); draw(); }); },
  thmenu: v => { const i = Number(v), x = LK.get(), t = x.themes[i]; sheet(`<div class="gh">${esc(t.name)}</div><button class="row" data-v="ren">${ic('pencil')}<span>Rename</span></button><button class="row" data-v="dup">${ic('copy-plus')}<span>Duplicate</span></button><button class="row" data-v="exp">${ic('copy')}<span>Copy as text</span></button>${x.themes.length > 1 ? `<button class="row" data-v="del">${ic('trash-2')}<span>Delete</span></button>` : ''}`, async w => {
    if (w === 'ren') { const n = prompt('Theme name', t.name); if (n && n.trim()) t.name = n.trim(); }
    else if (w === 'dup') x.themes.splice(i + 1, 0, { ...JSON.parse(JSON.stringify(t)), name: t.name + ' copy' });
    else if (w === 'exp') { navigator.clipboard && navigator.clipboard.writeText(LK.themeText(t)); toast('Theme copied'); return; }
    else if (w === 'del') { if (!await ask('Delete ' + t.name + '?', '', 'Delete')) return; x.themes.splice(i, 1); if (x.on >= x.themes.length) x.on = 0; }
    LK.set({ themes: x.themes, on: x.on }); draw();
  }); },
  thimport: () => { popup('Import a theme', { top: `<textarea class="hin" id="thtext" rows="10" placeholder="Orange: #F76E24"></textarea>`, onOk: a => { const t = LK.themeFrom(a.root.querySelector('#thtext').value); if (!t) { toast('No theme colours in that text'); return false; } const x = LK.get(); x.themes.push(t); LK.set({ themes: x.themes }); draw(); } }); },
  navic: k => iconSheet(navIcon(k), c => { localStorage.setItem('li.navIcon.' + k, c); draw(); }),
  unarch: v => { const [k, id] = [v[0], v.slice(2)]; const x = k === 'p' ? M.db.pages.get(id) : M.db.tasks.get(id); if (!x) return; x.archived = false; if (k === 'p') M.touchPage(x); else M.touchTask(x); after(); },
  cleardata: async () => { if (!await ask("Clear this website's data in this browser?", 'Your pages and tasks stay in the cloud and come back after you sign in.', 'Clear')) return; localStorage.clear(); indexedDB.deleteDatabase('life-inator'); location.reload(); },
  export: () => exportAll(),
  import: () => importBackup(),
  tv: () => tvSheet(),
  tviews: () => tvViewsSheet(),
  tvuse: v => tvUse(tvSaved()[Number(v)]),
  tdone: () => { const o = tvGet(); o.done = !o.done; tvPut(o); draw(); },
  tcat: () => sheet(`<div class="gh">Category</div><button class="row" data-v="">${ic('shapes')}<span>Every category</span></button>` + M.CATS.map(c => `<button class="row" data-v="${esc(c)}">${ic(M.CAT_ICON[c] || 'shapes')}<span>${esc(c)}</span></button>`).join('') + `<button class="row" data-v="${TV_NONE}">${ic('circle-off')}<span>No category</span></button>`, v => { if (v) localStorage.setItem('li.tasksCat', v); else localStorage.removeItem('li.tasksCat'); draw(); }),
  tmenu: id => { const t = M.db.tasks.get(id); if (t) taskMenu(t); },
  tset: v => { const [id0, k, val] = [view.id, v.slice(0, v.indexOf(':')), v.slice(v.indexOf(':') + 1)]; const t = M.db.tasks.get(id0); if (!t) return; t[k] = t[k] === val ? null : val; M.touchTask(t); after(); },
  tpick: id => { const t = M.db.tasks.get(id); if (t) pickPlace('Project', pid => { if (!(t.places || []).includes(pid)) t.places = [...(t.places || []), pid]; M.touchTask(t); after(); }, p => !M.isDatabase(p) && !M.plain(p)); },
  ttag: id => { const t = M.db.tasks.get(id); if (!t) return; sheet(`<div class="gh">Tags</div>` + allTags().filter(g => !(t.tags || []).includes(g)).map(g => `<button class="row" data-v="${esc(g)}">${ic('tag')}<span>${esc(g)}</span></button>`).join('') + `<button class="row" data-v="\u0001new">${ic('plus')}<span>New tag</span></button>`, g => { if (g === '\u0001new') { const s2 = prompt('New tag', ''); if (!s2 || !cleanTag(s2)) return; g = cleanTag(s2); } t.tags = [...(t.tags || []), g]; M.touchTask(t); after(); }); },
  tuntag: v => { const i = v.indexOf(':'), t = M.db.tasks.get(v.slice(0, i)); if (!t) return; t.tags = (t.tags || []).filter(g => g !== v.slice(i + 1)); M.touchTask(t); after(); },
  tnodue: id => { const t = M.db.tasks.get(id); if (t) { t.due = null; M.touchTask(t); after(); } },
  trep: id => { const t = M.db.tasks.get(id); if (t) repeatTaskSheet(t); },
  ticon: id => { const t = M.db.tasks.get(id); if (t) iconSheet(t.icon, c => { t.icon = c; M.touchTask(t); after(); }); },
  tsub: id => { const s2 = prompt('New subtask', ''); if (s2 && s2.trim()) { M.addTask(s2, id, null); after(); } },
  optadd: k => { const s2 = prompt('New choice', ''); if (s2 && s2.trim() && !OPT[k].list.includes(s2.trim())) { OPT[k].list.push(s2.trim()); OPT[k].icon[s2.trim()] = 'circle'; optSave(k); draw(); } },
  optren: v => { const [k, i] = v.split(':'); const s2 = prompt('Rename', OPT[k].list[Number(i)]); if (s2 && s2.trim()) optRename(k, Number(i), s2.trim()); },
  optdel: async v => { const [k, i] = v.split(':'); const n = OPT[k].list[Number(i)]; if (await ask('Remove ' + n + '?', 'Tasks that have it keep it until you change them.', 'Remove')) { OPT[k].list.splice(Number(i), 1); optSave(k); draw(); } },
  optic: v => { const [k, i] = v.split(':'); const n = OPT[k].list[Number(i)]; iconSheet(OPT[k].icon[n], c => { OPT[k].icon[n] = c; optSave(k); draw(); }); },
  profiles: () => profilesSheet(),
  tforum: () => go('today'),
  evrem: () => remSheet(),
  evremx: v => { readForm(); evForm.rems.splice(Number(v), 1); draw(); },
  evguestx: v => { readForm(); evForm.guests.splice(Number(v), 1); draw(); },
  evlinkx: v => { readForm(); evForm.links.splice(Number(v), 1); draw(); },
  evdup: () => { readForm(); evForm = { ...evForm, id: null, rec: null, copy: true, rems: evForm.rems ? [...evForm.rems] : null, guests: [...evForm.guests], links: [...evForm.links] }; toast('Copy: change it and save'); draw(); },
  ctab: v => { claud.tab = Number(v); draw(); },
  cnew: () => claudNew(),
  cacuchip: v => { cacu.chip = Number(v); cacu.ticked.clear(); draw(); },
  cacutick: v => { if (!cacu.ticked.delete(v)) cacu.ticked.add(v); draw(); },
  cacuopen: v => { const it = cacuFind(v); if (it) editEvent(it.ev); },
  cacustat: v => { const it = cacuFind(v); if (it) cacuStatusMenu(it); },
  cacupaid: () => { const its = cacuPicked(); if (!its.length) toast('Tick what was paid first'); else cacuPaidDay(its); },
  cacuemail: () => cacuEmail(),
  cacuev: v => { const [c, id] = v.split('|'); const e = (cacu.view || []).find(x => x.cal === c && x.id === id); if (e) editEvent(e); },
  wkopen: () => go('calendar'),
  unpin: async id => { const n = M.db.pages.get(id); if (n && await ask('Take this note off Today?', 'It goes to Settings > Archive, where you can bring it back.', 'Take off')) { n.archived = true; M.touchPage(n); after(); } },
  clientok: id => { const st = clientState(); st.pending = st.pending.filter(o => o.id !== id); localStorage.setItem(clientKey, JSON.stringify(st)); draw(); },
  moneyok: key => { const s2 = moneySeen(); s2.add(key); localStorage.setItem('li.moneySeen', JSON.stringify([...s2])); draw(); },
  nownew: () => newTaskSheet({ when: 'Now' }),
  nshare: (v, el) => { const l = el.dataset.l; if (navigator.share) navigator.share({ title: el.dataset.n || '', url: l }).catch(() => {}); else { navigator.clipboard && navigator.clipboard.writeText(l); toast('Link copied'); } },
  fremove: async (v, el) => {
    const o = JSON.parse(el.dataset.f), have = forumHave({ title: o.t, date: o.d });
    if (!have || !await ask('Remove it from your calendar?', o.t, 'Remove')) return;
    try { await K.deleteEvent(have.cal, have.id); toast('Removed'); } catch (err) { toast('Not removed: ' + err.message); }
    draw();
  },
};
const paletteColours = () => LK.get().extras;

// ---------- News (R189-R197, R238-R241): her groups, Breaking news first, bookmark in front, sources wrap ----------
const newsOpen = new Set();
function newsKey(o) { return (o.title || '') + '|' + ((F.sources(o)[0] || {}).link || ''); }
function newsItem(o, pre) {
  const k = pre + newsKey(o), open = newsOpen.has(k);
  const sv = F.isSaved(o);
  let h = `<div class="news${open ? ' open' : ''}"><div class="nh"><button class="bm${sv ? ' or' : ' g4'}" data-nsave="${esc(k)}" title="${sv ? 'Saved for later' : 'Save for later'}">${ic(sv ? 'bookmark-check' : 'bookmark')}</button><button class="nt" data-nopen="${esc(k)}"><b>${esc(o.title)}</b>${ic(open ? 'chevron-up' : 'chevron-down', 'g1 sm')}</button></div>`;
  if (open) h += `<div class="nb">${o.what ? (/[*_#`\n]|^\s*[-\d]/.test(o.what) ? `<div class="txt nmd">${md(o.what)}</div>` : `<span>${esc(o.what)}</span>`) : ''}<div class="src">${F.sources(o).map(s => `<span class="su">${safeUrl(s.link) ? `<a href="${esc(s.link)}" target="_blank" rel="noopener">${esc(s.name || 'Source')}</a><button class="ib sm" data-x="nshare" data-l="${esc(s.link)}" data-n="${esc(s.name || '')}" title="Share link">${ic('share-2', 'g1')}</button>` : `<u>${esc(s.name || 'Source')}</u>`}</span>`).join('')}</div></div>`;
  return h + '</div>';
}
let newsIndex = new Map();
function groupTitle(topic, g) {
  const hl = g ? g.highlight : topic.toLowerCase() === F.BREAKING.toLowerCase();
  const icon = g ? g.icon : topic.toLowerCase() === F.BREAKING.toLowerCase() ? 'siren' : null;
  return `<div class="nsec${hl ? ' hl' : ''}">${icon ? ic(icon) : ''}<span>${esc(topic)}</span></div>`;
}
function newsBlock(items, pre) {
  for (const o of items) newsIndex.set(pre + newsKey(o), o);
  let h = '', first = true;
  for (const topic of F.newsOrder(items)) {
    const g = topic ? F.groupFor(topic) : null;
    if (g && !g.on) continue;
    const l = items.filter(o => String(o.topic || o.section || '').toLowerCase() === topic.toLowerCase() && !F.muted(g, o));
    if (!l.length) continue;
    if (!first) h += '<hr class="nl2">';
    first = false;
    if (topic) h += groupTitle(topic, g);
    h += l.map(o => newsItem(o, pre)).join('<hr class="nl1">');
  }
  return h;
}
function feedPage(kind) {
  let h = `<header class="tt"><button class="ib" data-act="back">${ic('chevron-left')}</button><div class="tw"><h1>${kind === 'news' ? 'News' : 'Email'}</h1></div>${kind === 'news' ? `<button class="ib" data-x="nset" title="News settings">${ic('ellipsis-vertical')}</button>` : ''}</header>`;
  if (!F.days[kind]) { F.loadDays(kind).then(() => { if (view.name === 'feed-' + kind && F.days[kind]) draw(); }); return h + errLine(F.feed.error); }
  if (kind === 'news' && !F.saved.loaded) F.loadSaved().then(() => { if (view.name === 'feed-news' && F.saved.loaded) draw(); });
  if (kind === 'news') { const at = Number(localStorage.getItem('li.newsAskedAt') || 0); h += `<button class="row nmore" data-act="saved">${ic('bookmark')}<span>Saved</span><em>${F.saved.loaded ? F.saved.items.length : ''}</em></button><button class="row nmore" data-x="newer">${ic('refresh-cw')}<span>Bring newer news</span>${Date.now() - at < 6 * 36e5 ? `<em>asked ${dayTime(at)}</em>` : ''}</button>`; }
  else h += mailSection();
  F.days[kind].forEach((d, i) => {
    const key = 'feed:' + kind + ':' + d.date;
    if (i === 0 && openToggles[key] === undefined) openToggles[key] = true;
    const open = openToggles[key] === true;
    if (open && !d.data) F.loadDay(d).then(() => { if (view.name === 'feed-' + kind) draw(); });
    const dt = new Date(d.date + 'T12:00');
    const n = d.data ? (kind === 'news' ? F.list(d.data, 'items').length : F.list(d.data, 'mail').length + F.list(d.data, 'packages').length) : '';
    h += `<button class="sh" data-dtoggle="${esc(key)}">${ic(open ? 'chevron-down' : 'chevron-right', 'cv')}${ic('calendar')}<h2>${WD[dt.getDay()]} ${dt.getDate()}/${dt.getMonth() + 1}</h2><em>${n}</em></button>`;
    if (open && d.data) h += `<div class="sec">${kind === 'news' ? newsBlock(F.list(d.data, 'items'), d.date + ':') : mailRows(d.data)}</div>`;
  });
  return h;
}
function savedPage() {
  let h = `<header class="tt"><button class="ib" data-act="back">${ic('chevron-left')}</button><div class="tw"><h1>Saved</h1></div></header>`;
  if (!F.saved.loaded) { F.loadSaved().then(() => { if (view.name === 'saved' && F.saved.loaded) draw(); }); return h + errLine(F.feed.error); }
  const by = new Map();
  for (const o of F.saved.items) { const d = o.saved || ''; if (!by.has(d)) by.set(d, []); by.get(d).push(o); }
  for (const d of [...by.keys()].sort().reverse()) {
    const dt = new Date(d + 'T12:00');
    h += `<div class="gh">${isNaN(dt) ? '' : WD[dt.getDay()] + ' ' + dt.getDate() + '/' + (dt.getMonth() + 1)}</div>` + by.get(d).map(o => { newsIndex.set('saved:' + newsKey(o), o); return newsItem(o, 'saved:'); }).join('');
  }
  return h;
}
async function toggleSave(k) {
  const o = newsIndex.get(k); if (!o) return;
  if (F.isSaved(o) && !await ask('Take this off Saved?', '', 'Remove')) return;
  try { const was = F.isSaved(o); await F.toggleSaved(o); toast(was ? 'Taken off Saved' : 'Saved'); } catch (e) { toast(e.message === 'reconnect' ? 'Reconnect first' : 'Not saved: ' + e.message); }
  draw();
}

// ---------- Today: her order and sections, per device (the phone's TodayLayout sheet, 3.4) ----------
const T_KEYS = ['cards', 'pinned', 'claude', 'week', 'urgent', 'clients', 'money', 'now', 'workingOn', 'mail', 'forum', 'news', 'journal'];
const T_NAMES = { cards: 'Cards', pinned: 'Pinned notes', claude: 'Ask Claudinei', week: 'This week', urgent: 'Pinned and urgent tasks', clients: 'New client appointments', money: 'Money', now: 'Now', workingOn: 'Working on', mail: 'New mail', forum: "People's Forum", news: 'News', journal: 'Journal' };
const T_ICONS = { cards: 'layout-grid', pinned: 'pin', claude: 'sparkle', week: 'calendar', urgent: 'pin', clients: 'calendar-plus', money: 'wallet', now: 'alarm-clock', workingOn: 'star', mail: 'mail', forum: 'users', news: 'newspaper', journal: 'notebook-pen' };
const T_DEFAULT = ['cards', 'pinned', 'claude', 'week', 'urgent', 'clients', 'money', 'mail', 'forum', 'news', 'workingOn', 'now', 'journal'];
const T_NEW_BEFORE = [['pinned', 'claude'], ['urgent', 'mail'], ['clients', 'mail'], ['money', 'mail']];
function todayOrder() {
  const saved = localStorage.getItem('li.today.order');
  if (!saved) return [...T_DEFAULT];
  const out = [...new Set(JSON.parse(saved).filter(k => T_KEYS.includes(k)))];
  for (const [k, before] of T_NEW_BEFORE) if (!out.includes(k)) { const at = out.indexOf(before); if (at < 0) out.push(k); else out.splice(at, 0, k); }
  for (const k of T_DEFAULT) if (!out.includes(k)) out.push(k);
  return out;
}
const todayHidden = () => new Set(JSON.parse(localStorage.getItem('li.today.hidden') || '[]'));
function todayLayoutSheet() {
  const order = todayOrder(), hid = todayHidden();
  const save = () => { localStorage.setItem('li.today.order', JSON.stringify(order)); localStorage.setItem('li.today.hidden', JSON.stringify([...hid])); };
  const api = popup('Today', {
    render: () => `<div class="dl">${order.map(k => `<div class="row" data-tkey="${k}" data-v="h:${k}"><span class="grip" data-grip="${k}">${ic('grip-vertical', 'faint')}</span>${ic(T_ICONS[k])}<span>${T_NAMES[k]}</span>${box(!hid.has(k))}</div>`).join('')}</div>
      <button class="row" data-v="cals">${ic('calendar-check')}<span>Calendars in the week</span><em>${K.extraIds().length || 'as in Calendar'}</em></button>
      <button class="row" data-v="pin">${ic('pin')}<span>Add a pinned note</span></button>
      <button class="row" data-v="money">${ic('wallet')}<span>Money: what shows</span></button>`,
    onClick: (v, el, a) => {
      if (v.startsWith('h:')) { const k = v.slice(2); if (!hid.delete(k)) hid.add(k); a.paint(); hook(a); return; }
      if (v === 'cals') weekCalsSheet();
      else if (v === 'money') moneySheet();
      else if (v === 'pin') { M.addPage('Pinned note', 'note', PINS); hid.delete('pinned'); save(); a.close(); draw(); }
    },
    onOk: () => { save(); draw(); },
  });
  const hook = a => dragList(a.root.querySelector('.dl'), '[data-tkey]', (from, to) => { const x = order.indexOf(from), y = order.indexOf(to); order.splice(x, 1); order.splice(y, 0, from); a.paint(); hook(a); });
  hook(api);
}
// The toolkit's tick box (Ticked boxes colour).
const box = on => `<span class="bx3${on ? ' on' : ''}">${on ? ic('check') : ''}</span>`;
function moneySheet() {
  const hid = moneyHidden();
  popup('Money on Today', {
    render: () => MONEY_KINDS.map((k, i) => `<button class="row" data-v="${k}"><span>${MONEY_NAMES[i]}</span>${onoff(!hid.has(k))}</button>`).join(''),
    onClick: (k, el, a) => { if (!hid.delete(k)) hid.add(k); localStorage.setItem('li.moneyHidden', JSON.stringify([...hid])); a.paint(); draw(); },
  });
}
const onoff = on => `<span class="sw2${on ? ' on' : ''}"><i></i></span>`;
function weekCalsSheet() {
  const on = new Set(K.extraIds().length ? K.extraIds() : K.shownIds());
  popup('Calendars in the week', {
    render: () => K.cal.calendars.map(c => `<button class="row" data-v="${esc(c.id)}"><span>${esc(c.summaryOverride || c.summary)}</span>${box(on.has(c.id))}</button>`).join(''),
    onClick: (id, el, a) => { if (!on.delete(id)) on.add(id); a.paint(); },
    onOk: () => { K.setExtra([...on]); draw(); },
  });
}
// ---------- Calendar looks (411, R117, R119, R159-R165): filters with their own look, each calendar's look, the colour picker ----------
const LOOK_WHERE = ['Title or description', 'Title', 'Description'];
const THICK = ['None', 'Thin', 'Thick'], DASH = ['Line', 'Dotted', 'Dashed'];
const RULES = { today: { key: 'li.today.outline', title: 'Outlined events' }, cal: { key: 'li.cal.looks', title: 'Customize by filter', seed: [{ search: 'acuity', where: 2, title2: ':', keepCal: true, st: { bold: true } }] } };
// A look (the phone's Style): fill ('' = none), outline colour, thickness 0-2, type 0-2, text colour, bold, italic, underline.
function normStyle(o = {}) {
  let line = o.line, dash = o.dash || 0;
  if (line === 'dashed') { line = 1; dash = 2; } else if (line === 'dotted') { line = 1; dash = 1; } else if (line === 'thick') line = 2; else if (line === 'thin') line = 1; else if (line === 'none') line = 0;
  return { fill: o.fill != null ? o.fill : '#FDE4D0', outline: o.outline || '#141414', line: Number(line) || 0, dash: Number(dash) || 0, text: o.text || '#141414', bold: !!o.bold, italic: !!o.italic, underline: !!o.underline };
}
function normRule(r) {
  // Rules made before 3.4 kept their look on the rule itself ("re", "fill", "line").
  const st = r.st ? normStyle(r.st) : normStyle({ fill: r.fill != null ? r.fill : '#FBD5BD', outline: r.outline || '#8C4010', line: r.line || (r.look === 'dashed' ? 'dashed' : r.look === 'thick' ? 'thick' : 'thin'), text: r.text, bold: r.bold, italic: r.italic, underline: r.underline });
  return { search: r.search != null ? r.search : r.re || '', where: r.where || 0, name: r.name || '', title2: r.title2 || '', keepCal: !!r.keepCal, cals: r.cals || [], st };
}
const ruleList = (kind = 'today') => JSON.parse(localStorage.getItem(RULES[kind].key) || JSON.stringify(RULES[kind].seed || [])).map(normRule);
const rx = s => { try { return new RegExp(s, 'iu'); } catch (x) { return new RegExp(String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); } };
function ruleMatches(r, e) {
  const byCal = r.cals.length > 0;
  if (!r.search && !byCal) return false;
  if (byCal && !r.cals.includes(e.cal)) return false;
  if (r.search) { const q = rx(r.search); if (!((r.where !== 2 && q.test(e.title || '')) || (r.where !== 1 && q.test(e.note || '')))) return false; }
  return !r.title2 || rx(r.title2).test(e.title || '');
}
function matchRule(kind, e) {
  for (const r of ruleList(kind)) if (ruleMatches(r, e)) return r;
  if (kind === 'cal') { const c = calLook(e.cal); if (c) return { keepCal: false, st: c }; }
  return null;
}
const ruleShown = r => r.name || r.search || 'Filter';
function styleCss(st, keepCal) {
  const font = `font-weight:${st.bold ? 700 : 400};font-style:${st.italic ? 'italic' : 'normal'};text-decoration:${st.underline ? 'underline' : 'none'}`;
  if (keepCal) return font;
  const lw = st.line === 2 ? 2.5 : 1.6, ls = st.dash === 2 ? 'dashed' : st.dash === 1 ? 'dotted' : 'solid';
  return `background:${st.fill || 'transparent'};color:${st.text};${st.line ? `outline:${lw}px ${ls} ${st.outline};outline-offset:-${lw}px;` : 'outline:none;'}${font}`;
}
const lookCss = r => styleCss(r.st || normStyle(r), r.keepCal);
// R117, R159: each calendar's own look (per device, like every colour).
const calLooks = () => JSON.parse(localStorage.getItem('li.cal.calLooks') || '{}');
const calLook = id => { const l = calLooks()[id]; return l ? normStyle(l) : null; };
function saveCalLook(id, st) { const l = calLooks(); if (st) l[id] = st; else delete l[id]; localStorage.setItem('li.cal.calLooks', JSON.stringify(l)); }

// The toolkit's colour picker (the calendar's): the app colours and her palettes' colours (R162, R172), hue, strength and lightness bars, a hex box (R161).
const APP_COLOURS = ['#FDE4D0', '#FBD5BD', '#F9A36F', '#F76E24', '#8C4010', '#D8E8FF', '#184E96', '#FFFFFF', '#F4F4F4', '#EBEBEB', '#D0D0D0', '#8C8C8C', '#6E6E6E', '#3C3C3C', '#000000'];
function hexToHsl(hex) {
  const n = parseInt(String(hex || '#ffffff').slice(1), 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let h = 0, s = 0;
  if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; }
  return [h, s, l];
}
function hslToHex(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return '#' + [r, g, b].map(v => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}
function colourPicker(title, current, allowNone, done) {
  let cur = current || (allowNone ? '' : '#FFFFFF');
  const sw = [...new Set([...APP_COLOURS, ...paletteColours().map(c => String(c).toUpperCase())])];
  const api = popup(esc(title), {
    render: () => {
      const [h, s, l] = hexToHsl(cur || '#FFFFFF');
      return `<div class="cpv" style="background:${cur || 'transparent'}">${cur ? '' : ic('ban')}</div><div class="sws">${allowNone ? `<button class="sw${!cur ? ' on' : ''}" data-v="c:">${ic('ban')}</button>` : ''}${sw.map(c => `<button class="sw${c === cur ? ' on' : ''}" data-v="c:${c}" style="background:${c}"></button>`).join('')}</div>
        <div class="lbl">Hue</div><input type="range" class="cph" min="0" max="359" value="${Math.round(h)}" data-hsl="h">
        <div class="lbl">Strength</div><input type="range" class="cps" min="0" max="100" value="${Math.round(s * 100)}" data-hsl="s">
        <div class="lbl">Lightness</div><input type="range" class="cpl" min="0" max="100" value="${Math.round(l * 100)}" data-hsl="l">
        <input class="hin" data-hex="1" value="${esc(cur)}" placeholder="#F76E24">`;
    },
    onClick: (v, el, a) => { cur = v.slice(2); a.paint(); },
    onOk: () => done(cur),
  });
  api.root.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.hsl) { const g = k => Number(api.root.querySelector(`[data-hsl="${k}"]`).value); cur = hslToHex(g('h'), g('s') / 100, g('l') / 100); }
    else if (t.dataset.hex) { const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(t.value.trim()); if (!m) return; cur = '#' + (m[1].length === 3 ? m[1].split('').map(x => x + x).join('') : m[1]).toUpperCase(); }
    api.root.querySelector('.cpv').style.background = cur;
    const hx = api.root.querySelector('[data-hex]'); if (hx !== t) hx.value = cur;
  });
}

// R165: the filters as a compact page of chips, each in its own look; tap one to change it.
function outlineSheet(kind = 'cal') {
  const rules = ruleList(kind);
  const save = () => { localStorage.setItem(RULES[kind].key, JSON.stringify(rules)); draw(); };
  const api = popup(RULES[kind].title, {
    render: () => `<div class="lchips">${rules.map((r, i) => `<button class="lchip" data-v="r:${i}" style="${lookCss(r)}">${esc(ruleShown(r))}</button>`).join('')}<button class="chip" data-v="add">${ic('plus')}Add a filter</button></div>`,
    onClick: (v, el, a) => {
      if (v === 'add') { rules.push(normRule({ search: '' })); lookEditor({ rule: rules[rules.length - 1], kind, onSave: () => { save(); a.paint(); }, onDelete: () => { rules.pop(); save(); a.paint(); }, isNew: true }); return; }
      const i = Number(v.slice(2));
      lookEditor({ rule: rules[i], kind, onSave: () => { save(); a.paint(); }, onDelete: () => { rules.splice(i, 1); save(); a.paint(); } });
    },
  });
  return api;
}
// R117: one window for a look, with its preview on top; a filter also has its search, where to look and calendars (R119).
function lookEditor({ rule, calId = null, kind = 'cal', onSave, onDelete, isNew }) {
  const r = rule ? JSON.parse(JSON.stringify(rule)) : { st: calLook(calId) || normStyle({ fill: '', line: 0 }) };
  const st = r.st;
  const c = calId ? K.cal.calendars.find(x => x.id === calId) : null;
  const swRow = (k, label, none) => `<button class="hfield" data-v="col:${k}"><span class="hl1">${label}</span><span class="sw one" style="background:${st[k] || 'transparent'}">${st[k] ? '' : ic('ban')}</span><span class="hv">${esc(st[k] || 'None')}</span>${ic('chevron-right', 'faint')}</button>`;
  const api = popup(esc(rule ? (isNew ? 'New filter' : ruleShown(rule)) : c ? c.summaryOverride || c.summary : 'Look'), {
    top: rule ? `<div class="lbl">Name</div><input class="hin" id="lkname" value="${esc(r.name)}" placeholder="${esc(r.search || 'Filter')}"><div class="lbl">Search</div><input class="hin" id="lksearch" value="${esc(r.search)}" placeholder="regex search"><div class="lbl">Title must also have</div><input class="hin" id="lkt2" value="${esc(r.title2)}" placeholder="regex search">` : '',
    render: () => `<div class="lkprev"><div class="ev" style="${styleCss(st, r.keepCal)}"><span>${esc(rule ? r.name || r.search || 'Event' : c ? c.summaryOverride || c.summary : 'Event')}</span><small>10 AM</small></div></div>
      ${rule ? `${hlChips('where', ['0', '1', '2'], LOOK_WHERE, String(r.where))}<div class="lbl">Only these calendars</div><div class="chips sm">${K.cal.calendars.map(x => `<button class="chip${r.cals.includes(x.id) ? ' on' : ''}" data-v="cal:${esc(x.id)}">${esc(x.summaryOverride || x.summary)}</button>`).join('')}</div>
        <button class="row" data-v="keep">${box(r.keepCal)}<span>Keep the calendar's colours</span></button>` : ''}
      ${r.keepCal ? '' : swRow('fill', 'Fill') + `<div class="lbl">Outline</div>${hlChips('thick', ['0', '1', '2'], THICK, String(st.line))}${st.line ? hlChips('dash', ['0', '1', '2'], DASH, String(st.dash)) + swRow('outline', 'Colour') : ''}` + swRow('text', 'Text')}
      <div class="seg">${[['bold', 'bold'], ['italic', 'italic'], ['underline', 'underline']].map(([k, i2]) => `<button class="${st[k] ? 'on' : ''}" data-v="t:${k}">${ic(i2)}</button>`).join('')}</div>
      ${rule || calLook(calId) ? `<button class="row" data-v="del">${ic(rule ? 'trash-2' : 'rotate-ccw')}<span>${rule ? 'Remove' : "Back to the calendar's colour"}</span></button>` : ''}`,
    onClick: async (v, el, a) => {
      const [k, x] = [v.slice(0, v.indexOf(':') < 0 ? v.length : v.indexOf(':')), v.slice(v.indexOf(':') + 1)];
      if (k === 'col') { colourPicker(x === 'fill' ? 'Fill' : x === 'outline' ? 'Outline' : 'Text', st[x], x === 'fill', col => { st[x] = col; a.paint(); }); return; }
      if (k === 'where') r.where = Number(x);
      else if (k === 'cal') r.cals = r.cals.includes(x) ? r.cals.filter(y => y !== x) : [...r.cals, x];
      else if (k === 'keep') r.keepCal = !r.keepCal;
      else if (k === 'thick') st.line = Number(x);
      else if (k === 'dash') st.dash = Number(x);
      else if (k === 't') st[x] = !st[x];
      else if (k === 'del') {
        if (rule) { if (await ask('Remove ' + ruleShown(rule) + '?', '', 'Remove')) { a.close(); onDelete && onDelete(); } return; }
        saveCalLook(calId, null); a.close(); onSave && onSave(); return;
      }
      a.paint();
    },
    onOk: a => {
      if (rule) {
        const g = id => a.root.querySelector(id).value.trim();
        r.name = g('#lkname'); r.search = g('#lksearch'); r.title2 = g('#lkt2');
        if (!r.search && !r.cals.length) { toast('Search or calendars'); return false; }
        Object.assign(rule, r);
      } else saveCalLook(calId, st);
      onSave && onSave();
    },
    onClose: () => { if (isNew && rule && !rule.search && !rule.cals.length) onDelete && onDelete(); },
  });
}

// Calendar profiles (the phone's, synced): All calendars, up to three of hers, and People's Forum.
const PROFILE_FORUM = -2;
function activeProfile() { return Number(localStorage.getItem('li.cal.profile') || -1); }
function profileCals(p) { return (p.cals || []).map(k => K.byKey(k)).filter(Boolean).map(c => c.id); }
/** What the calendar shows: the profile's calendars and its filter, or the calendars she ticked. */
function calShown() {
  const pi = activeProfile(), profs = calProfiles();
  if (pi >= 0 && profs[pi]) { const p = profs[pi], ids = new Set(profileCals(p)); const q = p.filter && p.filter.trim() ? rx(p.filter.trim()) : null; return { ids, takes: e => ids.has(e.cal) && (!q || q.test(e.title || '') || q.test(e.note || '')) }; }
  if (pi === PROFILE_FORUM) return { ids: new Set(), takes: () => false, forum: true };
  const ids = new Set(K.shownIds()); return { ids, takes: e => ids.has(e.cal) };
}
function profilesSheet() {
  const profs = calProfiles(), pi = activeProfile();
  sheet(`<div class="gh">Profiles</div><button class="row" data-v="p:-1">${ic('layers', pi === -1 ? 'or' : '')}<span>All calendars</span></button>` + profs.map((p, i) => `<div class="row"><button class="grow2" data-v="p:${i}">${ic('user', pi === i ? 'or' : '')}<span>${esc(p.name)}</span></button><button class="ib" data-v="e:${i}">${ic('pencil')}</button></div>`).join('') + `<button class="row" data-v="p:${PROFILE_FORUM}">${ic('users', pi === PROFILE_FORUM ? 'or' : '')}<span>People's Forum</span></button>` + (profs.length < 3 ? `<button class="row" data-v="e:-1">${ic('plus')}<span>New profile</span></button>` : ''), v => {
    const [k, x] = v.split(':'), i = Number(x);
    if (k === 'p') { localStorage.setItem('li.cal.profile', String(i)); K.setMore([...calShown().ids]); draw(); }
    else profileEditor(i);
  });
}
function profileEditor(i) {
  const profs = calProfiles(), p = i >= 0 ? JSON.parse(JSON.stringify(profs[i])) : { name: 'Profile ' + (profs.length + 1), cals: [], filter: '' };
  const on = new Set(profileCals(p));
  popup(i >= 0 ? 'Profile' : 'New profile', {
    top: `<div class="lbl">Name</div><input class="hin" id="pfname" value="${esc(p.name)}"><div class="lbl">Only events that match</div><input class="hin" id="pffilter" value="${esc(p.filter || '')}" placeholder="regex search">`,
    render: () => `<div class="lbl">Calendars</div>` + K.cal.calendars.map(c => `<button class="row" data-v="${esc(c.id)}"><span>${esc(c.summaryOverride || c.summary)}</span>${box(on.has(c.id))}</button>`).join('') + (i >= 0 ? `<button class="row" data-v="\u0001del">${ic('trash-2')}<span>Remove</span></button>` : ''),
    onClick: async (v, el, a) => {
      if (v === '\u0001del') { if (await ask('Remove ' + p.name + '?', '', 'Remove')) { profs.splice(i, 1); M.setSetting('profiles', JSON.stringify(profs), 'cal'); localStorage.setItem('li.cal.profile', '-1'); a.close(); after(); } return; }
      if (!on.delete(v)) on.add(v); a.paint();
    },
    onOk: a => {
      p.name = a.root.querySelector('#pfname').value.trim() || p.name; p.filter = a.root.querySelector('#pffilter').value.trim();
      // Keys the phone reads (name|account); calendars the website can't see stay as they were.
      const seen = new Set(K.cal.calendars.map(c => K.keyOf(c)));
      p.cals = [...(p.cals || []).filter(k => !K.byKey(k) && !seen.has(k)), ...K.cal.calendars.filter(c => on.has(c.id)).map(c => K.keyOf(c))];
      if (i >= 0) profs[i] = p; else profs.push(p);
      M.setSetting('profiles', JSON.stringify(profs), 'cal'); if (activeProfile() >= 0) K.setMore([...calShown().ids]); after();
    },
  });
}

// ---------- New task (R9, R116, R185, R186, R41): one popup with every field ----------
function recentProjects() {
  const out = [], add = p => { if (p && M.isProject(p) && !out.includes(p) && out.length < 6) out.push(p); };
  [...M.db.tasks.values()].filter(t => (t.places || []).length).sort((a, b) => (b.updated || 0) - (a.updated || 0)).slice(0, 30).forEach(t => add(M.db.pages.get(t.places[0])));
  const rc = M.recents(); (rc.created || []).forEach(add); (rc.opened || []).forEach(add);
  return out;
}
function allTags() { const s = new Set(); for (const t of M.db.tasks.values()) (t.tags || []).forEach(g => s.add(g)); return [...s].sort(); }
const cleanTag = g => String(g || '').trim().replace(/\s{2,}/g, ' ').toLowerCase();
function newTaskSheet({ when = null, place = null, parent = null, name = '', notes = '', existing = null } = {}) {
  const x = existing ? { when: existing.when || null, where: existing.where || null, importance: existing.importance || null, due: existing.due || null, places: [...(existing.places || [])], tags: [...(existing.tags || [])] }
    : { when, where: null, importance: null, due: null, places: place ? [place] : [], tags: [] };
  const one = (key, list, icons) => `<div class="chips sm">${list.map(v => `<button class="chip${x[key] === v ? ' on' : ''}" data-v="${key}:${esc(v)}">${ic(icons[v] || 'circle')}${esc(v)}</button>`).join('')}</div>`;
  popup(existing ? 'Place task' : parent ? 'New subtask' : 'New task', {
    top: `<textarea class="tbox" id="ntname" rows="2" placeholder="Task" autofocus>${esc(existing ? existing.name : name)}</textarea>`,
    render: () => {
      const rec = recentProjects().filter(p => !x.places.includes(p.id));
      return one('when', M.WHEN, WHEN_ICON) + one('where', M.WHERE, WHERE_ICON) + one('importance', M.IMPORTANCE, IMP_ICON)
        + `<div class="chips sm">${x.places.map(id => M.db.pages.get(id)).filter(Boolean).map(p => `<button class="chip on" data-v="unplace:${esc(p.id)}">${ic(iconOf(p))}${esc(p.name)}</button>`).join('')}${rec.map(p => `<button class="chip" data-v="place:${esc(p.id)}">${ic(iconOf(p))}${esc(p.name)}</button>`).join('')}<button class="chip" data-v="pick">${ic('folder-plus')}${x.places.length ? 'Add' : 'Project'}</button>
          <label class="chip${x.due ? ' on' : ''}">${ic('calendar-clock')}<input type="date" class="cdate" data-due="1" value="${esc(x.due || '')}">${x.due ? '' : '<span>Due</span>'}</label>${x.due ? `<button class="chip" data-v="nodue">${ic('x')}</button>` : ''}
          ${existing ? `<button class="chip" data-v="open">${ic('square-arrow-out-up-right')}Open task</button>` : ''}</div>`
        + `<div class="chips sm">${x.tags.map(g => `<button class="chip on" data-v="untag:${esc(g)}">${ic('tag')}${esc(g)}</button>`).join('')}${allTags().filter(g => !x.tags.includes(g)).slice(0, 24).map(g => `<button class="chip" data-v="tag:${esc(g)}">${ic('tag')}${esc(g)}</button>`).join('')}</div><input class="hin" id="nttag" placeholder="New tag">`;
    },
    onClick: (v, el, a) => {
      const i = v.indexOf(':'), k = i < 0 ? v : v.slice(0, i), val = i < 0 ? '' : v.slice(i + 1);
      if (['when', 'where', 'importance'].includes(k)) x[k] = x[k] === val ? null : val;
      else if (k === 'place') x.places.push(val);
      else if (k === 'unplace') x.places = x.places.filter(p => p !== val);
      else if (k === 'pick') { pickPlace('Project', id => { if (!x.places.includes(id)) x.places.push(id); a.paint(); }, p => !M.isDatabase(p) && !M.plain(p)); return; }
      else if (k === 'nodue') x.due = null;
      else if (k === 'tag') x.tags.push(val);
      else if (k === 'untag') x.tags = x.tags.filter(g => g !== val);
      else if (k === 'open') { a.close(); go('task', existing.id); return; }
      a.paint();
    },
    onOk: a => {
      const s = a.root.querySelector('#ntname').value.trim().replace(/[ \t]{2,}/g, ' ');
      if (!s) return false;
      const typed = cleanTag(a.root.querySelector('#nttag').value);
      if (typed && !x.tags.includes(typed)) x.tags.push(typed);
      const t = existing || M.addTask(s, parent, null);
      t.name = s;
      if (!existing && notes) t.notes = notes;
      Object.assign(t, { when: x.when, where: x.where, importance: x.importance, due: x.due, places: x.places, tags: x.tags.map(cleanTag) });
      M.touchTask(t); after();
      if (!existing) toast('Task saved');
    },
  }).root.addEventListener('change', e => { if (e.target.dataset && e.target.dataset.due) { x.due = e.target.value || null; } });
}

// ---------- Highlights list and editor (2.9, 705B-D, 710B-E): the same sheets for a page and for Today's cards ----------
function hlLoad(n) { return (n ? HL.forNode(n) : HL.todayCards()).map(HL.copy); }
function hlSave(n, hs, cols) {
  if (!n) { M.db.cards = hs.map(HL.toJson); localStorage.setItem('li.todayCols', String(cols)); M.touchCards(); }
  else { n.highlights = hs.map(HL.toJson); n.hlCols = cols === 3 ? 0 : cols; M.touchPage(n); }
  after();
}
function hlMini(n, h) {
  const v = HL.value(n, h) || [];
  if (h.ring && v[3] != null) return `<span class="hmini">${HL.ring(Number(v[3]), h.kind ? h.icon : (HL.whatIcon(h.what) || 'circle-gauge'), 36)}</span>`;
  const i = v[2] != null ? v[2] : h.kind ? HL.KIND_ICONS[Math.max(0, HL.KINDS.indexOf(h.kind))] : HL.whatIcon(h.what);
  return `<span class="hmini">${ic(i || 'hash')}</span>`;
}
function highlightsSheet(n) {
  const hs = hlLoad(n);
  let cols = HL.cols(n);
  const api = popup(n ? 'Highlights' : "Today's cards", {
    render: () => {
      let h = '';
      if (n) h += `<button class="row" data-v="off">${ic(n.hlStyle === 'off' ? 'toggle-left' : 'toggle-right', n.hlStyle === 'off' ? '' : 'or')}<span>Show highlights</span></button>`;
      if (n && n.hlStyle === 'off') return h;
      h += `<div class="dl">${hs.map((x, i) => `<div class="row hlr" data-hli="${i}" data-v="e:${i}"><span class="grip">${ic('grip-vertical', 'faint')}</span>${hlMini(n, x)}<span class="two"><b>${esc(HL.title(x))}</b><small>${esc(HL.sub(x))}</small></span><button class="ib" data-v="m:${i}">${ic('ellipsis', 'faint')}</button></div>`).join('')}</div>`;
      h += `<button class="row" data-v="add">${ic('plus')}<span>Add highlight</span></button><div class="lbl">On a row</div><div class="seg">${[2, 3, 4].map(k => `<button class="${k === cols ? 'on' : ''}" data-v="c:${k}"><span>${k}</span></button>`).join('')}</div>`;
      return h;
    },
    onClick: (v, el, a) => {
      if (v === 'off') { n.hlStyle = n.hlStyle === 'off' ? null : 'off'; M.touchPage(n); after(); a.paint(); hook(a); return; }
      if (v.startsWith('c:')) { cols = Number(v.slice(2)); a.paint(); hook(a); return; }
      if (v === 'add') { hlKinds(kind => { const x = HL.upgrade({ c: { kind } }); x.kind = kind; x.what = kind; if (kind === 'progress') { x.ring = true; x.src = 'avg'; } hlEdit(n, x, y => { hs.unshift(y); a.paint(); hook(a); }); }); return; }
      if (v.startsWith('e:')) { const i = Number(v.slice(2)); hlEdit(n, hs[i], y => { hs[i] = y; a.paint(); hook(a); }); return; }
      if (v.startsWith('m:')) {
        const i = Number(v.slice(2));
        sheet(`<div class="gh">${esc(HL.title(hs[i]))}</div><button class="row" data-v="e">${ic('pencil')}<span>Edit</span></button><button class="row" data-v="d">${ic('copy-plus')}<span>Duplicate</span></button><button class="row" data-v="r">${ic('trash-2')}<span>Remove</span></button>`, async w => {
          if (w === 'e') hlEdit(n, hs[i], y => { hs[i] = y; a.paint(); hook(a); });
          else if (w === 'd') { hs.splice(i + 1, 0, HL.copy(hs[i])); a.paint(); hook(a); }
          else if (w === 'r' && await ask('Remove ' + HL.title(hs[i]) + '?', 'It comes off this page when you save.', 'Remove')) { hs.splice(i, 1); a.paint(); hook(a); }
        });
      }
    },
    onOk: () => hlSave(n, hs, cols),
  });
  const hook = a => { const dl = a.root.querySelector('.dl'); if (dl) dragList(dl, '[data-hli]', (from, to) => { const x = Number(from), y = Number(to); const m = hs.splice(x, 1)[0]; hs.splice(y, 0, m); a.paint(); hook(a); }); };
  hook(api);
}
function hlKinds(done) {
  sheet(`<div class="gh">Add highlight</div>` + HL.KINDS.map((k, i) => `<button class="row" data-v="${k}">${ic(HL.KIND_ICONS[i])}<span class="two"><b>${HL.KIND_NAMES[i]}</b>${HL.KIND_SUBS[i] ? `<small>${HL.KIND_SUBS[i]}</small>` : ''}</span></button>`).join(''), done);
}
const hlChips = (key, keys, names, on, icons) => `<div class="chips sm">${keys.map((k, i) => `<button class="chip${k === on ? ' on' : ''}" data-v="${key}:${esc(k)}">${icons ? ic(icons[i]) : ''}${esc(names[i])}</button>`).join('')}</div>`;
const hlHead = t => `<div class="lbl">${esc(t)}</div>`;
const hlField = (label, icon, value, v) => `<button class="hfield" data-v="${v}"><span class="hl1">${esc(label)}</span>${icon ? ic(icon) : ''}<span class="hv">${esc(value || '')}</span>${ic('chevron-right', 'faint')}</button>`;
const hlText = (key, value, hint, num) => `<input class="hin" data-in="${key}" value="${esc(value || '')}" placeholder="${esc(hint)}"${num ? ' inputmode="numeric"' : ''}>`;
function hlEdit(n, start, then) {
  const x = HL.upgrade(start);
  if (!x.kind) x.kind = 'count';
  const from = () => hlHead('From') + hlChips('from', HL.FROM, HL.FROM_NAMES, x.from) + (x.from === 'places' ? `<div class="chips sm">${(x.places || []).map(id => M.db.pages.get(id)).filter(Boolean).map(p => `<button class="chip on" data-v="unplace:${esc(p.id)}">${ic(iconOf(p))}${esc(p.name)}  ×</button>`).join('')}<button class="chip" data-v="places">${ic('plus')}Pick places</button></div>` : '');
  const dates = () => [['start', 'Start'], ['end', 'End']].map(([k, l]) => `<label class="hfield"><span class="hl1">${l}</span>${ic('calendar-days')}<input type="date" data-in="${k}" value="${esc(x[k] || '')}"></label>`).join('');
  const rules = () => {
    const fs = HL.ruleFields(x);
    return hlHead('Only if') + (x.rules || []).map((r, i) => `<div class="hrule"><button data-v="rf:${i}"><b>${esc(r[0])}</b></button><button class="op" data-v="ro:${i}">${HL.OP_NAMES[Math.max(0, HL.OPS.indexOf(r[1]))]}</button><input data-in="rv:${i}" value="${esc(r[2])}" placeholder="${r[1] === 'matches' ? 'regex search' : 'value'}"><button class="ib sm" data-v="rx:${i}">${ic('x', 'faint')}</button></div>`).join('') + `<button class="row" data-v="radd">${ic('plus')}<span>Add a rule</span></button>` + (fs ? '' : '');
  };
  const source = () => {
    if (x.of === 'days') return dates();
    let h = '';
    if (x.of === 'tasks' || x.of === 'projects') h += hlHead(x.of === 'tasks' ? 'Which tasks' : 'Which projects') + hlChips('which', HL.WHICH, HL.WHICH_NAMES, x.which);
    if (x.of === 'rows') { const db = x.db && M.db.pages.get(x.db); h += hlField('Database', 'table-2', db ? db.name : 'Pick a database', 'db'); }
    else h += from();
    return h + rules();
  };
  const goal = () => hlHead('Goal') + hlText('goal', x.goal > 0 ? String(x.goal) : '', 'Goal', true);
  const fields = () => {
    const k = x.kind;
    let h = '';
    if (k !== 'weather') h += hlField(k === 'progress' && x.ring ? 'Icon in the ring' : 'Icon', x.icon, x.icon ? '' : 'None', 'icon') + (x.icon ? `<button class="chip sm" data-v="noicon">None</button>` : '');
    if (k === 'text') h += hlHead('Big text') + hlText('arg', x.arg, 'Big text') + hlHead('Small text') + hlText('arg2', x.arg2, 'Small text') + hlHead('Show') + hlChips('tmode', ['both', 'big', 'small'], ['Both', 'Big only', 'Small only'], x.mode || 'both');
    else if (k !== 'weather') h += hlHead(k === 'countdown' ? 'To what' : 'Words') + hlText('words', x.words, k === 'countdown' ? 'To what' : 'Words');
    if (k === 'count') {
      h += hlHead('Count') + hlChips('of', HL.OF, HL.OF_NAMES, x.of) + source();
      if (x.of !== 'days') { h += hlHead('Show as') + hlChips('show', HL.SHOW, HL.SHOW_NAMES, x.show); if (x.show === 'goal') h += goal(); }
    } else if (k === 'progress') {
      h += hlHead('Look') + hlChips('look', ['ring', 'bar'], ['Ring', 'Bar'], x.ring ? 'ring' : 'bar', ['circle-gauge', 'chart-no-axes-gantt']);
      let keys = HL.SRC, names = HL.SRC_NAMES;
      if (x.src === 'own' && n) { keys = ['own', ...HL.SRC]; names = ['Its own progress', ...HL.SRC_NAMES]; }
      else if (x.src === 'place') { keys = ['place', ...HL.SRC]; names = ["A project's progress", ...HL.SRC_NAMES]; }
      h += hlHead('Progress from') + hlChips('src', keys, names, x.src);
      if (x.src === 'avg') { if (!HL.AVG.includes(x.of)) x.of = 'tasks'; h += hlHead('Average of') + hlChips('of', HL.AVG, HL.AVG.map(a => HL.OF_NAMES[HL.OF.indexOf(a)]), x.of) + source(); }
      else if (x.src === 'goal') { const of = ['tasks', 'pages', 'projects', 'resources', 'rows', 'notes', 'journal']; h += hlHead('Count') + hlChips('of', of, of.map(a => HL.OF_NAMES[HL.OF.indexOf(a)]), x.of) + source() + goal(); }
      else if (x.src === 'place') { const pl = (x.places || []).length && M.db.pages.get(x.places[0]); h += hlField('Project', pl ? iconOf(pl) : 'folder-kanban', pl ? pl.name : 'Pick a project', 'place'); }
      else if (x.src === 'dates') h += dates();
      else if (x.src === 'manual') h += `<input type="range" min="0" max="100" step="5" data-in="manual" value="${x.manual || 0}" class="hrange">`;
    } else if (k === 'countdown') {
      const t = x.mode === 'time';
      h += `<label class="hfield"><span class="hl1">Date</span>${ic('calendar-days')}<input type="${t ? 'datetime-local' : 'date'}" data-in="cd" value="${esc(x.arg ? (t ? x.arg.replace(' ', 'T') : x.arg.slice(0, 10)) : '')}"></label>`;
      h += hlHead('Show') + hlChips('cmode', ['weeks', 'days', 'time'], ['Weeks', 'Days', 'Hours and minutes'], x.mode || 'days');
      h += hlHead('After the date') + hlChips('after', HL.AFTER, HL.AFTER_NAMES, x.after || 'up');
    } else if (k === 'date') {
      h += hlHead('Show') + hlChips('dw', HL.DATE, HL.DATE_NAMES, x.dateWhat || 'nextDue');
      if (x.dateWhat !== 'nextEvent') { x.of = 'tasks'; h += from(); }
    }
    h += hlHead('Tap opens') + hlChips('tap', HL.TAP, HL.TAP_NAMES, x.tap || 'counts', HL.TAP_ICONS);
    if (x.tap === 'page' && x.tapArg && M.db.pages.get(x.tapArg)) h += `<div class="hsub">${esc(M.db.pages.get(x.tapArg).name)}</div>`;
    if (x.tap === 'link' && x.tapArg) h += `<div class="hsub">${esc(x.tapArg)}</div>`;
    return h;
  };
  const preview = () => `<div class="hprev">${HL.tile(n, x, HL.value(n, x)) || ''}</div>`;
  const api = popup(esc(HL.KIND_NAMES[Math.max(0, HL.KINDS.indexOf(x.kind))]), {
    render: () => preview() + '<hr class="nl1">' + fields(),
    onClick: (v, el, a) => {
      const i = v.indexOf(':'), key = i < 0 ? v : v.slice(0, i), val = i < 0 ? '' : v.slice(i + 1);
      const again = () => a.paint();
      if (key === 'icon') { iconSheet(x.icon, ic2 => { x.icon = ic2; again(); }); return; }
      if (key === 'noicon') x.icon = null;
      else if (key === 'tmode') x.mode = val === 'both' ? null : val;
      else if (key === 'cmode') x.mode = val === 'days' ? null : val;
      else if (key === 'after') x.after = val === 'up' ? null : val;
      else if (key === 'look') x.ring = val === 'ring';
      else if (key === 'dw') x.dateWhat = val;
      else if (['of', 'which', 'show', 'src'].includes(key)) x[key] = val;
      else if (key === 'from') { x.from = val; if (val === 'places') { hlPlaces(x, again); return; } }
      else if (key === 'places') { hlPlaces(x, again); return; }
      else if (key === 'unplace') x.places = x.places.filter(p => p !== val);
      else if (key === 'place') { pickPlace('Project', id => { x.places = [id]; again(); }, p => M.isProject(p)); return; }
      else if (key === 'db') { sheet(`<div class="gh">Database</div>` + [...M.db.pages.values()].filter(p => M.isDatabase(p)).map(p => `<button class="row" data-v="${esc(p.id)}">${ic('table-2', p.id === x.db ? 'or' : '')}<span>${esc(p.name)}</span></button>`).join(''), id => { x.db = id; again(); }); return; }
      else if (key === 'radd') x.rules.push([HL.ruleFields(x)[0], 'is', '']);
      else if (key === 'rx') x.rules.splice(Number(val), 1);
      else if (key === 'ro') { const r = x.rules[Number(val)]; r[1] = HL.OPS[(Math.max(0, HL.OPS.indexOf(r[1])) + 1) % HL.OPS.length]; }
      else if (key === 'rf') { const r = x.rules[Number(val)]; sheet(`<div class="gh">Field</div>` + HL.ruleFields(x).map(f => `<button class="row" data-v="${esc(f)}"><span class="${f === r[0] ? 'or' : ''}">${esc(f)}</span></button>`).join(''), f => { r[0] = f; again(); }); return; }
      else if (key === 'tap') {
        x.tap = val === 'counts' ? null : val;
        if (val === 'page') { pickPlace('Tap opens', id => { x.tapArg = id; again(); }, () => true); return; }
        if (val === 'link') { const s = prompt('Link', x.tapArg && x.tapArg.startsWith('http') ? x.tapArg : 'https://'); if (s != null) x.tapArg = s.trim(); }
      }
      again();
    },
    onOk: () => { if (x.words != null && !String(x.words).trim()) x.words = null; then(x); },
  });
  // Typing changes the preview without drawing the fields again (the box keeps her cursor).
  api.root.addEventListener('input', e => {
    const k = e.target.dataset && e.target.dataset.in; if (!k) return;
    const v = e.target.value;
    if (k.startsWith('rv:')) x.rules[Number(k.slice(3))][2] = v;
    else if (k === 'goal') x.goal = parseInt(v, 10) || 0;
    else if (k === 'manual') x.manual = Number(v);
    else if (k === 'cd') x.arg = v ? v.replace('T', ' ').slice(0, x.mode === 'time' ? 16 : 10) : null;
    else x[k] = v;
    const pv = api.root.querySelector('.hprev'); if (pv) pv.outerHTML = preview();
  });
}
function hlPlaces(x, done) {
  pickPlace('Places', id => { if (!x.places.includes(id)) x.places.push(id); done(); }, p => !M.isDatabase(p));
}
// Tap on a card: what it counts, the page or link she picked, or nothing (705I).
function hlOpen(n, x) {
  const tap = x.tap || 'counts';
  if (tap === 'nothing') return;
  if (tap === 'page') { if (x.tapArg && M.db.pages.get(x.tapArg)) go('page', x.tapArg); return; }
  if (tap === 'link') { if (x.tapArg && /^https?:\/\//.test(x.tapArg)) window.open(x.tapArg, '_blank', 'noopener'); return; }
  const y = HL.upgrade(x);
  if (y.kind === 'weather') return;
  if (y.kind === 'progress' && y.src === 'own') { if (n) openToggles[n.id + ':tasks'] = true; return; }
  if (y.kind === 'progress' && y.src === 'place') { if (y.places[0]) go('page', y.places[0]); return; }
  if (y.kind === 'progress' && (y.src === 'manual' || y.src === 'dates')) return;
  if (y.kind === 'count' || y.kind === 'progress' || y.kind === 'date') {
    if (y.of === 'rows' && y.db) { go('page', y.db); return; }
    const c = HL.counted(n, y);
    const title = HL.title(x);
    if (c.tasks) sheet(`<div class="gh">${esc(title)}</div><div class="hlist">${M.sortTasks(c.tasks).map(t => taskRow(t)).join('')}</div>`, () => {});
    else if (c.pages) sheet(`<div class="gh">${esc(title)}</div>` + c.pages.map(p => `<button class="row" data-v="${esc(p.id)}">${ic(iconOf(p), p.iconOrange ? 'or' : '')}<span>${esc(p.name)}</span></button>`).join(''), id => go('page', id));
  }
}

// R111: every icon the app has (and hers from Drive), searched with regex.
function iconSheet(cur, done) {
  const all = Object.keys(ICONS).concat(IC.lib.mine || []);
  let q = '';
  const api = popup('Icon', {
    top: `<label class="sb">${ic('search')}<input class="pk" placeholder="regex search"></label>`,
    render: () => { let re = null; try { re = q ? new RegExp(q, 'i') : null; } catch (e) { re = null; } return `<div class="icg">${all.filter(i => !re || re.test(i)).slice(0, 400).map(i => `<button class="sw${cur === i ? ' on' : ''}" data-v="${esc(i)}" title="${esc(i)}">${ic(i)}</button>`).join('')}</div>`; },
    onClick: (v, el, a) => { a.close(); done(v); },
  });
  api.root.querySelector('.pk').oninput = e => { q = e.target.value; api.paint(); };
}

// ---------- pick a place (Link to, a highlight's project) ----------
function pickPlace(head, onPick, ok) {
  let q = '';
  const s = document.createElement('div');
  s.className = 'sheet';
  const rows = () => {
    let re = null; try { re = q ? new RegExp(q, 'i') : null; } catch (e) {}
    return [...M.db.pages.values()].filter(p => p.is !== 'day' && !M.isDatabase(p) && ok(p) && (!re || re.test(p.name || ''))).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 200)
      .map(p => `<button class="row" data-pick="${esc(p.id)}">${ic(iconOf(p), p.iconOrange ? 'or' : '')}<span>${esc(p.name)}</span><em>${esc((M.path(p).slice(-1)[0] || {}).name || '')}</em></button>`).join('');
  };
  s.innerHTML = `<div class="bg"></div><div class="bd"><div class="hd"><i></i></div><div class="gh">${esc(head)}</div><label class="sb">${ic('search')}<input class="pk" placeholder="regex search"></label><div class="pl">${rows()}</div></div>`;
  document.body.appendChild(s); icons();
  s.querySelector('.bg').onclick = () => s.remove();
  s.querySelector('.pk').oninput = e => { q = e.target.value; s.querySelector('.pl').innerHTML = rows(); icons(); };
  s.querySelector('.pl').onclick = e => { const b = e.target.closest('[data-pick]'); if (b) { s.remove(); onPick(b.dataset.pick); } };
}
function under(p, id, seen = new Set()) {
  if (!p || seen.has(p.id)) return false; seen.add(p.id);
  return (p.parents || []).some(x => x === id || under(M.db.pages.get(x), id, seen));
}
function linkTo(n) {
  pickPlace('Link ' + n.name + ' to', id => {
    const was = [...(n.parents || [])];
    n.parents = [...was, id]; M.touchPage(n); M.reindex(); after();
    toast(n.name + ' linked to ' + M.db.pages.get(id).name, () => { n.parents = was; M.touchPage(n); M.reindex(); after(); });
  }, p => p.id !== n.id && !(n.parents || []).includes(p.id) && !under(p, n.id));
}

// ---------- drag and drop (hold, then move; works with a finger or a mouse) ----------
let drag = null;
function startDrag(e, el, data) {
  const r = el.getBoundingClientRect();
  const ghost = el.cloneNode(true);
  ghost.className += ' ghost';
  ghost.style.width = r.width + 'px';
  document.body.appendChild(ghost);
  el.classList.add('lifted');
  drag = { data, el, ghost, dx: e.clientX - r.left, dy: e.clientY - r.top, moved: false, x0: e.clientX, y0: e.clientY, over: null };
  moveGhost(e);
}
function moveGhost(e) {
  if (!drag) return;
  if (Math.abs(e.clientX - drag.x0) + Math.abs(e.clientY - drag.y0) > 10) drag.moved = true;
  dropY = e.clientY;
  drag.ghost.style.left = (e.clientX - drag.dx) + 'px'; drag.ghost.style.top = (e.clientY - drag.dy) + 'px';
  drag.ghost.style.display = 'none';
  const under2 = document.elementFromPoint(e.clientX, e.clientY);
  drag.ghost.style.display = '';
  const t = under2 && under2.closest('[data-dropwhen],[data-dropg],[data-quick],[data-droptask],[data-dropval],.rb[data-page]');
  if (drag.over && drag.over !== t) drag.over.classList.remove('dropon');
  drag.over = t && t !== drag.el && !drag.el.contains(t) ? t : null;
  $$all('.dtop,.dbot').forEach(x => x.classList.remove('dtop', 'dbot'));
  if (drag.over && drag.over.dataset.droptask) {
    const r = drag.over.getBoundingClientRect(), f = r.height ? (e.clientY - r.top) / r.height : 0.5;
    if (f < 0.3) drag.over.classList.add('dtop'); else if (f > 0.7) drag.over.classList.add('dbot'); else drag.over.classList.add('dropon');
  } else if (drag.over) drag.over.classList.add('dropon');
  // Near the top or bottom edge, the page scrolls.
  const m = $('main'); if (m) { const mr = m.getBoundingClientRect(); if (e.clientY < mr.top + 60) m.scrollTop -= 12; else if (e.clientY > mr.bottom - 60) m.scrollTop += 12; }
}
let dropY = 0;
function endDrag() {
  if (!drag) return null;
  const d = drag; drag = null;
  d.ghost.remove(); d.el.classList.remove('lifted');
  if (d.over) d.over.classList.remove('dropon', 'dtop', 'dbot');
  return d;
}
document.addEventListener('touchmove', e => { if (drag) e.preventDefault(); }, { passive: false });
// 520: swipe a task right = under the task right above it; left = out of its parent.
let swipeAt = null;
function swipeTask(sw, right) {
  const t = M.db.tasks.get(sw.id); if (!t || !taskWritable(t)) return;
  const snap = JSON.stringify(t);
  const undo = () => { Object.assign(t, JSON.parse(snap)); M.touchTask(t); after(); };
  if (right) {
    let prev = sw.el.previousElementSibling;
    while (prev && !prev.classList.contains('task')) prev = prev.previousElementSibling;
    const above = prev && M.db.tasks.get(prev.dataset.droptask);
    if (!above || above.id === t.id || isUnder(above, t.id)) return;
    t.parent = above.id; t.order = 0; delete collapsed[above.id]; M.touchTask(t); after();
    toast(t.name + ' is now under ' + above.name, undo);
  } else {
    const p = t.parent && M.db.tasks.get(t.parent); if (!p) return;
    M.placeNear(t, p, true); after();
    toast(t.name + ' is out of ' + p.name, undo);
  }
}
document.addEventListener('pointermove', e => {
  if (swipeAt && !drag) {
    const dx = e.clientX - swipeAt.x, dy = e.clientY - swipeAt.y;
    if (Math.abs(dy) > 24) swipeAt = null;
    else if (Math.abs(dx) > 60) { const sw = swipeAt; swipeAt = null; clearTimeout(pressT); pressT = null; pressed = true; swipeTask(sw, dx > 0); return; }
  }
  if (drag) moveGhost(e); else if (pressT && pressAt && Math.abs(e.clientX - pressAt[0]) + Math.abs(e.clientY - pressAt[1]) > 10) { clearTimeout(pressT); pressT = null; } });
function dropTask(t, target) {
  const snap = JSON.stringify(t);
  const undo = () => { Object.assign(t, JSON.parse(snap)); M.touchTask(t); after(); };
  if (target.dataset.dropwhen) { t.when = target.dataset.dropwhen; t.parent = null; }
  else if (target.dataset.quick !== undefined) { const q = target.dataset.quick; if (q === 'All') return; t.when = q === 'Task inbox' ? null : q; t.parent = null; }
  else if (target.dataset.dropg !== undefined) { t.parent = null; setGroup(t, target.dataset.dropg || null); }
  else if (target.dataset.dropval !== undefined) setField(t, assignF, target.dataset.dropval);
  else if (target.dataset.droptask) {
    const p = M.db.tasks.get(target.dataset.droptask);
    if (!p || p.id === t.id || isUnder(p, t.id)) return;
    // Top or bottom edge of a task = put it there (same level); the middle = under it.
    const r = target.getBoundingClientRect(), f = r.height ? (dropY - r.top) / r.height : 0.5;
    if (f < 0.3 || f > 0.7) { M.placeNear(t, p, f > 0.7); after(); toast(t.name + ' moved', undo); return; }
    t.parent = p.id; t.order = 0; delete collapsed[p.id];
  } else if (target.dataset.page) {
    const n = M.db.pages.get(target.dataset.page); if (!n || M.plain(n)) return;
    if (assignF === 'project') { t.places = [n.id]; } else { t.places = [n.id]; t.parent = null; }
  }
  M.touchTask(t); after();
  toast(t.name + ' moved', undo);
}
// A list whose rows move by their grip.
// Hold the grip and move the row; R169: an orange line shows where it will land.
function dragList(box, rowSel, moved, grid) {
  if (!box) return;
  const keyOf = r => r.dataset.tkey != null ? r.dataset.tkey : r.dataset.hli;
  box.addEventListener('pointerdown', e => {
    const g = grid ? e.target.closest(rowSel) : e.target.closest('[data-grip],.grip'); if (!g || !box.contains(g)) return;
    const row = g.closest(rowSel); if (!row) return;
    // A grid (tiles) starts its drag after a short hold, so a tap still opens the tile.
    const x0 = e.clientX, y0 = e.clientY;
    let started = false, timer = null;
    const start = () => {
      started = true;
      const r0 = row.getBoundingClientRect();
      const ghost = row.cloneNode(true); ghost.className += ' ghost'; ghost.style.width = r0.width + 'px'; document.body.appendChild(ghost);
      const line = document.createElement('div'); line.className = 'dropline' + (grid ? ' v' : ''); document.body.appendChild(line);
      const under = ev => { ghost.style.display = 'none'; const t = document.elementFromPoint(grid ? ev.clientX : r0.left + 20, ev.clientY); ghost.style.display = ''; return t && t.closest(rowSel); };
      const order = () => [...box.querySelectorAll(rowSel)];
      const mv = ev => {
        ghost.style.left = (grid ? ev.clientX - r0.width / 2 : r0.left) + 'px'; ghost.style.top = (ev.clientY - 20) + 'px';
        const to = under(ev);
        if (to && to !== row && box.contains(to)) {
          const r = to.getBoundingClientRect(), down = order().indexOf(to) > order().indexOf(row);
          line.style.display = 'block';
          if (grid) { line.style.left = (down ? r.right + 2 : r.left - 4) + 'px'; line.style.top = r.top + 'px'; line.style.height = r.height + 'px'; line.style.width = ''; }
          else { line.style.left = r.left + 'px'; line.style.width = r.width + 'px'; line.style.top = (down ? r.bottom : r.top) - 1 + 'px'; }
        } else line.style.display = 'none';
      };
      const tm = ev => ev.preventDefault();
      document.addEventListener('touchmove', tm, { passive: false });
      document.addEventListener('pointermove', mv);
      document.addEventListener('pointerup', function up(ev) {
        document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); document.removeEventListener('touchmove', tm);
        const to = under(ev);
        ghost.remove(); line.remove();
        if (grid) { const stop = c => { c.stopPropagation(); c.preventDefault(); document.removeEventListener('click', stop, true); }; document.addEventListener('click', stop, true); setTimeout(() => document.removeEventListener('click', stop, true), 300); }
        if (to && to !== row && box.contains(to)) moved(keyOf(row), keyOf(to));
      });
      mv(e);
    };
    if (!grid) { e.preventDefault(); e.stopPropagation(); start(); return; }
    timer = setTimeout(start, 450);
    const cancel = ev => { if (started) return; if (ev.type === 'pointermove' && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 8) return; clearTimeout(timer); document.removeEventListener('pointermove', cancel); document.removeEventListener('pointerup', cancel); };
    document.addEventListener('pointermove', cancel); document.addEventListener('pointerup', cancel);
  });
}

// ---------- Tasks (the phone's: list or kanban, Assign, Group, Sort, plus, Undo) ----------
const GROUPS = [['none', 'No groups', 'list'], ['when', 'When', 'alarm-clock'], ['projects', 'Projects', 'folder'], ['where', 'Where', 'map-pin'], ['importance', 'Importance', 'siren'], ['category', 'Category', 'shapes'], ['state', 'State', 'circle-dashed'], ['due', 'Due date', 'calendar-clock'], ['tags', 'Tags', 'tag']];
const SORTS = [['mine', 'My order', 'grip-vertical'], ['name', 'Name', 'arrow-down-a-z'], ['due', 'Due date', 'calendar-clock'], ['progress', 'Progress', 'circle-dashed']];
const ASSIGN = [['project', 'Project', 'folder'], ['when', 'When', 'alarm-clock'], ['where', 'Where', 'map-pin'], ['importance', 'Importance', 'siren'], ['tags', 'Tags', 'tag'], ['due', 'Due date', 'calendar-clock']];
const WHERE_ICON = { Lounge: 'armchair', Active: 'footprints', Outside: 'towers' };
const IMP_ICON = { Urgent: 'siren', Someday: 'hourglass', Whenever: 'snail' };
let tasksKanban = localStorage.getItem('li.tkanban') === '1';
let tGroup = localStorage.getItem('li.tgroup') || 'when', tSort = localStorage.getItem('li.tsort') || 'mine';
// ---------- Task options (R213): she adds, renames and removes choices in When, Where, Importance and Category (per device) ----------
const OPT = { when: { t: 'When', list: M.WHEN, icon: WHEN_ICON }, where: { t: 'Where', list: M.WHERE, icon: WHERE_ICON }, importance: { t: 'Importance', list: M.IMPORTANCE, icon: IMP_ICON }, category: { t: 'Category', list: M.CATS, icon: M.CAT_ICON } };
function optLoad() {
  const o = JSON.parse(localStorage.getItem('li.taskOptions') || '{}');
  for (const k of Object.keys(OPT)) if (Array.isArray(o[k])) { OPT[k].list.splice(0, OPT[k].list.length, ...o[k].map(x => x.name)); for (const x of o[k]) OPT[k].icon[x.name] = x.icon || 'circle'; }
}
optLoad();
function optSave(k) { const o = JSON.parse(localStorage.getItem('li.taskOptions') || '{}'); o[k] = OPT[k].list.map(n => ({ name: n, icon: OPT[k].icon[n] || 'circle' })); localStorage.setItem('li.taskOptions', JSON.stringify(o)); }
function taskOptionsPage() {
  let h = `<header class="tt"><button class="ib" data-act="back">${ic('chevron-left')}</button><div class="tw"><h1>Task options</h1></div></header>`;
  for (const [k, o] of Object.entries(OPT)) h += `<div class="sgh">${esc(o.t)}</div><div class="scard">${o.list.map((n, i) => `<div class="row"><button class="ib" data-x="optic:${k}:${i}">${ic(o.icon[n] || 'circle')}</button><span class="grow2">${esc(n)}</span><button class="ib" data-x="optren:${k}:${i}">${ic('pencil')}</button><button class="ib" data-x="optdel:${k}:${i}">${ic('x', 'faint')}</button></div>`).join('')}<button class="row" data-x="optadd:${k}">${ic('plus')}<span>Add</span></button></div>`;
  return h;
}
function optRename(k, i, name) {
  const old = OPT[k].list[i];
  if (!name || name === old) return;
  OPT[k].list[i] = name; OPT[k].icon[name] = OPT[k].icon[old];
  // A renamed choice: every task (and page, for categories) that had the old name gets the new one.
  for (const t of M.db.tasks.values()) if (t[k] === old) { t[k] = name; M.touchTask(t); }
  if (k === 'category') for (const n of M.db.pages.values()) if (n.category === old) { n.category = name; M.touchPage(n); }
  optSave(k); after();
}

// ---------- Tasks views (drawing 370, R133, R138, R139, R149, R152, R216): sort, filters, done, field colours, saved views ----------
const TV_SORTS = [['mine', 'My order', 'grip-vertical'], ['name', 'Name', 'arrow-down-a-z'], ['due', 'Due date', 'calendar-clock'], ['progress', 'Progress', 'state-quarter'], ['when', 'When', 'alarm-clock'], ['where', 'Where', 'map-pin']];
const TV_FILTERS = [['when', 'When', 'alarm-clock'], ['where', 'Where', 'map-pin'], ['category', 'Category', 'shapes'], ['project', 'Project', 'folder'], ['state', 'State', 'state-quarter'], ['tags', 'Tags', 'tag']];
const TV_NONE = '(none)';
function tvGet(key = 'tasks') { const o = JSON.parse(localStorage.getItem('li.tv.' + key) || '{}'); if (key === 'tasks' && !o.sort) o.sort = tSort; return o; }
function tvPut(o, key = 'tasks') { localStorage.setItem('li.tv.' + key, JSON.stringify(o)); if (key === 'tasks') { tSort = o.sort || 'mine'; localStorage.setItem('li.tsort', tSort); } }
const tvFiltered = o => TV_FILTERS.some(([f]) => ((o.filters || {})[f] || []).length);
function tvValues(t, f) {
  if (f === 'when') return t.when ? [t.when] : [];
  if (f === 'where') return t.where ? [t.where] : [];
  if (f === 'importance') return t.importance ? [t.importance] : [];
  if (f === 'category') { const c = taskCat(t); return c ? [c] : []; }
  if (f === 'project') return t.places || [];
  if (f === 'state') return [M.STATES[Math.min(4, Math.round(M.progress(t) / 25))]];
  if (f === 'tags') return (t.tags || []).map(cleanTag);
  return [];
}
function tvTakes(o, t) {
  for (const [f] of TV_FILTERS) {
    const want = (o.filters || {})[f] || [];
    if (!want.length) continue;
    const has = tvValues(t, f);
    if (!(has.length ? has.some(x => want.includes(x)) : want.includes(TV_NONE))) return false;
  }
  return true;
}
function tvChoices(f) {
  let out = [];
  if (f === 'when') out = M.WHEN.map(w => [w, w]); else if (f === 'where') out = M.WHERE.map(w => [w, w]); else if (f === 'category') out = M.CATS.map(w => [w, w]);
  else if (f === 'state') out = M.STATES.map(w => [w, w]);
  else if (f === 'project') { const used = new Set(); for (const t of M.db.tasks.values()) if (!t.archived) (t.places || []).forEach(p => used.add(p)); out = [...used].map(id => M.db.pages.get(id)).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name)).map(n => [n.id, n.name]); }
  else if (f === 'tags') out = allTags().map(g => [g, g]);
  if (f !== 'state') out.push([TV_NONE, 'None']);
  return out;
}
function tvSort(o, l) {
  const by = o.sort || 'mine';
  if (by === 'mine') return M.sortTasks(l);
  const idx = (arr, v) => { const i = arr.indexOf(v); return i < 0 ? 99 : i; };
  return [...l].sort((x, y) => (!!y.pinned - !!x.pinned) || (by === 'name' ? x.name.localeCompare(y.name) : by === 'due' ? (x.due ? y.due ? x.due.localeCompare(y.due) : -1 : y.due ? 1 : 0) : by === 'progress' ? M.progress(y) - M.progress(x) : by === 'when' ? idx(M.WHEN, x.when) - idx(M.WHEN, y.when) : idx(M.WHERE, x.where) - idx(M.WHERE, y.where)) || ((y.created || 0) - (x.created || 0)));
}
const fieldColour = (o, f, v) => (o.colours || {})[f + '|' + v] || '';
function tvSheet(key = 'tasks', after2 = draw) {
  const o = tvGet(key);
  o.filters = o.filters || {};
  popup(key === 'tasks' ? 'Tasks view' : 'Tasks view', {
    render: () => {
      const sv = key === 'tasks' ? tvSaved().filter(x => !x.archived) : [];
      return (sv.length ? `<div class="chips sm">${sv.map((x, i) => `<button class="chip" data-v="use:${i}">${ic(x.icon || 'bookmark')}${esc(x.name)}</button>`).join('')}</div>` : '')
        + `<div class="lbl">Sort</div>` + TV_SORTS.map(([k, l, i]) => `<button class="row" data-v="sort:${k}">${ic(i, (o.sort || 'mine') === k ? 'or' : '')}<span>${l}</span></button>`).join('')
        + `<div class="lbl">Filter</div><div class="chips sm">${TV_FILTERS.map(([f, l, i]) => { const n = (o.filters[f] || []).length; return `<button class="chip${n ? ' on' : ''}" data-v="f:${f}">${ic(i)}${l}${n ? `<em>${n}</em>` : ''}</button>`; }).join('')}</div>`
        + `<button class="row" data-v="done">${box(!!o.done)}<span>Show done tasks</span></button><button class="row" data-v="colours">${ic('palette')}<span>Field colours</span></button>`
        + (key === 'tasks' ? `<button class="row" data-v="save">${ic('bookmark-plus')}<span>Save as a view</span></button>` : '');
    },
    onClick: (v, el, a) => {
      const [k, x] = [v.slice(0, v.indexOf(':') < 0 ? v.length : v.indexOf(':')), v.slice(v.indexOf(':') + 1)];
      if (k === 'sort') o.sort = x;
      else if (k === 'done') o.done = !o.done;
      else if (k === 'f') { tvFilterSheet(o, x, () => a.paint()); return; }
      else if (k === 'colours') { tvColours(o, () => a.paint()); return; }
      else if (k === 'save') { tvPut(o, key); a.close(); tvSaveAs(); return; }
      else if (k === 'use') { tvUse(tvSaved().filter(y => !y.archived)[Number(x)]); a.close(); return; }
      a.paint();
    },
    onOk: () => { tvPut(o, key); after2(); },
  });
}
function tvFilterSheet(o, f, done) {
  const cur = new Set(o.filters[f] || []);
  popup(esc(TV_FILTERS.find(x => x[0] === f)[1]), {
    render: () => tvChoices(f).map(([v, l]) => `<button class="row" data-v="${esc(v)}"><span>${esc(l)}</span>${box(cur.has(v))}</button>`).join(''),
    onClick: (v, el, a) => { if (!cur.delete(v)) cur.add(v); a.paint(); },
    onOk: () => { if (cur.size) o.filters[f] = [...cur]; else delete o.filters[f]; done(); },
  });
}
function tvColours(o, done) {
  o.colours = o.colours || {};
  const rows = [['when', M.WHEN], ['where', M.WHERE], ['importance', M.IMPORTANCE], ['category', M.CATS]];
  popup('Field colours', {
    render: () => rows.map(([f, vals]) => `<div class="lbl">${OPT[f].t}</div>` + vals.map(v => `<button class="hfield" data-v="${f}|${esc(v)}"><span class="hl1">${ic(OPT[f].icon[v] || 'circle')}</span><span class="hv">${esc(v)}</span><span class="sw one" style="background:${o.colours[f + '|' + v] || 'transparent'}"></span></button>`).join('')).join(''),
    onClick: (v, el, a) => colourPicker(v.split('|')[1], o.colours[v], true, c => { if (c) o.colours[v] = c; else delete o.colours[v]; a.paint(); }),
    onOk: () => done(),
  });
}
const tvSaved = () => JSON.parse(localStorage.getItem('li.tasksViews') || '[]');
const tvSetSaved = l => localStorage.setItem('li.tasksViews', JSON.stringify(l));
function tvSnapshot() { return { quick, group: tGroup, kanban: tasksKanban, tv: tvGet(), fields: JSON.parse(localStorage.getItem('li.fields.' + (tasksKanban ? 'kanban' : 'list')) || '["when","project"]') }; }
function tvUse(x) { if (!x || !x.view) return; const s = x.view; quick = s.quick || 'All'; tGroup = s.group || 'when'; tasksKanban = !!s.kanban; localStorage.setItem('li.tgroup', tGroup); localStorage.setItem('li.tkanban', tasksKanban ? '1' : '0'); if (s.tv) tvPut(s.tv); if (s.fields) localStorage.setItem('li.fields.' + (tasksKanban ? 'kanban' : 'list'), JSON.stringify(s.fields)); draw(); }
function tvSaveAs() { const s = prompt('View name', ''); if (!s || !s.trim()) return; const l = tvSaved(); l.push({ name: s.trim(), icon: 'bookmark', chip: false, archived: false, view: tvSnapshot() }); tvSetSaved(l); toast('View saved'); draw(); }
function tvViewsSheet() {
  const l = tvSaved();
  sheet(`<div class="gh">Views</div>` + l.map((x, i) => x.archived ? '' : `<div class="row"><button class="grow2" data-v="use:${i}">${ic(x.icon || 'bookmark')}<span>${esc(x.name)}</span></button><button class="ib" data-v="menu:${i}">${ic('ellipsis', 'faint')}</button></div>`).join('')
    + (l.some(x => x.archived) ? `<div class="lbl">Archived</div>` + l.map((x, i) => x.archived ? `<div class="row"><button class="grow2 g1" data-v="menu:${i}">${ic(x.icon || 'bookmark')}<span>${esc(x.name)}</span></button></div>` : '').join('') : '')
    + `<button class="row" data-v="save">${ic('bookmark-plus')}<span>Save this view</span></button>`, v => {
    const [k, x] = v.split(':'), i = Number(x);
    if (k === 'use') tvUse(l[i]);
    else if (k === 'save') tvSaveAs();
    else if (k === 'menu') {
      const it = l[i];
      sheet(`<div class="gh">${esc(it.name)}</div><button class="row" data-v="ren">${ic('pencil')}<span>Rename</span></button><button class="row" data-v="ic">${ic('smile')}<span>Icon</span></button><button class="row" data-v="upd">${ic('refresh-cw')}<span>Save the view as it is now</span></button><button class="row" data-v="chip">${box(!!it.chip)}<span>Show as a quick chip</span></button><button class="row" data-v="arch">${ic(it.archived ? 'archive-restore' : 'archive')}<span>${it.archived ? 'Bring back' : 'Archive'}</span></button><button class="row" data-v="del">${ic('trash-2')}<span>Delete</span></button>`, async w => {
        if (w === 'ren') { const s = prompt('View name', it.name); if (s && s.trim()) it.name = s.trim(); }
        else if (w === 'ic') { iconSheet(it.icon, c => { it.icon = c; tvSetSaved(l); draw(); }); return; }
        else if (w === 'upd') it.view = tvSnapshot();
        else if (w === 'chip') it.chip = !it.chip;
        else if (w === 'arch') it.archived = !it.archived;
        else if (w === 'del') { if (!await ask('Delete ' + it.name + '?', '', 'Delete')) return; l.splice(i, 1); }
        tvSetSaved(l); draw();
      });
    }
  });
}
// R214: a task stays in the Task inbox while she sets it up, until Clear; it fades once When, Where and Importance are set.
const inboxKept = () => new Set(JSON.parse(localStorage.getItem('li.inboxKept') || '[]'));
const fadeSet = new Set();
function inInbox(t) {
  const keep = inboxKept();
  if (!t.when) { if (!keep.has(t.id)) { keep.add(t.id); localStorage.setItem('li.inboxKept', JSON.stringify([...keep])); } fadeSet.delete(t.id); return true; }
  if (!keep.has(t.id)) return false;
  if (t.where && t.importance) fadeSet.add(t.id); else fadeSet.delete(t.id);
  return true;
}

// ---------- Repeating tasks (R222, idea B): waits in the Repeating list, shows up a few days before it's due ----------
const REP_FREQ = [[null, "Doesn't repeat"], ['day', 'Days'], ['week', 'Weeks'], ['month', 'Months'], ['year', 'Years']];
function repWords(t) { if (!M.repeats(t)) return null; const n = Math.max(1, t.repEvery || 1), u = t.repFreq; return (n === 1 ? 'Every ' + u : 'Every ' + n + ' ' + u + 's') + (t.repFrom === 'done' ? ' after done' : ''); }
function repeatTaskSheet(t) {
  const x = { repFreq: t.repFreq || null, repEvery: t.repEvery || 1, repDays: t.repDays || '', repFrom: t.repFrom || 'due', repLead: t.repLead != null ? t.repLead : 3, due: t.due || null };
  popup('Repeat', {
    render: () => {
      let h = `<div class="chips sm">${REP_FREQ.map(([v, l]) => `<button class="chip${(v || null) === x.repFreq ? ' on' : ''}" data-v="f:${v || ''}">${l}</button>`).join('')}</div>`;
      if (!x.repFreq) return h;
      const days = new Set(String(x.repDays).split(',').filter(Boolean));
      h += `<div class="stepper"><span class="g1">Every</span><button class="ib" data-v="e:-1">${ic('minus')}</button><b>${x.repEvery}</b><button class="ib" data-v="e:1">${ic('plus')}</button></div>`;
      if (x.repFreq === 'week') h += `<div class="chips sm">${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => `<button class="chip${days.has(String(i + 1)) ? ' on' : ''}" data-v="d:${i + 1}">${d}</button>`).join('')}</div>`;
      h += `<div class="chips sm"><button class="chip${x.repFrom !== 'done' ? ' on' : ''}" data-v="from:due">${ic('calendar-clock')}From the due day</button><button class="chip${x.repFrom === 'done' ? ' on' : ''}" data-v="from:done">${ic('circle-check-big')}From the day it's done</button></div>`;
      h += `<div class="stepper"><span class="g1">Shows this many days before</span><button class="ib" data-v="l:-1">${ic('minus')}</button><b>${x.repLead}</b><button class="ib" data-v="l:1">${ic('plus')}</button></div>`;
      h += `<label class="hfield"><span class="hl1">Next due</span>${ic('calendar-clock')}<input type="date" data-rdue="1" value="${esc(x.due || '')}"></label><button class="row" data-v="skip">${ic('skip-forward')}<span>Skip one</span></button>`;
      if ((t.repDone || []).length) h += `<div class="lbl">Done on</div><div class="g1">${t.repDone.slice(0, 12).map(d => { const dd = new Date(d.slice(0, 10) + 'T12:00'); return dd.getDate() + ' ' + MON[dd.getMonth()]; }).join('  ·  ')}</div>`;
      return h;
    },
    onClick: (v, el, a) => {
      const [k, y] = v.split(':');
      if (k === 'f') { x.repFreq = y || null; if (x.repFreq && !x.due) x.due = isoDay(); }
      else if (k === 'e') x.repEvery = Math.max(1, x.repEvery + Number(y));
      else if (k === 'l') x.repLead = Math.max(0, x.repLead + Number(y));
      else if (k === 'from') x.repFrom = y;
      else if (k === 'd') { const s = new Set(String(x.repDays).split(',').filter(Boolean)); if (!s.delete(y)) s.add(y); x.repDays = [...s].join(','); }
      else if (k === 'skip') { Object.assign(t, x); M.skip(t); x.due = t.due; }
      a.paint();
    },
    onOk: a => { const d = a.root.querySelector('[data-rdue]'); if (d) x.due = d.value || null; Object.assign(t, x); M.touchTask(t); after(); },
  });
}

// ---------- The full task page (TaskActivity; R186 compact chips, R91 tags +, R206 duplicate) ----------
function taskPage(id) {
  const t = M.db.tasks.get(id);
  if (!t) return `<header class="tt"><button class="ib" data-act="back">${ic('chevron-left')}</button></header>`;
  const w = taskWritable(t);
  const row = (label, body) => `<div class="tpl">${esc(label)}</div><div class="chips sm">${body}</div>`;
  const one = (key, list, icons) => list.map(v => `<button class="chip${t[key] === v ? ' on' : ''}" data-x="tset:${key}:${esc(v)}" style="${fieldColour(tvGet(), key, v) ? 'color:' + fieldColour(tvGet(), key, v) : ''}">${ic(icons[v] || 'circle')}${esc(v)}</button>`).join('');
  let h = `<header class="tt"><button class="ib" data-act="back">${ic('chevron-left')}</button>${circle(t)}<div class="tw"><input class="ntitle" id="ttitle" data-tid="${esc(t.id)}" value="${esc(t.name)}"${w ? '' : ' readonly'}></div>${w ? `<button class="ib" data-x="tmenu:${esc(t.id)}">${ic('ellipsis-vertical')}</button>` : ''}</header><div class="tpage">`;
  h += row('When', one('when', M.WHEN, WHEN_ICON)) + row('Where', one('where', M.WHERE, WHERE_ICON)) + row('Importance', one('importance', M.IMPORTANCE, IMP_ICON));
  h += row('Projects', (t.places || []).map(p => M.db.pages.get(p)).filter(Boolean).map(p => `<button class="chip on" data-page="${esc(p.id)}">${ic(iconOf(p))}${esc(p.name)}</button>`).join('') + `<button class="chip" data-x="tpick:${esc(t.id)}">${ic('folder-plus')}Pick</button>`);
  h += row('Tags', (t.tags || []).map(g => `<button class="chip on" data-x="tuntag:${esc(t.id)}:${esc(g)}">${ic('tag')}${esc(g)}</button>`).join('') + `<button class="chip" data-x="ttag:${esc(t.id)}">${ic('plus')}Tag</button>`);
  h += row('Due', `<label class="chip${t.due ? ' on' : ''}">${ic('calendar-clock')}<input type="date" class="cdate" data-tdue="${esc(t.id)}" value="${esc(t.due || '')}"></label>${t.due ? `<button class="chip" data-x="tnodue:${esc(t.id)}">${ic('x')}</button>` : ''}`);
  h += row('Repeat', `<button class="chip${M.repeats(t) ? ' on' : ''}" data-x="trep:${esc(t.id)}">${ic('repeat')}${esc(repWords(t) || "Doesn't repeat")}</button>`);
  h += row('Icon', `<button class="chip${t.icon ? ' on' : ''}" data-x="ticon:${esc(t.id)}">${ic(t.icon || 'smile')}${t.icon ? 'Change' : 'Pick'}</button>`);
  h += `<div class="tpl">Description</div><textarea class="hin" id="tnotes" data-tid="${esc(t.id)}" rows="4"${w ? '' : ' readonly'}>${esc(t.notes || '')}</textarea>`;
  h += `<div class="tpl">Subtasks</div>${M.kids(t.id).map(k => taskRow(k, 1, false)).join('')}${w ? `<button class="chip" data-x="tsub:${esc(t.id)}">${ic('plus')}Subtask</button>` : ''}</div>`;
  return h;
}
let assignF = null;
const today0 = () => isoDay();
function dueKey(t) {
  if (!t.due) return null;
  const d = t.due.slice(0, 10), td = today0(), wk = new Date(Date.now() + 6 * 864e5).toLocaleDateString('sv');
  return d < td ? 'Overdue' : d === td ? 'Today' : d <= wk ? 'This week' : 'Later';
}
function taskCat(t) { if (t.category) return t.category; const p = (t.places || []).map(x => M.db.pages.get(x)).find(Boolean); return p ? M.category(p) : null; }
function keysOf(t, g) {
  if (g === 'projects') return (t.places || []).map(p => M.db.pages.get(p)).filter(Boolean).map(n => n.name);
  if (g === 'tags') return t.tags || [];
  if (g === 'category') { const c = taskCat(t); return c ? [c] : []; }
  if (g === 'where') return t.where ? [t.where] : [];
  if (g === 'importance') return t.importance ? [t.importance] : [];
  if (g === 'state') return [M.STATES[Math.min(4, Math.round(M.progress(t) / 25))]];
  if (g === 'due') { const k = dueKey(t); return k ? [k] : []; }
  return [];
}
function groupsOf(l) {
  if (tGroup === 'when') return quick === 'Done' || quick === 'Repeating' ? ['\u0000'] : quick === 'Task inbox' ? [null] : M.WHEN.includes(quick) ? [quick] : [null, ...M.WHEN];
  if (tGroup === 'none') return [''];
  if (tGroup === 'where') return [...M.WHERE, null];
  if (tGroup === 'importance') return [...M.IMPORTANCE, null];
  if (tGroup === 'state') return M.STATES.slice(0, 4);
  if (tGroup === 'due') return ['Overdue', 'Today', 'This week', 'Later', null];
  const seen = new Set(); let none = false;
  for (const t of l) { const k = keysOf(t, tGroup); if (!k.length) none = true; k.forEach(x => seen.add(x)); }
  return [...[...seen].sort((a, b) => a.localeCompare(b)), ...(none ? [null] : [])];
}
function inGroup(l, g) {
  if (tGroup === 'none') return l;
  if (tGroup === 'when') return g === '\u0000' || (quick === 'Task inbox' && g == null) ? l : l.filter(t => (t.when || null) === g);
  return l.filter(t => { const k = keysOf(t, tGroup); return g == null ? !k.length : k.includes(g); });
}
function setGroup(t, g) {
  if (tGroup === 'when') t.when = g;
  else if (tGroup === 'where') t.where = g;
  else if (tGroup === 'importance') t.importance = g;
  else if (tGroup === 'state') { const i = M.STATES.indexOf(g); if (i >= 0) M.setPct(t, M.STATE_PCT[i]); }
  else if (tGroup === 'due') t.due = g == null ? null : g === 'Overdue' ? t.due : new Date(Date.now() + (g === 'Today' ? 0 : g === 'This week' ? 6 : 14) * 864e5).toLocaleDateString('sv');
  else if (tGroup === 'tags') { if (g && !(t.tags || []).includes(g)) t.tags = [...(t.tags || []), g]; }
  else if (tGroup === 'category') t.category = g;
  else if (tGroup === 'projects') { const n = [...M.db.pages.values()].find(p => p.name === g); t.places = n ? [n.id] : []; }
}
function setField(t, f, v) {
  if (f === 'when') t.when = v;
  else if (f === 'where') t.where = v;
  else if (f === 'importance') t.importance = v;
  else if (f === 'tags') { if (!(t.tags || []).includes(v)) t.tags = [...(t.tags || []), v]; }
  else if (f === 'due') t.due = new Date(Date.now() + (v === 'Today' ? 0 : v === 'This week' ? 6 : 14) * 864e5).toLocaleDateString('sv');
}
function sortList(l) {
  return tvSort(tvGet(), l);
}
function sortListOld(l) {
  if (tSort === 'mine') return M.sortTasks(l);
  return [...l].sort((x, y) => (!!y.pinned - !!x.pinned) || (tSort === 'name' ? x.name.localeCompare(y.name) : tSort === 'due' ? (x.due ? y.due ? x.due.localeCompare(y.due) : -1 : y.due ? 1 : 0) : M.progress(y) - M.progress(x)));
}
function groupHead(g) {
  if (tGroup === 'when' && g === '\u0000') return quick === 'Done' ? ['circle-check-big', 'Done'] : ['repeat', 'Repeating'];
  if (tGroup === 'when') return [g == null ? 'inbox' : WHEN_ICON[g] || 'clock', g == null ? 'Task inbox' : g];
  if (tGroup === 'none') return ['list', 'All tasks'];
  const G = GROUPS.find(x => x[0] === tGroup);
  const icon = tGroup === 'where' && g ? WHERE_ICON[g] : tGroup === 'importance' && g ? IMP_ICON[g] : G[2];
  return [icon, g == null ? 'No ' + G[1].toLowerCase() : g];
}
function tasksPage() {
  let re = null;
  if (taskQ) { try { re = new RegExp(taskQ, 'i'); } catch (e) {} }
  const tv = tvGet(), fl = tvFiltered(tv);
  const top = `<div class="hdr2"><button class="ib" data-act="tview" title="${tasksKanban ? 'Kanban' : 'List'}">${ic(tasksKanban ? 'columns-3' : 'list')}</button><button class="ib${assignF ? ' on' : ''}" data-act="tassign" title="Assign">${ic('folder-input')}</button><button class="ib${fl ? ' flt' : ''}" data-x="tv" title="Sort and filter">${ic('sliders-horizontal', fl ? 'or' : '')}</button><button class="ib" data-act="tgroup" title="Group">${ic('layers')}</button><button class="ib" data-x="tviews" title="Views">${ic('bookmark')}</button><button class="ib" data-act="tnew" title="New task">${ic('plus')}</button><button class="ib" data-act="tundo" title="Undo">${ic('undo-2')}</button>${kept.size ? `<button class="ib" data-act="tclear" title="Clear done">${ic('list-x')}</button>` : ''}</div>`;
  let h = title('Tasks', top);
  h += `<label class="sb${taskQ ? ' has' : ''}">${ic('search')}<input id="tq" placeholder="regex search" value="${esc(taskQ)}"><button class="x" data-act="tqx">${ic('x')}</button></label>`;
  const subMatch = t => M.kids(t.id).some(k => re.test(k.name) || subMatch(k));
  const base = [...M.db.tasks.values()].filter(t => {
    if (t.parent || t.archived) return false;
    if (quick === 'Repeating') return M.repeats(t);
    if (M.waiting(t)) return false;
    if (quick === 'Done') { if (t.pct < 100) return false; } else if (t.pct >= 100 && !kept.has(t.id) && !tv.done) return false;
    if (!tvTakes(tv, t)) return false;
    const cf = localStorage.getItem('li.tasksCat'); if (cf) { const c = taskCat(t); if (cf === TV_NONE ? c : c !== cf) return false; }
    return !re || re.test(t.name + '\n' + (t.notes || '')) || subMatch(t);
  });
  if (assignF) return h + assignView(base);
  const chips = ['All', 'Task inbox', 'Now', 'Week', 'Month', 'Pool', 'Done'];
  // R75: how many tasks wait in the Task inbox, on its chip.
  const inboxN = [...M.db.tasks.values()].filter(t => !t.when && t.pct < 100 && !t.parent && !t.archived).length;
  const anyRep = [...M.db.tasks.values()].some(t => M.repeats(t) && !t.archived);
  const cf = localStorage.getItem('li.tasksCat');
  h += `<div class="chips nowrap">${chips.map(c => `<button class="chip${quick === c ? ' on' : ''}" data-quick="${esc(c)}" ${c !== 'All' && c !== 'Done' ? `data-dropwhen="${c === 'Task inbox' ? '' : esc(c)}"` : ''}>${c === 'Task inbox' ? ic('inbox') : c === 'Done' ? ic('circle-check-big') : WHEN_ICON[c] ? ic(WHEN_ICON[c]) : ''}${esc(c === 'Task inbox' ? 'Inbox' : c)}${c === 'Task inbox' && inboxN ? `<em>${inboxN}</em>` : ''}</button>`).join('')}${anyRep || quick === 'Repeating' ? `<button class="chip${quick === 'Repeating' ? ' on' : ''}" data-quick="Repeating">${ic('repeat')}Repeating</button>` : ''}${tvSaved().filter(x => x.chip && !x.archived).map(x => `<button class="chip" data-x="tvuse:${tvSaved().indexOf(x)}">${ic(x.icon || 'bookmark')}${esc(x.name)}</button>`).join('')}<button class="chip${cf ? ' on' : ''}" data-x="tcat">${ic(cf && M.CAT_ICON[cf] ? M.CAT_ICON[cf] : 'shapes')}${esc(cf ? (cf === TV_NONE ? 'No category' : cf) : 'Category')}</button></div>`;
  let l = base;
  if (quick === 'Task inbox') l = l.filter(inInbox);
  else if (!['All', 'Done', 'Repeating'].includes(quick)) l = l.filter(t => t.when === quick);
  h += eyeRow();
  h += `<label class="add">${ic('plus')}<input data-addtask="" placeholder=""></label>`;
  const gs = groupsOf(l);
  if (tasksKanban) {
    return h + `<div class="kanban">${gs.map(g => { const [i, nm] = groupHead(g); const tl = sortList(inGroup(l, g)); return `<div class="kcol" data-dropg="${esc(g == null ? '' : g)}"><div class="kh">${ic(i)}<b>${esc(nm)}</b><em>${tl.length || ''}</em></div>${tl.map(kCard).join('')}</div>`; }).join('')}</div>`;
  }
  for (const g of gs) {
    const tl = sortList(inGroup(l, g));
    if (!tl.length && (tGroup !== 'when' || taskQ)) continue;
    const [i, nm] = groupHead(g);
    const key = 'tasks:' + tGroup + ':' + g;
    const open = openToggles[key] !== false;
    h += `<div class="tgrp" data-dropg="${esc(g == null ? '' : g)}"><button class="sh" data-toggle="${esc(key)}">${ic(open ? 'chevron-down' : 'chevron-right', 'cv')}${ic(i)}<h2>${esc(nm)}</h2><em>${tl.length || ''}</em></button>${open ? tl.map(t => taskRow(t)).join('') : ''}</div>`;
  }
  return h;
}
// Kanban cards: the task's progress bar (the one place tasks get a bar), fields under the name (371B, 294).
function kCard(t) {
  const meta = metaOf(t);
  const k = M.kids(t.id).filter(x => x.pct < 100).length;
  return `<div class="kcard task${M.progress(t) >= 100 ? ' done' : ''}" data-droptask="${esc(t.id)}"><span class="nm" data-task="${esc(t.id)}">${t.pinned ? ic('pin') + ' ' : ''}${md1(t.name)}</span>${k ? `<em class="ksub">${k}</em>` : ''}${bar(M.progress(t))}${meta.length ? `<div class="meta">${meta.join('')}</div>` : ''}</div>`;
}
function assignView(base) {
  const f = assignF;
  const miss = t => f === 'project' ? !(t.places || []).length : f === 'tags' ? !(t.tags || []).length : !t[f];
  const l = sortList(base.filter(t => t.pct < 100 && miss(t)));
  let right = '';
  if (f === 'project') right = '<div class="gh">Drop on a place</div>' + M.tops().map(top => treeAssign(top, 0, new Set())).join('');
  else {
    const vals = f === 'when' ? M.WHEN : f === 'where' ? M.WHERE : f === 'importance' ? M.IMPORTANCE : f === 'due' ? ['Today', 'This week', 'Later'] : [...new Set([...M.db.tasks.values()].flatMap(t => t.tags || []))].sort();
    right = vals.map(v => { const icon = f === 'when' ? WHEN_ICON[v] : f === 'where' ? WHERE_ICON[v] : f === 'importance' ? IMP_ICON[v] : f === 'due' ? 'calendar-clock' : 'tag'; const n = [...M.db.tasks.values()].filter(t => !t.archived && t.pct < 100 && !t.parent && (f === 'tags' ? (t.tags || []).includes(v) : f === 'due' ? dueKey(t) === v : t[f] === v)).length; return `<div class="aval" data-dropval="${esc(v)}">${ic(icon || 'tag')}<span>${esc(v)}</span><em>${n || ''}</em></div>`; }).join('');
  }
  const A = ASSIGN.find(x => x[0] === f);
  return `<div class="gh">${ic(A[2])} ${esc(A[1])}</div><div class="asg"><div class="al">${l.map(t => `<div class="kcard">${taskRow(t)}</div>`).join('')}</div><div class="ar">${right}</div></div>`;
}
function treeAssign(n, depth, seen) {
  if (seen.has(n.id) || n.is === 'day' || n.is === 'journal' || M.isDatabase(n)) return '';
  const s2 = new Set(seen); s2.add(n.id);
  const kids = M.children(n.id).filter(c => c.is !== 'day');
  const place = !M.plain(n) && n.name !== 'Home';
  return (place ? `<div class="aval" data-page="${esc(n.id)}" style="margin-left:${depth * 14}px">${ic(iconOf(n), n.iconOrange ? 'or' : '')}<span>${esc(n.name)}</span><em>${openCount(n) || ''}</em></div>` : '') + kids.map(k => treeAssign(k, place ? depth + 1 : depth, s2)).join('');
}
function groupSheet() {
  sheet('<div class="gh">Group</div>' + GROUPS.map(([k, l, i]) => `<button class="row${tGroup === k ? ' on' : ''}" data-v="${k}">${ic(i)}<span>${l}</span></button>`).join(''), v => { tGroup = v; localStorage.setItem('li.tgroup', v); draw(); });
}
function sortSheet() {
  sheet('<div class="gh">Sort</div>' + SORTS.map(([k, l, i]) => `<button class="row${tSort === k ? ' on' : ''}" data-v="${k}">${ic(i)}<span>${l}</span></button>`).join(''), v => { tSort = v; localStorage.setItem('li.tsort', v); draw(); });
}
function assignSheet() {
  const base = [...M.db.tasks.values()].filter(t => !t.parent && !t.archived && t.pct < 100);
  const miss = (t, f) => f === 'project' ? !(t.places || []).length : f === 'tags' ? !(t.tags || []).length : !t[f];
  sheet('<div class="gh">Assign</div>' + ASSIGN.map(([k, l, i]) => { const n = base.filter(t => miss(t, k)).length; return `<button class="row${assignF === k ? ' on' : ''}" data-v="${k}">${ic(i)}<span>${l}</span><em>${n || ''}</em></button>`; }).join('')
    + (assignF ? `<button class="row" data-v="x">${ic('x')}<span>Close Assign</span></button>` : ''), v => { assignF = v === 'x' ? null : v; draw(); });
}

// ---------- draw ----------
// Continuous scroll: more weeks when the calendar reaches its end.
document.addEventListener('scroll', e => {
  const m = e.target;
  if (view.name === 'calendar' && m.tagName === 'MAIN') {
    calTitle();
    if (m.scrollTop + m.clientHeight > m.scrollHeight - 300 && !K.cal.loading) { calWeeks += 6; draw(); }
  }
}, true);
function calTitle() {
  const m = $('main'), t = $('#calttl'); if (!m || !t) return;
  const top = m.getBoundingClientRect().top + 90;
  const r = [...document.querySelectorAll('.board .row')].find(x => x.getBoundingClientRect().bottom > top);
  if (!r) return;
  const [y, mo] = r.dataset.m.split('-').map(Number);
  const s = `<span class="yr">${y}</span> ${MONTHS[mo]}`;
  if (t.innerHTML !== s) t.innerHTML = s;
}

function draw() {
  const app = $('#app');
  const scroll = $('main') ? $('main').scrollTop : 0;
  let body;
  if (view.name === 'page') { const n = M.db.pages.get(view.id); body = n ? pagePage(n) : homePage(); }
  else if (view.name === 'tasks') body = tasksPage();
  else if (view.name === 'today') body = todayPage();
  else if (view.name === 'notes') body = notesPage();
  else if (view.name === 'calendar') body = calendarPage();
  else if (view.name === 'journal') body = journalPage();
  else if (view.name === 'note') body = notePage(view.id);
  else if (view.name === 'settings') body = settingsPage();
  else if (view.name === 'dbs') body = dbsPage();
  else if (view.name === 'feed-news' || view.name === 'feed-today') body = feedPage(view.name.slice(5));
  else if (view.name === 'saved') body = savedPage();
  else if (view.name === 'event') body = eventPage();
  else if (view.name === 'ask') body = askPage();
  else if (view.name === 'cacu') body = cacuPage();
  else if (view.name === 'task') body = taskPage(view.id);
  else if (view.name === 'taskoptions') body = taskOptionsPage();
  else if (view.name === 'textsize') body = textSizePage();
  else if (view.name === 'search') body = searchPage();
  else if (view.name === 'newssettings') body = newsSettingsPage();
  else if (view.name === 'themes') body = themesPage();
  else if (view.name === 'icons') body = iconsPage();
  else if (view.name === 'drivedata') body = driveDataPage();
  else if (view.name === 'archive') body = archivePage();
  else body = homePage();
  const pn = paneOpen && paneHere();
  app.innerHTML = rail() + (paneHere() ? `<aside class="pane${pn ? '' : ' off'}">${pane()}</aside>` : '') + `<main class="${pn ? '' : 'wide'}"><div class="in">${body}</div></main>`;
  icons();
  const m = $('main'); if (m && !editing) m.scrollTop = scroll;
  const ed = $('#ed'); if (ed) { ed.focus(); ed.style.height = Math.max(240, ed.scrollHeight + 10) + 'px'; }
  const ned = $('#ned'); if (ned) { ned.focus(); ned.style.height = Math.max(320, ned.scrollHeight + 10) + 'px'; }
  const pq = $('#pq'); if (pq && document.activeElement !== pq && pq.dataset.focus) pq.focus();
  if (view.name === 'calendar') calTitle();
  P.fill();
  if (view.name === 'home') homeDrag();
  if (view.name === 'page') { const pn = M.db.pages.get(view.id), pt = $('#ptiles'); if (pn && pt && !pn.locked) dragList(pt, '[data-tkey]', (from, to) => { localStorage.setItem('li.projSort.' + pn.id, 'mine'); const ids = [...pt.querySelectorAll('[data-tkey]')].map(r => r.dataset.tkey); const x = ids.indexOf(from), y = ids.indexOf(to); ids.splice(x, 1); ids.splice(y, 0, from); setOrder(pn.id, ids); draw(); }, true); }
  if (view.name === 'newssettings') dragList($('#ngdl'), '[data-tkey]', (from, to) => { const l = F.news.data.groups, x = l.splice(Number(from), 1)[0]; l.splice(Number(to), 0, x); newsSave(); draw(); });
  if (view.name === 'icons') dragList($('#navdl'), '[data-tkey]', (from, to) => { const o = navOrder(); const x = o.indexOf(from), y = o.indexOf(to); o.splice(x, 1); o.splice(y, 0, from); localStorage.setItem('li.navOrder', JSON.stringify(o)); draw(); });
  if (view.name === 'cacu' && !cacu.scrolled && cacu.view) { const c = $('#cmonths'), n = $('#cacunow'); if (c && n) { c.scrollTop = n.offsetTop - c.offsetTop; cacu.scrolled = true; } }
  if (inkEd && view.name === 'note') setupInk();
}

function pickState(t) {
  sheet(`<div class="states">${M.STATE_PCT.map((p, i) => `<button data-v="${p}" title="${M.STATES[i]}" class="circ" style="width:48px;height:48px;${p >= 100 ? 'background:var(--o);border-color:var(--o)' : p ? `background:conic-gradient(var(--o) 0 ${p}%,transparent ${p}% 100%)` : ''}"></button>`).join('')}</div>`,
    v => { const was = t.pct; M.setPct(t, Number(v)); after(); toast(t.name, () => { M.setPct(t, was); after(); }); });
}

function taskMenu(t) {
  const rows = [['square-arrow-out-up-right', 'Open task', 'open'], ['state-quarter', 'State · ' + M.STATES[Math.min(4, Math.round(M.progress(t) / 25))], 'state'], ...M.WHEN.map(w => [WHEN_ICON[w], w, 'when:' + w]), ['inbox', 'Task inbox', 'when:'],
    ['calendar-clock', t.due ? 'Due · ' + Number(t.due.slice(8, 10)) + '/' + Number(t.due.slice(5, 7)) : 'Add due date', 'due'], ['repeat', repWords(t) || 'Repeat', 'repeat'], ['copy-plus', 'Duplicate', 'dup'],
    ['pin', t.pinned ? 'Unpin' : 'Pin', 'pin'], ['notebook-text', 'Note', 'note'], ['pen-line', 'Rename', 'rename'], ['plus', 'Add subtask', 'sub'], ['archive', 'Archive', 'archive'], ['trash-2', 'Delete', 'delete']];
  sheet(`<div class="gh">${esc(t.name)}</div>` + rows.map(([i, l, v]) => `<button class="row" data-v="${v}">${ic(i)}<span>${esc(l)}</span></button>`).join(''), async v => {
    const snap = JSON.stringify(t);
    const undo = () => { Object.assign(t, JSON.parse(snap)); M.db.tasks.set(t.id, t); M.touchTask(t); after(); };
    if (v === 'state') { pickState(t); return; }
    if (v === 'open') { go('task', t.id); return; }
    if (v === 'repeat') { repeatTaskSheet(t); return; }
    if (v === 'dup') { const c = M.duplicateTask(t); toast(c.name, () => { M.deleteTask(c); after(); }); after(); return; }
    if (v === 'due') { popup('Due', { top: `<div class="pad"><input type="date" id="tdue2" value="${esc(t.due || '')}"></div>`, onOk: a => { t.due = a.root.querySelector('#tdue2').value || null; M.touchTask(t); after(); toast(t.name, undo); } }); return; }
    if (v.startsWith('when:')) { t.when = v.slice(5) || null; M.touchTask(t); toast(t.name + ': ' + (t.when || 'Task inbox'), undo); }
    else if (v === 'pin') { t.pinned = !t.pinned; M.touchTask(t); toast(t.name, undo); }
    else if (v === 'note') { const s = prompt('Note', t.notes || ''); if (s != null) { t.notes = s.trim() || null; M.touchTask(t); toast('Note saved', undo); } }
    else if (v === 'rename') { const s = prompt('Rename', t.name); if (s && s.trim()) { t.name = s.trim(); M.touchTask(t); toast(t.name, undo); } }
    else if (v === 'sub') { const s = prompt('New subtask', ''); if (s && s.trim()) { const k = M.addTask(s, t.id, null); delete collapsed[t.id]; toast(k.name, () => { M.deleteTask(k); after(); }); } }
    else if (v === 'archive') { t.archived = true; M.touchTask(t); toast('Archived', undo); }
    else if (v === 'delete') {
      if (!await ask('Delete ' + t.name + '?', 'Its subtasks go too.', 'Delete')) return;
      const all = [t, ...[...M.db.tasks.values()].filter(x => isUnder(x, t.id))].map(x => JSON.stringify(x));
      M.deleteTask(t);
      toast('Deleted', () => { for (const s of all) { const x = JSON.parse(s); M.db.tasks.set(x.id, x); M.touchTask(x); } after(); });
    }
    after();
  });
}
function isUnder(x, id) { const seen = new Set(); let p = x.parent; while (p && !seen.has(p)) { if (p === id) return true; seen.add(p); p = M.db.tasks.get(p) && M.db.tasks.get(p).parent; } return false; }

// A place's menu, in the phone's order (PageMenu.java, 3.4).
const PHASES = [['Hot', 'flame'], ['Warm', 'sun'], ['Cold', 'snowflake'], ['Done', 'circle-check-big']];
const deletable = n => { const nm = (n.name || '').trim(); if (!(n.parents || []).length && nm === 'Home') return false; return !['Brain dump', 'Inbox', 'Task inbox', 'Journal'].includes(nm); };
const projSort = n => localStorage.getItem('li.projSort.' + n.id) || 'mine';
function sortProjects(n, l) {
  const by = projSort(n); if (by === 'mine') return l;
  const rank = p => p === 'Hot' ? 0 : !p || p === 'Warm' ? 1 : p === 'Cold' ? 2 : 3;
  return l.sort((x, y) => by === 'name' ? x.name.localeCompare(y.name, undefined, { sensitivity: 'base' }) : by === 'progress' ? (M.progressOf(M.tasksIn(y)) - M.progressOf(M.tasksIn(x))) : rank(x.phase) - rank(y.phase));
}
function pageMenu(n) {
  const rows = [];
  const add = (i, l, v) => rows.push([i, l, v]);
  add(n.star ? 'star-off' : 'star', n.star ? 'Unstar' : 'Star', 'star');
  add('sparkle', 'Summary', 'summary');
  if (M.isDatabase(n)) add('clipboard-paste', 'Paste rows', 'paste');
  add(iconOf(n), 'Icon', 'icon');
  add('pen-line', 'Rename', 'rename');
  if (M.isProject(n)) { add('align-left', (n.desc || '').trim() ? 'Description · ' + (n.desc.trim().length > 40 ? n.desc.trim().slice(0, 39) + '…' : n.desc.trim()) : 'Description', 'desc'); add('tag', (n.tags || []).length ? 'Tags · ' + n.tags.join(', ') : 'Tags', 'tags'); }
  add('pin', n.pinnedNote ? 'Edit pinned note' : 'Pin a note', 'pinned');
  add('plus', 'Add', 'add');
  if (deletable(n) && M.db.me.owner) add('share-2', 'Share' + ((M.db.shares[n.id] || []).length ? ' · ' + M.db.shares[n.id].length + ((M.db.shares[n.id] || []).length === 1 ? ' person' : ' people') : ''), 'share');
  add('folder-input', 'Move to', 'move');
  if ((n.parents || []).length) add('arrow-up-to-line', 'Move to top level', 'top');
  add('link', 'Link to', 'link');
  if ((n.parents || []).length > 1) for (const p of n.parents) { const pn = M.db.pages.get(p); if (pn) add('unlink', 'Unlink from ' + pn.name, 'unlink:' + p); }
  if (HL.allowed(n)) add('layout-dashboard', 'Highlights', 'hl');
  const tiles = M.children(n.id).some(M.isProject);
  if (tiles) { const names = { mine: 'My order', name: 'Name', progress: 'Progress', phase: 'Hot, warm or cold' }; add('arrow-up-down', 'Sort projects · ' + names[projSort(n)], 'sort'); add(rings ? 'minus' : 'circle-dashed', rings ? 'Project tiles: bars' : 'Project tiles: rings', 'rings'); }
  if (HL.allowed(n)) add('circle-gauge', 'Progress · ' + M.progressLabel(n), 'progress');
  if (M.isProject(n)) { add((PHASES.find(p => p[0] === n.phase) || PHASES[1])[1], 'Hot, warm or cold', 'phase'); add(n.where ? (WHERE_ICON[n.where] || 'map-pin') : 'map-pin', n.where || 'Where', 'where'); }
  const frozen = M.children(n.id).filter(c => M.isProject(c) && (c.phase === 'Cold' || c.phase === 'Done'));
  if (frozen.length) add('snowflake', 'Frozen (' + frozen.length + ')', 'frozen');
  const dbs = [...M.db.pages.values()].filter(x => M.isDatabase(x) && (x.parents || []).includes(n.id));
  if (dbs.length) add('database', 'Databases (' + dbs.length + ')', 'dbs');
  if (!M.isDatabase(n) && (n.parents || []).length && (n.is === 'page' || n.is === 'project')) add(n.is === 'page' ? 'folder' : 'file-text', n.is === 'page' ? 'Make it a project' : 'Make it a page', 'kind');
  if (M.isProject(n)) add('scaling', n.small ? 'Make it a big project' : 'Make it a small project', 'size');
  add(n.locked ? 'lock-open' : 'lock', n.locked ? 'Unlock layout' : 'Lock layout', 'lock');
  if (!M.plain(n) && !(!(n.parents || []).length && n.name === 'Home')) { const from = (n.parents || []).length ? M.category(M.db.pages.get(n.parents[0]) || {}) : null, shown = n.cat || from; add(shown ? M.CAT_ICON[shown] || 'shapes' : 'shapes', shown ? 'Category · ' + shown : 'Category', 'cat'); }
  if (deletable(n)) { add('copy', 'Duplicate', 'dup'); add('archive', 'Archive', 'archive'); if (M.db.me.owner || !M.sharedRoots().includes(n)) add('trash-2', 'Delete', 'delete'); }
  sheet(`<div class="gh">${esc(n.name)}</div>` + rows.map(([i, l, v]) => `<button class="row" data-v="${v}">${ic(i)}<span>${esc(l)}</span></button>`).join(''), async v => {
    const snap = JSON.stringify(n);
    const undo = () => { const x = JSON.parse(snap); M.db.pages.set(x.id, x); M.touchPage(x); M.reindex(); after(); };
    const was = [...(n.parents || [])];
    if (v === 'star') { n.star = !n.star; M.touchPage(n); }
    else if (v === 'summary') { summarySettings(n); return; }
    else if (v === 'paste') { pasteRows(n); return; }
    else if (v === 'icon') { iconSheet(iconOf(n), (c, or) => { n.icon = c; n.iconOrange = !!or; M.touchPage(n); after(); }); return; }
    else if (v === 'rename') { const s = prompt('Rename', n.name); if (s && s.trim()) { n.name = s.trim(); M.touchPage(n); } }
    else if (v === 'desc') { popup('Description', { top: `<textarea class="hin" id="pdesc" rows="4">${esc(n.desc || '')}</textarea>`, onOk: a => { const t = a.root.querySelector('#pdesc').value.trim(); n.desc = t || null; M.touchPage(n); after(); } }); return; }
    else if (v === 'tags') { pageTags(n); return; }
    else if (v === 'pinned') { const s = prompt('Pinned note', n.pinnedNote || ''); if (s != null) { n.pinnedNote = s.trim() || null; M.touchPage(n); } }
    else if (v === 'add') { sheet(`<div class="gh">Add</div><button class="row" data-v="project">${ic('folder-plus')}<span>Project</span></button><button class="row" data-v="page">${ic('file-plus')}<span>Page</span></button><button class="row" data-v="task">${ic('square-check')}<span>Task</span></button>`, w => { if (w === 'task') { newTaskSheet({ place: n.id }); return; } const s = prompt(w === 'project' ? 'New project' : 'New page', ''); if (s && s.trim()) { const k = M.addPage(s, w, n.id); go('page', k.id); } }); return; }
    else if (v === 'share') { shareSheet(n); return; }
    else if (v === 'move') { const no = new Set([n.id, ...M.below(n.id).map(b => b.id)]); pickPlace('Move to', pid => { n.parents = pid ? [pid] : []; M.touchPage(n); M.reindex(); after(); toast(pid ? n.name + ' moved' : n.name + ' is now a top card', undo); }, p => !no.has(p.id)); return; }
    else if (v === 'top') { n.parents = []; M.touchPage(n); M.reindex(); toast(n.name + ' is now at the top level', () => { n.parents = was; M.touchPage(n); M.reindex(); after(); }); }
    else if (v === 'link') { linkTo(n); return; }
    else if (v.startsWith('unlink:')) { const p = v.slice(7); if (!await ask('Unlink ' + n.name + ' from ' + (M.db.pages.get(p) || {}).name + '?', '', 'Unlink')) return; n.parents = n.parents.filter(x => x !== p); M.touchPage(n); M.reindex(); toast(n.name + ' unlinked', undo); }
    else if (v === 'hl') { highlightsSheet(n); return; }
    else if (v === 'sort') { const ks = [['mine', 'My order'], ['name', 'Name'], ['progress', 'Progress'], ['phase', 'Hot, warm or cold']]; sheet(`<div class="gh">Sort projects</div>` + ks.map(([k, l]) => `<button class="row" data-v="${k}"><span class="rad${projSort(n) === k ? ' on' : ''}"><i></i></span><span>${l}</span></button>`).join(''), w => { localStorage.setItem('li.projSort.' + n.id, w); draw(); }); return; }
    else if (v === 'rings') { rings = !rings; localStorage.setItem('li.rings', rings ? '1' : '0'); }
    else if (v === 'progress') { progressSheet(n); return; }
    else if (v === 'phase') { sheet(`<div class="gh">Hot, warm or cold</div>` + PHASES.map(([p, i]) => `<button class="row" data-v="${p}">${ic(i, n.phase === p ? 'or' : '')}<span>${p}</span></button>`).join(''), w => { n.phase = w; M.touchPage(n); after(); }); return; }
    else if (v === 'where') { sheet(`<div class="gh">Where</div>` + M.WHERE.map(w => `<button class="row" data-v="${w}">${ic(WHERE_ICON[w] || 'map-pin', n.where === w ? 'or' : '')}<span>${w}</span></button>`).join(''), w => { n.where = n.where === w ? null : w; M.touchPage(n); after(); }); return; }
    else if (v === 'frozen') { sheet(`<div class="gh">Frozen</div>` + frozen.map(p => `<button class="row" data-v="${esc(p.id)}">${ic(iconOf(p))}<span>${esc(p.name)}</span><em>${esc(p.phase)}</em></button>`).join(''), id => go('page', id)); return; }
    else if (v === 'dbs') { sheet(`<div class="gh">Databases</div>` + dbs.map(p => `<button class="row" data-v="${esc(p.id)}">${ic('database')}<span>${esc(p.name)}</span></button>`).join(''), id => go('page', id)); return; }
    else if (v === 'kind') { const k0 = n.is; n.is = k0 === 'page' ? 'project' : 'page'; if (n.is === 'project') n.small = true; M.touchPage(n); toast(n.name + (n.is === 'project' ? ' is a project' : ' is a page'), () => { n.is = k0; M.touchPage(n); after(); }); }
    else if (v === 'size') { n.small = !n.small; M.touchPage(n); }
    else if (v === 'lock') { n.locked = !n.locked; M.touchPage(n); }
    else if (v === 'cat') { const c0 = n.cat; sheet(`<div class="gh">Category</div><button class="row" data-v="">${ic('shapes')}<span>Same as the place it's in</span></button>` + M.CATS.map(c => `<button class="row" data-v="${esc(c)}">${ic(M.CAT_ICON[c] || 'shapes', n.cat === c ? 'or' : '')}<span>${esc(c)}</span></button>`).join(''), w => { n.cat = w || null; M.touchPage(n); after(); toast(n.name, () => { n.cat = c0; M.touchPage(n); after(); }); }); return; }
    else if (v === 'dup') { const c = M.duplicatePage(n); after(); toast(c.name, () => { deletePage(c, true); }); return; }
    else if (v === 'archive') { n.archived = true; M.touchPage(n); if (view.name === 'page' && view.id === n.id) history.back(); toast(n.name + ' archived', () => { n.archived = false; M.touchPage(n); after(); }); }
    else if (v === 'delete') { if (!await ask('Delete ' + n.name + '?', '', 'Delete')) return; deletePage(n); return; }
    after();
  });
}
function deletePage(n, quiet) {
  const snap = JSON.stringify(n), up = n.parents || [], moved = [], lost = [];
  for (const k of M.db.pages.values()) if ((k.parents || []).includes(n.id)) { moved.push([k, [...k.parents]]); k.parents = [...k.parents.filter(p => p !== n.id), ...up.filter(p => !k.parents.includes(p))]; M.touchPage(k); }
  for (const t of M.db.tasks.values()) if ((t.places || []).includes(n.id)) { lost.push(t); t.places = t.places.filter(p => p !== n.id); M.touchTask(t); }
  M.db.pages.delete(n.id); M.changed('p', n.id); M.reindex();
  if (view.name === 'page' && view.id === n.id) history.back();
  after();
  if (!quiet) toast(n.name + ' deleted', () => { M.db.pages.set(n.id, JSON.parse(snap)); M.touchPage(M.db.pages.get(n.id)); for (const [k, p] of moved) { k.parents = p; M.touchPage(k); } for (const t of lost) { t.places.push(n.id); M.touchTask(t); } M.reindex(); after(); });
}
// R141: a project's tags, as chips of her tags and a new one typed.
function pageTags(n) {
  const picked = [...new Set((n.tags || []).map(cleanWord))];
  const pool = () => [...new Set([...allTags(), ...[...M.db.pages.values()].flatMap(p => p.tags || [])].map(cleanWord))].filter(g => g && !picked.includes(g)).sort();
  popup('Tags', {
    render: () => `<div class="wchips">${picked.map((g, i) => `<button class="chip on" data-v="x:${i}">${esc(g)}${ic('x')}</button>`).join('')}</div><div class="wchips">${pool().map(g => `<button class="chip" data-v="a:${esc(g)}">${esc(g)}</button>`).join('')}</div><div class="addr"><input class="hin" id="ptag" placeholder="new tag"><button class="pb" data-v="new">${ic('plus', 'or')}</button></div>`,
    onClick: (v, el, a) => { if (v.startsWith('x:')) picked.splice(Number(v.slice(2)), 1); else if (v.startsWith('a:')) picked.push(v.slice(2)); else if (v === 'new') { const g = cleanWord(a.root.querySelector('#ptag').value); if (g && !picked.includes(g)) picked.push(g); } a.paint(); },
    onOk: a => { const g = cleanWord(a.root.querySelector('#ptag').value); if (g && !picked.includes(g)) picked.push(g); n.tags = picked; M.touchPage(n); after(); },
  });
}
// R48: rows pasted as comma separated lines.
function pasteRows(n) {
  popup('Paste rows', { top: `<textarea class="hin" id="prow" rows="6" placeholder="${esc((n.cols || []).join(', '))}"></textarea>`, onOk: a => {
    const lines = a.root.querySelector('#prow').value.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (!lines.length) return;
    n.rows = [...(n.rows || []), ...lines.map(l => { const c = l.split(',').map(x => x.trim()); while (c.length < (n.cols || []).length) c.push(''); return c.slice(0, Math.max((n.cols || []).length, c.length)); })];
    M.touchPage(n); after(); toast(lines.length + ' rows added');
  } });
}

// ---------- 2.6: share and progress ----------
function shareSheet(n) {
  const ps = M.db.shares[n.id] || [];
  const link = location.origin + location.pathname + '#p=' + n.id;
  sheet(`<div class="gh">Share ${esc(n.name)}</div>` + ps.map((p, i) => `<button class="row" data-v="p:${i}">${ic(p.m === 'w' ? 'pencil' : 'eye')}<span>${esc(p.e)}</span><em>${p.m === 'w' ? 'Read and interact' : 'Read only'}</em></button>`).join('')
    + `<button class="row" data-v="add">${ic('user-plus')}<span>Add a person</span></button>` + (ps.length ? `<button class="row" data-v="link">${ic('link')}<span>Copy the link</span></button>` : ''), v => {
    if (v === 'link') { navigator.clipboard && navigator.clipboard.writeText(link); toast('Link copied'); return; }
    if (v === 'add') { const e = (prompt('Their Google email', '') || '').trim().toLowerCase(); if (e.includes('@')) personSheet(n, e); return; }
    personSheet(n, ps[Number(v.slice(2))].e);
  });
}
function personSheet(n, email) {
  const ps = (M.db.shares[n.id] || []).map(p => ({ ...p }));
  const cur = ps.find(p => p.e === email);
  sheet(`<div class="gh">${esc(email)}</div>` + [['r', 'eye', 'Read only'], ['w', 'pencil', 'Read and interact']].map(([m, i, l]) => `<button class="row${cur && cur.m === m ? ' on' : ''}" data-v="${m}">${ic(i)}<span>${l}</span></button>`).join('')
    + (cur ? `<button class="row" data-v="stop">${ic('user-x')}<span>Stop sharing</span></button>` : ''), v => {
    const was = (M.db.shares[n.id] || []).map(p => ({ ...p }));
    if (v === 'stop') {
      if (!confirm('Stop sharing ' + n.name + ' with ' + email + '?')) return;
      M.setShares(n.id, ps.filter(p => p.e !== email));
      after(); toast(email + ' removed', () => { M.setShares(n.id, was); after(); });
      return;
    }
    if (cur) cur.m = v; else ps.push({ e: email, m: v });
    M.setShares(n.id, ps); after(); shareSheet(n);
  });
}
function progressSheet(n) {
  const modes = [['tasks', 'square-check', 'Its tasks'], ['projects', 'folder', 'The projects inside it'], ['project', 'folder-kanban', 'One project inside it'], ['date', 'hourglass', 'Countdown to a date'], ['manual', 'sliders-horizontal', 'By hand']];
  const cur = n.progMode || 'tasks';
  sheet(`<div class="gh">Progress of ${esc(n.name)}</div>` + modes.map(([m, i, l]) => `<button class="row${m === cur ? ' on' : ''}" data-v="${m}">${ic(i)}<span>${l}</span></button>`).join(''), v => {
    const snap = { m: n.progMode, a: n.progArg, p: n.progPct };
    const set = (m, a, p) => { n.progMode = m === 'tasks' ? null : m; n.progArg = a; n.progPct = p; M.touchPage(n); after(); toast(n.name + ': ' + M.progressLabel(n), () => { n.progMode = snap.m; n.progArg = snap.a; n.progPct = snap.p; M.touchPage(n); after(); }); };
    if (v === 'tasks' || v === 'projects') set(v, null, n.progPct || 0);
    else if (v === 'project') {
      const ps = M.children(n.id).filter(M.isProject);
      sheet(ps.map(p => `<button class="row" data-v="${esc(p.id)}">${ic(iconOf(p))}<span>${esc(p.name)}</span></button>`).join(''), id => set('project', id, n.progPct || 0));
    } else if (v === 'date') {
      const d = prompt('Countdown to (YYYY-MM-DD)', '');
      if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) set('date', Date.now() + '|' + new Date(d + 'T23:59').getTime(), n.progPct || 0);
    } else {
      const p = prompt('Progress (0-100)', String(n.progPct || 0));
      if (p != null && !isNaN(Number(p))) set('manual', null, Math.max(0, Math.min(100, Math.round(Number(p)))));
    }
  });
}

// ---------- events ----------
let saveT = null, syncT = null;
function after() {
  draw();
  clearTimeout(saveT); saveT = setTimeout(() => C.saveLocal(), 400);
  clearTimeout(syncT); syncT = setTimeout(doSync, 2500);
}
async function doSync() {
  try { const any = await C.sync(); if (any && !editing) draw(); else $('.rail') && ($('.rail').outerHTML = rail(), icons()); }
  catch (e) { if (e.message === 'setup') return; draw(); }
}

let pressT = null, pressed = false, pressAt = null;
const LONG = 500;
document.addEventListener('pointerdown', e => {
  pressed = false; pressAt = [e.clientX, e.clientY];
  const c = e.target.closest('[data-tick]');
  if (c) { pressT = setTimeout(() => { pressed = true; const t = M.db.tasks.get(c.dataset.tick); if (t && taskWritable(t)) pickState(t); }, LONG); return; }
  // Hold a task: it lifts; move it onto a group, a chip, a task (subtask) or a place. Let go without moving = its menu.
  const nm = e.target.closest('[data-task]');
  swipeAt = nm ? { x: e.clientX, y: e.clientY, id: nm.dataset.task, el: nm.closest('.task') } : null;
  if (nm) { pressT = setTimeout(() => { pressed = true; const t = M.db.tasks.get(nm.dataset.task); if (t && taskWritable(t)) startDrag(e, nm.closest('.task'), { task: t.id }); }, 380); return; }
  const hc = e.target.closest('[data-hl]');
  if (hc) { pressT = setTimeout(() => { pressed = true; const n = hc.dataset.hlpage ? M.db.pages.get(hc.dataset.hlpage) : null; if (!n || M.canWrite(n)) highlightsSheet(n); }, LONG); return; }
  const ar = e.target.closest('[data-askrow]');
  if (ar && !e.target.closest('textarea')) { pressT = setTimeout(() => { pressed = true; const id = ar.dataset.askrow, arch = askArchive; sheet(`<button class="row" data-v="del">${ic('trash-2')}<span>Delete</span></button>`, () => { if (confirm('Delete this ask? Its answer goes too.')) askDo(() => A.remove([id], arch)); }); }, LONG); return; }
  const band = e.target.closest('[data-band]');
  if (band) { pressT = setTimeout(() => { pressed = true; const n = M.db.pages.get(band.dataset.band); if (n && M.canWrite(n)) highlightsSheet(n); }, LONG); return; }
  const fp = e.target.closest('[data-feedpage]');
  if (fp && e.target.closest('.sh')) { pressT = setTimeout(() => { pressed = true; go('feed-' + fp.dataset.feedpage); }, LONG); return; }
});
document.addEventListener('pointerup', e => {
  clearTimeout(pressT); pressT = null; swipeAt = null;
  const d = endDrag();
  if (!d) return;
  const t = M.db.tasks.get(d.data.task);
  if (!t) return;
  if (!d.moved) { taskMenu(t); return; }
  if (d.over) dropTask(t, d.over);
});
document.addEventListener('pointercancel', () => { clearTimeout(pressT); pressT = null; endDrag(); });

document.addEventListener('change', e => {
  const el = e.target;
  if (el.id === 'ttitle' || el.id === 'tnotes') { const t = M.db.tasks.get(el.dataset.tid); if (t) { if (el.id === 'ttitle') { if (el.value.trim()) t.name = el.value.trim(); } else t.notes = el.value.trim() || null; M.touchTask(t); after(); } return; }
  if (el.dataset && el.dataset.tdue) { const t = M.db.tasks.get(el.dataset.tdue); if (t) { t.due = el.value || null; M.touchTask(t); after(); } return; }
});
document.addEventListener('change', e => { if (e.target.matches && e.target.matches('[data-inkpick]') && inkEd) { inkEd.col = penInt(e.target.value); inkEd.erase = false; draw(); } });
document.addEventListener('click', e => {
  if (pressed) { pressed = false; return; }
  const t = e.target;
  const xa = t.closest('[data-x]');
  if (xa) { const v = xa.dataset.x, i = v.indexOf(':'), k = i < 0 ? v : v.slice(0, i); if (X[k]) { e.preventDefault(); X[k](i < 0 ? '' : v.slice(i + 1), xa, e); return; } }
  const hlc = t.closest('[data-hl]');
  if (hlc) { const n = hlc.dataset.hlpage ? M.db.pages.get(hlc.dataset.hlpage) : null; const hs = n ? HL.forNode(n) : HL.todayCards(); const x = hs[Number(hlc.dataset.hl)]; if (x) { hlOpen(n, x); draw(); } return; }
  const g = t.closest('[data-go]');
  if (g) {
    // R183: Home from another tab goes back to the page she was on inside Home; Home while in Home = the Home page.
    if (g.dataset.go === 'home' && g.closest('.rail') && curTab() !== 'home') { const hp = localStorage.getItem('li.homePage'); if (hp && M.db.pages.get(hp)) { go('page', hp); return; } }
    go(g.dataset.go); return;
  }
  const p = t.closest('[data-page]'); if (p) { go('page', p.dataset.page); return; }
  const a = t.closest('[data-act]');
  if (a) {
    const k = a.dataset.act;
    if (k === 'pane') { paneOpen = !paneOpen; localStorage.setItem('li.pane', paneOpen ? '1' : '0'); draw(); }
    else if (k === 'back') history.back();
    else if (k === 'sync') doSync();
    else if (k === 'reconnect') reconnectNow();
    else if (k === 'more') moreSheet();
    else if (k === 'copylink') { navigator.clipboard && navigator.clipboard.writeText(siteLink()); toast('Link copied'); }
    else if (k === 'sharelink') { if (navigator.share) navigator.share({ title: 'Life-Inator', url: siteLink() }).catch(() => {}); else { navigator.clipboard && navigator.clipboard.writeText(siteLink()); toast('Link copied'); } }
    else if (k === 'signout') { if (confirm('Sign out of this website?')) { C.signOut(); location.hash = ''; location.reload(); } }
    else if (k === 'todaylayout') todayLayoutSheet();
    else if (k === 'aa') { const x = LK.get(); LK.set({ isBig: !x.isBig }); draw(); }
    else if (k === 'saved') go('saved');
    else if (k === 'tview') { tasksKanban = !tasksKanban; localStorage.setItem('li.tkanban', tasksKanban ? '1' : '0'); assignF = null; draw(); }
    else if (k === 'tassign') assignSheet();
    else if (k === 'tgroup') groupSheet();
    else if (k === 'tsort') sortSheet();
    else if (k === 'tnew') newTaskSheet({ when: M.WHEN.includes(quick) ? quick : null });
    else if (k === 'tclear') { const was = [...kept]; kept.clear(); localStorage.setItem('li.kept', '[]'); localStorage.removeItem('li.inboxKept'); fadeSet.clear(); draw(); toast('Done tasks cleared', () => { was.forEach(id => kept.add(id)); localStorage.setItem('li.kept', JSON.stringify([...kept])); draw(); }); }
    else if (k === 'tundo') { if (lastUndoRef.v) { const u = lastUndoRef.v; lastUndoRef.v = null; u(); after(); } }
    else if (k === 'pqx') { paneQ = ''; draw(); }
    else if (k === 'tqx') { taskQ = ''; draw(); }
    else if (k === 'nqx') { noteQ = ''; draw(); }
    else if (k === 'caltoday') { const t = $('#caltoday'); if (t) t.scrollIntoView({ block: 'start' }); }
    else if (k === 'calpick') calendarsSheet();
    else if (k === 'inkstart') { const n = N.notes.list.find(x => x.id === view.id); if (n) startInk(n); }
    else if (k === 'askarch') { askArchive = !askArchive; askEdit = null; draw(); }
    else if (k === 'asksend') { const q = $('#askq'); const v = q && q.value.trim(); if (v) askDo(() => A.add(v)); }
    else if (k === 'calview') { calView = calView === 'list' ? 'board' : 'list'; localStorage.setItem('li.calview', calView); draw(); }
    else if (k === 'calsearch') calSearch();
    else if (k === 'calnew') newEvent();
    else if (k === 'evclose') { evForm = null; go('calendar'); }
    else if (k === 'evallday') { readForm(); evForm.allDay = !evForm.allDay; draw(); }
    else if (k === 'evrepeat') repeatSheet();
    else if (k === 'evcal') { readForm(); sheet(`<div class="gh">Calendar</div>` + K.writable().map(c => `<button class="row" data-v="${esc(c.id)}"><span class="rad${evForm.cal === c.id ? ' on' : ''}"><i></i></span><span>${esc(c.summaryOverride || c.summary)}</span></button>`).join(''), id => { evForm.cal = id; draw(); }); }
    else if (k === 'evdel') { const f = evForm; delEvent({ cal: f.cal, id: f.id, rec: f.rec, title: f.title }); }
    else if (k === 'evsave') saveEventForm();
    else if (k === 'taskinbox') { quick = 'Task inbox'; go('tasks'); }
    else if (k === 'jqx') { jQ = ''; draw(); }
    else if (k === 'jtoday') { const j = jFilter ? M.db.pages.get(jFilter) : generalJournal(); if (j) { const iso = isoDay(); const d = dayEntry(j, iso) || newDay(j, iso); editing = { id: d.id, part: 'blocks' }; jQ = ''; after(); const el = document.getElementById('jd-' + iso); if (el) el.scrollIntoView({ block: 'start' }); } }
    else if (k === 'newnote') { const n = N.newNote(); noteEdit = true; go('note', n.id); }
    return;
  }
  const no = t.closest('[data-nopen]'); if (no) { const k = no.dataset.nopen; if (!newsOpen.delete(k)) newsOpen.add(k); if (!F.saved.loaded) F.loadSaved().then(draw); draw(); return; }
  const ns = t.closest('[data-nsave]'); if (ns) { toggleSave(ns.dataset.nsave); return; }
  const dt = t.closest('[data-dtoggle]'); if (dt) { const k = dt.dataset.dtoggle; openToggles[k] = openToggles[k] !== true; draw(); return; }
  const lb = t.closest('[data-look]'); if (lb) { const [k, v] = lb.dataset.look.split(':'); LK.set({ [k]: v }); draw(); return; }
  const fl = t.closest('[data-field]'); if (fl) { const k = 'li.fields.' + (tasksKanban ? 'kanban' : 'list'); const on = viewFields(); const f = fl.dataset.field; const nx = on.includes(f) ? on.filter(x => x !== f) : [...on, f]; localStorage.setItem(k, JSON.stringify(nx)); draw(); return; }
  const tr = t.closest('[data-tree]'); if (tr) { const id = tr.dataset.tree; const up = view.name === 'page' ? ancestors(view.id) : new Set(); treeOpen[id] = !(treeOpen[id] || up.has(id)); if (!treeOpen[id]) delete treeOpen[id]; localStorage.setItem('li.tree', JSON.stringify(treeOpen)); $('.pane').innerHTML = pane(); icons(); return; }
  const hv = t.closest('[data-hview]'); if (hv) { homeView = Number(hv.dataset.hview); localStorage.setItem('li.homeView', String(homeView)); draw(); return; }
  const jf = t.closest('[data-jf]'); if (jf) { jFilter = jf.dataset.jf || null; draw(); return; }
  const nd = t.closest('[data-newday]'); if (nd) { const j = M.db.pages.get(nd.dataset.newday); if (j) { const d = newDay(j, nd.dataset.iso || isoDay()); editing = { id: d.id, part: 'blocks' }; draw(); } return; }
  const tick = t.closest('[data-tick]');
  if (tick) { const x = M.db.tasks.get(tick.dataset.tick); if (x && taskWritable(x)) { const was = x.pct; M.setPct(x, M.progress(x) >= 100 ? 0 : 100); keepDone(x); after(); toast(x.name, () => { M.setPct(x, was); after(); }); } return; }
  const f = t.closest('[data-fold]'); if (f) { const id = f.dataset.fold; collapsed[id] = !collapsed[id]; localStorage.setItem('li.collapsed', JSON.stringify(collapsed)); draw(); return; }
  const tg = t.closest('[data-toggle]'); if (tg) { const k = tg.dataset.toggle; openToggles[k] = openToggles[k] === false; localStorage.setItem('li.toggles', JSON.stringify(openToggles)); draw(); return; }
  const q = t.closest('[data-quick]'); if (q) { quick = q.dataset.quick; draw(); return; }
  const m = t.closest('[data-menu]'); if (m) { const n = M.db.pages.get(m.dataset.menu); if (n) pageMenu(n); return; }
  const mt = t.closest('[data-mdtog]'); if (mt) { MD.toggleOpen(mt.dataset.mdtog); draw(); return; }
  const wt = t.closest('[data-wt]'); if (wt) { writeTool(wt.dataset.wt); return; }
  const ck = t.closest('.ck');
  if (ck && !t.closest('a')) {
    const box = ck.closest('[data-edit]');
    const n = box && M.db.pages.get(box.dataset.edit);
    if (n && t.closest('.bx')) { const part = box.dataset.part; const was = M.textOf(n[part]); M.setText(n, part, toggleLine(was, Number(ck.dataset.line))); after(); return; }
  }
  const ev = t.closest('[data-ev]'); if (ev) { eventSheet(ev.dataset.ev); return; }
  const at = t.closest('[data-atick]'); if (at) { const id = at.dataset.atick; askDo(() => askArchive ? A.restore([id]) : A.tick([id])); return; }
  const ik = t.closest('[data-ink]'); if (ik && inkEd) { inkAct(ik.dataset.ink); return; }
  const an = t.closest('[data-ans]'); if (an) { openAnswer(an.dataset.ans); return; }
  const aq = t.closest('[data-aq]'); if (aq) { askEdit = aq.dataset.aq; draw(); const e = $('.aed'); if (e) { e.focus(); e.addEventListener('blur', () => { const v = e.value.trim(), id = askEdit; askEdit = null; const it = A.items().find(x => x.id === id); if (v && it && v !== it.text) askDo(() => A.edit(id, v)); else draw(); }); } return; }
  const pk = t.closest("[data-evwhen]"); if (pk) { pickWhen(pk.dataset.evwhen); return; }
  const ne2 = t.closest("[data-newev]"); if (ne2) { newEvent(ne2.dataset.newev); return; }
  const fa = t.closest('[data-fadd]'); if (fa) { addForum(JSON.parse(fa.dataset.fadd)); return; }
  const nt = t.closest('[data-note]'); if (nt) { if (noteHeld) { noteHeld = false; return; } if (noteSel.size && view.name === 'notes') { const id = nt.dataset.note; if (!noteSel.delete(id)) noteSel.add(id); draw(); return; } noteEdit = false; go('note', nt.dataset.note); return; }
  const ne = t.closest('[data-nedit]');
  if (ne && !t.closest('a')) {
    const n = N.notes.list.find(x => x.id === ne.dataset.nedit);
    const ck2 = t.closest('.ck');
    if (n && ck2 && t.closest('.bx')) { n.body = toggleLine(n.body, Number(ck2.dataset.line)); draw(); saveNote(n); return; }
    noteEdit = true; draw(); return;
  }
  const ed = t.closest('[data-edit]');
  if (ed && !t.closest('a')) { editing = { id: ed.dataset.edit, part: ed.dataset.part }; draw(); return; }
  const nm = t.closest('[data-task]'); if (nm) { const x = M.db.tasks.get(nm.dataset.task); if (x && taskWritable(x)) taskMenu(x); }
});
document.addEventListener('contextmenu', e => { if (e.target.closest('[data-task],[data-card],[data-band],[data-feedpage],[data-tick]')) e.preventDefault(); });

document.addEventListener('mousedown', e => { if (e.target.closest && e.target.closest('.wbar')) e.preventDefault(); });
// R143: hold a note in the list to start picking several.
let noteHeld = false;
document.addEventListener('pointerdown', e => {
  const r = e.target.closest && e.target.closest('[data-nhold]'); if (!r) return;
  const x0 = e.clientX, y0 = e.clientY;
  const tm = setTimeout(() => { noteHeld = true; noteSel.add(r.dataset.nhold); draw(); }, 550);
  const stop = ev => { if (ev.type === 'pointermove' && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 8) return; clearTimeout(tm); document.removeEventListener('pointermove', stop); document.removeEventListener('pointerup', stop); };
  document.addEventListener('pointermove', stop); document.addEventListener('pointerup', stop);
});
document.addEventListener('input', e => { if (e.target.id === 'sq') { searchQ = e.target.value; const pos = e.target.selectionStart; draw(); const n = $('#sq'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } } });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset && e.target.dataset.add === 'nmw') { e.preventDefault(); X.nmw('add'); } });
document.addEventListener('change', e => {
  if (e.target.id === 'mwords') { const w = e.target.value.trim(); if (w !== mailR.words) { mailR.words = w; saveMailRules(); } }
  if (e.target.dataset && e.target.dataset.tsat) LK.set({ backAt: e.target.value, backAfter: 0 });
});
document.addEventListener('focusout', e => {
  if (e.target.id === 'ned' && ((e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('.wbar')) || holdEd)) return;
  if (e.target.id === 'ned' || e.target.id === 'ntitle') {
    const n = N.notes.list.find(x => x.id === view.id);
    if (!n) return;
    const val = e.target.value;
    if (e.target.id === 'ned') { noteEdit = false; if (val === n.body && n.fileId) { draw(); return; } n.body = val; }
    else { if (val.trim() === n.title) return; n.title = val.trim(); }
    if (!n.fileId && !n.body.trim() && !n.title) { draw(); return; }
    saveNote(n);
    return;
  }
  if (e.target.id === 'ed' && ((e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('.wbar')) || holdEd)) {
    const n = M.db.pages.get(e.target.dataset.id); if (n && e.target.value !== M.textOf(n[e.target.dataset.part])) { M.setText(n, e.target.dataset.part, e.target.value); }
    return;
  }
  if (e.target.id === 'ed') {
    const n = M.db.pages.get(e.target.dataset.id);
    const part = e.target.dataset.part;
    const val = e.target.value;
    editing = null;
    if (n && n.is === 'day' && !val.trim() && !M.textOf(n[part]).trim()) { M.db.pages.delete(n.id); M.changed('p', n.id); M.reindex(); after(); return; }
    if (n && val !== M.textOf(n[part])) { const was = M.textOf(n[part]); M.setText(n, part, val); after(); toast('Saved', () => { M.setText(n, part, was); after(); }); }
    else draw();
  }
});
document.addEventListener('input', e => {
  if (e.target.id === 'pq') { paneQ = e.target.value; const pos = e.target.selectionStart; $('.pane').innerHTML = pane(); icons(); const n = $('#pq'); n.focus(); n.setSelectionRange(pos, pos); }
  if (e.target.id === 'nq') { noteQ = e.target.value; const pos = e.target.selectionStart; draw(); const n = $('#nq'); n.focus(); n.setSelectionRange(pos, pos); }
  if (e.target.id === 'ned') { e.target.style.height = Math.max(320, e.target.scrollHeight + 10) + 'px'; }
  if (e.target.id === 'jq') { jQ = e.target.value; const pos = e.target.selectionStart; draw(); const n = $('#jq'); n.focus(); n.setSelectionRange(pos, pos); }
  if (e.target.id === 'tq') { taskQ = e.target.value; const pos = e.target.selectionStart; draw(); const n = $('#tq'); n.focus(); n.setSelectionRange(pos, pos); }
  if (e.target.dataset && e.target.dataset.lookr) { const lv = e.target.parentElement.querySelector('.fpt b'); const k = e.target.dataset.lookr; if (lv) lv.textContent = k === 'fullRefresh' ? (Number(e.target.value) ? 'every ' + e.target.value : 'Off') : e.target.value + '%'; const pv = $('.tsprev'); if (pv && k !== 'fullRefresh') pv.style.fontSize = Number(e.target.value) / 100 * 16 + 'px'; }
  if (false && e.target.dataset.tune) { const x = LK.get(); const [v, k] = e.target.dataset.tune.split('|'); const tn = { ...x.tune, [v]: { ...(x.tune[v] || {}), [k]: Number(e.target.value) } }; LK.set({ tune: tn }); const sw = e.target.closest('.tune').querySelector('.tsw'); if (sw) sw.style.background = getComputedStyle(document.documentElement).getPropertyValue(v); }
  if (e.target.id === 'ed') { e.target.style.height = Math.max(240, e.target.scrollHeight + 10) + 'px'; }
});
document.addEventListener('change', e => {
  const r = e.target.closest && e.target.closest('[data-lookr]');
  if (r) { LK.set({ [r.dataset.lookr]: Number(r.value) }); draw(); return; }
  if (e.target.id !== 'jdate' || !e.target.value) return;
  const iso = e.target.value;
  const days = [...document.querySelectorAll('.jday')].map(x => x.id.slice(3));
  const best = days.filter(d => d <= iso).sort().pop() || days.sort()[0];
  const el = best && document.getElementById('jd-' + best); if (el) el.scrollIntoView({ block: 'start' });
});
document.addEventListener('keydown', e => {
  const i = e.target.closest && e.target.closest('[data-addtask]');
  if (i && e.key === 'Enter' && i.value.trim()) {
    const place = i.dataset.addtask || null;
    const t = M.addTask(i.value, null, place);
    if (view.name === 'tasks' && M.WHEN.includes(quick)) { t.when = quick; M.touchTask(t); }
    after();
    const n = document.querySelector('[data-addtask]'); if (n) n.focus();
    toast(t.name, () => { M.deleteTask(t); after(); });
  }
  const ch = e.target.closest && e.target.closest('[data-chat]');
  if (ch && e.key === 'Enter' && ch.value.trim()) {
    const n = M.db.pages.get(ch.dataset.chat);
    if (n) { M.sendChat(n, ch.value); after(); const x = document.querySelector('[data-chat]'); if (x) x.focus(); }
  }
  if (e.key === 'Escape' && editing) { editing = null; draw(); }
});

// ---------- start ----------
function signInScreen(sent) {
  const code = C.linkCode();
  const mail = code ? C.pendingEmail() : '';
  $('#app').innerHTML = `<div class="signin"><img src="icon.png" alt="">
    <form id="sf" class="sform"><input id="em" type="email" autocomplete="email" placeholder="email" value="${esc(mail)}" required><button title="Sign in">${ic('arrow-right')}</button></form>
    <div class="status">${esc(sent ? 'Link sent to ' + sent : C.state.error || '')}</div></div>`;
  icons();
  const em = $('#em');
  $('#sf').onsubmit = async e => {
    e.preventDefault();
    const v = em.value.trim();
    try {
      if (C.isOwnerEmailNow(v)) { await C.signIn(true); C.state.error = null; start(); return; }
      if (code) { await C.finishLink(code, v); C.state.error = null; start(); return; }
      await C.sendLink(v); C.state.error = null; signInScreen(v.toLowerCase());
    } catch (x) { C.state.error = x.message; signInScreen(); }
  };
  if (code && mail) $('#sf').requestSubmit();
}

async function start() {
  LK.apply();
  C.restoreMe();
  readHash();
  const had = await C.loadLocal();
  if (had) draw();
  try {
    if (C.linkCode()) { signInScreen(); return; }
    if (!had && !C.signedBefore()) { signInScreen(); return; }
    await C.sync(); draw();
  } catch (e) {
    if (!had) { signInScreen(); return; }
    draw();
  }
  setInterval(() => { if (!editing && document.visibilityState === 'visible') doSync(); }, 60000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') doSync(); });
}
window.__li = { draw, go, M }; window.__ask = A.ask;
addEventListener('error', e => { const a = document.getElementById('app'); if (a && !a.children.length) a.innerHTML = `<div class="signin"><div class="status">${esc(String(e.message || e))}</div></div>`; });
start();
