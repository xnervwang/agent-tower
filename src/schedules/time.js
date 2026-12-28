// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * When a scheduled task is due (src/schedules/scheduler.js): pure functions of a schedule, the task's time zone and an
 * instant, which the conversation host runs the tasks by and the windows show the next runs by. No editor API here.
 *
 * A schedule is one of
 *   { type: 'at', at: 'YYYY-MM-DDTHH:MM' }  once, at that wall-clock time (seconds may follow) in the task's zone
 *   { type: 'every', minutes, from }         every `minutes` minutes after the instant `from` (epoch ms), whatever the
 *                                            clocks of the zone do; without `from`, the anchor the caller gives
 *   { type: 'cron', cron }                   the five fields of Vixie cron (minute, hour, day of month, month, day of
 *                                            week; lists, ranges, steps, the names of months and days, 7 for Sunday,
 *                                            and @yearly, @monthly, @weekly, @daily, @hourly), read in the task's zone.
 *                                            As in Vixie cron, a day of the month and a day of the week that are both
 *                                            restricted (neither field starting with *) match a day either one names.
 *
 * Each time a schedule names is a slot, an instant in epoch milliseconds, and identifies one run of the task. The wall
 * clock of a zone is read with Intl (an IANA name, such as America/Los_Angeles), so a slot follows that zone however the
 * machine's own zone is set. Where the clocks of the zone go forward, a wall-clock time they skip names the first
 * instant after the skip, the change itself: several such times are one slot, run once. Where they go back, a time that
 * comes twice names its first instant only.
 *
 * A task runs offsetOf(its id) after each slot, a fixed few seconds under OFFSET_MAX_MS, so that tasks set for the same
 * minute do not all start at once.
 */
const crypto = require('crypto');

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
/* How far a cron schedule is looked at for its next or last slot: longer than the longest wait a valid line has, a
   Feb 29 alone, which 2100 skips. */
const HORIZON_DAYS = 8 * 366;
const OFFSET_MAX_MS = 45 * SECOND_MS;
const AT_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MACROS = Object.freeze({ '@yearly': '0 0 1 1 *', '@annually': '0 0 1 1 *', '@monthly': '0 0 1 * *', '@weekly': '0 0 * * 0',
  '@daily': '0 0 * * *', '@midnight': '0 0 * * *', '@hourly': '0 * * * *' });

/* One formatter per zone: making one costs far more than using it. */
const formats = new Map();
function formatOf(tz) {
  let f = formats.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric' });
    if (formats.size >= 64) formats.clear();
    formats.set(tz, f);
  }
  return f;
}

/* Whether `tz` is a time zone Intl knows. */
function zoneOk(tz) {
  if (typeof tz !== 'string' || !tz || tz.length > 64) return false;
  try { formatOf(tz); return true; } catch (_) { return false; }
}

/* The wall clock of zone `tz` at instant `ms`: { year, month, day, hour, minute, second }. */
function wallOf(ms, tz) {
  const out = { year: 0, month: 0, day: 0, hour: 0, minute: 0, second: 0 };
  for (const p of formatOf(tz).formatToParts(new Date(ms))) if (p.type in out) out[p.type] = Number(p.value);
  /* Some ICU versions write midnight as 24 even in the 23-hour cycle. */
  if (out.hour === 24) out.hour = 0;
  return out;
}

/* The wall clock of zone `tz` at instant `ms`, as the epoch milliseconds that UTC shows at that wall time. */
function wallMs(ms, tz) {
  const w = wallOf(ms, tz);
  return Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
}

/* How far zone `tz` is ahead of UTC at instant `ms`. */
function offsetAt(ms, tz) {
  const s = ms - (((ms % SECOND_MS) + SECOND_MS) % SECOND_MS);
  return wallMs(s, tz) - s;
}

/*
 * The instant at which zone `tz` shows wall time `local` (epoch milliseconds as UTC shows that wall time): of two, the
 * first; where the clocks skip it, the first instant after the skip.
 */
function instantOf(local, tz) {
  const a = local - offsetAt(local - DAY_MS, tz);
  const b = local - offsetAt(local + DAY_MS, tz);
  const hits = (a === b ? [a] : [a, b]).filter((c) => wallMs(c, tz) === local).sort((x, y) => x - y);
  if (hits.length) return hits[0];
  /* Between the two the wall clock jumps over `local`: the change is the first instant it shows a later time. */
  let lo = Math.min(a, b), hi = Math.max(a, b);
  while (hi - lo > SECOND_MS) {
    const mid = lo + Math.floor((hi - lo) / 2 / SECOND_MS) * SECOND_MS;
    if (wallMs(mid, tz) >= local) hi = mid; else lo = mid;
  }
  return hi;
}

/* ---------- the three kinds of schedule ---------- */

/* The wall time of an `at` schedule as epoch milliseconds that UTC shows at it, or NaN when it is not a valid one. */
function atLocal(text) {
  const m = AT_RE.exec(String(text || ''));
  if (!m) return NaN;
  const [y, mo, d, h, mi, s] = [m[1], m[2], m[3], m[4], m[5], m[6] || '0'].map(Number);
  const local = Date.UTC(y, mo - 1, d, h, mi, s);
  const back = new Date(local);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d || h > 23 || mi > 59 || s > 59) return NaN;
  return local;
}

/* One field of a cron line as the sorted values it allows; throws with the reason when it is not a valid one. */
function cronField(text, lo, hi, names, what) {
  const valueOf = (v) => {
    const n = names ? names.indexOf(String(v).toLowerCase()) : -1;
    if (n >= 0) return n + (names === MONTHS ? 1 : 0);
    if (!/^\d+$/.test(v)) throw new Error(`the ${what} field has "${v}"`);
    return Number(v);
  };
  const out = new Set();
  for (const part of String(text).split(',')) {
    const [range, step, more] = part.split('/');
    if (more !== undefined || !range) throw new Error(`the ${what} field has "${part}"`);
    let by = 1;
    if (step !== undefined) {
      if (!/^\d+$/.test(step) || Number(step) < 1) throw new Error(`the ${what} field has the step "${step}"`);
      by = Number(step);
    }
    let a, b;
    if (range === '*') { a = lo; b = hi; } else if (range.includes('-')) {
      const [x, y, z] = range.split('-');
      if (z !== undefined) throw new Error(`the ${what} field has "${range}"`);
      a = valueOf(x); b = valueOf(y);
    } else { a = valueOf(range); b = step !== undefined ? hi : a; }
    if (a < lo || b > hi || a > b) throw new Error(`the ${what} field has "${part}", outside ${lo}-${hi}`);
    for (let v = a; v <= b; v += by) out.add(v);
  }
  return [...out].sort((x, y) => x - y);
}

/* A cron line read: { minutes, hours, dom, months, dow, domStar, dowStar, times } (`times` the minutes of a day it
   names, sorted), or { error }. */
function parseCron(text) {
  let line = String(text || '').trim();
  if (MACROS[line.toLowerCase()]) line = MACROS[line.toLowerCase()];
  const f = line.split(/\s+/);
  if (f.length !== 5) return { error: `a cron schedule has five fields, not ${f[0] ? f.length : 0}` };
  try {
    const minutes = cronField(f[0], 0, 59, null, 'minute');
    const hours = cronField(f[1], 0, 23, null, 'hour');
    const dom = new Set(cronField(f[2], 1, 31, null, 'day of month'));
    const months = new Set(cronField(f[3], 1, 12, MONTHS, 'month'));
    const dow = new Set(cronField(f[4], 0, 7, DAYS, 'day of week').map((v) => (v === 7 ? 0 : v)));
    const times = [];
    for (const h of hours) for (const m of minutes) times.push(h * 60 + m);
    return { minutes, hours, dom, months, dow, domStar: f[2].startsWith('*'), dowStar: f[4].startsWith('*'), times };
  } catch (e) { return { error: e.message }; }
}

const crons = new Map();
function cronOf(text) {
  const k = String(text || '');
  let c = crons.get(k);
  if (!c) { c = parseCron(k); if (crons.size >= 256) crons.clear(); crons.set(k, c); }
  return c;
}

/* Whether cron `c` runs on civil day `dayNum` (days since 1970-01-01), by its month, day of month and day of week. */
function cronDay(c, dayNum) {
  const date = new Date(dayNum * DAY_MS);
  if (!c.months.has(date.getUTCMonth() + 1)) return false;
  const domHit = c.dom.has(date.getUTCDate()), dowHit = c.dow.has(date.getUTCDay());
  return c.domStar || c.dowStar ? domHit && dowHit : domHit || dowHit;
}

/* The slots of cron `c` on civil day `dayNum` in zone `tz`, ascending and each once. */
function daySlots(c, dayNum, tz) {
  if (!cronDay(c, dayNum)) return [];
  const start = dayNum * DAY_MS;
  /* A day the clocks do not change on, nor within half a day of it, has one offset all through. */
  const o1 = offsetAt(start - 14 * HOUR_MS, tz), o2 = offsetAt(start + DAY_MS + 14 * HOUR_MS, tz);
  if (o1 === o2) return c.times.map((t) => start + t * MINUTE_MS - o1);
  const out = [];
  for (const t of c.times) {
    const i = instantOf(start + t * MINUTE_MS, tz);
    if (!out.length || i > out[out.length - 1]) out.push(i);
  }
  return out;
}

const dayOfLocal = (local) => Math.floor(local / DAY_MS);
const periodOf = (s) => Math.floor(Number(s && s.minutes)) * MINUTE_MS;
const anchorOf = (s, anchor) => (Number.isFinite(Number(s && s.from)) && Number(s.from) > 0 ? Number(s.from) : Number(anchor) || 0);

/* Why `schedule` with zone `tz` is not one a task can have, or '' when it is. */
function checkSchedule(schedule, tz) {
  if (!zoneOk(tz)) return `"${String(tz || '').slice(0, 64)}" is not a time zone`;
  const s = schedule && typeof schedule === 'object' ? schedule : {};
  if (s.type === 'at') return Number.isFinite(atLocal(s.at)) ? '' : `"${String(s.at || '').slice(0, 40)}" is not a time of the form YYYY-MM-DDTHH:MM`;
  if (s.type === 'every') {
    const m = Number(s.minutes);
    if (!Number.isInteger(m) || m < 1 || m > 366 * 24 * 60) return 'every needs a whole number of minutes from 1';
    if (s.from !== undefined && !(Number.isFinite(Number(s.from)) && Number(s.from) > 0)) return 'every has a start that is not an instant';
    return '';
  }
  if (s.type === 'cron') {
    if (typeof s.cron !== 'string' || s.cron.length > 200) return 'a cron schedule is a line of five fields';
    const c = cronOf(s.cron);
    return c.error || '';
  }
  return 'a schedule is at, every or cron';
}

/* The first slot of `schedule` in zone `tz` after instant `after`, or 0 when there is none. opts.anchor stands in for
   an every schedule's `from`. */
function nextSlot(schedule, tz, after, { anchor = 0 } = {}) {
  if (checkSchedule(schedule, tz)) return 0;
  const s = schedule;
  if (s.type === 'at') { const at = instantOf(atLocal(s.at), tz); return at > after ? at : 0; }
  if (s.type === 'every') {
    const from = anchorOf(s, anchor), p = periodOf(s);
    if (!(from > 0)) return 0;
    return from + Math.max(1, Math.floor((after - from) / p) + 1) * p;
  }
  const c = cronOf(s.cron);
  const first = dayOfLocal(wallMs(after, tz)) - 1;
  for (let dn = first; dn <= first + HORIZON_DAYS; dn++) {
    for (const i of daySlots(c, dn, tz)) if (i > after) return i;
  }
  return 0;
}

/* The last slot of `schedule` at or before instant `until` and not before `notBefore`, or 0 when there is none. */
function lastSlot(schedule, tz, until, { anchor = 0, notBefore = 0 } = {}) {
  if (checkSchedule(schedule, tz) || until < notBefore) return 0;
  const s = schedule;
  if (s.type === 'at') { const at = instantOf(atLocal(s.at), tz); return at <= until && at >= notBefore ? at : 0; }
  if (s.type === 'every') {
    const from = anchorOf(s, anchor), p = periodOf(s);
    const k = Math.floor((until - from) / p);
    const slot = from + k * p;
    return from > 0 && k >= 1 && slot >= notBefore ? slot : 0;
  }
  const c = cronOf(s.cron);
  const last = dayOfLocal(wallMs(until, tz)) + 1;
  const stop = notBefore > 0 ? dayOfLocal(wallMs(notBefore, tz)) - 1 : last - HORIZON_DAYS;
  for (let dn = last; dn >= stop; dn--) {
    const slots = daySlots(c, dn, tz);
    for (let k = slots.length - 1; k >= 0; k--) {
      if (slots[k] > until) continue;
      return slots[k] >= notBefore ? slots[k] : 0;
    }
  }
  return 0;
}

/* How many slots of `schedule` fall from instant `from` to instant `to`, both included. */
function countSlots(schedule, tz, from, to, { anchor = 0 } = {}) {
  if (checkSchedule(schedule, tz) || to < from) return 0;
  const s = schedule;
  if (s.type === 'at') { const at = instantOf(atLocal(s.at), tz); return at >= from && at <= to ? 1 : 0; }
  if (s.type === 'every') {
    const a = anchorOf(s, anchor), p = periodOf(s);
    if (!(a > 0)) return 0;
    const lo = Math.max(1, Math.ceil((from - a) / p)), hi = Math.floor((to - a) / p);
    return Math.max(0, hi - lo + 1);
  }
  const c = cronOf(s.cron);
  let n = 0;
  const last = dayOfLocal(wallMs(to, tz)) + 1;
  for (let dn = Math.max(dayOfLocal(wallMs(from, tz)) - 1, last - HORIZON_DAYS); dn <= last; dn++) {
    for (const i of daySlots(c, dn, tz)) if (i >= from && i <= to) n++;
  }
  return n;
}

/* The fixed time task `id` runs after each of its slots. */
function offsetOf(id) {
  const h = crypto.createHash('sha256').update(String(id || '')).digest();
  return (h.readUInt32BE(0) % (OFFSET_MAX_MS / SECOND_MS)) * SECOND_MS;
}

/* The next `n` runs of task `task` ({ id, schedule, tz, createdAt }) after instant `after`: [{ slot, at }], `at` the
   slot with the task's offset, which is when it runs. For the windows' list and form. */
function upcoming(task, after, n = 3) {
  const t = task && typeof task === 'object' ? task : {};
  const off = offsetOf(t.id);
  const out = [];
  let from = Number(after) - off;
  while (out.length < Math.max(0, Math.min(Number(n) || 0, 100))) {
    const slot = nextSlot(t.schedule, t.tz, from, { anchor: t.createdAt });
    if (!slot) break;
    out.push({ slot, at: slot + off });
    from = slot;
  }
  return out;
}

module.exports = { zoneOk, wallOf, wallMs, offsetAt, instantOf, atLocal, parseCron, checkSchedule, nextSlot, lastSlot, countSlots, offsetOf, upcoming,
  OFFSET_MAX_MS, HORIZON_DAYS, MINUTE_MS, DAY_MS, MACROS };
