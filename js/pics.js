/* global createImageBitmap */
// R230: pictures on pages. The page keeps "![](drive:<id>)"; the file sits in Drive (Inator Apps > Life-Inator >
// Pictures), the same place the phone puts them. Web addresses show as they are.
import { driveToken } from './cloud.js';
const API = 'https://www.googleapis.com/drive/v3/files', UP = 'https://www.googleapis.com/upload/drive/v3/files';
const urls = new Map(), busy = new Set();
async function g(url, opt = {}) {
  const r = await fetch(url, { ...opt, headers: { ...(opt.headers || {}), Authorization: 'Bearer ' + await driveToken() } });
  if (!r.ok) throw new Error(r.status + ' ' + (await r.text()).slice(0, 160));
  return r;
}
/** Fills every <img data-pic> in the page; a Drive picture is read once per visit. */
export function fill(root = document) {
  for (const img of root.querySelectorAll('img[data-pic]')) {
    const ref = img.dataset.pic;
    if (/^https?:/.test(ref)) { img.src = ref; continue; }
    if (!ref.startsWith('drive:')) continue;
    if (urls.has(ref)) { img.src = urls.get(ref); continue; }
    if (busy.has(ref)) continue;
    busy.add(ref);
    driveToken().then(t => { if (!t) throw new Error('no token'); return g(`${API}/${ref.slice(6)}?alt=media`); }).then(r => r.blob()).then(b => {
      urls.set(ref, URL.createObjectURL(b));
      document.querySelectorAll(`img[data-pic="${CSS.escape(ref)}"]`).forEach(x => { x.src = urls.get(ref); });
    }).catch(() => document.querySelectorAll(`img[data-pic="${CSS.escape(ref)}"]`).forEach(x => x.closest('figure') && x.closest('figure').classList.add('nopic'))).finally(() => busy.delete(ref));
  }
}
async function folder(name, parent) {
  const q = encodeURIComponent(`name='${name}' and mimeType='application/vnd.google-apps.folder' and trashed=false` + (parent ? ` and '${parent}' in parents` : " and 'root' in parents"));
  const r = await (await g(`${API}?q=${q}&fields=files(id)`)).json();
  if (r.files && r.files[0]) return r.files[0].id;
  const c = await (await g(API + '?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder', parents: parent ? [parent] : [] }) })).json();
  return c.id;
}
let picsFolder = localStorage.getItem('li.picsFolder');
/** Shrinks the picture (longest side 1400 px, JPEG, like the phone), saves it in Drive and gives "drive:<id>". */
export async function upload(file) {
  const bmp = await createImageBitmap(file);
  const sc = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * sc); cv.height = Math.round(bmp.height * sc);
  cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
  const jpg = await new Promise(res => cv.toBlob(res, 'image/jpeg', 0.82));
  if (!picsFolder) { picsFolder = await folder('Pictures', await folder('Life-Inator', await folder('Inator Apps'))); localStorage.setItem('li.picsFolder', picsFolder); }
  const d = new Date(), p = x => String(x).padStart(2, '0');
  const meta = { name: `picture-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.jpg`, parents: [picsFolder] };
  const fd = new FormData(); fd.append('metadata', new Blob([JSON.stringify(meta)], { type: 'application/json' })); fd.append('file', jpg);
  const f = await (await g(`${UP}?uploadType=multipart&fields=id`, { method: 'POST', body: fd })).json();
  urls.set('drive:' + f.id, URL.createObjectURL(jpg));
  return 'drive:' + f.id;
}
