// Looks per device (never synced, like the phone): themes (9 colours, light or dark inside each, R57), text sizes
// (normal and big, R144), the E-ink look and Full refresh (R174), and her extra colours (R162).
const L = () => JSON.parse(localStorage.getItem('li.looks') || '{}');
export const SLOTS = ['Orange', 'Orange icons and lines', 'Faded orange', 'Lightest gray', 'Gray 1', 'Gray 2', 'Gray 3', 'Gray 4', 'Ticked boxes'];
export const DEFAULT = ['#F76E24', '#F76E24', '#FDE2D3', '#F1F1F1', '#D0D0D0', '#8C8C8C', '#7D7D7D', '#505050', '#4A4A4A'];
const DARK = ['#F76E24', '#F76E24', '#5A3824', '#303030', '#4A4A4A', '#8A8A8A', '#9A9A9A', '#ADADAD', '#8A8A8A'];
const VARS = ['--o', '--oi', '--ot', '--g6', '--g4', '--g2', '--faint', '--g1', '--chk'];
export const ORANGE_GROUP = [true, true, true, false, false, false, false, false, false];
export function get() {
  const x = { size: 100, big: 150, isBig: false, backAfter: 0, backAt: '', bigAt: 0, einkLook: false, fullRefresh: 0, themes: null, on: 0, extras: null, ...L() };
  // Before 3.4: one Dark setting and palettes. The Dark setting goes into the theme in use; palette colours become extra colours.
  if (!x.themes) x.themes = [{ name: 'Orange', c: [...DEFAULT], dark: x.theme === 'dark' }];
  if (!x.extras) x.extras = [...new Set((x.palettes || []).flatMap(p => p.colours || []).map(c => String(c).toUpperCase()))].filter(c => !DEFAULT.includes(c));
  return x;
}
export function set(patch) {
  const x = { ...get(), ...patch };
  if ('isBig' in patch) x.bigAt = patch.isBig ? Date.now() : 0;
  localStorage.setItem('li.looks', JSON.stringify(x)); apply();
}
export const theme = () => { const x = get(); return x.themes[Math.min(x.on, x.themes.length - 1)] || x.themes[0]; };
/** R144: big text goes back to normal after some hours or at a time she set. */
function backToNormal(x) {
  if (!x.isBig) return false;
  if (x.backAfter > 0 && x.bigAt && Date.now() - x.bigAt > x.backAfter * 36e5) return true;
  if (x.backAt && x.bigAt) { const [h, m] = x.backAt.split(':').map(Number); const t = new Date(); t.setHours(h, m, 0, 0); if (t.getTime() <= x.bigAt) t.setDate(t.getDate() + 1); if (Date.now() >= t.getTime()) return true; }
  return false;
}
export function apply() {
  let x = get();
  if (backToNormal(x)) { x.isBig = false; x.bigAt = 0; localStorage.setItem('li.looks', JSON.stringify(x)); }
  const th = theme(), root = document.documentElement;
  root.dataset.theme = th.dark ? 'dark' : '';
  // A colour she kept at its light default follows the dark theme's own.
  VARS.forEach((v, i) => root.style.setProperty(v, th.dark && (th.c[i] || DEFAULT[i]).toUpperCase() === DEFAULT[i] ? DARK[i] : th.c[i] || DEFAULT[i]));
  document.body && document.body.classList.toggle('eink', !!x.einkLook);
  const app = document.getElementById('app');
  const z = (x.isBig ? x.big : x.size) / 100;
  if (app) { app.style.zoom = String(z); app.style.height = (100 / z) + 'vh'; app.style.width = (100 / z) + 'vw'; }
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = th.dark ? '#202020' : '#ffffff';
}
/** R174: every so many page turns, the whole screen goes black and white once, which makes an e-ink screen refresh fully. */
let turns = 0;
export function pageTurn() {
  const x = get();
  if (!x.einkLook || !x.fullRefresh) return;
  if (++turns % x.fullRefresh) return;
  const f = document.createElement('div');
  f.style.cssText = 'position:fixed;inset:0;background:#000;z-index:99';
  document.body.appendChild(f);
  setTimeout(() => { f.style.background = '#fff'; setTimeout(() => f.remove(), 90); }, 90);
}
/** R11: a theme as text ("Orange: #F76E24" a line) and back. */
export const themeText = t => [`Name: ${t.name}`, `Dark: ${t.dark ? 'yes' : 'no'}`, ...SLOTS.map((s, i) => `${s}: ${t.c[i]}`)].join('\n');
export function themeFrom(text) {
  const t = { name: 'Imported', c: [...DEFAULT], dark: false };
  let found = 0;
  for (const line of String(text).split(/\r?\n/)) {
    const i = line.indexOf(':'); if (i < 0) continue;
    const k = line.slice(0, i).trim(), v = line.slice(i + 1).trim();
    if (/^name$/i.test(k)) t.name = v || t.name;
    else if (/^dark$/i.test(k)) t.dark = /^(yes|true|1)$/i.test(v);
    else { const j = SLOTS.findIndex(s => s.toLowerCase() === k.toLowerCase()); const m = /^#?([0-9a-f]{6})$/i.exec(v); if (j >= 0 && m) { t.c[j] = '#' + m[1].toUpperCase(); found++; } }
  }
  return found ? t : null;
}
