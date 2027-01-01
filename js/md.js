// Markdown as the phone shows it (Md.java, 3.4): # ## ### headings (three sizes, R233), "> " toggles with the indented
// lines under them inside, ">> " quotes (R218), - [ ] boxes, - * + bullets and 1. numbers (indented = nested), ---
// lines, | tables |, ![caption](picture) (R230), [links](url), **bold**, *italic*, ~~struck~~, `code`, <u>underline</u>,
// <uu>double underline</uu> (= a task), ==highlight== and <font color="#RRGGBB">colour</font> (R218).
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const open = new Set(JSON.parse(localStorage.getItem('li.mdOpen') || '[]'));
export function toggleOpen(k) { if (!open.delete(k)) open.add(k); localStorage.setItem('li.mdOpen', JSON.stringify([...open].slice(-400))); }
export function inline(s) {
  let h = esc(s);
  h = h.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, (m, t, u) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`);
  h = h.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (m, a, u) => `${a}<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
  h = h.replace(/&lt;uu&gt;(.+?)&lt;\/uu&gt;/g, '<u class="dbl">$1</u>').replace(/&lt;u&gt;(.+?)&lt;\/u&gt;/g, '<u>$1</u>');
  h = h.replace(/&lt;font color=&quot;#([0-9A-Fa-f]{6})&quot;&gt;(.+?)&lt;\/font&gt;/g, '<span style="color:#$1">$2</span>');
  h = h.replace(/==(?=\S)(.+?)(?<=\S)==/g, '<mark>$1</mark>');
  h = h.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/__([^_]+)__/g, '<b>$1</b>').replace(/~~(.+?)~~/g, '<s>$1</s>').replace(/(^|[^*\w])\*(?=\S)([^*\n]+?)\*(?!\w)/g, '$1<i>$2</i>').replace(/(^|[^_\w])_(?=\S)([^_\n]+?)_(?!\w)/g, '$1<i>$2</i>');
  h = h.replace(/`([^`]+)`/g, '<code>$1</code>');
  return h;
}
const indentOf = l => { let n = 0; for (const c of l) { if (c === ' ') n++; else if (c === '\t') n += 4; else break; } return n; };
function tree(lines) {
  const top = [], stack = [];
  lines.forEach((raw, i) => {
    const text = raw.trim();
    const ln = { i, text, indent: !text && stack.length ? stack[stack.length - 1].indent + 1 : indentOf(raw), kids: [] };
    while (stack.length && stack[stack.length - 1].indent >= ln.indent) stack.pop();
    (stack.length ? stack[stack.length - 1].kids : top).push(ln);
    if (/^>(?!>)\s?(.*)$/.test(text)) stack.push(ln);
  });
  return top;
}
function table(rows) {
  const cells = r => r.replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
  const body = rows.filter(r => !/^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/.test(r));
  return `<div class="mdt"><table>${body.map((r, k) => `<tr>${cells(r).map(c => k === 0 ? `<th>${inline(c)}</th>` : `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</table></div>`;
}
function add(list, path) {
  let out = '', blank = 0;
  for (let k = 0; k < list.length; k++) {
    const ln = list[k], t = ln.text, pad = ln.indent ? ` style="margin-left:${Math.min(8, Math.floor(ln.indent / 2)) * 22}px"` : '';
    if (!t) { if (++blank === 1 && out) out += '<div class="sp"></div>'; continue; }
    blank = 0;
    let m;
    if (t.startsWith('|')) { const rows = [t]; while (k + 1 < list.length && list[k + 1].text.startsWith('|')) rows.push(list[++k].text); out += table(rows); continue; }
    if ((m = t.match(/^!\[(.*?)\]\((\S+?)\)$/))) { out += `<figure class="mdpic"><img data-pic="${esc(m[2])}" alt="">${m[1].trim() ? `<figcaption>${inline(m[1])}</figcaption>` : ''}</figure>`; continue; }
    if ((m = t.match(/^(#{1,3})\s+(.*)$/))) { out += `<h${m[1].length + 1}>${inline(m[2])}</h${m[1].length + 1}>` + ln.kids.map(x => `<p>${inline(x.text)}</p>`).join(''); continue; }
    if ((m = t.match(/^>>\s?(.*)$/))) { out += `<blockquote${pad}>${inline(m[1])}</blockquote>` + ln.kids.map(x => `<p>${inline(x.text)}</p>`).join(''); continue; }
    if ((m = t.match(/^>(?!>)\s?(.*)$/))) {
      const key = path + '/' + ln.i + ':' + m[1], on = open.has(key);
      out += `<div class="mdtog"${pad}><button class="mdth" data-mdtog="${esc(key)}"><svg class="lucide" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="${on ? 'm6 9 6 6 6-6' : 'm9 18 6-6-6-6'}"/></svg><b>${inline(m[1])}</b></button>${on ? `<div class="mdti">${add(ln.kids, key)}</div>` : ''}</div>`;
      continue;
    }
    if ((m = t.match(/^[-*+]\s+\[([ xX])\](\s+(.*))?$/))) { out += `<div class="ck${m[1] !== ' ' ? ' on' : ''}" data-line="${ln.i}"${pad}><span class="bx"></span><span>${inline(m[3] || '')}</span></div>`; continue; }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) { out += '<hr>'; continue; }
    if ((m = t.match(/^[-*+]\s+(.*)$/))) { out += `<div class="mdli"${pad}><span class="dot">•</span><span>${inline(m[1])}</span></div>`; continue; }
    if ((m = t.match(/^(\d+[.)])\s+(.*)$/))) { out += `<div class="mdli"${pad}><span class="num">${m[1]}</span><span>${inline(m[2])}</span></div>`; continue; }
    out += `<p${pad}>${inline(t)}</p>`;
  }
  return out;
}
/** Returns HTML; checkbox lines carry data-line so a tick can change the source. */
export function render(src, path = '') { return add(tree((src || '').split('\n')), path); }
export function toggleLine(src, i) {
  const lines = src.split('\n');
  lines[i] = lines[i].replace(/\[( |x|X)\]/, (m, c) => c === ' ' ? '[x]' : '[ ]');
  return lines.join('\n');
}
