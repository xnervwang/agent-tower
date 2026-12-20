// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the Scheduled tasks view and its form take from the scheduler's core: when a schedule falls due, this machine's
 * stable id, and the writer stamp every file under <base>/schedules/ carries. The scheduler itself runs in the
 * conversation host and works out its own times there; a window needs them only to show the next runs of a task the
 * user is still writing, and to stamp the one file it writes (enabled.js). Every file of the view requires these from
 * here and nowhere else.
 *
 *   FORMAT                              the format number of the scheduler's files this build knows
 *   nextRuns(task, { from, count })     the next `count` times (epoch ms, after `from`) that task.schedule falls due
 *                                       in task.tz, earliest first: [] for a schedule it cannot read or one that will
 *                                       not fall due again. `at` is a wall time in the zone; `every` counts from
 *                                       task.createdAt (from `from` when it has none); `cron` is five fields with
 *                                       vixie's reading of a day: when both day fields are restricted, either matching
 *                                       is enough. A wall time the clocks skip in spring falls due at the first minute
 *                                       after the gap, once; one they repeat in autumn, at its first occurrence only.
 *   scheduleError(schedule, tz)         why a schedule or zone cannot be used, '' when it can
 *   cronError(text)                     why five-field cron text cannot be read, '' when it can
 *   zoneOk(tz)                          whether Intl knows the IANA zone
 *   wallOf(ms, tz)                      { y, mo, d, h, mi, s, dow } of an instant in a zone, null for an unknown zone
 *   wallToEpoch({ y, mo, d, h, mi }, tz) the first instant with that wall time (the end of the gap for a skipped one)
 *   machineId()                         Linux's /etc/machine-id, macOS's IOPlatformUUID, Windows' MachineGuid, else
 *                                       the host name of dirs.js; read once
 *   writerOf(now)                       { build, version, installed, pid, procStart, machine, at } of this window
 *
 * No editor API here.
 */
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const FORMAT = 1;
const MINUTE = 60000;
const DAY = 86400000;
/* How far a cron schedule is followed for its next time: long enough for 29 February with a weekday. */
const CRON_SPAN_MS = 8 * 366 * DAY;

const formats = new Map();
function formatOf(tz) {
  if (formats.has(tz)) return formats.get(tz);
  let f = null;
  try {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric', weekday: 'short' });
  } catch (_) { f = null; }
  if (formats.size > 100) formats.clear();
  formats.set(tz, f);
  return f;
}

const zoneOk = (tz) => typeof tz === 'string' && tz.length > 0 && tz.length <= 100 && !!formatOf(tz);

const WEEKDAYS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
function wallOf(ms, tz) {
  const f = zoneOk(tz) ? formatOf(tz) : null;
  if (!f || !Number.isFinite(ms)) return null;
  const p = {};
  for (const x of f.formatToParts(new Date(ms))) p[x.type] = x.value;
  return { y: Number(p.year), mo: Number(p.month), d: Number(p.day), h: Number(p.hour) % 24, mi: Number(p.minute), s: Number(p.second), dow: WEEKDAYS[p.weekday] };
}

/* A wall time read as if it were UTC, which orders wall times and steps through them without a zone. */
const asUtc = (w) => Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi);
const sameMinute = (a, b) => !!a && a.y === b.y && a.mo === b.mo && a.d === b.d && a.h === b.h && a.mi === b.mi;
/* How far the zone's wall clock is ahead of UTC at `ms`, to the minute. */
const offsetAt = (ms, tz) => { const t = Math.floor(ms / MINUTE) * MINUTE; return asUtc(wallOf(t, tz)) - t; };

function wallToEpoch(w, tz) {
  if (!zoneOk(tz)) return NaN;
  const base = asUtc(w);
  /* A zone's offset changes at most once in a day, so the offsets a day either side are the two a wall time can have. */
  const tries = [...new Set([offsetAt(base - DAY, tz), offsetAt(base + DAY, tz), offsetAt(base, tz)])].map((o) => base - o).sort((a, b) => a - b);
  const exact = tries.filter((t) => sameMinute(wallOf(t, tz), w));
  if (exact.length) return exact[0];
  /* Skipped in spring: the first minute whose wall time is past it. */
  let lo = tries[0], hi = tries[tries.length - 1];
  if (lo === hi) return lo;
  while (hi - lo > MINUTE) {
    const mid = lo + Math.floor((hi - lo) / MINUTE / 2) * MINUTE;
    if (asUtc(wallOf(mid, tz)) >= base) hi = mid; else lo = mid;
  }
  return asUtc(wallOf(lo, tz)) >= base ? lo : hi;
}

/* ── cron ── */
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const FIELDS = [
  { name: 'minute', min: 0, max: 59 },
  { name: 'hour', min: 0, max: 23 },
  { name: 'day of month', min: 1, max: 31 },
  { name: 'month', min: 1, max: 12, names: MONTHS, base: 1 },
  { name: 'day of week', min: 0, max: 7, names: DAYS, base: 0 },
];

function fieldOf(text, spec) {
  const out = new Set();
  const num = (s) => {
    const low = s.toLowerCase();
    if (spec.names && spec.names.includes(low)) return spec.names.indexOf(low) + spec.base;
    if (!/^\d{1,2}$/.test(s)) throw new Error(`"${s}" is not a number in the ${spec.name} field`);
    const n = Number(s);
    if (n < spec.min || n > spec.max) throw new Error(`${n} is outside ${spec.min}-${spec.max} in the ${spec.name} field`);
    return n;
  };
  for (const part of text.split(',')) {
    const m = /^([^/]+)(?:\/(\d{1,2}))?$/.exec(part);
    if (!m) throw new Error(`"${part}" cannot be read in the ${spec.name} field`);
    const step = m[2] === undefined ? 1 : Number(m[2]);
    if (!(step >= 1)) throw new Error(`the step in "${part}" must be 1 or more`);
    let lo, hi;
    if (m[1] === '*') { lo = spec.min; hi = spec.max; } else if (m[1].includes('-')) {
      const [a, b] = m[1].split('-');
      lo = num(a); hi = num(b);
      if (lo > hi) throw new Error(`the range "${m[1]}" runs backwards in the ${spec.name} field`);
    } else { lo = num(m[1]); hi = m[2] === undefined ? lo : spec.max; }
    for (let v = lo; v <= hi; v += step) out.add(spec.name === 'day of week' && v === 7 ? 0 : v);
  }
  return out;
}

function parseCron(text) {
  const parts = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length !== 5) throw new Error(`a cron schedule has 5 fields (minute hour day month weekday), not ${parts.length}`);
  const [minute, hour, dom, month, dow] = parts.map((p, i) => fieldOf(p, FIELDS[i]));
  return { minute, hour, dom, month, dow, domStar: parts[2].startsWith('*'), dowStar: parts[4].startsWith('*') };
}

function cronError(text) { try { parseCron(text); return ''; } catch (e) { return e.message; } }

function dayMatches(c, y, mo, d) {
  const dow = new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
  const byDate = c.dom.has(d), byDay = c.dow.has(dow);
  return c.domStar || c.dowStar ? byDate && byDay : byDate || byDay;
}

function cronRuns(c, tz, from, count) {
  const out = [];
  const start = wallOf(from, tz);
  if (!start) return out;
  let t = asUtc(start) + MINUTE;
  const end = t + CRON_SPAN_MS;
  while (out.length < count && t < end) {
    const d = new Date(t);
    const y = d.getUTCFullYear(), mo = d.getUTCMonth() + 1, day = d.getUTCDate(), h = d.getUTCHours(), mi = d.getUTCMinutes();
    if (!c.month.has(mo)) { t = Date.UTC(y, mo, 1); continue; }
    if (!dayMatches(c, y, mo, day)) { t = Date.UTC(y, mo - 1, day + 1); continue; }
    if (!c.hour.has(h)) { t = Date.UTC(y, mo - 1, day, h + 1); continue; }
    if (!c.minute.has(mi)) { t += MINUTE; continue; }
    const at = wallToEpoch({ y, mo, d: day, h, mi }, tz);
    if (at > from && (!out.length || at > out[out.length - 1])) out.push(at);
    t += MINUTE;
  }
  return out;
}

/* 'YYYY-MM-DDTHH:MM' as a wall time, or null. */
function wallText(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(s || ''));
  if (!m) return null;
  const w = { y: Number(m[1]), mo: Number(m[2]), d: Number(m[3]), h: Number(m[4]), mi: Number(m[5]) };
  const back = new Date(asUtc(w));
  return back.getUTCFullYear() === w.y && back.getUTCMonth() + 1 === w.mo && back.getUTCDate() === w.d && w.h < 24 && w.mi < 60 ? w : null;
}

function scheduleError(schedule, tz) {
  if (!zoneOk(tz)) return `"${String(tz || '')}" is not a time zone this machine knows`;
  const s = schedule && typeof schedule === 'object' ? schedule : {};
  if (s.type === 'at') return wallText(s.at) ? '' : 'the time is not a date and time (YYYY-MM-DDTHH:MM)';
  if (s.type === 'every') return Number.isInteger(s.minutes) && s.minutes >= 1 && s.minutes <= 525600 ? '' : 'the interval is a whole number of minutes, 1 or more';
  if (s.type === 'cron') return cronError(s.cron);
  return 'the schedule has no type this version reads';
}

function nextRuns(task, { from = Date.now(), count = 3 } = {}) {
  const t = task && typeof task === 'object' ? task : {};
  const s = t.schedule;
  if (scheduleError(s, t.tz) || !(count > 0)) return [];
  if (s.type === 'at') { const at = wallToEpoch(wallText(s.at), t.tz); return at > from ? [at] : []; }
  if (s.type === 'every') {
    const step = s.minutes * MINUTE;
    const anchor = Number(t.createdAt) > 0 ? Number(t.createdAt) : from;
    const k = anchor > from ? 0 : Math.floor((from - anchor) / step) + 1;
    return Array.from({ length: count }, (_, i) => anchor + (k + i) * step);
  }
  return cronRuns(parseCron(s.cron), t.tz, from, count);
}

/* ── this machine and this window ── */
let machine = null;
function machineId({ platform = process.platform, read = (f) => fs.readFileSync(f, 'utf8'), run = (cmd, args) => cp.execFileSync(cmd, args, { encoding: 'utf8', timeout: 2000, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }), fresh = false } = {}) {
  if (machine !== null && !fresh) return machine;
  let id = '';
  try {
    if (platform === 'linux') id = read('/etc/machine-id').trim();
    else if (platform === 'darwin') id = (/"IOPlatformUUID"\s*=\s*"([^"]+)"/.exec(run('/usr/sbin/ioreg', ['-rd1', '-c', 'IOPlatformExpertDevice'])) || [])[1] || '';
    else if (platform === 'win32') id = (/MachineGuid\s+REG_SZ\s+(\S+)/.exec(run('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'])) || [])[1] || '';
  } catch (_) { id = ''; }
  if (!/^[A-Za-z0-9-]{8,64}$/.test(id)) id = require('../agent-host/dirs').hostName();
  if (!fresh) machine = id;
  return id;
}

let own = null;
function writerOf(now = Date.now()) {
  if (!own) {
    const root = path.join(__dirname, '..', '..');
    let version = '', build = '', installed = 0, procStart = null;
    try { version = String(require('../../package.json').version || ''); } catch (_) { version = ''; }
    try { build = require('../agent-host/remote').windowBuild(); } catch (_) { build = ''; }
    try { installed = Number(require('../build-order').buildOrder(root).installed) || 0; } catch (_) { installed = 0; }
    try { procStart = require('../supervisors/proc-start').startOf(process.pid); } catch (_) { procStart = null; }
    own = { build, version, installed, pid: process.pid, procStart, machine: machineId() };
  }
  return { ...own, at: now };
}

module.exports = { FORMAT, nextRuns, scheduleError, cronError, zoneOk, wallOf, wallToEpoch, wallText, machineId, writerOf };
