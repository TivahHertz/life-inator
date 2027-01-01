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

/** Calendars a profile needs besides the ticked ones. */
export function setMore(ids) { localStorage.setItem('li.cal.more', JSON.stringify(ids)); cal.events = new Map(); cal.from = cal.to = null; }
export const dayKey = d => d.toLocaleDateString('sv');

/** Loads the calendars once, then every shown calendar's events from `from` to `to` (Date). */
export async function load(from, to) {
  if (cal.loading) return;
  cal.loading = true;
  try {
    if (!cal.calendars.length) cal.calendars = (await g(`${API}/users/me/calendarList?maxResults=250`)).items || [];
    if (cal.from && cal.from <= from && cal.to >= to) return;
    const ids = [...new Set([...shownIds(), ...extraIds(), ...JSON.parse(localStorage.getItem('li.cal.more') || '[]')])];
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
/** The event as Google keeps it (reminders, guests, the series' rule). */
export async function getEvent(calId, id) { return send('GET', `${API}/calendars/${encodeURIComponent(calId)}/events/${encodeURIComponent(id)}`); }
function bodyOf(f) {
  // R105: links stay at the end of the description, one a line.
  const note = [f.note || '', ...(f.links || [])].filter(x => String(x).trim()).join('\n');
  const body = {
    summary: f.title, location: f.where || '', description: note,
    start: f.allDay ? { date: dayKey(f.start) } : { dateTime: local(f.start), timeZone: TZ },
    end: f.allDay ? { date: dayKey(new Date(f.end.getFullYear(), f.end.getMonth(), f.end.getDate() + 1)) } : { dateTime: local(f.end), timeZone: TZ },
  };
  // R99: any number of notifications (pop-up or email); none set = the calendar's own.
  if (f.rems) body.reminders = f.rems.length ? { useDefault: false, overrides: f.rems.map(([m, k]) => ({ method: k === 2 ? 'email' : 'popup', minutes: m })) } : { useDefault: true };
  // R103: guests by email.
  if (f.guests) body.attendees = f.guests.map(email => ({ email }));
  return body;
}
/** The rule with an end just before `before` (R225: the series stops there; earlier dates stay). */
function untilBefore(rule, before) {
  const u = new Date(before.getTime() - 1000).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  return rule.split(';').filter(x => !/^(UNTIL|COUNT)=/.test(x)).concat('UNTIL=' + u).join(';');
}
/**
 * f: {cal, id?, rec?, how?: 'this'|'following'|'all', title, allDay, start: Date, end: Date, where, note, links, rems, guests, rrule}.
 * One date of a repeating event changes only that date unless she picked This and following or All events (R225).
 */
export async function saveEvent(f) {
  const body = bodyOf(f);
  const base = `${API}/calendars/${encodeURIComponent(f.cal)}/events`;
  let r;
  if (f.rec && (f.how === 'all' || f.how === 'following')) {
    const m = await getEvent(f.cal, f.rec);
    const rule = ((m.recurrence || []).find(x => x.startsWith('RRULE:')) || 'RRULE:').slice(6);
    if (f.how === 'all') {
      // Same dates, her new times and words.
      const ms = m.start.date ? new Date(m.start.date + 'T00:00') : new Date(m.start.dateTime);
      const len = f.end - f.start, st = new Date(ms.getFullYear(), ms.getMonth(), ms.getDate(), f.start.getHours(), f.start.getMinutes());
      const b2 = bodyOf({ ...f, start: st, end: new Date(st.getTime() + len) });
      b2.recurrence = f.rrule ? ['RRULE:' + f.rrule] : m.recurrence;
      r = await send('PATCH', `${base}/${encodeURIComponent(f.rec)}`, b2);
    } else {
      await send('PATCH', `${base}/${encodeURIComponent(f.rec)}`, { recurrence: (m.recurrence || []).map(x => x.startsWith('RRULE:') ? 'RRULE:' + untilBefore(rule, f.origStart || f.start) : x) });
      body.recurrence = ['RRULE:' + (f.rrule || rule.split(';').filter(x => !/^COUNT=/.test(x)).join(';'))];
      r = await send('POST', base, body);
    }
  } else {
    if (!f.rec) body.recurrence = f.rrule ? ['RRULE:' + f.rrule] : [];
    r = f.id && !f.copy ? await send('PATCH', `${base}/${encodeURIComponent(f.id)}`, body) : await send('POST', base, body);
  }
  cal.events = new Map(); cal.from = cal.to = null;
  return r;
}
/** R225: this date and the ones after it go; earlier ones stay. how: 'this' | 'following' | 'all'. */
export async function deleteRepeating(e, how) {
  if (how === 'this' || !e.rec) return deleteEvent(e.cal, e.id);
  if (how === 'all') return deleteEvent(e.cal, e.rec);
  const m = await getEvent(e.cal, e.rec);
  const rule = ((m.recurrence || []).find(x => x.startsWith('RRULE:')) || 'RRULE:').slice(6);
  await send('PATCH', `${API}/calendars/${encodeURIComponent(e.cal)}/events/${encodeURIComponent(e.rec)}`, { recurrence: (m.recurrence || []).map(x => x.startsWith('RRULE:') ? 'RRULE:' + untilBefore(rule, e.start) : x) });
  cal.events = new Map(); cal.from = cal.to = null;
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

/** Events of some calendars over a time frame, apart from the calendar's own (the Cacu page, searches). */
export async function fetchEvents(ids, from, to) {
  if (!cal.calendars.length) cal.calendars = (await g(`${API}/users/me/calendarList?maxResults=250`)).items || [];
  const out = [];
  for (const id of ids) {
    let page = '';
    do {
      const r = await g(`${API}/calendars/${encodeURIComponent(id)}/events?singleEvents=true&orderBy=startTime&maxResults=2500&timeMin=${from.toISOString()}&timeMax=${to.toISOString()}${page ? '&pageToken=' + page : ''}`);
      for (const e of r.items || []) {
        if (e.status === 'cancelled') continue;
        const allDay = !!(e.start && e.start.date);
        out.push({ id: e.id, cal: id, title: e.summary || '(No title)', allDay, start: allDay ? new Date(e.start.date + 'T00:00') : new Date(e.start.dateTime), end: allDay ? new Date(e.end.date + 'T00:00') : new Date(e.end.dateTime), where: e.location || '', note: e.description || '', link: e.htmlLink, rec: e.recurringEventId || null, reminders: e.reminders || null });
      }
      page = r.nextPageToken || '';
    } while (page);
  }
  return out;
}
/** The phone keeps a calendar as "name|account"; the website finds the same calendar by its name (its account's calendars only). */
export function byKey(key) {
  if (!key) return null;
  const [name, acct] = String(key).split('|');
  const l = cal.calendars.filter(c => (c.summaryOverride || c.summary) === name || c.summary === name);
  return l.find(c => acct && (c.id === acct || (c.id || '').includes(acct))) || l[0] || null;
}
export const keyOf = c => (c.summary || '') + '|' + (c.primary ? c.id : (cal.calendars.find(x => x.primary) || {}).id || '');
