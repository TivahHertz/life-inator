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
