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
  if (days[kind] || days.loading) return;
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
  } catch (e) { feed.error = e.message; }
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
  if (saved.loading) return;
  saved.loading = true;
  try {
    const q = encodeURIComponent(`'${FOLDER}' in parents and trashed=false and name='${SAVED}'`);
    const r = await (await g(`${API}?q=${q}&fields=files(id,name)`)).json();
    const f = (r.files || [])[0];
    saved.id = f ? f.id : null;
    saved.items = f ? ((await (await g(`${API}/${f.id}?alt=media`)).json()).items || []) : [];
    saved.loaded = true;
  } catch (e) { feed.error = e.message; }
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

const SKY = c => c === 0 ? ['Clear', 'sun'] : c <= 2 ? ['Partly cloudy', 'cloud-sun'] : c === 3 ? ['Cloudy', 'cloud'] : c === 45 || c === 48 ? ['Fog', 'cloud-fog']
  : c >= 51 && c <= 57 ? ['Drizzle', 'cloud-drizzle'] : c >= 61 && c <= 67 ? ['Rain', 'cloud-rain'] : c >= 71 && c <= 77 ? ['Snow', 'cloud-snow']
  : c >= 80 && c <= 82 ? ['Showers', 'cloud-rain'] : c >= 85 && c <= 86 ? ['Snow showers', 'cloud-snow'] : c >= 95 ? ['Thunderstorm', 'cloud-lightning'] : ['', 'cloud'];

/** Same place and numbers as the phone; fetched again when older than 30 minutes. */
export async function loadWeather() {
  const at = Number(localStorage.getItem('li.weatherAt') || 0);
  if (Date.now() - at < 30 * 60 * 1000 && weather.now) return false;
  try {
    const r = await (await fetch('https://api.open-meteo.com/v1/forecast?latitude=40.7831&longitude=-73.9712&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=America%2FNew_York&forecast_days=1')).json();
    const [sky, icon] = SKY(r.current.weather_code);
    weather.now = { temp: Math.round(r.current.temperature_2m), high: Math.round(r.daily.temperature_2m_max[0]), low: Math.round(r.daily.temperature_2m_min[0]), sky, icon };
    localStorage.setItem('li.weather', JSON.stringify(weather.now));
    localStorage.setItem('li.weatherAt', String(Date.now()));
    return true;
  } catch (e) { return false; }
}
