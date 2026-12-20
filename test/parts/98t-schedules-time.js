// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * When a scheduled task is due (src/schedules/time.js): a one-time wall-clock time, every N minutes, the five fields of
 * Vixie cron, each read in the task's own time zone; the clocks going forward (a skipped time runs once, at the first
 * minute after the skip) and back (a repeated time runs at its first instant only); the fixed offset of each task; and
 * the next runs the windows show.
 */
const path = require('path');

module.exports = async ({ eq }) => {
  const t = require(path.join(__dirname, '..', '..', 'src', 'schedules', 'time.js'));
  const Z = (s) => Date.parse(s);
  const iso = (ms) => (ms ? new Date(ms).toISOString().replace('.000Z', 'Z') : ms);
  const LA = 'America/Los_Angeles';
  const cron = (c) => ({ type: 'cron', cron: c });
  const nexts = (s, tz, from, n) => { const out = []; let a = Z(from); for (let i = 0; i < n; i++) { a = t.nextSlot(s, tz, a); out.push(iso(a)); if (!a) break; } return out; };

  /* ── One time, every N minutes, cron ── */
  eq(iso(t.nextSlot({ type: 'at', at: '2026-12-21T09:03' }, LA, 0)), '2026-12-21T17:03:00Z', 'an at schedule is its wall-clock time in the task\'s zone');
  eq(t.nextSlot({ type: 'at', at: '2026-12-21T09:03' }, LA, Z('2026-12-21T17:03:00Z')), 0, 'and has no slot after it');
  eq(nexts({ type: 'every', minutes: 30, from: Z('2026-12-01T00:10:00Z') }, LA, '2026-12-01T00:10:00Z', 3), ['2026-12-01T00:40:00Z', '2026-12-01T01:10:00Z', '2026-12-01T01:40:00Z'],
    'every N minutes counts from its start');
  eq(iso(t.nextSlot({ type: 'every', minutes: 30 }, LA, Z('2026-12-01T00:00:00Z'), { anchor: Z('2026-11-30T23:45:00Z') })), '2026-12-01T00:15:00Z',
    'and from the anchor the caller gives when it has none');
  eq(nexts(cron('3 9 * * 1-5'), LA, '2026-12-18T18:00:00Z', 3), ['2026-12-21T17:03:00Z', '2026-12-22T17:03:00Z', '2026-12-23T17:03:00Z'],
    'a cron line runs at its minute and hour on the days it names, in the task\'s zone (weekdays: Friday evening to Monday)');
  eq(nexts(cron('3 9 * * 1-5'), 'Asia/Tokyo', '2026-12-18T18:00:00Z', 1), ['2026-12-21T00:03:00Z'], 'the same line in another zone runs at that zone\'s wall clock');
  eq(nexts(cron('*/20 1-2 * * *'), 'UTC', '2026-12-01T00:00:00Z', 4), ['2026-12-01T01:00:00Z', '2026-12-01T01:20:00Z', '2026-12-01T01:40:00Z', '2026-12-01T02:00:00Z'], 'steps and ranges');
  eq(nexts(cron('0 12 1 jan,jul *'), 'UTC', '2026-12-01T00:00:00Z', 2), ['2027-01-01T12:00:00Z', '2027-07-01T12:00:00Z'], 'names of months, and lists');
  eq([...t.parseCron('0 0 * * 5-7').dow].sort(), [0, 5, 6], 'a day of week 7 is Sunday');
  eq([...t.parseCron('0 0 * * SUN,mon').dow].sort(), [0, 1], 'names of days in either case');
  eq([t.parseCron('@hourly').times.length, t.parseCron('@daily').times, t.parseCron('@weekly').dow.has(0)], [24, [0], true], 'the @ shorthands');
  eq(t.parseCron('5 * * * *').times.slice(0, 2), [5, 65], 'a cron line\'s minutes of the day, sorted');

  /* ── Vixie's day of month and day of week ── */
  eq(nexts(cron('0 9 13 * 5'), 'UTC', '2027-02-01T00:00:00Z', 4).map((x) => x.slice(0, 10)), ['2027-02-05', '2027-02-12', '2027-02-13', '2027-02-19'],
    'a day of month and a day of week both restricted run on a day either names');
  eq(nexts(cron('0 9 13 * *'), 'UTC', '2027-02-01T00:00:00Z', 2).map((x) => x.slice(0, 10)), ['2027-02-13', '2027-03-13'], 'with the day of week *, the day of month alone');
  eq(nexts(cron('0 9 */2 * 5'), 'UTC', '2027-01-01T00:00:00Z', 3).map((x) => x.slice(0, 10)), ['2027-01-01', '2027-01-15', '2027-01-29'],
    'a day of month that starts with * makes both have to match, as in Vixie cron');

  /* ── The clocks going forward and back ── */
  eq(iso(t.nextSlot({ type: 'at', at: '2026-03-08T02:30' }, LA, 0)), '2026-03-08T10:00:00Z', 'a time the spring change skips runs at the first minute after the skip (03:00 PDT)');
  eq(nexts(cron('*/15 * * * *'), LA, '2026-03-08T09:40:00Z', 4), ['2026-03-08T09:45:00Z', '2026-03-08T10:00:00Z', '2026-03-08T10:15:00Z', '2026-03-08T10:30:00Z'],
    'the skipped hour\'s four times and 03:00 itself are one slot, run once');
  eq(nexts(cron('30 2 * * *'), LA, '2026-03-07T12:00:00Z', 2), ['2026-03-08T10:00:00Z', '2026-03-09T09:30:00Z'], 'a daily 02:30 runs at 03:00 on the day of the change, then at 02:30 again');
  eq(nexts(cron('30 1 * * *'), LA, '2026-11-01T07:00:00Z', 2), ['2026-11-01T08:30:00Z', '2026-11-02T09:30:00Z'], 'a time the autumn change repeats runs at its first instant only');
  eq(iso(t.nextSlot({ type: 'at', at: '2026-11-01T01:30' }, LA, 0)), '2026-11-01T08:30:00Z', 'and so does a one-time task at it');
  eq(nexts(cron('0 * * * *'), LA, '2026-11-01T07:30:00Z', 3), ['2026-11-01T08:00:00Z', '2026-11-01T10:00:00Z', '2026-11-01T11:00:00Z'],
    'an hourly task runs the repeated 01:00 once');
  eq(iso(t.nextSlot({ type: 'at', at: '2026-09-06T00:30' }, 'America/Santiago', 0)), '2026-09-06T04:00:00Z', 'a change at midnight skips to 01:00');
  eq(iso(t.nextSlot({ type: 'at', at: '2026-04-04T23:30' }, 'America/Santiago', 0)), '2026-04-05T02:30:00Z', 'and one back at midnight repeats 23:00 to 23:59 of the day before');
  eq(iso(t.nextSlot({ type: 'at', at: '2026-10-04T02:15' }, 'Australia/Lord_Howe', 0)), '2026-10-03T15:30:00Z', 'a change of half an hour');
  eq(iso(t.nextSlot(cron('15 6 * * *'), 'Asia/Kathmandu', Z('2026-12-01T00:00:00Z'))), '2026-12-01T00:30:00Z', 'a zone 5:45 ahead of UTC');
  eq(t.countSlots(cron('* * * * *'), LA, Z('2026-03-07T00:00:00Z'), Z('2026-03-09T00:00:00Z')), 2 * 24 * 60 + 1,
    'every minute that goes by is one slot across a spring change, the skipped hour folded into the change');
  eq(t.countSlots(cron('* * * * *'), LA, Z('2026-10-31T00:00:00Z'), Z('2026-11-02T00:00:00Z')), 2 * 24 * 60 + 1 - 60,
    'and the repeated hour of an autumn change is not counted twice');

  /* ── The last slot before a time, and how many fell between ── */
  eq(iso(t.lastSlot(cron('0 9 * * 1-5'), LA, Z('2026-12-20T05:00:00Z'))), '2026-12-18T17:00:00Z', 'the last slot at or before a time');
  eq(t.lastSlot(cron('0 9 * * 1-5'), LA, Z('2026-12-20T05:00:00Z'), { notBefore: Z('2026-12-19T00:00:00Z') }), 0, 'none when it is before the bound');
  eq(t.countSlots({ type: 'every', minutes: 10, from: Z('2026-12-01T00:00:00Z') }, 'UTC', Z('2026-12-01T00:10:00Z'), Z('2026-12-01T17:00:00Z')), 102, 'how many slots fell between two times');

  /* ── Far and never ── */
  eq(iso(t.nextSlot(cron('0 0 29 2 *'), 'UTC', Z('2026-01-01T00:00:00Z'))), '2028-02-29T00:00:00Z', 'a Feb 29 is found years ahead');
  eq(t.nextSlot(cron('0 0 30 2 *'), 'UTC', 0), 0, 'a line that names no day has no slot');

  /* ── What a schedule cannot be ── */
  eq([t.checkSchedule(cron('3 9 * * 1-5'), LA), t.checkSchedule({ type: 'every', minutes: 5 }, 'UTC'), t.checkSchedule({ type: 'at', at: '2026-12-21T09:03' }, 'UTC')], ['', '', ''],
    'the three kinds are valid schedules');
  const bad = [
    t.checkSchedule(cron('61 * * * *'), 'UTC'), t.checkSchedule(cron('* * *'), 'UTC'), t.checkSchedule(cron('@reboot'), 'UTC'), t.checkSchedule(cron('*/0 * * * *'), 'UTC'),
    t.checkSchedule({ type: 'at', at: '2026-02-30T00:00' }, 'UTC'), t.checkSchedule({ type: 'every', minutes: 0 }, 'UTC'), t.checkSchedule({ type: 'every', minutes: 1.5 }, 'UTC'),
    t.checkSchedule(cron('0 0 * * *'), 'Mars/Base'), t.checkSchedule({ type: 'weekly' }, 'UTC'),
  ];
  eq(bad.map((x) => typeof x === 'string' && x.length > 0), bad.map(() => true), 'a minute out of range, too few fields, @reboot, a step of 0, Feb 30, 0 or 1.5 minutes, an unknown zone or kind is refused with a reason');

  /* ── The offset of each task ── */
  const offs = ['a1b2c3d4e5f6', 'a1b2c3d4e5f7', '000000000000'].map((id) => t.offsetOf(id));
  eq([offs.every((o) => o >= 0 && o < t.OFFSET_MAX_MS && o % 1000 === 0), t.offsetOf('a1b2c3d4e5f6') === offs[0], new Set(offs).size > 1, t.OFFSET_MAX_MS <= 60000], [true, true, true, true],
    'each task has a fixed offset of whole seconds under a minute, taken from its id, which differs between ids');

  /* ── The next runs the windows show ── */
  const task = { id: 'a1b2c3d4e5f6', schedule: cron('3 9 * * 1-5'), tz: LA, createdAt: Z('2026-12-01T00:00:00Z') };
  const up = t.upcoming(task, Z('2026-12-18T18:00:00Z'), 3);
  eq([up.length, up.map((u) => iso(u.slot)), up.every((u) => u.at - u.slot === offs[0])], [3, ['2026-12-21T17:03:00Z', '2026-12-22T17:03:00Z', '2026-12-23T17:03:00Z'], true],
    'the next N runs, each its slot and the time it runs with the task\'s offset');
  eq(t.upcoming({ id: 'x', schedule: { type: 'at', at: '2026-12-21T09:03' }, tz: LA }, 0, 3).length, 1, 'a one-time task has one');

  /* The machine's own zone plays no part. */
  const was = process.env.TZ;
  process.env.TZ = 'Pacific/Kiritimati';
  const shifted = t.nextSlot(cron('3 9 * * 1-5'), LA, Z('2026-12-18T18:00:00Z'));
  if (was === undefined) delete process.env.TZ; else process.env.TZ = was;
  eq(iso(shifted), '2026-12-21T17:03:00Z', 'the machine\'s own time zone does not move a task\'s slots');
};
