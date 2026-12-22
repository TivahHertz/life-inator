// Small Markdown reader for page text: headings, bullets, numbered lists, checkboxes, toggles (<details>), bold, italic, links, quotes.
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export function inline(s) {
  let h = esc(s);
  h = h.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, (m, t, u) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`);
  h = h.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (m, a, u) => `${a}<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
  // Same marks as the phone: <uu>double underline</uu> (= a task), <u>underline</u>, ~~struck~~.
  h = h.replace(/&lt;uu&gt;(.+?)&lt;\/uu&gt;/g, '<u class="dbl">$1</u>').replace(/&lt;u&gt;(.+?)&lt;\/u&gt;/g, '<u>$1</u>');
  h = h.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/__([^_]+)__/g, '<b>$1</b>').replace(/~~(.+?)~~/g, '<s>$1</s>').replace(/(^|[^*])\*([^*]+)\*/g, '$1<i>$2</i>');
  h = h.replace(/`([^`]+)`/g, '<code>$1</code>');
  return h;
}
/** Returns HTML; checkbox lines carry data-line so a tick can change the source. */
export function render(src) {
  const lines = (src || '').split('\n');
  let out = '', list = null;
  const close = () => { if (list) { out += `</${list}>`; list = null; } };
  lines.forEach((l, i) => {
    let m;
    if ((m = l.match(/^\s*[-*] \[( |x|X)\] (.*)$/))) {
      close();
      out += `<div class="ck${m[1] !== ' ' ? ' on' : ''}" data-line="${i}"><span class="bx"></span><span>${inline(m[2])}</span></div>`;
    } else if ((m = l.match(/^(#{1,3}) (.*)$/))) { close(); out += `<h${m[1].length + 1}>${inline(m[2])}</h${m[1].length + 1}>`; }
    else if ((m = l.match(/^\s*[-*] (.*)$/))) { if (list !== 'ul') { close(); out += '<ul>'; list = 'ul'; } out += `<li>${inline(m[1])}</li>`; }
    else if ((m = l.match(/^\s*\d+[.)] (.*)$/))) { if (list !== 'ol') { close(); out += '<ol>'; list = 'ol'; } out += `<li>${inline(m[1])}</li>`; }
    else if ((m = l.match(/^> ?(.*)$/))) { close(); out += `<blockquote>${inline(m[1])}</blockquote>`; }
    else if (/^---+$/.test(l.trim())) { close(); out += '<hr>'; }
    else if (!l.trim()) { close(); out += '<div class="sp"></div>'; }
    else { close(); out += `<p>${inline(l)}</p>`; }
  });
  close();
  return out;
}
export function toggleLine(src, i) {
  const lines = src.split('\n');
  lines[i] = lines[i].replace(/\[( |x|X)\]/, (m, c) => c === ' ' ? '[x]' : '[ ]');
  return lines.join('\n');
}
