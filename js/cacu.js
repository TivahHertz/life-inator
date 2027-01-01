// Cacu (her father): check-ins every few days and the things she paid for him (R96, R109-R126). Its settings are the
// phone's synced ones (c_settings, "cacu." keys), so a check-in on the phone counts here too (R155).
import { setting, setSetting } from './model.js';

export const DEFAULT_MSG = 'Oi pai, tudo bem? Como você está?';
export const DEFAULT_EMAIL = 'Hi Dad,\n\nHere are the things I paid for you:\n{full list}\n\nTotal: {total}\n\nLove, Tia';
export const DEFAULT_PAID = '{name} {date} {amount} paid';
export const DEFAULT_CHECKIN = 'Checked in with Cacu';

export const every = () => Math.max(1, Number(setting('cacu.every', 7)) || 7);
export const msg = () => setting('cacu.msg', DEFAULT_MSG);
export const email = () => setting('cacu.email', DEFAULT_EMAIL);
export const paidFormat = () => setting('cacu.paidTitle', DEFAULT_PAID);
export const currency = () => setting('cacu.currency', '$');
export const money = v => currency() + (v || 0).toFixed(2);
export const checkinTitle = () => setting('cacu.checkinTitle', DEFAULT_CHECKIN);
export const last = () => Number(setting('cacu.last', 0)) || 0;
const epochDay = t => { const d = new Date(t); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); };
/** Days since the last check-in, or -1 when there was none. */
export function daysSince() { const l = last(); return l ? epochDay(Date.now()) - epochDay(l) : -1; }
/** 880A: the Today button (and the orange bar icon) only when a check-in is due. */
export function due() { const d = daysSince(); return d < 0 || d >= every(); }
/** The check-in: her message goes to the clipboard (Signal opens on the phone only) and today counts as checked in. */
export function checkIn() {
  try { navigator.clipboard && navigator.clipboard.writeText(msg()); } catch (e) {}
  setSetting('cacu.last', Date.now());
}

// ---------- the things to pay back ----------
const AMOUNT = /[-:]?\s*(?:[$€£R]\$?\s*)?([0-9]+(?:[.,][0-9]{1,2})?)\s*$/;
/** R110: the amount comes from the end of the event's title. */
export function item(e) {
  const t = (e.title || '').trim(), m = t.match(AMOUNT);
  const it = { ev: e, key: (e.id || '') + '|' + e.start.getTime(), name: t || '(No title)', amount: 0, hasAmount: false, status: '', statusAt: 0 };
  if (m) { it.hasAmount = true; it.amount = parseFloat(m[1].replace(',', '.')) || 0; it.name = t.slice(0, m.index).trim() || t; }
  return it;
}
export function statuses() { try { return JSON.parse(setting('cacu.status', '{}')); } catch (e) { return {}; } }
export function setStatus(key, s, at) { const o = statuses(); if (!s) delete o[key]; else o[key] = { s, at }; setSetting('cacu.status', JSON.stringify(o)); }
/** R124: 200, not $200.00; 45.90 keeps its cents. No currency signs. */
export const plain = v => Math.abs(v - Math.round(v)) < 0.005 ? String(Math.round(v)) : v.toFixed(2);
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dd = n => String(n).padStart(2, '0');
const day = e => `${WD[e.start.getDay()]} ${dd(e.start.getDate())}/${dd(e.start.getMonth() + 1)}`;
const dot = e => `${dd(e.start.getDate())}.${dd(e.start.getMonth() + 1)}`;
/** R110: her email with {full list}, {list}, {total} and {count} filled in. */
export function fill(items) {
  let total = 0;
  const full = [], list = [];
  for (const it of items) { const am = it.hasAmount ? ': ' + money(it.amount) : ''; full.push(`- ${day(it.ev)} ${it.name}${am}`); list.push(`- ${it.name}${am}`); total += it.amount; }
  return email().replace('{full list}', full.join('\n')).replace('{list}', list.join('\n')).replace('{total}', money(total)).replace('{count}', String(items.length));
}
/** R112: the paid event's title from her format. */
export const paidTitle = it => paidFormat().replace('{name}', it.name).replace('{date}', dot(it.ev)).replace('{amount}', it.hasAmount ? plain(it.amount) : '').replace(/\s{2,}/g, ' ').trim();

export const NOT_ASKED = '', ASKED = 'asked', PAID = 'paid';
export const srcKey = () => setting('cacu.src', '');
export const askedKey = () => setting('cacu.askedCal', '');
export const paidStatusKey = () => setting('cacu.paidStatusCal', '');
export const paidKey = () => setting('cacu.paidCal', '');
export const byCalendar = () => !!(srcKey() && askedKey() && paidStatusKey());
export const MARK = /(Asked|Paid) on (\d{4}-\d{2}-\d{2})/g;
export const TOKEN = /Cacu #([a-z0-9]{8})/;
export const newToken = () => (Math.random().toString(36) + '00000000').replace(/[^a-z0-9]/g, '0').slice(2, 10);
export const dayWords = day;
