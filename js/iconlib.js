// R134/R205: her own icons, shared by every Inator app through Drive (Inator Apps > Icons). SVG icons are kept as
// "name.svg.txt" (one line in the phone's icon format); PNG icons as the picture. Also the phone's default icons.
import { driveToken } from './cloud.js';
import { ICONS } from './icons.js';

export const DEFAULT_ICON = Object.fromEntries([
  ['Home', 'house'], ['Admin', 'landmark'], ['Life', 'person-standing'], ['Special interests', 'sparkles'], ['Work', 'briefcase'],
  ['Inbox', 'inbox'], ['Brain dump', 'brain'], ['Finance', 'wallet'], ['Daily briefing', 'newspaper'],
  ['Home Organizing', 'boxes'], ['Home organizing', 'boxes'], ['Papers', 'files'], ['Bureaucracy', 'landmark'],
  ['Autism And ADHD', 'brain'], ['Life management', 'list-checks'], ['Friends and family', 'users'],
  ['Health', 'heart-pulse'], ['Journal', 'notebook-pen'], ['General Journal', 'notebook-pen'], ['ND journal', 'brain'],
  ['Medical Journal', 'heart-pulse'], ['Craft', 'scissors'], ['Geek', 'atom'], ['Study', 'graduation-cap'],
  ['Activism', 'megaphone'], ['Paid work', 'palette'], ['Kitchen', 'cooking-pot'], ['Living Room', 'sofa'],
  ['Bathroom', 'bath'], ['Studio', 'palette'], ['House management', 'house-list'], ['house management', 'house-list'], ['Bedroom', 'bed'],
  ['Laundry', 'washing-machine'], ['Automations', 'tasker'], ['AUTOMATIONS', 'tasker'], ['Android', 'android'], ['Raspberry Pi Console', 'cpu'],
  ['Crochet', 'yarn-tail'], ['Embroidery', 'needle-thread'], ['Sewing', 'scissors'], ['Graphology', 'signature'],
  ['The Red Project', 'star'], ['Book Club', 'book-open'], ['Other study', 'book'], ['Red Org', 'star'],
  ['Blue Org', 'flag'], ['Hotline', 'phone-call'], ['Watch', 'watch'], ['Phone', 'smartphone'], ['me', 'user'], ['Interest', 'telescope'], ['Living room', 'sofa'], ['Nail Studio', 'palette'], ['Claude', 'bot'], ['Claudinei', 'bot'], ['Life-Inator App', 'android'],
  ['Home Assistant', 'house-plug'], ['Morning routine', 'sun'], ['Night routine', 'moon'], ['Week routine', 'calendar-days'],
  ['Rent', 'key-round'], ['Family', 'users'], ['Azzy', 'user'], ['Kristy', 'user'], ['Nadia', 'user'], ['Carol', 'user'],
]);

/** The phone's Ux.icon(node). */
export function nodeIcon(n, isProject) {
  if (n.icon) return n.icon;
  const d = DEFAULT_ICON[n.name];
  if (d) return d;
  if (n.name && / [Aa]pp$/.test(n.name)) return 'android';
  if (isProject) return 'folder';
  if (n.is === 'journal') return 'notebook-pen';
  if (n.is === 'day') return 'calendar';
  if (n.is === 'section') return 'layers';
  return 'file-text';
}

const API = 'https://www.googleapis.com/drive/v3/files';
const urls = new Map(JSON.parse(localStorage.getItem('li.icons.cache') || '[]'));
export const lib = { mine: JSON.parse(localStorage.getItem('li.icons.mine') || '[]'), loaded: false };

/** A picture (data: URL) for an own icon, when it's here; svg icons are drawn from their line. */
export function own(name) {
  if (urls.has(name)) return urls.get(name);
  return null;
}
function line2svg(line) {
  const out = [];
  for (const el of line.split('|')) {
    const [k, ...v] = el.trim().split(/\s+/);
    const a = el.trim().slice(k.length).trim();
    if (k === 'p') out.push(`<path d="${a}"/>`);
    else if (k === 'c') out.push(`<circle cx="${v[0]}" cy="${v[1]}" r="${v[2]}"/>`);
    else if (k === 'e') out.push(`<ellipse cx="${v[0]}" cy="${v[1]}" rx="${v[2]}" ry="${v[3]}"/>`);
    else if (k === 'l') out.push(`<line x1="${v[0]}" y1="${v[1]}" x2="${v[2]}" y2="${v[3]}"/>`);
    else if (k === 'r') out.push(`<rect x="${v[0]}" y="${v[1]}" width="${v[2]}" height="${v[3]}" rx="${v[4] || 0}" ry="${v[5] || v[4] || 0}"/>`);
    else if (k === 'y') out.push(`<polyline points="${v.join(' ')}"/>`);
    else if (k === 'g') out.push(`<polygon points="${v.join(' ')}"/>`);
  }
  return out.join('');
}
/** Reads Inator Apps > Icons (and From Claudinei) once: svg lines join the icon set, pngs become pictures. */
export async function load() {
  if (lib.loaded || lib.loading) return false;
  lib.loading = true;
  let changed = false;
  try {
    const tok = await driveToken(); if (!tok) return false;
    const h = { Authorization: 'Bearer ' + tok };
    const find = async (name, parent) => { const q = encodeURIComponent(`name='${name}' and '${parent}' in parents and trashed=false and mimeType='application/vnd.google-apps.folder'`); const r = await (await fetch(`${API}?q=${q}&fields=files(id)`, { headers: h })).json(); return (r.files || [])[0] && r.files[0].id; };
    const top = await find('Inator Apps', 'root'); if (!top) return false;
    const f = await find('Icons', top); if (!f) return false;
    const q = encodeURIComponent(`'${f}' in parents and trashed=false`);
    const r = await (await fetch(`${API}?q=${q}&fields=files(id,name,mimeType)&pageSize=500`, { headers: h })).json();
    for (const x of r.files || []) {
      const name = x.name.endsWith('.svg.txt') ? x.name.slice(0, -8) : /\.png$/i.test(x.name) ? 'png:' + x.name : null;
      if (!name) continue;
      if (!lib.mine.includes(name)) { lib.mine.push(name); changed = true; }
      if (name.startsWith('png:')) {
        if (urls.has(name)) continue;
        const b = await (await fetch(`${API}/${x.id}?alt=media`, { headers: h })).blob();
        const u = await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(b); });
        urls.set(name, u); changed = true;
      } else if (!ICONS[name]) {
        const t = (await (await fetch(`${API}/${x.id}?alt=media`, { headers: h })).text()).trim();
        const body = t.includes('\t') ? t.split('\t')[1] : t;
        ICONS[name] = line2svg(body); changed = true;
      }
    }
    localStorage.setItem('li.icons.mine', JSON.stringify(lib.mine));
    try { localStorage.setItem('li.icons.cache', JSON.stringify([...urls.entries()])); } catch (e) {}
    lib.loaded = true;
  } catch (e) { /* icons stay as they were */ }
  finally { lib.loading = false; }
  return changed;
}
