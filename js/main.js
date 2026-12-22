// Life-Inator web (iPad): places on the left (can fold away), the page on the right. Same data as the phone.
import * as M from './model.js';
import * as C from './cloud.js';
import { render as md, toggleLine } from './md.js';
import * as N from './notes.js';
import * as K from './calendar.js';
import * as F from './feeds.js';

const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ic = (n, cls = '') => `<i data-lucide="${esc(n)}" class="${cls}"></i>`;
const CUSTOM = { tasks: 'list-checks', note: 'notebook-pen', pinned: 'pin', 'nebo-ok': 'file-check', 'nebo-problem': 'file-warning' };
const iconOf = n => n.icon ? (CUSTOM[n.icon] || n.icon) : M.isProject(n) ? 'folder' : n.is === 'journal' ? 'notebook-pen' : 'file-text';

let view = { name: 'home', id: null };
let paneOpen = localStorage.getItem('li.pane') !== '0';
let paneQ = '';
let taskQ = '', quick = 'All';
const openToggles = JSON.parse(localStorage.getItem('li.toggles') || '{}');
const collapsed = JSON.parse(localStorage.getItem('li.collapsed') || '{}');
let editing = null; // {id, part}

function icons() { if (window.lucide) lucide.createIcons({ attrs: { 'stroke-width': 1.6 } }); }

// ---------- routing ----------
const TABS = ['today', 'home', 'tasks', 'notes', 'journal', 'calendar'];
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
  else view = { name: TABS.includes(h) && (M.db.me.owner || h === 'home' || h === 'tasks') ? h : firstTab(), id: null };
}
addEventListener('hashchange', () => { readHash(); editing = null; draw(); after(); });

// ---------- shell ----------
// The phone's tab order (Today, Home, Tasks, Notes, Journal, Calendar); the places list folds from the button above the cloud.
function rail() {
  const items = M.db.me.owner
    ? [['sun', 'Today', 'today'], ['house', 'Home', 'home'], ['square-check', 'Tasks', 'tasks'], ['notebook-pen', 'Notes', 'notes'], ['book-open-text', 'Journal', 'journal'], ['calendar', 'Calendar', 'calendar']]
    : [['house', 'Home', 'home'], ['square-check', 'Tasks', 'tasks']];
  const pg = view.name === 'page' && M.db.pages.get(view.id);
  const cur = pg && pg.is === 'day' ? 'journal' : view.name === 'page' ? 'home' : view.name === 'note' ? 'notes' : view.name;
  return `<nav class="rail">${items.map(([i, l, k]) => `<button data-go="${k}" class="${cur === k ? 'on' : ''}">${ic(i)}<span>${l}</span></button>`).join('')}
    <div class="grow"></div><button data-act="pane" title="Places">${ic(paneOpen ? 'panel-left-close' : 'panel-left-open')}</button>
    <button data-act="sync" title="Sync">${ic(C.state.status === 'error' ? 'cloud-alert' : C.state.status === 'syncing' ? 'refresh-cw' : 'cloud')}</button></nav>`;
}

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
const WHEN_ICON = { Now: 'alarm-clock', Week: 'calendar-days', Month: 'calendar-range', 'Stand-by': 'circle-pause' };

function taskRow(t, depth = 0, showPlace = true) {
  const k = M.kids(t.id);
  const open = !collapsed[t.id];
  const meta = [];
  if (t.when) meta.push(`<span class="chip">${ic(WHEN_ICON[t.when] || 'clock')}${esc(t.when)}</span>`);
  if (showPlace) for (const p of (t.places || []).slice(0, 1)) { const n = M.db.pages.get(p); if (n) meta.push(`<span class="chip">${ic(iconOf(n))}${esc(n.name)}</span>`); }
  if (t.notes) meta.push(`<span class="chip">${ic('notebook-text')}</span>`);
  let h = `<div class="task${M.progress(t) >= 100 ? ' done' : ''}">
    <span class="tv">${k.length ? `<button data-fold="${esc(t.id)}">${ic(open ? 'chevron-down' : 'chevron-right')}</button>` : ''}</span>
    ${circle(t)}<span class="nm" data-task="${esc(t.id)}">${t.pinned ? ic('pin') + ' ' : ''}${esc(t.name)}</span><span class="meta">${meta.join('')}</span></div>`;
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
    return `<div class="band"><div class="main">${main}</div>${rest}</div>`;
  }
  const top = first.v.pct != null ? `<div class="hbar">${bar(first.v.pct)}<b>${first.v.pct}%</b></div>`
    : first.v.big ? `<div class="hbar"><b>${esc(first.v.big)}</b><small>${esc(first.v.label)}</small></div>` : `<div class="hbar">${ic('infinity')}</div>`;
  return `<div class="band col">${top}<div class="hrow${style === 'cards' ? ' cards' : ''}">${hs.slice(1).map(({ v }) => stat(v)).join('')}</div></div>`;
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
    (M.canWrite(n) ? `<label class="add">${ic('plus')}<input data-addtask="${esc(n.id)}" placeholder=""></label>` : '') + M.sortTasks(tasks.filter(t => !t.archived && t.pct < 100)).map(t => taskRow(t)).join(''), 'square-check');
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

function tasksPage() {
  let re = null;
  if (taskQ) { try { re = new RegExp(taskQ, 'i'); } catch (e) {} }
  const chips = ['All', 'Task inbox', ...M.WHEN];
  let l = M.sortTasks([...M.db.tasks.values()].filter(t => !t.parent && !t.archived));
  if (quick === 'Task inbox') l = l.filter(t => !t.when);
  else if (quick !== 'All') l = l.filter(t => t.when === quick);
  if (re) l = l.filter(t => re.test(t.name + '\n' + (t.notes || '')) || M.kids(t.id).some(k => re.test(k.name)));
  else l = l.filter(t => t.pct < 100);
  let h = title('Tasks');
  h += `<div class="chips">${chips.map(c => `<button class="chip${quick === c ? ' on' : ''}" data-quick="${esc(c)}">${c === 'Task inbox' ? ic('inbox') : WHEN_ICON[c] ? ic(WHEN_ICON[c]) : ''}${esc(c)}</button>`).join('')}</div>`;
  h += `<label class="sb${taskQ ? ' has' : ''}">${ic('search')}<input id="tq" placeholder="regex search" value="${esc(taskQ)}"><button class="x" data-act="tqx">${ic('x')}</button></label>`;
  h += `<label class="add">${ic('plus')}<input data-addtask="" placeholder=""></label>`;
  return h + l.map(t => taskRow(t)).join('');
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
    return `<div class="card${v.warn ? ' warn' : ''}"><div class="ct">${top}${v.icon ? ic(v.icon) : ''}</div><small>${esc(v.label)}</small></div>`;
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
    h += `<div class="wd"><b class="${i === 0 ? 'or' : ''}">${d.getDate()}</b><small>${WD[d.getDay()]}</small>${evs.map(e => `<span class="wev">${esc(e.title)}${e.allDay ? '' : ' ' + esc(K.time(e.start))}</span>`).join('')}</div>`;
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
    <span class="ib${nb === 'problem' ? ' or' : nb === 'ok' ? '' : ' mu'}" title="Nebo">${ic(nb === 'problem' ? 'file-warning' : 'file-check')}</span></header>`;
  const items = nb === 'none' || !F.feed.today ? [] : F.list(F.feed.today.nebo, 'items');
  h += items.map(x => `<div class="line${nb === 'problem' ? ' or' : ''}">${ic(nb === 'problem' ? 'file-warning' : 'file-check')}<span>${esc(x)}</span></div>`).join('');
  if (!F.feed.loaded && !F.feed.error && !F.feed.loading) F.load().then(() => { if (view.name === 'today') draw(); });
  if (!weatherAsked) { weatherAsked = true; F.loadWeather().then(ch => { if (ch && view.name === 'today') draw(); }); }
  h += todayCards();
  h += toggle('today:week', 'This week', '', weekStrip(), 'calendar');
  const now = M.sortTasks([...M.db.tasks.values()].filter(t => {
    if (t.archived || t.pct >= 100 || t.when !== 'Now') return false;
    const p = t.parent && M.db.tasks.get(t.parent);
    return !p || p.archived || p.pct >= 100 || p.when !== 'Now';
  }));
  const nowAll = [...M.db.tasks.values()].filter(t => !t.archived && t.pct < 100 && t.when === 'Now').length;
  if (now.length) h += toggle('today:now', 'Now', nowAll, now.map(t => taskRow(t)).join(''), 'alarm-clock');
  const starred = [...M.db.pages.values()].filter(n => n.star && M.isProject(n));
  if (starred.length) h += toggle('today:working', 'Working on', starred.length, `<div class="tiles">${starred.map(tile).join('')}</div>`, 'star');
  const f = F.feed.today, mail = F.list(f, 'mail'), pk = F.list(f, 'packages');
  if (mail.length + pk.length) h += toggle('today:mail', 'New mail', mail.length + pk.length,
    pk.map(o => feedRow('package', o.item, o.status, o.link)).join('') + mail.map(o => feedRow('mail', o.from, o.gist, o.link)).join(''), 'mail');
  const ti = isoDay();
  const forum = F.list(f, 'forum').filter(o => (o.date || '') >= ti);
  if (forum.length) h += toggle('today:forum', "People's Forum", forum.length, forum.map(forumRow).join(''), 'users');
  const news = F.list(F.feed.news, 'items');
  if (news.length) h += toggle('today:news', 'News', news.length, news.map(o => `<div class="news"><b>${esc(o.title)}</b>${o.what ? `<span>${esc(o.what)}</span>` : ''}<div class="src">${F.sources(o).map(s => safeUrl(s.link) ? `<a href="${esc(s.link)}" target="_blank" rel="noopener">${esc(s.name || 'Source')}</a>` : `<u>${esc(s.name || 'Source')}</u>`).join('')}</div></div>`).join(''), 'newspaper');
  // The day's journal page, written right here.
  const j = generalJournal();
  if (j) {
    const day = dayEntry(j, ti);
    h += `<div class="jbox"><div class="jh">${ic('notebook-pen')}<b>Journal</b></div>${day ? textArea(day, 'blocks', true) : `<div class="txt lined" data-newday="${esc(j.id)}"><p>&nbsp;</p></div>`}</div>`;
  }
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
  return `<div class="frow forum">${safeUrl(o.link) ? `<a href="${esc(o.link)}" target="_blank" rel="noopener">${body}</a>` : body}<a class="chip" href="${esc(add)}" target="_blank" rel="noopener">${ic('plus')}Add</a></div>`;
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
  if (!N.notes.loaded) { if (N.notes.error) return h + `<div class="status">${esc(N.notes.error)}</div>`; loadNotes(); return h; }
  let re = null; if (noteQ) { try { re = new RegExp(noteQ, 'i'); } catch (e) {} }
  const l = N.notes.list.filter(n => !re || re.test(N.displayTitle(n) + '\n' + n.body + '\n' + n.tags.join(' ')));
  return h + l.map(n => `<button class="nrow" data-note="${esc(n.id)}">${n.pinned ? ic('pin', 'or') : ''}<b>${esc(N.displayTitle(n))}</b><span>${esc((n.body || '').replace(/\s+/g, ' ').slice(0, 120))}</span>${n.tags.length ? `<em>${n.tags.map(esc).join(' · ')}</em>` : ''}</button>`).join('');
}
let loadingNotes = false;
async function loadNotes() {
  if (loadingNotes) return; loadingNotes = true;
  try { await N.load(); } catch (e) { N.notes.error = e.message; toast('Notes: ' + e.message); }
  loadingNotes = false; if (view.name === 'notes' || view.name === 'note') draw();
}
const pngs = new Map();
function notePage(id) {
  const n = N.notes.list.find(x => x.id === id);
  let h = `<header class="tt"><button class="ib" data-act="back">${ic('chevron-left')}</button>`;
  if (!n) { if (!N.notes.loaded && !N.notes.error) loadNotes(); return h + '</header>'; }
  h += `<div class="tw"><input class="ntitle" id="ntitle" value="${esc(n.title)}" placeholder="${esc(N.displayTitle(n))}"></div></header>`;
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
    <button class="ib" data-act="caltoday" title="Today">${ic('calendar')}</button><button class="pill" data-act="calpick">${ic('layers')}<span>Calendars</span></button></header>`;
  if (K.cal.error) h += `<div class="status">${esc(K.cal.error)}</div>`;
  h += '<div class="board">';
  const d = new Date(first);
  for (let w = 0; w < calWeeks; w++) {
    h += `<div class="row" data-m="${d.getFullYear()}-${d.getMonth()}"><div class="nums">`;
    const cells = [];
    for (let i = 0; i < 7; i++) {
      const k = K.dayKey(d);
      const lab = d.getDate() === 1 ? '1 ' + MON[d.getMonth()] : String(d.getDate());
      h += `<div class="num${d.getDay() === 0 || d.getDay() === 6 ? ' wk' : ''}" ${k === today ? 'id="caltoday"' : ''}>${k === today ? '<i class="dot"></i>' : esc(lab)}</div>`;
      cells.push((K.cal.events.get(k) || []).map(e => `<button class="ev ${evStyle(e)}" data-ev="${esc(e.cal)}|${esc(e.id)}|${k}"><span>${esc(e.title)}</span>${e.allDay ? '' : `<small>${esc(evRange(e))}</small>`}</button>`).join(''));
      d.setDate(d.getDate() + 1);
    }
    h += `</div><div class="evs">${cells.map(c => `<div class="col">${c}</div>`).join('')}</div></div>`;
  }
  return h + '</div>';
}
function eventSheet(v) {
  const [c, id, k] = v.split('|');
  const e = (K.cal.events.get(k) || []).find(x => x.id === id && x.cal === c);
  if (!e) return;
  const when = e.allDay ? e.start.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'numeric' }) : e.start.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'numeric' }) + ', ' + K.time(e.start) + ' – ' + K.time(e.end);
  const calName = (K.cal.calendars.find(x => x.id === c) || {}).summary || '';
  sheet(`<div class="gh">${esc(e.title)}</div><div class="row">${ic('clock')}<span>${esc(when)}</span></div>${e.where ? `<div class="row">${ic('map-pin')}<span>${esc(e.where)}</span></div>` : ''}<div class="row">${ic('calendar')}<span>${esc(calName)}</span></div>${e.note ? `<div class="txt">${md(e.note)}</div>` : ''}${e.link ? `<a class="row" href="${esc(e.link)}" target="_blank" rel="noopener">${ic('external-link')}<span>Open in Google Calendar</span></a>` : ''}`, () => {});
}
function calendarsSheet() {
  const on = new Set(K.shownIds());
  const draw2 = () => `<div class="gh">Calendars</div>` + K.cal.calendars.map(c => `<button class="row" data-v="${esc(c.id)}">${ic(on.has(c.id) ? 'square-check' : 'square')}<span>${esc(c.summaryOverride || c.summary)}</span></button>`).join('');
  sheet(draw2(), id => { if (on.has(id)) on.delete(id); else on.add(id); K.setShown([...on]); after(); calendarsSheet(); });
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
  else body = homePage();
  app.innerHTML = rail() + `<aside class="pane${paneOpen ? '' : ' off'}">${pane()}</aside><main class="${paneOpen ? '' : 'wide'}"><div class="in">${body}</div></main>`;
  icons();
  const m = $('main'); if (m && !editing) m.scrollTop = scroll;
  const ed = $('#ed'); if (ed) { ed.focus(); ed.style.height = Math.max(240, ed.scrollHeight + 10) + 'px'; }
  const ned = $('#ned'); if (ned) { ned.focus(); ned.style.height = Math.max(320, ned.scrollHeight + 10) + 'px'; }
  const pq = $('#pq'); if (pq && document.activeElement !== pq && pq.dataset.focus) pq.focus();
  if (view.name === 'calendar') calTitle();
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
  if (undo) t.querySelector('button').onclick = () => { undo(); t.remove(); };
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
  const rows = [['alarm-clock', 'Now', 'when:Now'], ['calendar-days', 'Week', 'when:Week'], ['calendar-range', 'Month', 'when:Month'], ['circle-pause', 'Stand-by', 'when:Stand-by'], ['inbox', 'Task inbox', 'when:'],
    ['pin', t.pinned ? 'Unpin' : 'Pin', 'pin'], ['notebook-text', 'Note', 'note'], ['pen-line', 'Rename', 'rename'], ['plus', 'Add subtask', 'sub'], ['archive', 'Archive', 'archive'], ['trash-2', 'Delete', 'delete']];
  sheet(`<div class="gh">${esc(t.name)}</div>` + rows.map(([i, l, v]) => `<button class="row" data-v="${v}">${ic(i)}<span>${esc(l)}</span></button>`).join(''), v => {
    const snap = JSON.stringify(t);
    const undo = () => { Object.assign(t, JSON.parse(snap)); M.db.tasks.set(t.id, t); M.touchTask(t); after(); };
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
  if (M.db.me.owner && !M.plain(n)) rows.push(['share-2', 'Share' + ((M.db.shares[n.id] || []).length ? ' · ' + M.db.shares[n.id].length : ''), 'share']);
  if (!M.plain(n) && (M.db.me.owner || !M.sharedRoots().includes(n))) rows.push(['trash-2', 'Delete', 'delete']);
  sheet(rows.map(([i, l, v]) => `<button class="row" data-v="${v}">${ic(i)}<span>${esc(l)}</span></button>`).join(''), v => {
    const snap = JSON.stringify(n);
    const undo = () => { const x = JSON.parse(snap); M.db.pages.set(x.id, x); M.touchPage(x); after(); };
    if (v === 'star') { n.star = !n.star; M.touchPage(n); toast(n.name, undo); }
    else if (v === 'rename') { const s = prompt('Rename', n.name); if (s && s.trim()) { n.name = s.trim(); M.touchPage(n); toast(n.name, undo); } }
    else if (v === 'pinned') { const s = prompt('Pinned note', n.pinnedNote || ''); if (s != null) { n.pinnedNote = s.trim() || null; M.touchPage(n); toast('Pinned note', undo); } }
    else if (v === 'share') { shareSheet(n); return; }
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

let pressT = null, pressed = false;
document.addEventListener('pointerdown', e => {
  const c = e.target.closest('[data-tick]');
  pressed = false;
  if (c) pressT = setTimeout(() => { pressed = true; const t = M.db.tasks.get(c.dataset.tick); if (t && taskWritable(t)) pickState(t); }, 550);
  const nm = e.target.closest('[data-task]');
  if (nm) pressT = setTimeout(() => { pressed = true; const t = M.db.tasks.get(nm.dataset.task); if (t && taskWritable(t)) taskMenu(t); }, 550);
});
document.addEventListener('pointerup', () => clearTimeout(pressT));
document.addEventListener('pointercancel', () => clearTimeout(pressT));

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
    else if (k === 'pqx') { paneQ = ''; draw(); }
    else if (k === 'tqx') { taskQ = ''; draw(); }
    else if (k === 'nqx') { noteQ = ''; draw(); }
    else if (k === 'caltoday') { const t = $('#caltoday'); if (t) t.scrollIntoView({ block: 'start' }); }
    else if (k === 'calpick') calendarsSheet();
    else if (k === 'taskinbox') { quick = 'Task inbox'; go('tasks'); }
    else if (k === 'jqx') { jQ = ''; draw(); }
    else if (k === 'jtoday') { const j = jFilter ? M.db.pages.get(jFilter) : generalJournal(); if (j) { const iso = isoDay(); const d = dayEntry(j, iso) || newDay(j, iso); editing = { id: d.id, part: 'blocks' }; jQ = ''; after(); const el = document.getElementById('jd-' + iso); if (el) el.scrollIntoView({ block: 'start' }); } }
    else if (k === 'newnote') { const n = N.newNote(); noteEdit = true; go('note', n.id); }
    return;
  }
  const tr = t.closest('[data-tree]'); if (tr) { const id = tr.dataset.tree; const up = view.name === 'page' ? ancestors(view.id) : new Set(); treeOpen[id] = !(treeOpen[id] || up.has(id)); if (!treeOpen[id]) delete treeOpen[id]; localStorage.setItem('li.tree', JSON.stringify(treeOpen)); $('.pane').innerHTML = pane(); icons(); return; }
  const hv = t.closest('[data-hview]'); if (hv) { homeView = Number(hv.dataset.hview); localStorage.setItem('li.homeView', String(homeView)); draw(); return; }
  const jf = t.closest('[data-jf]'); if (jf) { jFilter = jf.dataset.jf || null; draw(); return; }
  const nd = t.closest('[data-newday]'); if (nd) { const j = M.db.pages.get(nd.dataset.newday); if (j) { const d = newDay(j, isoDay()); editing = { id: d.id, part: 'blocks' }; draw(); } return; }
  const tick = t.closest('[data-tick]');
  if (tick) { const x = M.db.tasks.get(tick.dataset.tick); if (x && taskWritable(x)) { const was = x.pct; M.setPct(x, M.progress(x) >= 100 ? 0 : 100); after(); toast(x.name, () => { M.setPct(x, was); after(); }); } return; }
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
  if (e.target.id === 'ed') { e.target.style.height = Math.max(240, e.target.scrollHeight + 10) + 'px'; }
});
document.addEventListener('change', e => {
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
window.__li = { draw, go, M };
addEventListener('error', e => { const a = document.getElementById('app'); if (a && !a.children.length) a.innerHTML = `<div class="signin"><div class="status">${esc(String(e.message || e))}</div></div>`; });
start();
