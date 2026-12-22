// The calendar on the website (owner): her Google calendars, read with the Google Calendar API.
// Weeks in rows of seven days, the events written in each day (Calendar-Inator's way), continuous scroll.
import { driveToken } from './cloud.js';

const API = 'https://www.googleapis.com/calendar/v3';
export const cal = { calendars: [], shown: null, events: new Map(), from: null, to: null, error: null, loading: false };

async function g(url) {
  const r = await fetch(url, { headers: { Authorization: 'Bearer ' + await driveToken() } });
  if (!r.ok) throw new Error(r.status + ' ' + (await r.text()).slice(0, 160));
  return r.json();
}

export function shownIds() {
  const saved = JSON.parse(localStorage.getItem('li.cals') || 'null');
  return saved || cal.calendars.filter(c => c.selected).map(c => c.id);
}
export function setShown(ids) { localStorage.setItem('li.cals', JSON.stringify(ids)); cal.events = new Map(); cal.from = cal.to = null; cal.error = null; }

/** Calendars Today's week shows besides the ones the calendar shows (per device, like the phone). */
export function extraIds() { return JSON.parse(localStorage.getItem('li.today.cals') || '[]'); }
export function setExtra(ids) { localStorage.setItem('li.today.cals', JSON.stringify(ids)); cal.events = new Map(); cal.from = cal.to = null; cal.error = null; }

export const dayKey = d => d.toLocaleDateString('sv');

/** Loads the calendars once, then every shown calendar's events from `from` to `to` (Date). */
export async function load(from, to) {
  if (cal.loading) return;
  cal.loading = true;
  try {
    if (!cal.calendars.length) cal.calendars = (await g(`${API}/users/me/calendarList?maxResults=250`)).items || [];
    if (cal.from && cal.from <= from && cal.to >= to) return;
    const ids = [...new Set([...shownIds(), ...extraIds()])];
    const by = new Map();
    for (const id of ids) {
      let page = '';
      do {
        const r = await g(`${API}/calendars/${encodeURIComponent(id)}/events?singleEvents=true&orderBy=startTime&maxResults=2500&timeMin=${from.toISOString()}&timeMax=${to.toISOString()}${page ? '&pageToken=' + page : ''}`);
        for (const e of r.items || []) {
          if (e.status === 'cancelled') continue;
          const allDay = !!(e.start && e.start.date);
          const s = allDay ? new Date(e.start.date + 'T00:00') : new Date(e.start.dateTime);
          const en = allDay ? new Date(e.end.date + 'T00:00') : new Date(e.end.dateTime);
          const ev = { id: e.id, cal: id, title: e.summary || '(No title)', allDay, start: s, end: en, where: e.location || '', note: e.description || '', link: e.htmlLink, rec: e.recurringEventId || null };
          // One entry for each day it covers.
          for (let d = new Date(s.getFullYear(), s.getMonth(), s.getDate()); d < en || dayKey(d) === dayKey(s); d.setDate(d.getDate() + 1)) {
            const k = dayKey(d);
            if (!by.has(k)) by.set(k, []);
            by.get(k).push(ev);
            if (!allDay && dayKey(d) === dayKey(en)) break;
          }
        }
        page = r.nextPageToken || '';
      } while (page);
    }
    for (const l of by.values()) l.sort((a, b) => (b.allDay - a.allDay) || a.start - b.start);
    cal.events = by; cal.from = from; cal.to = to; cal.error = null;
  } catch (e) { cal.error = e.message; }
  finally { cal.loading = false; }
}

export function time(d) {
  const h = d.getHours(), m = d.getMinutes();
  return (h % 12 || 12) + (m ? ':' + String(m).padStart(2, '0') : '') + (h < 12 ? ' AM' : ' PM');
}

// ---------- adding and changing events (her own calendars; the website asks Google for calendar.events) ----------
async function send(method, url, body) {
  const r = await fetch(url, { method, headers: { Authorization: 'Bearer ' + await driveToken(), 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error(r.status === 403 ? 'reconnect' : r.status + ' ' + (await r.text()).slice(0, 160));
  return method === 'DELETE' ? null : r.json();
}
const pad = n => String(n).padStart(2, '0');
const local = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;
/** f: {cal, id?, title, allDay, start: Date, end: Date, where, note, rrule}. Returns the saved event. */
export async function saveEvent(f) {
  const body = {
    summary: f.title, location: f.where || '', description: f.note || '',
    start: f.allDay ? { date: dayKey(f.start) } : { dateTime: local(f.start), timeZone: TZ },
    end: f.allDay ? { date: dayKey(new Date(f.end.getFullYear(), f.end.getMonth(), f.end.getDate() + 1)) } : { dateTime: local(f.end), timeZone: TZ },
  };
  // One date of a repeating event: change only that date, never the series.
  if (!f.rec) body.recurrence = f.rrule ? ['RRULE:' + f.rrule] : [];
  const base = `${API}/calendars/${encodeURIComponent(f.cal)}/events`;
  const r = f.id ? await send('PATCH', `${base}/${encodeURIComponent(f.id)}`, body) : await send('POST', base, body);
  cal.events = new Map(); cal.from = cal.to = null;
  return r;
}
export async function deleteEvent(calId, id) {
  await send('DELETE', `${API}/calendars/${encodeURIComponent(calId)}/events/${encodeURIComponent(id)}`);
  cal.events = new Map(); cal.from = cal.to = null;
}
/** The calendars she can write to, in the order she sees them; her own account's calendar first. */
export function writable() { return cal.calendars.filter(c => ['owner', 'writer'].includes(c.accessRole)).sort((a, b) => (b.primary ? 1 : 0) - (a.primary ? 1 : 0)); }
/** Regex search in chosen calendars over a time frame (empty = a year back and a year ahead). */
export async function search(re, ids, from, to) {
  const out = [];
  for (const id of ids) {
    let page = '';
    do {
      const r = await g(`${API}/calendars/${encodeURIComponent(id)}/events?singleEvents=true&orderBy=startTime&maxResults=2500&timeMin=${from.toISOString()}&timeMax=${to.toISOString()}${page ? '&pageToken=' + page : ''}`);
      for (const e of r.items || []) {
        if (e.status === 'cancelled') continue;
        if (!re.test((e.summary || '') + '\n' + (e.description || '') + '\n' + (e.location || ''))) continue;
        const allDay = !!(e.start && e.start.date);
        out.push({ id: e.id, cal: id, title: e.summary || '(No title)', allDay, start: allDay ? new Date(e.start.date + 'T00:00') : new Date(e.start.dateTime), end: allDay ? new Date(e.end.date + 'T00:00') : new Date(e.end.dateTime), where: e.location || '', note: e.description || '', link: e.htmlLink, rec: e.recurringEventId || null });
      }
      page = r.nextPageToken || '';
    } while (page);
  }
  return out.sort((a, b) => a.start - b.start);
}
