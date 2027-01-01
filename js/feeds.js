// Today's feeds on the website (owner): the newest today-*.json and news-*.json the daily runs write to Drive's
// "Life-Inator feeds" folder (the same files the phone reads), and the weather the phone shows (Open-Meteo).
import { driveToken } from './cloud.js';

const FOLDER = '1PhpIdylWPiouiBUhxlExYGWB9zK9jr7h';
const API = 'https://www.googleapis.com/drive/v3/files';
export const feed = { today: null, news: null, loaded: false, loading: false, error: null };
export const weather = { now: JSON.parse(localStorage.getItem('li.weather') || 'null') };

async function g(url) {
  const r = await fetch(url, { headers: { Authorization: 'Bearer ' + await driveToken() } });
  if (!r.ok) throw new Error(r.status + ' ' + (await r.text()).slice(0, 160));
  return r;
}

export async function load() {
  if (feed.loading || feed.loaded) return;
  feed.loading = true;
  try {
    const q = encodeURIComponent(`'${FOLDER}' in parents and trashed=false and (name contains 'today-' or name contains 'news-')`);
    const r = await (await g(`${API}?q=${q}&fields=files(id,name)&pageSize=400`)).json();
    let t = null, n = null;
    for (const f of r.files || []) {
      if (!f.name.endsWith('.json')) continue;
      if (f.name.startsWith('today-') && (!t || f.name > t.name)) t = f;
      if (f.name.startsWith('news-') && (!n || f.name > n.name)) n = f;
    }
    if (t) feed.today = await (await g(`${API}/${t.id}?alt=media`)).json();
    if (n) feed.news = await (await g(`${API}/${n.id}?alt=media`)).json();
    feed.loaded = true; feed.error = null;
  } catch (e) { feed.error = e.message; }
  finally { feed.loading = false; }
}

// ---------- every day's files (the News and Email pages, long-press on their titles) ----------
export const days = { news: null, today: null, files: new Map(), loading: false };
/** The dates that have a file, newest first. */
export async function loadDays(kind) {
  if (days[kind] || days.loading || Date.now() - ((days.fail || {})[kind] || 0) < 60000) return;
  days.loading = true;
  try {
    const q = encodeURIComponent(`'${FOLDER}' in parents and trashed=false and name contains '${kind}-'`);
    const r = await (await g(`${API}?q=${q}&fields=files(id,name)&pageSize=1000`)).json();
    const best = new Map();
    for (const f of r.files || []) {
      if (!f.name.startsWith(kind + '-') || !f.name.endsWith('.json')) continue;
      const d = f.name.slice(kind.length + 1, kind.length + 11);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
      if (!best.has(d) || f.name > best.get(d).name) best.set(d, f);
    }
    days[kind] = [...best.entries()].sort((a, b) => b[0] < a[0] ? -1 : 1).map(([d, f]) => ({ date: d, id: f.id, data: null }));
  } catch (e) { feed.error = e.message; days.fail = { ...(days.fail || {}), [kind]: Date.now() }; }
  finally { days.loading = false; }
}
export async function loadDay(item) {
  if (item.data || item.loading) return;
  item.loading = true;
  try { item.data = await (await g(`${API}/${item.id}?alt=media`)).json(); } catch (e) { item.data = {}; }
  item.loading = false;
}

// ---------- saved news (her bookmark on an article) ----------
// Kept in Drive ("saved-news.json" in the feeds folder), so the phone can read the same list (2.7).
const SAVED = 'saved-news.json';
export const saved = { items: [], id: null, loaded: false, loading: false };
const keyOf = o => (o.title || '') + '|' + ((sources(o)[0] || {}).link || '');
export async function loadSaved() {
  if (saved.loading || Date.now() - (saved.failAt || 0) < 60000) return;
  saved.loading = true;
  try {
    const q = encodeURIComponent(`'${FOLDER}' in parents and trashed=false and name='${SAVED}'`);
    const r = await (await g(`${API}?q=${q}&fields=files(id,name)`)).json();
    const f = (r.files || [])[0];
    saved.id = f ? f.id : null;
    saved.items = f ? ((await (await g(`${API}/${f.id}?alt=media`)).json()).items || []) : [];
    saved.loaded = true;
  } catch (e) { feed.error = e.message; saved.failAt = Date.now(); }
  finally { saved.loading = false; }
}
export function isSaved(o) { const k = keyOf(o); return saved.items.some(x => keyOf(x) === k); }
/** Saves or takes off one article (reads the file first, so the phone's changes stay). */
export async function toggleSaved(o) {
  await loadSaved();
  const k = keyOf(o);
  if (saved.items.some(x => keyOf(x) === k)) saved.items = saved.items.filter(x => keyOf(x) !== k);
  else saved.items.unshift({ title: o.title, what: o.what || '', section: o.section || null, sources: sources(o), saved: new Date().toLocaleDateString('sv') });
  const body = JSON.stringify({ items: saved.items });
  const tok = await driveToken();
  if (saved.id) {
    const r = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${saved.id}?uploadType=media`, { method: 'PATCH', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body });
    if (!r.ok) throw new Error(r.status + '');
  } else {
    const b = 'li' + Date.now();
    const multi = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: SAVED, parents: [FOLDER], mimeType: 'application/json' })}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${b}--`;
    const r = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'multipart/related; boundary=' + b }, body: multi });
    if (!r.ok) throw new Error(r.status + '');
    saved.id = (await r.json()).id;
  }
}

export const list = (o, k) => (o && Array.isArray(o[k]) ? o[k] : []);
export function neboState() {
  const n = feed.today && feed.today.nebo;
  if (!n) return 'none';
  return n.state || 'none';
}
/** News sources: v2 "sources" [{name, link}], else v1 "source" + "link". */
export function sources(item) {
  if (Array.isArray(item.sources)) return item.sources;
  if (item.source || item.link) return [{ name: item.source || 'Source', link: item.link }];
  return [];
}

// ---------- weather: the phone's own (Weather.java): the next hours count, gusts and rain, night icons, alerts ----------
function rank(c) { return c >= 95 ? 9 : (c >= 71 && c <= 77) || c === 85 || c === 86 ? 8 : (c >= 61 && c <= 67) || (c >= 80 && c <= 82) ? 7 : c >= 51 && c <= 57 ? 6 : c === 45 || c === 48 ? 5 : c === 3 ? 3 : c === 1 || c === 2 ? 2 : 1; }
/** R231: the word on the card and her picked icon. */
export function sky(c, gust = 0, rain = 0) {
  const windy = gust >= 50, stormWind = gust >= 60;
  if (c >= 95) return ['Thunderstorm', 'cloud-lightning'];
  if ([56, 57, 66, 67].includes(c)) return ['Freezing rain', 'cloud-hail'];
  if (c === 75 || c === 86) return ['Heavy snow', 'snowman'];
  if (c === 71 || c === 77 || c === 85) return ['Light snow', 'snowflake-small'];
  if (c === 73) return ['Snow', 'snowflake'];
  const heavyRain = c === 65 || c === 82 || rain >= 7.6;
  const anyRain = (c >= 51 && c <= 55) || (c >= 61 && c <= 65) || (c >= 80 && c <= 82);
  if (anyRain && (heavyRain || stormWind) && (windy || c === 82)) return ['Storm', 'cloud-rain-wind'];
  if (heavyRain) return ['Heavy rain', 'cloud-rain-wind'];
  if (c === 63 || c === 81) return ['Rain', 'rain-lines'];
  if (anyRain) return ['Light rain', 'rain-light'];
  if (stormWind) return ['Strong wind', 'wind'];
  if (c === 45 || c === 48) return ['Fog', 'fog-lines'];
  if (c === 3) return ['Cloudy', 'cloud'];
  if (c === 1 || c === 2) return ['Partly cloudy', 'cloud-sun'];
  if (c === 0) return ['Sunny', 'sun-rays'];
  return ['', 'cloud'];
}
const night = i => i === 'sun' || i === 'sun-rays' ? 'moon-star' : i === 'cloud-sun' ? 'cloud-moon' : i === 'cloud-rain' || i === 'cloud-drizzle' ? 'cloud-moon-rain' : i === 'heat' ? 'flame' : i;
function alertSky(alerts) {
  for (const a of alerts) { const l = a.toLowerCase(); if (l.includes('tornado')) return ['Tornado', 'tornado']; if (l.includes('hurricane') || l.includes('tropical storm')) return ['Hurricane', 'tornado']; }
  for (const a of alerts) {
    const l = a.toLowerCase();
    if (l.includes('blizzard')) return ['Heavy snow', 'snowman'];
    if (l.includes('flood')) return ['Flood', 'waves'];
    if (l.includes('heat')) return ['Extreme heat', 'flame'];
    if (l.includes('extreme cold') || l.includes('wind chill') || l.includes('cold weather')) return ['Extreme cold', 'thermometer-snowflake'];
    if (l.includes('air quality') || l.includes('smoke')) return ['Bad air', 'triangle-alert'];
  }
  return null;
}
async function alertsNow() {
  try {
    const r = await (await fetch('https://api.weather.gov/alerts/active?point=40.7831,-73.9712', { headers: { Accept: 'application/geo+json' } })).json();
    const out = new Set();
    for (const f of r.features || []) {
      const ev = (f.properties || {}).event || '', l = ev.toLowerCase();
      if (/flood|thunder|storm|hurricane|tornado|snow|winter|blizzard|ice|heat|air quality|wind/.test(l)) out.add(ev.length > 1 ? ev[0] + ev.slice(1).toLowerCase() : ev);
    }
    return [...out];
  } catch (e) { return null; }
}
/** Same place and numbers as the phone; fetched again when older than 30 minutes. */
export async function loadWeather() {
  const at = Number(localStorage.getItem('li.weatherAt') || 0);
  if (Date.now() - at < 30 * 60 * 1000 && weather.now && weather.now.v === 2) return false;
  try {
    const o = await (await fetch('https://api.open-meteo.com/v1/forecast?latitude=40.7831&longitude=-73.9712&current=temperature_2m,weather_code,is_day,wind_speed_10m,wind_gusts_10m&hourly=weather_code,precipitation,wind_gusts_10m&forecast_hours=3&daily=temperature_2m_max,temperature_2m_min&timezone=America%2FNew_York&forecast_days=1')).json();
    const cur = o.current, hr = o.hourly || {};
    let code = cur.weather_code, gust = cur.wind_gusts_10m || 0, rain = 0;
    (hr.weather_code || []).slice(0, 3).forEach(k => { if (k >= 0 && rank(k) > rank(code)) code = k; });
    (hr.wind_gusts_10m || []).slice(0, 3).forEach(g => { gust = Math.max(gust, g || 0); });
    (hr.precipitation || []).slice(0, 3).forEach(p => { rain = Math.max(rain, p || 0); });
    let [s, icon] = sky(code, gust, rain);
    if (cur.is_day === 0) icon = night(icon);
    const al = await alertsNow();
    const alerts = al == null ? ((weather.now && weather.now.alerts) || []) : al;
    const big = alertSky(alerts); if (big) [s, icon] = big;
    weather.now = { v: 2, temp: Math.round(cur.temperature_2m), high: Math.round(o.daily.temperature_2m_max[0]), low: Math.round(o.daily.temperature_2m_min[0]), sky: s, icon, alerts };
    localStorage.setItem('li.weather', JSON.stringify(weather.now));
    localStorage.setItem('li.weatherAt', String(Date.now()));
    return true;
  } catch (e) { return false; }
}

// ---------- named files in the feeds folder (news-settings.json, Claudinei.json, the paused flag, mail-rules.json) ----------
const ids = new Map();
async function idOf(name) {
  if (ids.has(name)) return ids.get(name);
  const q = encodeURIComponent(`'${FOLDER}' in parents and trashed=false and name='${name.replace(/'/g, "\\'")}'`);
  const r = await (await g(`${API}?q=${q}&fields=files(id,name,modifiedTime)&orderBy=modifiedTime desc`)).json();
  const f = (r.files || [])[0];
  ids.set(name, f ? f.id : null);
  return f ? f.id : null;
}
/** The file's text, or null when it isn't there. */
export async function readNamed(name) {
  const id = await idOf(name);
  if (!id) return null;
  return (await g(`${API}/${id}?alt=media`)).text();
}
export async function readJson(name) { const t = await readNamed(name); if (t == null) return null; try { return JSON.parse(t); } catch (e) { return null; } }
/** Writes the whole file (makes it when it isn't there). */
export async function writeNamed(name, text, type = 'application/json') {
  const tok = await driveToken(), id = await idOf(name);
  if (id) {
    const r = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media`, { method: 'PATCH', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': type }, body: text });
    if (!r.ok) throw new Error(r.status + '');
    return;
  }
  const b = 'li' + Date.now();
  const multi = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [FOLDER], mimeType: type })}\r\n--${b}\r\nContent-Type: ${type}\r\n\r\n${text}\r\n--${b}--`;
  const r = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'multipart/related; boundary=' + b }, body: multi });
  if (!r.ok) throw new Error(r.status + '');
  ids.set(name, (await r.json()).id);
}

// ---------- news groups (R189-R197): the phone uploads news-settings.json; the website reads and writes the same file ----------
export const BREAKING = 'Breaking news';
const breakingGroup = () => ({ id: 'breaking', name: BREAKING, icon: 'siren', on: true, highlight: true, notify: true, articles: 3, ask: '', follow: [], muted: [] });
function seedNews() {
  const d = { groups: [breakingGroup()], trusted: [], muted: [] };
  [['US', 'flag'], ['New York City', 'building-2'], ['Brasil', 'flag'], ['International', 'globe']].forEach(([n, i], k) => d.groups.push({ id: 'g' + (k + 1), name: n, icon: i, on: true, highlight: false, notify: false, articles: 5, ask: '', follow: [{ type: 'subject', value: n }], muted: [] }));
  return d;
}
export const news = { data: JSON.parse(localStorage.getItem('li.newsSettings') || 'null') || seedNews(), loaded: false };
function normNews(o) {
  const d = { groups: [], trusted: [], muted: (o.muted || []).filter(w => String(w).trim()) };
  (o.groups || []).forEach((x, i) => x && d.groups.push({ id: x.id || 'g' + i, name: x.name || '', icon: x.icon || null, on: x.on !== false, highlight: !!x.highlight, notify: !!x.notify, articles: Math.max(1, x.articles || 5), ask: x.ask || '', follow: (x.follow || []).filter(f => f && String(f.value || '').trim()), muted: (x.muted || []).filter(w => String(w).trim()) }));
  (o.trusted || []).forEach(x => x && String(x.name || '').trim() && d.trusted.push({ name: x.name.trim(), role: x.role || 'narrative', trust: Math.max(1, Math.min(3, x.trust || 2)) }));
  if (!d.groups.some(g => g.name.toLowerCase() === BREAKING.toLowerCase())) d.groups.unshift(breakingGroup());
  return d;
}
export async function loadNews() {
  try { const o = await readJson('news-settings.json'); if (o) { news.data = normNews(o); localStorage.setItem('li.newsSettings', JSON.stringify(news.data)); } } catch (e) { /* keeps the last copy */ } news.loaded = true;
}
export async function saveNews() {
  localStorage.setItem('li.newsSettings', JSON.stringify(news.data));
  await writeNamed('news-settings.json', JSON.stringify({ v: 1, ...news.data, updated: Date.now() }, null, 1));
}
export const groupFor = topic => news.data.groups.find(g => g.name && g.name.toLowerCase() === String(topic || '').toLowerCase()) || null;
export function newsOrder(items) {
  const out = [BREAKING, ...news.data.groups.filter(g => g.name && g.name.toLowerCase() !== BREAKING.toLowerCase()).map(g => g.name)];
  const low = new Set(out.map(s => s.toLowerCase()));
  for (const o of items) { const t = (o && o.topic) || ''; if (t && !low.has(t.toLowerCase())) { low.add(t.toLowerCase()); out.push(t); } }
  out.push('');
  return out;
}
export function muted(g, item) {
  const text = ((item.title || '') + ' ' + (item.what || '')).toLowerCase();
  return news.data.muted.concat(g ? g.muted : []).some(w => w && text.includes(String(w).toLowerCase()));
}
/** R203: every file in the feeds folder, newest first, for Settings > Drive folders. */
export async function listFolder() {
  const q = encodeURIComponent(`'${FOLDER}' in parents and trashed=false`);
  const r = await (await g(`${API}?q=${q}&fields=files(id,name,modifiedTime)&orderBy=modifiedTime desc&pageSize=400`)).json();
  return r.files || [];
}
