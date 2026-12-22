// Life-Inator web (iPad): places on the left (can fold away), the page on the right. Same data as the phone.
import * as M from './model.js';
import * as C from './cloud.js';
import { render as md, toggleLine } from './md.js';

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
function go(name, id) { location.hash = name === 'page' ? 'p-' + id : name; }
function readHash() {
  const h = decodeURIComponent(location.hash.slice(1));
  if (h.startsWith('p-')) view = { name: 'page', id: h.slice(2) };
  else view = { name: ['tasks', 'today'].includes(h) ? h : 'home', id: null };
}
addEventListener('hashchange', () => { readHash(); editing = null; draw(); });

// ---------- shell ----------
function rail() {
  const items = [['house', 'Home', 'home'], ['sun', 'Today', 'today'], ['square-check', 'Tasks', 'tasks']];
  return `<nav class="rail">${items.map(([i, l, k]) => `<button data-go="${k}" class="${view.name === k || (k === 'home' && view.name === 'page') ? 'on' : ''}">${ic(i)}<span>${l}</span></button>`).join('')}
    <div class="grow"></div><button data-act="sync" title="Sync">${ic(C.state.status === 'error' ? 'cloud-alert' : C.state.status === 'syncing' ? 'refresh-cw' : 'cloud')}</button></nav>`;
}

function openCount(n) { return M.tasksIn(n).filter(t => t.pct < 100).length; }

function pane() {
  let re = null;
  if (paneQ) { try { re = new RegExp(paneQ, 'i'); } catch (e) { re = null; } }
  let h = `<label class="sb${paneQ ? ' has' : ''}">${ic('search')}<input id="pq" placeholder="regex search" value="${esc(paneQ)}"><button class="x" data-act="pqx">${ic('x')}</button></label>`;
  if (re) {
    for (const n of M.db.pages.values()) if (n.is !== 'day' && !M.isDatabase(n) && re.test(n.name || ''))
      h += placeRow(n, '');
    return h;
  }
  for (const top of M.tops()) {
    h += `<div class="gh">${esc(top.name)}</div>`;
    for (const c of M.children(top.id)) {
      if (c.is === 'day' || M.isProject(c) && (c.phase === 'Cold' || c.phase === 'Done')) continue;
      h += placeRow(c, '');
    }
  }
  return h;
}
function placeRow(n, cls) {
  const k = M.plain(n) ? '' : openCount(n);
  const sel = view.name === 'page' && view.id === n.id;
  return `<button class="rw ${cls}${sel ? ' sel' : ''}" data-page="${esc(n.id)}">${ic(iconOf(n), n.iconOrange ? 'or' : '')}<span class="rn">${esc(n.name)}</span><em>${k || ''}</em></button>`;
}

// ---------- pieces ----------
function ring(p, size = 96) {
  const r = 42, c = 2 * Math.PI * r, d = (p / 100) * c;
  return `<svg class="ring" viewBox="0 0 100 100" width="${size}" height="${size}"><circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--track)" stroke-width="6"/>
    <circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--o)" stroke-width="6" stroke-linecap="round" stroke-dasharray="${d} ${c}" transform="rotate(-90 50 50)"/>
    <text x="50" y="58" text-anchor="middle">${p}%</text></svg>`;
}
function bar(p) { return `<div class="bar"><i style="width:${Math.max(0, p)}%"></i></div>`; }
function circle(t) {
  const p = M.progress(t);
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

function toggle(key, title, count, body, icon) {
  const open = openToggles[key] !== false;
  return `<button class="sh" data-toggle="${esc(key)}">${ic(open ? 'chevron-down' : 'chevron-right', 'cv')}${icon ? ic(icon) : ''}<h2>${esc(title)}</h2><em>${count === '' ? '' : count}</em></button>${open ? `<div>${body}</div>` : ''}`;
}

function textArea(n, part) {
  const src = M.textOf(n[part]);
  if (editing && editing.id === n.id && editing.part === part)
    return `<textarea class="ed" id="ed" data-id="${esc(n.id)}" data-part="${part}">${esc(src)}</textarea>`;
  return `<div class="txt" data-edit="${esc(n.id)}" data-part="${part}">${src ? md(src) : '<p>&nbsp;</p>'}</div>`;
}

function header(n) {
  const path = M.path(n);
  return `<header class="tt"><button class="ib" data-act="pane" title="Places">${ic(paneOpen ? 'panel-left-close' : 'panel-left-open')}</button>
    <button class="ib" data-act="back">${ic('chevron-left')}</button><span class="ib">${ic(iconOf(n), n.iconOrange ? 'or' : '')}</span>
    <div class="tw"><h1>${esc(n.name)}</h1>${path.length ? `<div class="pth">${path.map(p => `<button data-page="${esc(p.id)}">${esc(p.name)}</button>`).join('<span class="ps">›</span>')}</div>` : ''}</div>
    <button class="ib" data-menu="${esc(n.id)}">${ic('ellipsis-vertical')}</button></header>`;
}

function highlights(n) {
  const hs = M.highlightsOf(n).map(h => ({ h, v: M.hlValue(n, h) }));
  const first = hs[0];
  const main = first.h.ring && first.v.pct != null ? ring(first.v.pct) : first.v.icon ? `<span class="stat">${ic(first.v.icon)}<small>${esc(first.v.label)}</small></span>`
    : `<span class="stat"><b>${esc(first.v.big)}</b><small>${esc(first.v.label)}</small></span>`;
  const rest = hs.slice(1).map(({ h, v }) => `<div class="stat">${h.ring && v.pct != null ? ring(v.pct, 60) : `<b>${esc(v.big)}</b>`}<small>${esc(v.label)}</small></div>`).join('');
  return `<div class="band"><div class="main">${main}</div>${rest}</div>`;
}

function pagePage(n) {
  let h = header(n);
  if (M.isDatabase(n)) return h + table(n);
  if (n.name === 'Task inbox' || n.name === 'Inbox') return h + inbox();
  if (M.plain(n)) return h + textArea(n, n.name === 'Brain dump' && M.textOf(n.notes) && !M.textOf(n.blocks) ? 'notes' : 'blocks');
  h += highlights(n);
  if (n.pinnedNote) h += `<div class="pin">${ic('pin')}<div class="txt">${md(n.pinnedNote)}</div></div>`;
  if (M.textOf(n.blocks)) h += textArea(n, 'blocks');
  const kidsAll = M.children(n.id).filter(c => c.is !== 'day');
  const projects = kidsAll.filter(c => M.isProject(c) && c.phase !== 'Cold' && c.phase !== 'Done');
  const pages = kidsAll.filter(c => !M.isProject(c) && !M.isDatabase(c));
  if (projects.length) h += toggle(n.id + ':projects', 'Projects', projects.length, `<div class="tiles">${projects.map(tile).join('')}</div>`);
  if (pages.length) h += toggle(n.id + ':pages', 'Pages', pages.length, pages.map(p => placeRow(p, '')).join(''));
  const tasks = M.tasksIn(n);
  h += toggle(n.id + ':tasks', 'Tasks', tasks.filter(t => t.pct < 100).length,
    `<label class="add">${ic('plus')}<input data-addtask="${esc(n.id)}" placeholder=""></label>` + tasks.map(t => taskRow(t)).join(''));
  if ((n.resources || []).length) h += toggle(n.id + ':res', 'Resources', n.resources.length,
    `<div class="res">${n.resources.map(r => r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener">${ic('link')}<span>${esc(r.name)}</span></a>` : `<div class="rw">${ic('file')}<span>${esc(r.name)}</span></div>`).join('')}</div>`);
  h += toggle(n.id + ':notes', 'Notes', '', textArea(n, 'notes'));
  return h;
}

function tile(c) {
  const all = M.tasksIn(c), open = all.filter(t => t.pct < 100).length;
  const p = M.progressOf(all);
  return `<button class="tl${c.star ? ' star' : ''}" data-page="${esc(c.id)}"><span class="tc">${open || ''}</span>${ic(iconOf(c), c.iconOrange ? 'or' : '')}<b>${esc(c.name)}</b>${p >= 0 ? bar(p) : ic('infinity')}</button>`;
}

function table(n) {
  return `<div style="overflow-x:auto"><table class="dbt"><tr>${(n.cols || []).map(c => `<th>${esc(c)}</th>`).join('')}</tr>${(n.rows || []).map(r => `<tr>${r.map(x => `<td>${md(x)}</td>`).join('')}</tr>`).join('')}</table></div>`;
}

function inbox() {
  const l = M.sortTasks([...M.db.tasks.values()].filter(t => !t.parent && !t.archived && !(t.places || []).length));
  return `<label class="add">${ic('plus')}<input data-addtask="" placeholder=""></label>` + l.map(t => taskRow(t)).join('');
}

function homePage() {
  let h = `<header class="tt"><button class="ib" data-act="pane">${ic(paneOpen ? 'panel-left-close' : 'panel-left-open')}</button><div class="tw"><h1>Home</h1></div></header>`;
  for (const top of M.tops()) {
    const kids = M.children(top.id).filter(c => c.is !== 'day' && !(M.isProject(c) && (c.phase === 'Cold' || c.phase === 'Done')));
    h += `<div class="gh">${esc(top.name)}</div><div class="tiles">${kids.map(tile).join('')}</div>`;
  }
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
  let h = `<header class="tt"><button class="ib" data-act="pane">${ic(paneOpen ? 'panel-left-close' : 'panel-left-open')}</button><div class="tw"><h1>Tasks</h1></div></header>`;
  h += `<div class="chips">${chips.map(c => `<button class="chip${quick === c ? ' on' : ''}" data-quick="${esc(c)}">${c === 'Task inbox' ? ic('inbox') : WHEN_ICON[c] ? ic(WHEN_ICON[c]) : ''}${esc(c)}</button>`).join('')}</div>`;
  h += `<label class="sb${taskQ ? ' has' : ''}">${ic('search')}<input id="tq" placeholder="regex search" value="${esc(taskQ)}"><button class="x" data-act="tqx">${ic('x')}</button></label>`;
  h += `<label class="add">${ic('plus')}<input data-addtask="" placeholder=""></label>`;
  return h + l.map(t => taskRow(t)).join('');
}

function todayPage() {
  const now = M.sortTasks([...M.db.tasks.values()].filter(t => t.when === 'Now' && t.pct < 100 && !t.archived && !(t.parent && M.db.tasks.get(t.parent) && M.db.tasks.get(t.parent).when === 'Now')));
  const hot = [...M.db.pages.values()].filter(n => M.isProject(n) && n.phase === 'Hot');
  const d = new Date();
  let h = `<header class="tt"><button class="ib" data-act="pane">${ic(paneOpen ? 'panel-left-close' : 'panel-left-open')}</button><div class="tw"><h1>Today <span style="font-weight:500;color:var(--mu)">${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'numeric' })}</span></h1></div></header>`;
  if (hot.length) h += toggle('today:hot', 'Working on', hot.length, `<div class="tiles">${hot.map(tile).join('')}</div>`, 'flame');
  h += toggle('today:now', 'Now', now.length, now.map(t => taskRow(t)).join(''), 'alarm-clock');
  return h;
}

// ---------- draw ----------
function draw() {
  const app = $('#app');
  const scroll = $('main') ? $('main').scrollTop : 0;
  let body;
  if (view.name === 'page') { const n = M.db.pages.get(view.id); body = n ? pagePage(n) : homePage(); }
  else if (view.name === 'tasks') body = tasksPage();
  else if (view.name === 'today') body = todayPage();
  else body = homePage();
  app.innerHTML = rail() + `<aside class="pane${paneOpen ? '' : ' off'}">${pane()}</aside><main class="${paneOpen ? '' : 'wide'}"><div class="in">${body}</div></main>`;
  icons();
  const m = $('main'); if (m && !editing) m.scrollTop = scroll;
  const ed = $('#ed'); if (ed) { ed.focus(); ed.style.height = Math.max(240, ed.scrollHeight + 10) + 'px'; }
  const pq = $('#pq'); if (pq && document.activeElement !== pq && pq.dataset.focus) pq.focus();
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
  if (!M.plain(n)) rows.push(['trash-2', 'Delete', 'delete']);
  sheet(rows.map(([i, l, v]) => `<button class="row" data-v="${v}">${ic(i)}<span>${esc(l)}</span></button>`).join(''), v => {
    const snap = JSON.stringify(n);
    const undo = () => { const x = JSON.parse(snap); M.db.pages.set(x.id, x); M.touchPage(x); after(); };
    if (v === 'star') { n.star = !n.star; M.touchPage(n); toast(n.name, undo); }
    else if (v === 'rename') { const s = prompt('Rename', n.name); if (s && s.trim()) { n.name = s.trim(); M.touchPage(n); toast(n.name, undo); } }
    else if (v === 'pinned') { const s = prompt('Pinned note', n.pinnedNote || ''); if (s != null) { n.pinnedNote = s.trim() || null; M.touchPage(n); toast('Pinned note', undo); } }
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
  if (c) pressT = setTimeout(() => { pressed = true; const t = M.db.tasks.get(c.dataset.tick); if (t) pickState(t); }, 550);
  const nm = e.target.closest('[data-task]');
  if (nm) pressT = setTimeout(() => { pressed = true; const t = M.db.tasks.get(nm.dataset.task); if (t) taskMenu(t); }, 550);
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
    return;
  }
  const tick = t.closest('[data-tick]');
  if (tick) { const x = M.db.tasks.get(tick.dataset.tick); if (x) { const was = x.pct; M.setPct(x, M.progress(x) >= 100 ? 0 : 100); after(); toast(x.name, () => { M.setPct(x, was); after(); }); } return; }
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
  const ed = t.closest('[data-edit]');
  if (ed && !t.closest('a')) { editing = { id: ed.dataset.edit, part: ed.dataset.part }; draw(); return; }
  const nm = t.closest('[data-task]'); if (nm) { const x = M.db.tasks.get(nm.dataset.task); if (x) taskMenu(x); }
});

document.addEventListener('focusout', e => {
  if (e.target.id === 'ed') {
    const n = M.db.pages.get(e.target.dataset.id);
    const part = e.target.dataset.part;
    const val = e.target.value;
    editing = null;
    if (n && val !== M.textOf(n[part])) { const was = M.textOf(n[part]); M.setText(n, part, val); after(); toast('Saved', () => { M.setText(n, part, was); after(); }); }
    else draw();
  }
});
document.addEventListener('input', e => {
  if (e.target.id === 'pq') { paneQ = e.target.value; const pos = e.target.selectionStart; $('.pane').innerHTML = pane(); icons(); const n = $('#pq'); n.focus(); n.setSelectionRange(pos, pos); }
  if (e.target.id === 'tq') { taskQ = e.target.value; const pos = e.target.selectionStart; draw(); const n = $('#tq'); n.focus(); n.setSelectionRange(pos, pos); }
  if (e.target.id === 'ed') { e.target.style.height = Math.max(240, e.target.scrollHeight + 10) + 'px'; }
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
  if (e.key === 'Escape' && editing) { editing = null; draw(); }
});

// ---------- start ----------
function signInScreen() {
  $('#app').innerHTML = `<div class="signin"><img src="icon.png" alt=""><button id="go">Sign in with Google</button><div class="status">${esc(C.state.error || '')}</div></div>`;
  $('#go').onclick = async () => { try { await C.signIn(true); start(); } catch (e) { C.state.error = e.message; signInScreen(); } };
}

async function start() {
  readHash();
  const had = await C.loadLocal();
  if (had) draw();
  try {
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
start();
