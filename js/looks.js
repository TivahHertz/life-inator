// Looks per device (never synced, like the phone): theme, text size, e-ink tuning of each app colour, palettes.
const L = () => JSON.parse(localStorage.getItem('li.looks') || '{}');
export function get() { return { theme: 'light', size: 100, big: 150, isBig: false, tune: {}, palettes: [{ name: 'App colours', colours: ['#F76E24', '#FBD5BD', '#FDE4D0', '#161616', '#7D7D7D', '#B2B2B2', '#D0D0D0', '#EBEBEB'] }], ...L() }; }
export function set(patch) { localStorage.setItem('li.looks', JSON.stringify({ ...get(), ...patch })); apply(); }

// The colours she can tune: name, CSS variable, light value, dark value.
export const TUNABLE = [['Orange', '--o', '#F76E24', '#F76E24'], ['Faded orange', '--ot', '#FDE2D3', '#5A3824'], ['Text', '--ink', '#161616', '#DADADA'], ['Gray text', '--mu', '#7D7D7D', '#9A9A9A'], ['Lines', '--ln', '#D0D0D0', '#4A4A4A'], ['Light lines', '--ln2', '#E8E8E8', '#363636'], ['Fill', '--fill', '#F4F4F4', '#303030'], ['Rings and bars', '--track', '#E6E6E6', '#444444']];

function hexToHsl(h) {
  const n = parseInt(h.slice(1), 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  let hh = 0, s = 0;
  if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); hh = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; hh /= 6; }
  return [hh, s, l];
}
function hslToHex(h, s, l) {
  const f = n => { const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); return Math.round(c * 255).toString(16).padStart(2, '0'); };
  return '#' + f(0) + f(8) + f(4);
}
/** One two-way Lightness line (402 A: -50 darker ... +50 lighter) and Vibrancy for colours. */
export function tuned(hex, t) {
  if (!t) return hex;
  let [h, s, l] = hexToHsl(hex);
  const lt = (t.l || 0) / 100, vb = (t.v || 0) / 100;
  l = lt >= 0 ? l + (1 - l) * lt : l * (1 + lt);
  s = Math.max(0, Math.min(1, vb >= 0 ? s + (1 - s) * vb : s * (1 + vb)));
  return hslToHex(h, s, Math.max(0, Math.min(1, l)));
}
export function apply() {
  const x = get(), root = document.documentElement;
  root.dataset.theme = x.theme === 'dark' ? 'dark' : '';
  for (const [, v, lt, dk] of TUNABLE) root.style.setProperty(v, tuned(x.theme === 'dark' ? dk : lt, x.tune[v]));
  const app = document.getElementById('app');
  const z = (x.isBig ? x.big : x.size) / 100;
  if (app) { app.style.zoom = String(z); app.style.height = (100 / z) + 'vh'; app.style.width = (100 / z) + 'vw'; }
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = x.theme === 'dark' ? '#262626' : '#ffffff';
}
