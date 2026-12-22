// Life-Inator web (iPad): places on the left (can fold away), the page on the right. Same data as the phone.
import * as M from './model.js';
import * as C from './cloud.js';
import { render as md, toggleLine } from './md.js';
import * as N from './notes.js';
import * as K from './calendar.js';
import * as F from './feeds.js';
import { CUSTOM_SVG } from './icons.js';
import * as LK from './looks.js';
import * as A from './ask.js';

const $ = s => document.querySelector(s);
const $$all = s => [...document.querySelectorAll(s)];
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ic = (n, cls = '') => CUSTOM_SVG[n] ? `<svg class="lucide ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${CUSTOM_SVG[n]}</svg>` : `<i data-lucide="${esc(n)}" class="${cls}"></i>`;
const CUSTOM = { tasks: 'list-checks', note: 'notebook-pen', pinned: 'pin', 'nebo-ok': 'file-check', 'nebo-problem': 'file-warning' };
const iconOf = n => n.icon ? (CUSTOM[n.icon] || n.icon) : M.isProject(n) ? 'folder' : n.is === 'journal' ? 'notebook-pen' : 'file-text';

let view = { name: 'home', id: null };
let paneOpen = localStorage.getItem('li.pane') !== '0';
let paneQ = '';
let taskQ = '', quick = 'All';
const openToggles = JSON.parse(localStorage.getItem('li.toggles') || '{}');
const collapsed = JSON.parse(localStorage.getItem('li.collapsed') || '{}');
let editing = null; // {id, part}

// Task names: her markdown marks shown as marks (bold, italic, strike), never as raw stars.
function md1(t) { return esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/~~(.+?)~~/g, '<s>$1</s>').replace(/(^|[^*])\*([^*\s][^*]*?)\*/g, '$1<i>$2</i>'); }
function icons() { if (window.lucide) lucide.createIcons({ attrs: { 'stroke-width': 1.6 } }); }

// ---------- routing ----------
const TABS = ['today', 'home', 'tasks', 'notes', 'journal', 'calendar'];
const MORE = ['settings', 'dbs', 'feed-news', 'feed-today', 'saved', 'event', 'ask'];
const GUEST_OK = ['home', 'tasks', 'settings'];
function firstTab() { return M.db.me.owner ? 'today' : 'home'; }
function go(name, id) { location.hash = name === 'page' ? 'p-' + id : name === 'note' ? 'n-' + id : name; }
function readHash() {
  const h = decodeURIComponent(location.hash.slice(1));
  // "#p=<id>" is the link the phone's Share sends.
  if (h.startsWith('p-') || h.startsWith('p=')) {
    const id = h.slice(2), n = M.db.pages.get(id);
    // A journal opens the Journal tab with that journal picked (same as the phone).
    if (n && n.is === 'journal') { jFilter = id; view = { name: 'journal', id: null }; return; }
    view = { name: 'page', id }; if (n) M.opened(id);
  }
  else if (h.startsWith('n-')) view = { name: 'note', id: h.slice(2) };
  else view = { name: (TABS.includes(h) || MORE.includes(h)) && (M.db.me.owner || GUEST_OK.includes(h)) ? h : firstTab(), id: null };
}
addEventListener('hashchange', () => { readHash(); editing = null; if (inkEd && (view.name !== 'note' || view.id !== inkEd.id)) inkAct('done'); draw(); after(); });

// ---------- shell ----------
// The phone's tab order (Today, Home, Tasks, Notes, Journal, Calendar); the places list folds from the button above the cloud.
function rail() {
  const items = M.db.me.owner
    ? [['sun', 'Today', 'today'], ['house', 'Home', 'home'], ['square-check', 'Tasks', 'tasks'], ['notebook-pen', 'Notes', 'notes'], ['book-open-text', 'Journal', 'journal'], ['calendar', 'Calendar', 'calendar']]
    : [['house', 'Home', 'home'], ['square-check', 'Tasks', 'tasks']];
  const pg = view.name === 'page' && M.db.pages.get(view.id);
  const cur = pg && pg.is === 'day' ? 'journal' : view.name === 'page' ? 'home' : view.name === 'note' ? 'notes' : view.name.startsWith('feed') || view.name === 'saved' ? 'today' : view.name;
  const rc = needsReconnect();
  return `<nav class="rail">${items.map(([i, l, k]) => `<button data-go="${k}" class="${cur === k ? 'on' : ''}">${ic(i)}<span>${l}</span></button>`).join('')}
    <button data-act="more" class="${cur === 'settings' || cur === 'dbs' ? 'on' : ''}" title="More">${ic('ellipsis-vertical')}</button>
    <div class="grow"></div><button data-act="aa" class="${LK.get().isBig ? 'or' : ''}" title="Big text">${ic('a-large-small')}</button>${paneHere() ? `<button data-act="pane" title="Places">${ic(paneOpen ? 'panel-left-close' : 'panel-left-open')}</button>` : ''}
    <button data-act="${rc ? 'reconnect' : 'sync'}" class="${rc ? 'or' : ''}" title="${rc ? 'Reconnect' : 'Sync'}">${ic(rc ? 'cloud-alert' : C.state.status === 'error' ? 'cloud-alert' : C.state.status === 'syncing' ? 'refresh-cw' : 'cloud')}</button></nav>`;
}
// The places list shows on Home and on pages only (Tia 22 Dec).
function paneHere() { return view.name === 'home' || view.name === 'page'; }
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
    ${label ? `<text x="50" y="58" text-anchor="middle">${p}%</text>` : ''}</svg>`;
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
const WHEN_ICON = { Now: 'alarm-clock', Week: 'cal-w', Month: 'cal-m', Semester: 'cal-s', Year: 'cal-y', Pool: 'waves', 'Stand-by': 'circle-pause' };

// 294: the fields each view shows (eye row on Tasks), per device like the phone.
const FIELDS = [['when', 'alarm-clock', 'When'], ['where', 'map-pin', 'Where'], ['importance', 'siren', 'Importance'], ['project', 'folder', 'Project'], ['tags', 'tag', 'Tags'], ['due', 'calendar-clock', 'Due date']];
function viewFields() { return JSON.parse(localStorage.getItem('li.fields.' + (view.name === 'tasks' && tasksKanban ? 'kanban' : 'list')) || '["when","project"]'); }
function metaOf(t, showPlace = true) {
  const meta = [];
  for (const f of viewFields()) {
    if (f === 'when' && t.when && !(view.name === 'tasks' && tGroup === 'when')) meta.push(`<span class="chip">${ic(WHEN_ICON[t.when] || 'clock')}${esc(t.when)}</span>`);
    else if (f === 'where' && t.where) meta.push(`<span class="chip">${ic(WHERE_ICON[t.where] || 'map-pin')}${esc(t.where)}</span>`);
    else if (f === 'importance' && t.importance) meta.push(`<span class="chip">${ic(IMP_ICON[t.importance] || 'siren')}</span>`);
    else if (f === 'project' && showPlace) for (const p of (t.places || []).slice(0, 1)) { const n = M.db.pages.get(p); if (n) meta.push(`<span class="chip">${ic(iconOf(n))}${esc(n.name)}</span>`); }
    else if (f === 'tags') for (const g of t.tags || []) meta.push(`<span class="chip">${ic('tag')}${esc(g)}</span>`);
    else if (f === 'due' && t.due) meta.push(`<span class="chip${t.due.slice(0, 10) < isoDay() ? ' or' : ''}">${ic('calendar-clock')}${Number(t.due.slice(8, 10))}/${Number(t.due.slice(5, 7))}</span>`);
  }
  if (t.notes) meta.push(`<span class="chip">${ic('notebook-text')}</span>`);
  return meta;
}
function eyeRow() {
  const on = viewFields();
  return `<div class="eye">${ic('eye', 'mu')}${FIELDS.map(([k, i, l]) => `<button class="${on.includes(k) ? 'on' : ''}" data-field="${k}" title="${l}">${ic(i)}</button>`).join('')}</div>`;
}
function taskRow(t, depth = 0, showPlace = true) {
  const k = M.kids(t.id);
  const open = !collapsed[t.id];
  const meta = metaOf(t, showPlace);
  let h = `<div class="task${M.progress(t) >= 100 ? ' done' : ''}" data-droptask="${esc(t.id)}">
    <span class="tv">${k.length ? `<button data-fold="${esc(t.id)}">${ic(open ? 'chevron-down' : 'chevron-right')}</button>` : ''}</span>
    ${circle(t)}<span class="nm" data-task="${esc(t.id)}">${t.pinned ? ic('pin') + ' ' : ''}${md1(t.name)}</span><span class="meta">${meta.join('')}</span></div>`;
  if (k.length && open) h += `<div class="kids">${k.map(x => taskRow(x, depth + 1, false)).join('')}</div>`;
  return h;
}

function toggle(key, ttl, count, body, icon) {
  const open = openToggles[key] !== false;
  return `<button class="sh" data-toggle="${esc(key)}">${ic(open ? 'chevron-down' : 'chevron-right', 'cv')}${icon ? ic(icon) : ''}<h2>${esc(ttl)}</h2><em>${count === '' || count == null || count < 0 ? '' : count}</em></button>${open ? `<div class="sec">${body}</div>` : ''}`;
}

function textArea(n, part, lined) {
  const src = M.textOf(n[part]);
  if (!M.canWrite(n)) return `<div class="txt">${src ? md(src) : '<p>&nbsp;</p>'}</div>`;
  if (editing && editing.id === n.id && editing.part === part)
    return `<textarea class="ed${lined ? ' lined' : ''}" id="ed" data-id="${esc(n.id)}" data-part="${part}">${esc(src)}</textarea>`;
  return `<div class="txt${lined ? ' lined' : ''}" data-edit="${esc(n.id)}" data-part="${part}">${src ? md(src) : '<p>&nbsp;</p>'}</div>`;
}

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
  const prog = p < 0 ? ic('infinity') : rings ? `<span class="tring">${ring(p, 34, false)}<span>${p}%</span></span>` : bar(p);
  return `<button class="tl${c.star ? ' star' : ''}" data-page="${esc(c.id)}"><span class="tc">${open || ''}</span>${ic(iconOf(c), c.iconOrange ? 'or' : '')}<b>${esc(c.name)}</b>${prog}</button>`;
}
function smallTile(c) {
  const open = M.tasksIn(c).filter(t => t.pct < 100).length;
  return `<button class="tl sm${c.star ? ' star' : ''}" data-page="${esc(c.id)}"><span class="tc">${open || ''}</span>${ic(iconOf(c), c.iconOrange ? 'or' : '')}<b>${esc(c.name)}</b></button>`;
}

// Same order as the phone: highlights, pinned note, the page's text, project tiles, Now tasks, then the toggles.
function pagePage(n) {
  let h = header(n);
  if (M.isDatabase(n)) return h + table(n);
  if (n.name === 'Task inbox' || n.name === 'Inbox') return h + inbox();
  if (n.is === 'day') return h + textArea(n, 'blocks', true);
  if (M.plain(n)) return h + textArea(n, n.name === 'Brain dump' && M.textOf(n.notes) && !M.textOf(n.blocks) ? 'notes' : 'blocks');
  const kidsAll = M.children(n.id).filter(c => c.is !== 'day' && !M.isDatabase(c));
  let projects = kidsAll.filter(c => M.isProject(c) && c.phase !== 'Cold' && c.phase !== 'Done');
  projects = [...projects.filter(p => p.star), ...projects.filter(p => !p.star)];
  const pages = kidsAll.filter(c => !M.isProject(c));
  const tasks = M.tasksIn(n), open = tasks.filter(t => t.pct < 100);
  if (M.isProject(n) || open.length) h += highlights(n);
  if (n.pinnedNote) h += `<div class="pin">${ic('pin')}<div class="txt">${md(n.pinnedNote)}</div></div>`;
  if (!M.isProject(n) || M.textOf(n.blocks)) h += textArea(n, 'blocks');
  if (projects.length) h += `<div class="tiles">${projects.map(tile).join('')}</div>`;
  const now = M.sortTasks(open.filter(t => t.when === 'Now'));
  if (now.length) h += toggle(n.id + ':now', 'Now', now.length, now.map(t => taskRow(t)).join(''), 'alarm-clock');
  if (pages.length) h += toggle(n.id + ':pages', 'Pages', pages.length, pages.map(p => placeRow(p, '')).join(''), 'file-text');
  h += toggle(n.id + ':tasks', 'Tasks', open.length,
    (M.canWrite(n) ? `<label class="add">${ic('plus')}<input data-addtask="${esc(n.id)}" placeholder=""></label>` : '') + M.sortTasks(tasks.filter(t => !t.archived && showTask(t))).map(t => taskRow(t)).join(''), 'square-check');
  if ((n.resources || []).length) h += toggle(n.id + ':res', 'Resources', n.resources.length,
    `<div class="res">${n.resources.map(r => r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener">${ic(r.icon || 'link')}<span>${esc(r.name)}</span></a>` : `<div class="rw">${ic(r.icon || 'file')}<span>${esc(r.name)}</span></div>`).join('')}</div>`, 'book');
  h += toggle(n.id + ':notes', 'Notes', '', textArea(n, 'notes'), 'notebook-pen');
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

// ---------- Home (the phone's: pins, then List / Groups / Chips / Tiles, then recents) ----------
const HOME_VIEWS = [['list', 'List'], ['list-tree', 'Groups'], ['tag', 'Chips'], ['layout-grid', 'Tiles']];
let homeView = Number(localStorage.getItem('li.homeView') || 3);
function homePage() {
  const vb = `<div class="vbar">${HOME_VIEWS.map(([i, l], k) => `<button class="${k === homeView ? 'on' : ''}" data-hview="${k}" title="${l}">${ic(i)}</button>`).join('')}</div>`;
  let h = title('Home', M.db.me.owner ? vb : '');
  if (!M.db.me.owner) return h + `<div class="tiles">${M.sharedRoots().map(tile).join('')}</div>`;
  const home = M.tops().find(t => t.name === 'Home');
  if (home) {
    const inboxCount = [...M.db.tasks.values()].filter(t => !t.parent && !t.archived && t.pct < 100 && !t.when).length;
    h += `<div class="pins">${M.children(home.id).filter(c => c.name !== 'Inbox').map(c => `<button class="pinb" data-page="${esc(c.id)}">${ic(iconOf(c))}<span>${esc(c.name)}</span><em>${M.plain(c) ? '' : openCount(c) || ''}</em></button>`).join('')}
      <button class="pinb" data-act="taskinbox">${ic('inbox')}<span>Task inbox</span><em>${inboxCount || ''}</em></button></div>`;
  }
  for (const top of M.tops()) {
    if (top === home) continue;
    const kids = M.children(top.id).filter(c => c.is !== 'day' && !(M.isProject(c) && (c.phase === 'Cold' || c.phase === 'Done')));
    if (homeView === 0) { h += placeRow(top, ''); continue; }
    if (homeView === 1) { h += toggle('home:' + top.id, top.name, kids.length, kids.map(c => placeRow(c, '')).join(''), iconOf(top)); continue; }
    h += `<button class="gh gb" data-page="${esc(top.id)}">${esc(top.name)}</button>`;
    if (homeView === 2) h += `<div class="chips">${kids.map(c => `<button class="chip" data-page="${esc(c.id)}">${ic(iconOf(c))}${esc(c.name)}${M.plain(c) || !openCount(c) ? '' : `<em>${openCount(c)}</em>`}</button>`).join('')}</div>`;
    else h += `<div class="tiles small">${kids.map(smallTile).join('')}</div>`;
  }
  // 2.6: the last 5 places opened, edited and created (same lists as the phone).
  const rc = M.recents();
  for (const [k, t, icon] of [['opened', 'Opened', 'history'], ['edited', 'Edited', 'pen-line'], ['created', 'Created', 'plus']])
    if (rc[k].length) h += toggle('home:' + k, t, rc[k].length, rc[k].map(p => placeRow(p, '')).join(''), icon);
  return h;
}

// ---------- Today (the phone's sections in its order) ----------
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const isoDay = (d = new Date()) => d.toLocaleDateString('sv');
function cardValue(h) {
  const tasks = [...M.db.tasks.values()].filter(t => !t.archived);
  const w = h.what || 'open';
  const pctOf = l => l.length ? Math.round(l.reduce((s, t) => s + M.progress(t), 0) / l.length) : -1;
  if (w === 'weather') { const x = F.weather.now; return x ? { big: x.temp + '°', label: x.high + '° / ' + x.low + '°', icon: x.icon } : { big: '', label: '', icon: 'cloud-sun' }; }
  if (w === 'progress') { const p = pctOf(tasks); return { big: p < 0 ? '' : p + '%', label: 'progress', icon: p < 0 ? 'infinity' : 'circle-gauge', pct: p < 0 ? null : p }; }
  if (w === 'doneWeek') { const s = isoDay(new Date(Date.now() - 7 * 864e5)); return { big: String(tasks.filter(t => t.pct >= 100 && t.doneOn && t.doneOn >= s).length), label: 'done this week', icon: 'check' }; }
  if (w === 'nextDue') {
    let best = null; for (const t of tasks) if (t.pct < 100 && t.due && (!best || t.due < best)) best = t.due;
    return { big: best ? Number(best.slice(8, 10)) + '/' + Number(best.slice(5, 7)) : '', label: 'next due', icon: 'calendar-days' };
  }
  const ICON = { open: 'square-check', now: 'alarm-clock', countList: 'list', project: 'folder-kanban', countdown: 'hourglass', text: h.icon || 'pen-line' };
  const v = M.hlValue({ id: '', parents: [], resources: [], highlights: [] }, h);
  if (w === 'open' || w === 'now' || w === 'countList') {
    const l = w === 'now' ? tasks.filter(t => t.when === 'Now') : w === 'countList' ? tasks.filter(t => (t.tags || []).includes(h.arg || 'buy')) : tasks;
    const k = l.filter(t => t.pct < 100).length;
    return { big: String(k), label: w === 'open' ? 'open tasks' : w === 'now' ? 'for now' : (h.arg || 'buy') + ' list', icon: ICON[w], pct: l.length ? Math.round(100 * (l.length - k) / l.length) : null };
  }
  return { ...v, icon: v.icon || ICON[w] || null };
}
function todayCards() {
  let hs = Array.isArray(M.db.cards) && M.db.cards.length === 3 ? M.db.cards : [{ what: 'weather' }, { what: 'now' }, { what: 'nextDue' }];
  return `<div class="cards">${hs.map(h => {
    const v = cardValue(h);
    const top = h.ring && v.pct != null ? `${ring(v.pct, 48)}<span class="grow"></span>` : `<b>${esc(v.big)}</b>`;
    return `<div class="card${v.warn ? ' warn' : ''}" data-card="1"><div class="ct">${top}${v.icon ? ic(v.icon) : ''}</div><small>${esc(v.label)}</small></div>`;
  }).join('')}</div>`;
}
function weekStrip() {
  const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  const d7 = new Date(d0); d7.setDate(d7.getDate() + 7);
  if (!K.cal.error && !K.cal.loading && (!K.cal.from || K.cal.from > d0 || K.cal.to < d7)) K.load(d0, d7).then(() => { if (view.name === 'today') draw(); });
  let h = '<div class="week" data-go="calendar">';
  for (let i = 0; i < 7; i++) {
    const d = new Date(d0); d.setDate(d.getDate() + i);
    const evs = K.cal.events.get(K.dayKey(d)) || [];
    const wk = K.extraIds(), shown = K.shownIds();
    const list = evs.filter(e => wk.length ? wk.includes(e.cal) : shown.includes(e.cal));
    h += `<div class="wd"><b>${i === 0 ? '<i class="tdot"></i>' : d.getDate()}</b><small>${WD[d.getDay()]}</small>${list.map(e => { const o = outlined(e); return `<span class="wev${o ? ' ol' : ''}"${o ? ` style="${lookCss(o)}"` : ''}>${esc(e.title)}${e.allDay ? '' : ' ' + esc(K.time(e.start))}</span>`; }).join('')}</div>`;
  }
  return h + '</div>';
}
function journalNodes() { return [...M.db.pages.values()].filter(n => n.is === 'journal'); }
function generalJournal() { const js = journalNodes(); return js.find(j => (j.name || '').startsWith('General')) || js[0]; }
function dayEntry(j, iso) { return j && M.children(j.id).concat([...M.db.pages.values()].filter(n => (n.parents || []).includes(j.id) && n.is === 'day')).find(d => d.is === 'day' && (d.name || '').startsWith(iso)); }
function newDay(j, iso) { const d = new Date(iso + 'T12:00'); return M.addPage(iso + ' ' + WD[d.getDay()], 'day', j.id); }
let weatherAsked = false;
function todayPage() {
  const d = new Date();
  const nb = F.neboState();
  let h = `<header class="tt"><div class="tw"><h1>${d.toLocaleDateString('en-GB', { weekday: 'long' })} <span class="dm">${d.getDate()}/${d.getMonth() + 1}</span></h1></div>
    <button class="ib" data-act="todaylayout" title="Today">${ic('sliders-horizontal')}</button><span class="ib${nb === 'problem' ? ' or' : nb === 'ok' ? '' : ' mu'}" title="Nebo">${ic(nb === 'problem' ? 'file-warning' : 'file-check')}</span></header>`;
  const items = nb === 'none' || !F.feed.today ? [] : F.list(F.feed.today.nebo, 'items');
  h += items.map(x => `<div class="line${nb === 'problem' ? ' or' : ''}">${ic(nb === 'problem' ? 'file-warning' : 'file-check')}<span>${esc(x)}</span></div>`).join('');
  if (!F.feed.loaded && !F.feed.error && !F.feed.loading) F.load().then(() => { if (view.name === 'today') draw(); });
  if (F.feed.error === 'reconnect') h += errLine('reconnect');
  if (!weatherAsked) { weatherAsked = true; F.loadWeather().then(ch => { if (ch && view.name === 'today') draw(); }); }
  const hid = todayHidden();
  const f = F.feed.today, ti = isoDay();
  const S = {
    cards: () => todayCards(),
    claude: () => { if (!A.ask.loaded) { loadAsk(); return ''; } const n = A.unread(); return n ? `<button class="callout" data-go="ask"><span class="ah">${ic('sparkle', 'or')}<b>Claude</b></span><span>${n === 1 ? '1 new answer' : n + ' new answers'}</span></button>` : ''; },
    week: () => toggle('today:week', 'This week', '', weekStrip(), 'calendar'),
    now: () => {
      const now = M.sortTasks([...M.db.tasks.values()].filter(t => {
        if (t.archived || t.pct >= 100 || t.when !== 'Now') return false;
        const p = t.parent && M.db.tasks.get(t.parent);
        return !p || p.archived || p.pct >= 100 || p.when !== 'Now';
      }));
      const nowAll = [...M.db.tasks.values()].filter(t => !t.archived && t.pct < 100 && t.when === 'Now').length;
      return now.length ? `<div data-dropwhen="Now">${toggle('today:now', 'Now', nowAll, now.map(t => taskRow(t)).join(''), 'alarm-clock')}</div>` : '';
    },
    workingOn: () => { const st = [...M.db.pages.values()].filter(n => n.star && M.isProject(n)); return st.length ? toggle('today:working', 'Working on', st.length, `<div class="tiles">${st.map(tile).join('')}</div>`, 'star') : ''; },
    mail: () => { const n = F.list(f, 'mail').length + F.list(f, 'packages').length; return n ? `<div data-feedpage="today">${toggle('today:mail', 'New mail', n, mailRows(f), 'mail')}</div>` : ''; },
    forum: () => { const fo = F.list(f, 'forum').filter(o => (o.date || '') >= ti); return fo.length ? toggle('today:forum', "People's Forum", fo.length, fo.map(forumRow).join(''), 'users') : ''; },
    news: () => { const ns = F.list(F.feed.news, 'items'); return ns.length ? `<div data-feedpage="news">${toggle('today:news', 'News', ns.length, newsBlock(ns, 'today:'), 'newspaper')}</div>` : ''; },
    journal: () => {
      const j = generalJournal(); if (!j) return '';
      const day = dayEntry(j, ti);
      return `<div class="jbox"><div class="jh">${ic('notebook-pen')}<b>Journal</b></div>${day ? textArea(day, 'blocks', true) : `<div class="txt lined" data-newday="${esc(j.id)}"><p>&nbsp;</p></div>`}</div>`;
    },
  };
  for (const k of todayOrder()) if (!hid.has(k)) h += S[k]();
  return h;
}
const safeUrl = u => typeof u === 'string' && u.startsWith('https://');
function feedRow(icon, t, sub, link) {
  const inner = `${ic(icon)}<span class="fc"><b>${esc(t)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</span>`;
  return safeUrl(link) ? `<a class="frow" href="${esc(link)}" target="_blank" rel="noopener">${inner}</a>` : `<div class="frow">${inner}</div>`;
}
function forumRow(o) {
  const ds = o.date || '', d = new Date(ds + 'T12:00');
  const start = (ds + 'T' + (o.start || '00:00')).replace(/[-:]/g, ''), endT = o.end ? (ds + 'T' + o.end).replace(/[-:]/g, '') : null;
  const fmt = s => s.length >= 13 ? s.slice(0, 13) + '00' : s;
  const endS = endT ? fmt(endT) : (() => { const e = new Date(ds + 'T' + (o.start || '00:00')); e.setHours(e.getHours() + 2); return e.toLocaleDateString('sv').replace(/-/g, '') + 'T' + String(e.getHours()).padStart(2, '0') + String(e.getMinutes()).padStart(2, '0') + '00'; })();
  const add = 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(o.title || '') + '&dates=' + fmt(start) + '/' + endS + '&location=' + encodeURIComponent(o.place || '') + '&ctz=America/New_York';
  const body = `<span class="fd"><small>${WD[d.getDay()] || ''}</small><b>${ds.length >= 10 ? Number(ds.slice(8, 10)) : ''}</b></span><span class="fc"><b>${esc(o.title)}</b><span>${esc((o.start || '') + (o.place ? ' · ' + o.place : ''))}</span></span>`;
  return `<div class="frow forum">${safeUrl(o.link) ? `<a href="${esc(o.link)}" target="_blank" rel="noopener">${body}</a>` : body}${M.db.me.owner ? `<button class="chip" data-fadd="${esc(JSON.stringify({ t: o.title || '', d: ds, s: o.start || '', e: o.end || '', p: o.place || '', l: o.link || '' }))}">${ic('plus')}Add</button>` : `<a class="chip" href="${esc(add)}" target="_blank" rel="noopener">${ic('plus')}Add</a>`}</div>`;
}
// Add a People's Forum event to her calendar: the event screen opens filled in, she picks the calendar and saves.
function addForum(o) {
  newEvent(o.d);
  const at = (t, h) => { const d = new Date(o.d + 'T' + (t || h)); return isNaN(d) ? new Date(o.d + 'T' + h) : d; };
  evForm.title = o.t; evForm.where = o.p; evForm.note = safeUrl(o.l) ? o.l : '';
  evForm.start = at(o.s, '10:00'); evForm.end = o.e ? at(o.e, '12:00') : new Date(evForm.start.getTime() + 2 * 36e5);
  if (!o.s) evForm.allDay = true;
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
function notesPage() {
  let h = title('Notes', `<button class="ib" data-act="newnote">${ic('plus')}</button>`);
  h += `<label class="sb${noteQ ? ' has' : ''}">${ic('search')}<input id="nq" placeholder="regex search" value="${esc(noteQ)}"><button class="x" data-act="nqx">${ic('x')}</button></label>`;
  if (!N.notes.loaded) { if (N.notes.error) return h + errLine(N.notes.error); loadNotes(); return h; }
  let re = null; if (noteQ) { try { re = new RegExp(noteQ, 'i'); } catch (e) {} }
  const l = N.notes.list.filter(n => !re || re.test(N.displayTitle(n) + '\n' + n.body + '\n' + n.tags.join(' ')));
  if (!A.ask.loaded) loadAsk();
  const un = A.ask.loaded ? A.unread() : 0;
  h += `<button class="nrow" data-go="ask">${ic('pin', 'or')}<b>Ask Claude</b><span>${A.ask.loaded ? A.items().length : ''}</span>${un ? `<em class="or">${un} new</em>` : ''}</button>`;
  return h + l.map(n => `<button class="nrow" data-note="${esc(n.id)}">${n.pinned ? ic('pin', 'or') : ''}<b>${esc(N.displayTitle(n))}</b><span>${esc((n.body || '').replace(/\s+/g, ' ').slice(0, 120))}</span>${n.tags.length ? `<em>${n.tags.map(esc).join(' · ')}</em>` : ''}</button>`).join('');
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
  if (noteEdit) h += `<textarea class="ed" id="ned">${esc(n.body)}</textarea>`;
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
  const pal = [...new Set(LK.get().palettes.flatMap(p => p.colours || []))].filter(c => !PENS.includes(c.toUpperCase())).slice(0, 6);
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
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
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
    <button class="ib" data-act="caltoday" title="Today">${ic('calendar')}</button><button class="pill" data-act="calpick">${ic('layers')}<span>Calendars</span></button></header>`;
  h += errLine(K.cal.error);
  const shownSet = new Set(K.shownIds());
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
      cells.push((K.cal.events.get(k) || []).filter(e => shownSet.has(e.cal)).map(e => evBtn(e, k)).join(''));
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
  sheet(`<div class="gh">${esc(e.title)}</div><div class="row">${ic('clock')}<span>${esc(when)}</span></div>${e.where ? `<div class="row">${ic('map-pin')}<span>${esc(e.where)}</span></div>` : ''}<div class="row">${ic('calendar')}<span>${esc(calName)}</span></div>${e.note ? `<div class="txt">${md(e.note)}</div>` : ''}${e.link ? `<a class="row" href="${esc(e.link)}" target="_blank" rel="noopener">${ic('external-link')}<span>Open in Google Calendar</span></a>` : ''}${canWrite ? `<button class="row" data-v="edit">${ic('pencil')}<span>Change</span></button><button class="row" data-v="del">${ic('trash-2')}<span>Delete</span></button>` : ''}`, w => {
    if (w === 'edit') editEvent(e);
    else if (w === 'del') delEvent(e);
  });
}
async function delEvent(e) {
  if (!confirm(e.rec ? 'Delete only this date of ' + e.title + '?' : 'Delete ' + e.title + '?')) return;
  try { await K.deleteEvent(e.cal, e.id); evForm = null; toast('Deleted'); if (view.name === 'event') go('calendar'); else draw(); }
  catch (x) { if (x.message === 'reconnect') { K.cal.error = 'reconnect'; draw(); } else toast('Not deleted: ' + x.message); }
}
function calendarsSheet() {
  const on = new Set(K.shownIds());
  const draw2 = () => `<div class="gh">Calendars</div>` + K.cal.calendars.map(c => `<button class="row" data-v="${esc(c.id)}">${ic(on.has(c.id) ? 'square-check' : 'square')}<span>${esc(c.summaryOverride || c.summary)}</span></button>`).join('') + `<button class="row" data-v="\u0001looks">${ic('paintbrush')}<span>Customize by filter</span></button>`;
  sheet(draw2(), id => { if (id === '\u0001looks') { outlineSheet('cal'); return; } if (on.has(id)) on.delete(id); else on.add(id); K.setShown([...on]); after(); calendarsSheet(); });
}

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
    const evs = (K.cal.events.get(k) || []).filter(e => shownSet.has(e.cal));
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
function editEvent(e) {
  if (e.rec && !confirm('This is one date of a repeating event. Change only this date? (The whole series stays in Google Calendar.)')) return;
  evForm = { id: e.id, rec: e.rec, cal: e.cal, title: e.title, allDay: e.allDay, start: new Date(e.start), end: e.allDay ? new Date(e.end.getTime() - 864e5) : new Date(e.end), where: e.where, note: e.note, rrule: '' };
  go('event');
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
    ${f.id ? `<button class="row" data-act="evdel">${ic('trash-2')}<span>Delete</span></button>` : ''}
    <button class="okb" data-act="evsave">${ic('check')}</button></div>`;
}
function readForm() { const f = evForm; if (!f) return; const t = $('#evtitle'), w = $('#evwhere'), n = $('#evnote'); if (t) f.title = t.value; if (w) f.where = w.value; if (n) f.note = n.value; }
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
  let h = title(askArchive ? 'Ask Claude archive' : 'Ask Claude', `<button class="ib${askArchive ? ' or' : ''}" data-act="askarch" title="Archive">${ic('archive', askArchive ? 'or' : '')}</button>`);
  if (!A.ask.loaded) { if (A.ask.error) return h + errLine(A.ask.error === '401' ? 'reconnect' : A.ask.error); loadAsk(); return h; }
  const l = askArchive ? A.archived() : A.items();
  h += '<div class="asks">' + l.map(it => {
    const a = askArchive ? (it.answer != null ? { text: it.answer, at: it.answerAt, key: 'arch:' + it.id } : null) : A.ask.answers[it.id];
    const meta = [it.device, it.at ? fmtWhen(it.at) : ''].filter(Boolean).join(' · ');
    const txt = askEdit === it.id ? `<textarea class="aed" data-aed="${esc(it.id)}">${esc(it.text)}</textarea>` : `<span class="aq" data-aq="${esc(it.id)}">${esc(it.text)}</span>`;
    return `<div class="ask" data-askrow="${esc(it.id)}"><button class="ck2${askArchive ? ' on' : ''}" data-atick="${esc(it.id)}">${ic(askArchive ? 'circle-check' : 'circle')}</button><div class="ab">${txt}${it.note ? `<small>${ic('file-text')}${esc(it.note)}</small>` : ''}${it.quote.map(q => `<blockquote>${esc(q)}</blockquote>`).join('')}<small class="am">${esc(meta)}</small>${a ? (askArchive ? `<div class="abox"><span class="ah">${ic('sparkle', 'or')}<b>Claude${a.at ? ' · ' + esc(fmtWhen(a.at)) : ''}</b></span><span class="at">${md(a.text)}</span></div>` : answerBox(a, it)) : askArchive ? '' : `<span class="wait">${ic('hourglass')}Waiting</span>`}</div></div>`;
  }).join('') + '</div>';
  if (!askArchive) h += `<div class="askin"><textarea id="askq" placeholder="Ask Claude something"></textarea><button class="okb" data-act="asksend">${ic('arrow-up')}</button></div>`;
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
function settingsPage() {
  let h = title('Settings');
  const last = C.state.last ? new Date(C.state.last).toLocaleString('en-GB', { day: 'numeric', month: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
  h += `<div class="scard"><div class="gh">Sync</div>
    <div class="row">${ic('user-round')}<span>${esc(M.db.me.email || '')}</span></div>
    ${last ? `<div class="row">${ic('cloud')}<span>${esc(last)}</span></div>` : ''}
    ${C.state.error && C.state.error !== 'reconnect' ? `<div class="row">${ic('cloud-alert')}<span>${esc(C.state.error)}</span></div>` : ''}
    ${needsReconnect() ? `<button class="row" data-act="reconnect">${ic('refresh-cw', 'or')}<span>Reconnect</span></button>` : `<button class="row" data-act="sync">${ic('refresh-cw')}<span>Sync now</span></button>`}
    <button class="row" data-act="signout">${ic('log-out')}<span>Sign out</span></button></div>`;
  const lk = LK.get();
  h += `<div class="scard"><div class="gh">Screen</div>
    <div class="row">${ic('sun-moon')}<span>Theme</span><span class="grow"></span>${[['light', 'Light'], ['dark', 'Dark']].map(([k, l]) => `<button class="rad${lk.theme === k ? ' on' : ''}" data-look="theme:${k}"><i></i>${l}</button>`).join('')}</div>
    <div class="row">${ic('type')}<span>Text size</span><span class="grow"></span><input type="range" min="70" max="300" step="5" value="${lk.size}" data-lookr="size"><b class="lv">${lk.size}%</b></div>
    <div class="row">${ic('a-large-small')}<span>Big text (Aa)</span><span class="grow"></span><input type="range" min="100" max="300" step="5" value="${lk.big}" data-lookr="big"><b class="lv">${lk.big}%</b></div>
    <button class="row" data-act="tuning">${ic('sliders-horizontal')}<span>E-ink tuning</span></button>
    <button class="row" data-act="palettes">${ic('palette')}<span>Colours and palettes</span><em>${lk.palettes.length}</em></button></div>`;
  h += `<div class="scard"><div class="gh">Website</div>
    <div class="row">${ic('globe')}<span class="lk">${esc(siteLink())}</span></div>
    <button class="row" data-act="copylink">${ic('copy')}<span>Copy the link</span></button>
    <button class="row" data-act="sharelink">${ic('share-2')}<span>Send the link</span></button></div>`;
  return h;
}
function dbsPage() {
  const l = [...M.db.pages.values()].filter(M.isDatabase).sort((a, b) => a.name.localeCompare(b.name));
  return title('Databases') + l.map(n => placeRow(n, '')).join('');
}

// E-ink tuning: each app colour with one two-way Lightness line (402 A) and Vibrancy; swatches stay on top.
function tuningSheet() {
  const x = LK.get();
  const rows = LK.TUNABLE.map(([n, v, lt, dk]) => { const t = x.tune[v] || {}; return `<div class="tune"><div class="th"><span class="tsw" style="background:var(${v})"></span><b>${n}</b></div>
    <label>${ic('sun-dim')}<input type="range" min="-50" max="50" value="${t.l || 0}" data-tune="${v}|l"><span>Lightness</span></label>
    <label>${ic('droplet')}<input type="range" min="-50" max="50" value="${t.v || 0}" data-tune="${v}|v"><span>Vibrancy</span></label></div>`; }).join('');
  sheet(`<div class="gh">E-ink tuning</div>${rows}<button class="row" data-v="reset">${ic('undo-2')}<span>Back to normal</span></button><button class="okb" data-v="ok">${ic('check')}</button>`, v => {
    if (v === 'reset') { if (confirm('Put every colour back to normal?')) { LK.set({ tune: {} }); draw(); } } else draw();
  });
}
// Palettes: every colour pick offers them; add a palette or a colour, take one off (asks first).
function palettesSheet() {
  const x = LK.get(), ps = x.palettes;
  sheet(`<div class="gh">Colours and palettes</div>${ps.map((p, i) => `<div class="pal"><div class="ph"><b>${esc(p.name)}</b><button data-v="ren:${i}">${ic('pen-line')}</button>${i ? `<button data-v="del:${i}">${ic('trash-2')}</button>` : ''}</div><div class="sws">${p.colours.map((c, j) => `<button class="sw" data-v="c:${i}:${j}" style="background:${c}"></button>`).join('')}<label class="sw add">${ic('plus')}<input type="color" data-addcol="${i}"></label></div></div>`).join('')}
    <button class="row" data-v="new">${ic('plus')}<span>New palette</span></button>`, v => {
    const save = () => { LK.set({ palettes: ps }); palettesSheet(); };
    if (v === 'new') { const n = prompt('Palette name', ''); if (n && n.trim()) ps.push({ name: n.trim(), colours: [] }); return save(); }
    const [k, a, b] = v.split(':'); const i = Number(a);
    if (k === 'ren') { const n = prompt('Palette name', ps[i].name); if (n && n.trim()) ps[i].name = n.trim(); return save(); }
    if (k === 'del') { if (confirm('Remove the palette ' + ps[i].name + '?')) ps.splice(i, 1); return save(); }
    if (k === 'c') { if (confirm('Take ' + ps[i].colours[Number(b)] + ' off ' + ps[i].name + '?')) ps[i].colours.splice(Number(b), 1); return save(); }
  });
}
document.addEventListener('change', e => {
  const a = e.target.dataset && e.target.dataset.addcol;
  if (a == null) return;
  const x = LK.get(); x.palettes[Number(a)].colours.push(e.target.value.toUpperCase()); LK.set({ palettes: x.palettes });
  document.querySelectorAll('.sheet').forEach(s => s.querySelector('.bg').click()); palettesSheet();
});
const paletteColours = () => [...new Set(LK.get().palettes.flatMap(p => p.colours))];

// ---------- News: sections (the feed's topic), headlines that fold open, save for later ----------
const TOPICS = ['US', 'New York City', 'Brasil', 'International'];
const newsOpen = new Set();
function newsKey(o) { return (o.title || '') + '|' + ((F.sources(o)[0] || {}).link || ''); }
function newsItem(o, pre) {
  const k = pre + newsKey(o), open = newsOpen.has(k);
  const sv = F.isSaved(o);
  let h = `<div class="news${open ? ' open' : ''}"><button class="nh" data-nopen="${esc(k)}">${ic(open ? 'chevron-down' : 'chevron-right', 'cv')}<b>${esc(o.title)}</b></button>`;
  if (open) h += `<div class="nb">${o.what ? `<span>${esc(o.what)}</span>` : ''}<div class="src">${F.sources(o).map(s => safeUrl(s.link) ? `<a href="${esc(s.link)}" target="_blank" rel="noopener">${esc(s.name || 'Source')}</a>` : `<u>${esc(s.name || 'Source')}</u>`).join('')}<button class="bm${sv ? ' or' : ''}" data-nsave="${esc(k)}" title="${sv ? 'Saved' : 'Save for later'}">${ic(sv ? 'bookmark-check' : 'bookmark')}</button></div></div>`;
  return h + '</div>';
}
let newsIndex = new Map();
function newsBlock(items, pre) {
  for (const o of items) newsIndex.set(pre + newsKey(o), o);
  const by = new Map();
  for (const o of items) { const t = o.topic || o.section || ''; if (!by.has(t)) by.set(t, []); by.get(t).push(o); }
  const order = [...TOPICS.filter(t => by.has(t)), ...[...by.keys()].filter(t => !TOPICS.includes(t))];
  if (order.length === 1 && !order[0]) return items.map(o => newsItem(o, pre)).join('');
  return order.map(t => `${t ? `<div class="nsec">${esc(t)}</div>` : ''}${by.get(t).map(o => newsItem(o, pre)).join('')}`).join('');
}
function feedPage(kind) {
  let h = `<header class="tt"><button class="ib" data-act="back">${ic('chevron-left')}</button><div class="tw"><h1>${kind === 'news' ? 'News' : 'Email'}</h1></div>${kind === 'news' ? `<button class="pill" data-act="saved">${ic('bookmark')}<span>Saved</span></button>` : ''}</header>`;
  if (!F.days[kind]) { F.loadDays(kind).then(() => { if (view.name === 'feed-' + kind) draw(); }); return h + errLine(F.feed.error); }
  if (kind === 'news' && !F.saved.loaded) F.loadSaved().then(() => { if (view.name === 'feed-news') draw(); });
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
  if (!F.saved.loaded) { F.loadSaved().then(() => { if (view.name === 'saved') draw(); }); return h + errLine(F.feed.error); }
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
  try { const was = F.isSaved(o); await F.toggleSaved(o); toast(was ? 'Taken off Saved' : 'Saved'); } catch (e) { toast(e.message === 'reconnect' ? 'Reconnect first' : 'Not saved: ' + e.message); }
  draw();
}

// Mail kinds (feed v3 "kind"): an icon for each; packages keep the box.
const MAIL_ICON = { shipped: 'package', out_for_delivery: 'truck', delivered: 'package-check', bill: 'receipt', br_legislative: 'landmark', other: 'mail' };
function mailRows(f) {
  return F.list(f, 'packages').map(o => feedRow('package', o.item, o.status, o.link)).join('') + F.list(f, 'mail').map(o => feedRow(MAIL_ICON[o.kind] || 'mail', o.from, o.gist, o.link)).join('');
}

// ---------- Today: her order and sections, per device (the phone's sliders sheet) ----------
const T_KEYS = ['cards', 'claude', 'week', 'mail', 'forum', 'news', 'workingOn', 'now', 'journal'];
const T_NAMES = { cards: 'Cards', claude: 'Ask Claude', week: 'This week', now: 'Now', workingOn: 'Working on', mail: 'New mail', forum: "People's Forum", news: 'News', journal: 'Journal' };
const T_ICONS = { cards: 'layout-grid', claude: 'sparkle', week: 'calendar', now: 'alarm-clock', workingOn: 'star', mail: 'mail', forum: 'users', news: 'newspaper', journal: 'notebook-pen' };
function todayOrder() {
  const saved = JSON.parse(localStorage.getItem('li.today.order') || '[]').filter(k => T_KEYS.includes(k));
  return [...new Set([...saved, ...T_KEYS])];
}
const todayHidden = () => new Set(JSON.parse(localStorage.getItem('li.today.hidden') || '[]'));
// Two rule lists with the same editor: Today's Outlined events, and the calendar's Customize by filter (411).
// The calendar list starts with the phone's client rule (description has "acuity" and the title a ":"), bold only.
const RULES = { today: { key: 'li.today.outline', title: 'Outlined events' }, cal: { key: 'li.cal.looks', title: 'Customize by filter', seed: [{ re: 'acuity', title2: ':', bold: true, keepCal: true }] } };
const ruleList = (kind = 'today') => JSON.parse(localStorage.getItem(RULES[kind].key) || JSON.stringify(RULES[kind].seed || []));
const outlineRules = () => ruleList('today');
const rx = s => { try { return new RegExp(s, 'i'); } catch (x) { return new RegExp(String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); } };
function matchRule(kind, e) {
  for (const r of ruleList(kind)) {
    if (!r.re) continue;
    const re = rx(r.re);
    if (!(re.test(e.title || '') || re.test(e.note || ''))) continue;
    if (r.title2 && !rx(r.title2).test(e.title || '')) continue;
    return normRule(r);
  }
  return null;
}
function outlined(e) { return matchRule('today', e); }
function todayLayoutSheet() {
  const order = todayOrder(), hid = todayHidden();
  const body = () => `<div class="gh">Today</div><div class="dl">${order.map(k => `<div class="row" data-tkey="${k}"><span class="grip" data-grip="${k}">${ic('grip-vertical')}</span>${ic(T_ICONS[k])}<span>${T_NAMES[k]}</span><button class="bx2" data-v="h:${k}">${ic(hid.has(k) ? 'square' : 'square-check')}</button></div>`).join('')}</div>
    <button class="row" data-v="cals">${ic('calendar-check')}<span>Calendars in the week</span><em>${K.extraIds().length || ''}</em></button>
    <button class="row" data-v="outline">${ic('square-dashed')}<span>Outlined events</span><em>${outlineRules().length || ''}</em></button>
    <button class="okb" data-v="ok">${ic('check')}</button>`;
  const open = () => {
    const close = sheet(body(), v => {
      if (v.startsWith('h:')) { const k = v.slice(2); if (!hid.delete(k)) hid.add(k); open(); return; }
      if (v === 'cals') { weekCalsSheet(); return; }
      if (v === 'outline') { outlineSheet(); return; }
      localStorage.setItem('li.today.order', JSON.stringify(order)); localStorage.setItem('li.today.hidden', JSON.stringify([...hid])); draw();
    });
    // Hold the grip and move it up or down (same as the phone).
    const dl = document.querySelector('.sheet .dl');
    dragList(dl, '[data-tkey]', (from, to) => { const a = order.indexOf(from), b = order.indexOf(to); order.splice(a, 1); order.splice(b, 0, from); close(); open(); });
  };
  open();
}
function weekCalsSheet() {
  const on = new Set(K.extraIds());
  sheet(`<div class="gh">Calendars in the week</div>` + K.cal.calendars.map(c => `<button class="row" data-v="${esc(c.id)}">${ic(on.has(c.id) ? 'square-check' : 'square')}<span>${esc(c.summaryOverride || c.summary)}</span></button>`).join(''),
    id => { if (!on.delete(id)) on.add(id); K.setExtra([...on]); draw(); weekCalsSheet(); });
}
// Each rule: words to look for (regex) and its own look, like the calendar's: fill, outline (colour and line), text (628B).
const FILLS = ['#FDE4D0', '#D8E8FF', '#FBD5BD', '#EBEBEB', '#F4F4F4', '#DCDCDC', '#FFFFFF', ''];
const INKS = ['#8C4010', '#184E96', '#6E3410', '#141414', '#F76E24', '#7D7D7D', '#B2B2B2', '#FFFFFF'];
const LINES = [['none', 'None'], ['thin', 'Thin'], ['thick', 'Thick'], ['dashed', 'Dashed'], ['dotted', 'Dotted']];
function lookCss(r) {
  if (r.keepCal) return `font-weight:${r.bold ? 700 : 400};font-style:${r.italic ? 'italic' : 'normal'};text-decoration:${r.underline ? 'underline' : 'none'}`;
  const lw = r.line === 'thick' ? 2.6 : 1.6, ls = r.line === 'dashed' ? 'dashed' : r.line === 'dotted' ? 'dotted' : 'solid';
  return `background:${r.fill || 'transparent'};color:${r.text || '#141414'};${r.line && r.line !== 'none' ? `outline:${lw}px ${ls} ${r.outline || '#141414'};outline-offset:-${lw}px;` : ''}font-weight:${r.bold ? 700 : 400};font-style:${r.italic ? 'italic' : 'normal'};text-decoration:${r.underline ? 'underline' : 'none'}`;
}
function normRule(r) { return { re: r.re, title2: r.title2 || '', keepCal: !!r.keepCal, fill: r.fill != null ? r.fill : '#FBD5BD', text: r.text || '#141414', outline: r.outline || '#8C4010', line: r.line || (r.look === 'dashed' ? 'dashed' : r.look === 'thick' ? 'thick' : 'thin'), bold: !!r.bold, italic: !!r.italic, underline: !!r.underline }; }
function outlineSheet(kind = 'today') {
  const rules = ruleList(kind).map(normRule);
  const save = () => { localStorage.setItem(RULES[kind].key, JSON.stringify(rules)); draw(); };
  sheet(`<div class="gh">${RULES[kind].title}</div>` + rules.map((r, i) => `<button class="row" data-v="r:${i}"><span class="lkp" style="${lookCss(r)}">${esc(r.re)}${r.title2 ? ' · ' + esc(r.title2) : ''}</span></button>`).join('') + `<button class="row" data-v="add">${ic('plus')}<span>Add a rule</span></button>`, v => {
    if (v === 'add') { const s = prompt('Words to look for (regex)', ''); if (s && s.trim()) { rules.push(normRule({ re: s.trim() })); save(); ruleSheet(rules, rules.length - 1, save, kind); } else outlineSheet(kind); return; }
    ruleSheet(rules, Number(v.slice(2)), save, kind);
  });
}
function ruleSheet(rules, i, save, kind = 'today') {
  const r = rules[i];
  const sw = (k, list) => `<div class="sws">${list.map(c => `<button class="sw${r[k] === c ? ' on' : ''}" data-v="${k}:${c}" style="background:${c || 'transparent'}">${c ? '' : ic('ban')}</button>`).join('')}</div>`;
  const html = `<div class="gh">${esc(r.re)}</div><div class="lkp big" style="${lookCss(r)}">${esc(r.re)}<small>10 AM</small></div>
    <div class="lbl">Fill</div>${sw('fill', [...new Set([...FILLS, ...paletteColours()])])}
    <div class="lbl">Outline</div><div class="seg">${LINES.map(([k, l]) => `<button class="${r.line === k ? 'on' : ''}" data-v="line:${k}"><span>${l}</span></button>`).join('')}</div>${sw('outline', [...new Set([...INKS, ...paletteColours()])])}
    <div class="lbl">Text</div>${sw('text', [...new Set([...INKS, ...paletteColours()])])}
    <div class="seg">${[['bold', 'bold'], ['italic', 'italic'], ['underline', 'underline']].map(([k, i2]) => `<button class="${r[k] ? 'on' : ''}" data-v="t:${k}">${ic(i2)}</button>`).join('')}</div>
    ${kind === 'cal' ? `<button class="row" data-v="keep">${ic(r.keepCal ? 'square-check' : 'square')}<span>Keep the calendar's colours</span></button><button class="row" data-v="t2">${ic('heading')}<span>Title must also have</span><em>${esc(r.title2 || '')}</em></button>` : ''}
    <button class="row" data-v="edit">${ic('pen-line')}<span>Change the words</span></button><button class="row" data-v="del">${ic('trash-2')}<span>Remove</span></button>
    <button class="okb" data-v="ok">${ic('check')}</button>`;
  sheet(html, v => {
    if (v === 'ok') { save(); outlineSheet(kind); return; }
    if (v === 'keep') r.keepCal = !r.keepCal;
    else if (v === 't2') { const s = prompt('Title must also have (regex, empty = nothing more)', r.title2 || ''); if (s != null) r.title2 = s.trim(); }
    else if (v === 'edit') { const s = prompt('Words to look for (regex)', r.re); if (s && s.trim()) r.re = s.trim(); }
    else if (v === 'del') { if (confirm('Remove this rule?')) { rules.splice(i, 1); save(); outlineSheet(kind); return; } }
    else if (v.startsWith('t:')) r[v.slice(2)] = !r[v.slice(2)];
    else { const k = v.slice(0, v.indexOf(':')), val = v.slice(v.indexOf(':') + 1); r[k] = val; }
    ruleSheet(rules, i, save, kind);
  });
}

// ---------- Highlights and Today's cards: one sheet (the phone's 371 sheet) ----------
const H_WHAT = ['progress', 'project', 'open', 'projects', 'pages', 'resources', 'mostTasks', 'countList', 'now', 'doneWeek', 'nextDue', 'countdown', 'text', 'weather'];
const H_NAMES = { progress: 'Progress here', project: "A project's progress", open: 'Open tasks', projects: 'Projects', pages: 'Pages', resources: 'Resources', mostTasks: 'Project with most tasks', countList: 'Count from a list', now: 'Tasks for Now', doneWeek: 'Done this week', nextDue: 'Next due', countdown: 'Countdown', text: 'My own text', weather: 'Weather' };
const H_ICONS = { progress: 'circle-gauge', project: 'folder-kanban', open: 'square-check', projects: 'folder', pages: 'file-text', resources: 'book', mostTasks: 'folder-open', countList: 'list', now: 'alarm-clock', doneWeek: 'check', nextDue: 'calendar-days', countdown: 'hourglass', text: 'pen-line', weather: 'cloud-sun' };
const RINGABLE = ['progress', 'project', 'open', 'countList', 'now', 'projects'];
const PLACE_ONLY = ['projects', 'pages', 'resources', 'mostTasks', 'progress'];
function highlightsSheet(n) {
  const today = !n, slots = today ? 3 : 4;
  let picked = (today ? (Array.isArray(M.db.cards) && M.db.cards.length === 3 ? M.db.cards : [{ what: 'weather' }, { what: 'now' }, { what: 'nextDue' }]) : M.highlightsOf(n)).map(x => ({ ...x }));
  let style = today ? 'ring' : n.hlStyle || 'ring';
  const list = H_WHAT.filter(w => today ? !PLACE_ONLY.includes(w) : w !== 'weather');
  const label = x => x.what === 'text' && x.arg ? x.arg : x.what === 'countList' && x.arg ? H_NAMES.countList + ': ' + x.arg : x.what === 'project' && x.arg && M.db.pages.get(x.arg) ? M.db.pages.get(x.arg).name : x.what === 'countdown' && x.arg ? H_NAMES.countdown + ': ' + (x.arg2 ? x.arg2 + ' ' : '') + x.arg.slice(8, 10) * 1 + '/' + x.arg.slice(5, 7) * 1 : H_NAMES[x.what];
  const html = () => (today ? '<div class="gh">Cards</div>' : `<div class="seg">${[['ring', 'circle-gauge', 'Ring'], ['bars', 'chart-no-axes-gantt', 'Bar'], ['cards', 'layout-grid', 'Cards']].map(([k, i, l]) => `<button class="${style === k ? 'on' : ''}" data-v="s:${k}">${ic(i)}<span>${l}</span></button>`).join('')}</div>`)
    + list.map(w => {
      const at = picked.findIndex(x => x.what === w);
      const x = at >= 0 ? picked[at] : { what: w };
      return `<div class="row hrw"><button class="hnum${at >= 0 ? ' on' : ''}" data-v="p:${w}">${at >= 0 ? at + 1 : ''}</button>${ic(H_ICONS[w], at === 0 ? 'or' : '')}<button class="grow tl2" data-v="p:${w}">${esc(label(x))}</button>${at >= 0 && RINGABLE.includes(w) ? `<button data-v="r:${w}" title="Ring">${ic(x.ring ? 'circle-gauge' : 'circle', x.ring ? 'or' : '')}</button>` : ''}</div>`;
    }).join('') + `<button class="okb" data-v="ok">${ic('check')}</button>`;
  const ask = (x, then) => {
    if (x.what === 'countList') { const s = prompt('List (tag)', x.arg || 'buy'); if (s && s.trim()) x.arg = s.trim().replace(/\s+/g, ' ').toLowerCase(); then(); }
    else if (x.what === 'text') { const a = prompt('Big text', x.arg || ''); if (a == null) return then(); x.arg = a.trim() || null; const b = prompt('Small text', x.arg2 || ''); if (b != null) x.arg2 = b.trim() || null; iconSheet(x.icon, i => { x.icon = i; then(); }); }
    else if (x.what === 'countdown') { const w = prompt('To what', x.arg2 || ''); if (w != null) x.arg2 = w.trim() || null; const d = prompt('Date (YYYY-MM-DD, or YYYY-MM-DD HH:mm)', x.arg || ''); if (d && /^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/.test(d.trim())) x.arg = d.trim(); const m = prompt('Show as: days, weeks or time', x.mode || 'days'); if (m && ['days', 'weeks', 'time'].includes(m.trim())) x.mode = m.trim(); then(); }
    else if (x.what === 'project') pickPlace('Project', id => { x.arg = id; then(); }, p => M.isProject(p));
    else then();
  };
  const open = () => sheet(html(), v => {
    if (v === 'ok') {
      if (today) { M.db.cards = picked.slice(0, 3); M.touchCards(); }
      else { n.highlights = picked; n.hlStyle = style === 'ring' ? null : style; M.touchPage(n); }
      after(); return;
    }
    if (v.startsWith('s:')) { style = v.slice(2); return open(); }
    const w = v.slice(2), at = picked.findIndex(x => x.what === w);
    if (v.startsWith('r:')) { picked[at].ring = !picked[at].ring; return open(); }
    if (at >= 0 && !['text', 'countList', 'countdown', 'project'].includes(w)) { if (picked.length > 1) picked.splice(at, 1); return open(); }
    if (at >= 0) { if (confirm('Change it? (Cancel takes it off)')) return ask(picked[at], open); picked.splice(at, 1); return open(); }
    if (picked.length >= slots) picked.pop();
    const x = { what: w, ring: false };
    picked.push(x);
    ask(x, open);
  });
  open();
}

const ICON_SET = ['pen-line', 'heart', 'star', 'sun', 'moon', 'cloud-sun', 'calendar', 'calendar-days', 'clock', 'alarm-clock', 'hourglass', 'bell', 'house', 'briefcase', 'scissors', 'sparkles', 'palette', 'book', 'book-open', 'notebook-pen', 'graduation-cap', 'dumbbell', 'bike', 'footprints', 'pill', 'stethoscope', 'apple', 'coffee', 'utensils', 'shopping-cart', 'package', 'wallet', 'piggy-bank', 'receipt', 'landmark', 'megaphone', 'users', 'user-round', 'baby', 'cat', 'dog', 'plane', 'car', 'train-front', 'map-pin', 'phone', 'mail', 'music', 'gamepad-2', 'camera', 'flower-2', 'leaf', 'flame', 'zap', 'target', 'trophy', 'flag', 'check', 'list', 'folder'];
function iconSheet(cur, done) {
  sheet(`<div class="gh">Icon</div><div class="icg">${ICON_SET.map(i => `<button class="sw${cur === i ? ' on' : ''}" data-v="${i}">${ic(i)}</button>`).join('')}</div>`, done);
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
function dragList(box, rowSel, moved) {
  if (!box) return;
  box.addEventListener('pointerdown', e => {
    const g = e.target.closest('[data-grip]'); if (!g) return;
    e.preventDefault();
    const row = g.closest(rowSel);
    const r0 = row.getBoundingClientRect();
    const ghost = row.cloneNode(true); ghost.className += ' ghost'; ghost.style.width = r0.width + 'px'; document.body.appendChild(ghost);
    const mv = ev => { ghost.style.left = r0.left + 'px'; ghost.style.top = (ev.clientY - 20) + 'px'; };
    mv(e);
    const tm = ev => ev.preventDefault();
    document.addEventListener('touchmove', tm, { passive: false });
    document.addEventListener('pointermove', mv);
    document.addEventListener('pointerup', function up(ev) {
      document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); document.removeEventListener('touchmove', tm);
      ghost.style.display = 'none';
      const t = document.elementFromPoint(r0.left + 20, ev.clientY);
      ghost.remove();
      const to = t && t.closest(rowSel);
      if (to && to !== row) moved(row.dataset.tkey, to.dataset.tkey);
    });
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
let assignF = null, lastUndo = null;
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
  if (tGroup === 'when') return quick === 'Task inbox' ? [null] : M.WHEN.includes(quick) ? [quick] : [null, ...M.WHEN];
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
  if (tGroup === 'when') return l.filter(t => (t.when || null) === g);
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
  if (tSort === 'mine') return M.sortTasks(l);
  return [...l].sort((x, y) => (!!y.pinned - !!x.pinned) || (tSort === 'name' ? x.name.localeCompare(y.name) : tSort === 'due' ? (x.due ? y.due ? x.due.localeCompare(y.due) : -1 : y.due ? 1 : 0) : M.progress(y) - M.progress(x)));
}
function groupHead(g) {
  if (tGroup === 'when') return [g == null ? 'inbox' : WHEN_ICON[g] || 'clock', g == null ? 'Task inbox' : g];
  if (tGroup === 'none') return ['list', 'All tasks'];
  const G = GROUPS.find(x => x[0] === tGroup);
  const icon = tGroup === 'where' && g ? WHERE_ICON[g] : tGroup === 'importance' && g ? IMP_ICON[g] : G[2];
  return [icon, g == null ? 'No ' + G[1].toLowerCase() : g];
}
function tasksPage() {
  let re = null;
  if (taskQ) { try { re = new RegExp(taskQ, 'i'); } catch (e) {} }
  const top = `<div class="hdr2"><button class="ib" data-act="tview" title="${tasksKanban ? 'Kanban' : 'List'}">${ic(tasksKanban ? 'columns-3' : 'list')}</button><button class="ib${assignF ? ' on' : ''}" data-act="tassign" title="Assign">${ic('folder-input')}</button><button class="ib" data-act="tgroup" title="Group">${ic('layers')}</button><button class="ib" data-act="tsort" title="Sort">${ic('arrow-up-down')}</button><button class="ib" data-act="tnew" title="New task">${ic('plus')}</button><button class="ib" data-act="tundo" title="Undo">${ic('undo-2')}</button>${kept.size ? `<button class="ib" data-act="tclear" title="Clear done">${ic('list-x')}</button>` : ''}</div>`;
  let h = title('Tasks', top);
  h += `<label class="sb${taskQ ? ' has' : ''}">${ic('search')}<input id="tq" placeholder="regex search" value="${esc(taskQ)}"><button class="x" data-act="tqx">${ic('x')}</button></label>`;
  const base = [...M.db.tasks.values()].filter(t => !t.parent && !t.archived && (re ? re.test(t.name + '\n' + (t.notes || '')) || M.kids(t.id).some(k => re.test(k.name)) : showTask(t)));
  if (assignF) return h + assignView(base);
  const chips = ['All', 'Task inbox', 'Now', 'Week', 'Month', 'Pool'];
  h += `<div class="chips">${chips.map(c => `<button class="chip${quick === c ? ' on' : ''}" data-quick="${esc(c)}">${c === 'Task inbox' ? ic('inbox') : WHEN_ICON[c] ? ic(WHEN_ICON[c]) : ''}${esc(c)}</button>`).join('')}</div>`;
  let l = base;
  if (quick === 'Task inbox') l = l.filter(t => !t.when);
  else if (quick !== 'All') l = l.filter(t => t.when === quick);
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
  else body = homePage();
  const pn = paneOpen && paneHere();
  app.innerHTML = rail() + (paneHere() ? `<aside class="pane${pn ? '' : ' off'}">${pane()}</aside>` : '') + `<main class="${pn ? '' : 'wide'}"><div class="in">${body}</div></main>`;
  icons();
  const m = $('main'); if (m && !editing) m.scrollTop = scroll;
  const ed = $('#ed'); if (ed) { ed.focus(); ed.style.height = Math.max(240, ed.scrollHeight + 10) + 'px'; }
  const ned = $('#ned'); if (ned) { ned.focus(); ned.style.height = Math.max(320, ned.scrollHeight + 10) + 'px'; }
  const pq = $('#pq'); if (pq && document.activeElement !== pq && pq.dataset.focus) pq.focus();
  if (view.name === 'calendar') calTitle();
  if (inkEd && view.name === 'note') setupInk();
}

// ---------- undo bar ----------
let toastT = null;
function toast(text, undo) {
  document.querySelectorAll('.toast').forEach(x => x.remove());
  const t = document.createElement('div');
  t.className = 'toast';
  t.innerHTML = `<span>${esc(text)}</span>${undo ? `<button>${ic('undo-2')}Undo</button>` : ''}`;
  document.body.appendChild(t);
  icons();
  lastUndo = undo || lastUndo;
  if (undo) t.querySelector('button').onclick = () => { if (lastUndo === undo) lastUndo = null; undo(); t.remove(); };
  clearTimeout(toastT); toastT = setTimeout(() => t.remove(), 7000);
}

// ---------- sheets ----------
function sheet(html, onClick) {
  const s = document.createElement('div');
  s.className = 'sheet';
  s.innerHTML = `<div class="bg"></div><div class="bd"><div class="hd"><i></i></div>${html}</div>`;
  document.body.appendChild(s);
  icons();
  const close = () => s.remove();
  s.querySelector('.bg').onclick = close;
  // Swipe down on the handle closes it (Tia 21 Dec), only on the handle so the sheet still scrolls.
  const hd = s.querySelector('.hd');
  let y0 = null;
  hd.addEventListener('pointerdown', e => { y0 = e.clientY; hd.setPointerCapture(e.pointerId); });
  hd.addEventListener('pointerup', e => { if (y0 != null && e.clientY - y0 > 40) close(); y0 = null; });
  s.querySelector('.bd').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) { close(); onClick(b.dataset.v); } });
  return close;
}

function pickState(t) {
  sheet(`<div class="states">${M.STATE_PCT.map((p, i) => `<button data-v="${p}" title="${M.STATES[i]}" class="circ" style="width:48px;height:48px;${p >= 100 ? 'background:var(--o);border-color:var(--o)' : p ? `background:conic-gradient(var(--o) 0 ${p}%,transparent ${p}% 100%)` : ''}"></button>`).join('')}</div>`,
    v => { const was = t.pct; M.setPct(t, Number(v)); after(); toast(t.name, () => { M.setPct(t, was); after(); }); });
}

function taskMenu(t) {
  const rows = [['circle-dashed', 'State · ' + M.STATES[Math.min(4, Math.round(M.progress(t) / 25))], 'state'], ...M.WHEN.map(w => [WHEN_ICON[w], w, 'when:' + w]), ['inbox', 'Task inbox', 'when:'],
    ['pin', t.pinned ? 'Unpin' : 'Pin', 'pin'], ['notebook-text', 'Note', 'note'], ['pen-line', 'Rename', 'rename'], ['plus', 'Add subtask', 'sub'], ['archive', 'Archive', 'archive'], ['trash-2', 'Delete', 'delete']];
  sheet(`<div class="gh">${esc(t.name)}</div>` + rows.map(([i, l, v]) => `<button class="row" data-v="${v}">${ic(i)}<span>${esc(l)}</span></button>`).join(''), v => {
    const snap = JSON.stringify(t);
    const undo = () => { Object.assign(t, JSON.parse(snap)); M.db.tasks.set(t.id, t); M.touchTask(t); after(); };
    if (v === 'state') { pickState(t); return; }
    if (v.startsWith('when:')) { t.when = v.slice(5) || null; M.touchTask(t); toast(t.name + ': ' + (t.when || 'Task inbox'), undo); }
    else if (v === 'pin') { t.pinned = !t.pinned; M.touchTask(t); toast(t.name, undo); }
    else if (v === 'note') { const s = prompt('Note', t.notes || ''); if (s != null) { t.notes = s.trim() || null; M.touchTask(t); toast('Note saved', undo); } }
    else if (v === 'rename') { const s = prompt('Rename', t.name); if (s && s.trim()) { t.name = s.trim(); M.touchTask(t); toast(t.name, undo); } }
    else if (v === 'sub') { const s = prompt('New subtask', ''); if (s && s.trim()) { const k = M.addTask(s, t.id, null); delete collapsed[t.id]; toast(k.name, () => { M.deleteTask(k); after(); }); } }
    else if (v === 'archive') { t.archived = true; M.touchTask(t); toast('Archived', undo); }
    else if (v === 'delete') {
      if (!confirm('Delete this task?')) return;
      const all = [t, ...[...M.db.tasks.values()].filter(x => isUnder(x, t.id))].map(x => JSON.stringify(x));
      M.deleteTask(t);
      toast('Deleted', () => { for (const s of all) { const x = JSON.parse(s); M.db.tasks.set(x.id, x); M.touchTask(x); } after(); });
    }
    after();
  });
}
function isUnder(x, id) { const seen = new Set(); let p = x.parent; while (p && !seen.has(p)) { if (p === id) return true; seen.add(p); p = M.db.tasks.get(p) && M.db.tasks.get(p).parent; } return false; }

function pageMenu(n) {
  const rows = [['star', n.star ? 'Unstar' : 'Star', 'star'], ['pen-line', 'Rename', 'rename'], ['pin', 'Pinned note', 'pinned'], ['plus', 'New project here', 'newp'], ['file-plus', 'New page here', 'newpage']];
  if (M.isProject(n)) rows.push(['circle-gauge', 'Progress · ' + M.progressLabel(n), 'progress']);
  rows.push([rings ? 'minus' : 'circle-dashed', rings ? 'Project tiles: bars' : 'Project tiles: rings', 'rings']);
  rows.push(['link', 'Link to', 'link']);
  if ((n.parents || []).length > 1) for (const p of n.parents) { const pn = M.db.pages.get(p); if (pn) rows.push(['unlink', 'Unlink from ' + pn.name, 'unlink:' + p]); }
  if (M.db.me.owner && !M.plain(n)) rows.push(['share-2', 'Share' + ((M.db.shares[n.id] || []).length ? ' · ' + M.db.shares[n.id].length : ''), 'share']);
  if (!M.plain(n) && (M.db.me.owner || !M.sharedRoots().includes(n))) rows.push(['trash-2', 'Delete', 'delete']);
  sheet(rows.map(([i, l, v]) => `<button class="row" data-v="${v}">${ic(i)}<span>${esc(l)}</span></button>`).join(''), v => {
    const snap = JSON.stringify(n);
    const undo = () => { const x = JSON.parse(snap); M.db.pages.set(x.id, x); M.touchPage(x); after(); };
    if (v === 'star') { n.star = !n.star; M.touchPage(n); toast(n.name, undo); }
    else if (v === 'rename') { const s = prompt('Rename', n.name); if (s && s.trim()) { n.name = s.trim(); M.touchPage(n); toast(n.name, undo); } }
    else if (v === 'pinned') { const s = prompt('Pinned note', n.pinnedNote || ''); if (s != null) { n.pinnedNote = s.trim() || null; M.touchPage(n); toast('Pinned note', undo); } }
    else if (v === 'share') { shareSheet(n); return; }
    else if (v === 'link') { linkTo(n); return; }
    else if (v.startsWith('unlink:')) { const p = v.slice(7); if (!confirm('Unlink ' + n.name + ' from ' + (M.db.pages.get(p) || {}).name + '?')) return; n.parents = n.parents.filter(x => x !== p); M.touchPage(n); M.reindex(); toast(n.name + ' unlinked', undo); }
    else if (v === 'rings') { rings = !rings; localStorage.setItem('li.rings', rings ? '1' : '0'); }
    else if (v === 'progress') { progressSheet(n); return; }
    else if (v === 'newp' || v === 'newpage') { const s = prompt(v === 'newp' ? 'New project' : 'New page', ''); if (s && s.trim()) { const k = M.addPage(s, v === 'newp' ? 'project' : 'page', n.id); go('page', k.id); } }
    else if (v === 'delete') {
      if (!confirm('Delete ' + n.name + '?')) return;
      const up = n.parents || [], moved = [], lost = [];
      for (const k of M.db.pages.values()) if ((k.parents || []).includes(n.id)) { moved.push([k, [...k.parents]]); k.parents = [...k.parents.filter(p => p !== n.id), ...up.filter(p => !k.parents.includes(p))]; M.touchPage(k); }
      for (const t of M.db.tasks.values()) if ((t.places || []).includes(n.id)) { lost.push(t); t.places = t.places.filter(p => p !== n.id); M.touchTask(t); }
      M.db.pages.delete(n.id); M.changed('p', n.id); M.reindex();
      history.back();
      toast(n.name + ' deleted', () => { M.db.pages.set(n.id, JSON.parse(snap)); M.touchPage(M.db.pages.get(n.id)); for (const [k, p] of moved) { k.parents = p; M.touchPage(k); } for (const t of lost) { t.places.push(n.id); M.touchTask(t); } M.reindex(); after(); });
    }
    after();
  });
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
  const cd = e.target.closest('[data-card]');
  if (cd) { pressT = setTimeout(() => { pressed = true; highlightsSheet(null); }, LONG); return; }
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

document.addEventListener('change', e => { if (e.target.matches && e.target.matches('[data-inkpick]') && inkEd) { inkEd.col = penInt(e.target.value); inkEd.erase = false; draw(); } });
document.addEventListener('click', e => {
  if (pressed) { pressed = false; return; }
  const t = e.target;
  const g = t.closest('[data-go]'); if (g) { go(g.dataset.go); return; }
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
    else if (k === 'tuning') tuningSheet();
    else if (k === 'palettes') palettesSheet();
    else if (k === 'aa') { const x = LK.get(); LK.set({ isBig: !x.isBig }); draw(); }
    else if (k === 'saved') go('saved');
    else if (k === 'tview') { tasksKanban = !tasksKanban; localStorage.setItem('li.tkanban', tasksKanban ? '1' : '0'); assignF = null; draw(); }
    else if (k === 'tassign') assignSheet();
    else if (k === 'tgroup') groupSheet();
    else if (k === 'tsort') sortSheet();
    else if (k === 'tnew') { const i = document.querySelector('[data-addtask]'); if (i) i.focus(); }
    else if (k === 'tclear') { kept.clear(); localStorage.setItem('li.kept', '[]'); draw(); }
    else if (k === 'tundo') { if (lastUndo) { const u = lastUndo; lastUndo = null; u(); after(); } }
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
  const nd = t.closest('[data-newday]'); if (nd) { const j = M.db.pages.get(nd.dataset.newday); if (j) { const d = newDay(j, isoDay()); editing = { id: d.id, part: 'blocks' }; draw(); } return; }
  const tick = t.closest('[data-tick]');
  if (tick) { const x = M.db.tasks.get(tick.dataset.tick); if (x && taskWritable(x)) { const was = x.pct; M.setPct(x, M.progress(x) >= 100 ? 0 : 100); keepDone(x); after(); toast(x.name, () => { M.setPct(x, was); after(); }); } return; }
  const f = t.closest('[data-fold]'); if (f) { const id = f.dataset.fold; collapsed[id] = !collapsed[id]; localStorage.setItem('li.collapsed', JSON.stringify(collapsed)); draw(); return; }
  const tg = t.closest('[data-toggle]'); if (tg) { const k = tg.dataset.toggle; openToggles[k] = openToggles[k] === false; localStorage.setItem('li.toggles', JSON.stringify(openToggles)); draw(); return; }
  const q = t.closest('[data-quick]'); if (q) { quick = q.dataset.quick; draw(); return; }
  const m = t.closest('[data-menu]'); if (m) { const n = M.db.pages.get(m.dataset.menu); if (n) pageMenu(n); return; }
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
  const nt = t.closest('[data-note]'); if (nt) { noteEdit = false; go('note', nt.dataset.note); return; }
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

document.addEventListener('focusout', e => {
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
  if (e.target.dataset && e.target.dataset.lookr) { const lv = e.target.nextElementSibling; if (lv) lv.textContent = e.target.value + '%'; }
  if (e.target.dataset && e.target.dataset.tune) { const x = LK.get(); const [v, k] = e.target.dataset.tune.split('|'); const tn = { ...x.tune, [v]: { ...(x.tune[v] || {}), [k]: Number(e.target.value) } }; LK.set({ tune: tn }); const sw = e.target.closest('.tune').querySelector('.tsw'); if (sw) sw.style.background = getComputedStyle(document.documentElement).getPropertyValue(v); }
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
