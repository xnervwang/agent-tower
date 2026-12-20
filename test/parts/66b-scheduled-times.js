// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The scheduler's times as the Scheduled tasks form shows them (src/scheduled-tasks/from-core.js): a time once, every N
 * minutes and five-field cron, each in the task's own zone; vixie's reading of the two day fields; the clocks going
 * forward and back; what cannot be read and why; this machine's id and the writer stamp.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const core = require(path.join(root, 'src', 'scheduled-tasks', 'from-core.js'));
  const LA = 'America/Los_Angeles';
  const iso = (ms) => new Date(ms).toISOString().slice(0, 16);
  const runs = (schedule, tz, from, count = 3, extra = {}) => core.nextRuns({ schedule, tz, ...extra }, { from, count }).map(iso);
  const cron = (text, tz, from, count) => runs({ type: 'cron', cron: text }, tz, from, count);
  /* Saturday 19 December 2026, 12:00 in Los Angeles. */
  const SAT = Date.UTC(2026, 11, 19, 20, 0);

  /* ── The presets of the form ── */
  eq(cron('3 * * * *', LA, SAT), ['2026-12-19T20:03', '2026-12-19T21:03', '2026-12-19T22:03'], 'every hour at minute 3');
  eq(cron('3 9 * * *', LA, SAT), ['2026-12-20T17:03', '2026-12-21T17:03', '2026-12-22T17:03'], 'every day at 09:03 in the task\'s zone, not this machine\'s');
  eq(cron('3 9 * * 1-5', LA, SAT), ['2026-12-21T17:03', '2026-12-22T17:03', '2026-12-23T17:03'], 'weekdays skip the weekend');
  eq(cron('30 8 * * 4', LA, SAT, 2), ['2026-12-24T16:30', '2026-12-31T16:30'], 'weekly on Thursday');
  eq(cron('3 9 * * *', 'Asia/Tokyo', SAT, 1), ['2026-12-20T00:03'], 'the same line in another zone falls due at its own 09:03');
  eq(cron('0 12 * * *', LA, SAT, 1), ['2026-12-20T20:00'], 'a time equal to `from` is not the next one');

  /* ── Cron fields ── */
  eq(cron('*/20 9-10 * * *', LA, SAT, 4), ['2026-12-20T17:00', '2026-12-20T17:20', '2026-12-20T17:40', '2026-12-20T18:00'], 'steps and ranges');
  eq(cron('0 9 * * 7', LA, SAT, 1), cron('0 9 * * 0', LA, SAT, 1), '7 in the day of week is Sunday, as 0 is');
  eq(cron('0 9 * jan mon', LA, SAT, 1), ['2027-01-04T17:00'], 'month and day names');
  eq(cron('0 0 1,15 * *', 'UTC', SAT, 3), ['2027-01-01T00:00', '2027-01-15T00:00', '2027-02-01T00:00'], 'a list of days of the month');
  eq(cron('0 0 13 * 5', 'UTC', SAT, 3), ['2026-12-25T00:00', '2027-01-01T00:00', '2027-01-08T00:00'],
    'with both day fields restricted either one matching is enough (vixie): every Friday and every 13th');
  eq(cron('0 0 */10 * 5', 'UTC', SAT, 3), ['2027-01-01T00:00', '2027-05-21T00:00', '2027-06-11T00:00'],
    'a day of the month that starts with * does not count as restricted, so both fields must match, as vixie reads it: a Friday on the 1st, 11th, 21st or 31st');
  eq(cron('0 0 * * 5', 'UTC', SAT, 2), ['2026-12-25T00:00', '2027-01-01T00:00'], 'with the day of the month * only the weekday counts');
  eq(cron('0 0 29 2 *', 'UTC', SAT, 2), ['2028-02-29T00:00', '2032-02-29T00:00'], '29 February is found years ahead');
  eq(cron('0 0 31 2 *', 'UTC', SAT, 1), [], 'a date that never comes gives no time');
  eq([core.cronError('3 9 * * 1-5'), core.cronError('3 9 * *'), core.cronError('60 * * * *'), core.cronError('* * * * 8'), core.cronError('5-1 * * * *'),
    core.cronError('*/0 * * * *'), core.cronError('x * * * *')],
  ['', 'a cron schedule has 5 fields (minute hour day month weekday), not 4', '60 is outside 0-59 in the minute field', '8 is outside 0-7 in the day of week field',
    'the range "5-1" runs backwards in the minute field', 'the step in "*/0" must be 1 or more', '"x" is not a number in the minute field'],
  'a line that cannot be read says why');

  /* ── The clocks change ── */
  /* Los Angeles: 14 March 2027, 02:00 becomes 03:00; 1 November 2026, 02:00 becomes 01:00. */
  eq(cron('30 2 * * *', LA, Date.UTC(2027, 2, 13, 12), 3), ['2027-03-14T10:00', '2027-03-15T09:30', '2027-03-16T09:30'],
    'a wall time the clocks skip falls due at the first minute after the gap, 03:00 daylight time');
  eq(cron('*/15 2 * * *', LA, Date.UTC(2027, 2, 14, 9), 2), ['2027-03-14T10:00', '2027-03-15T09:00'],
    'every time inside the gap falls due at that minute once, not four times');
  eq(cron('30 1 * * *', LA, Date.UTC(2026, 9, 31, 12), 2), ['2026-11-01T08:30', '2026-11-02T09:30'], 'a wall time the clocks repeat falls due at its first occurrence only');
  eq(cron('30 1 * * *', LA, Date.UTC(2026, 10, 1, 9, 0), 1), ['2026-11-02T09:30'], 'and from between the two, not again at the second');
  eq(iso(core.wallToEpoch({ y: 2027, mo: 3, d: 14, h: 2, mi: 30 }, LA)), '2027-03-14T10:00', 'wallToEpoch of a skipped time is the end of the gap');

  /* ── Once, and every N minutes ── */
  eq(runs({ type: 'at', at: '2026-12-21T09:03' }, LA, SAT), ['2026-12-21T17:03'], 'once: its wall time in the zone, the only run');
  eq(runs({ type: 'at', at: '2026-12-18T09:03' }, LA, SAT), [], 'once, in the past: none');
  eq(runs({ type: 'every', minutes: 30 }, LA, SAT, 3, { createdAt: SAT - 45 * 60000 }), ['2026-12-19T20:15', '2026-12-19T20:45', '2026-12-19T21:15'],
    'every 30 minutes counts from when the task was made');
  eq(runs({ type: 'every', minutes: 30 }, LA, SAT, 2), ['2026-12-19T20:30', '2026-12-19T21:00'], 'and from `from` for one not made yet');
  eq([core.scheduleError({ type: 'at', at: '2026-02-30T09:00' }, LA), core.scheduleError({ type: 'every', minutes: 0 }, LA), core.scheduleError({ type: 'cron', cron: '* * * * *' }, 'Mars/Base'),
    core.scheduleError({ type: 'weekly' }, LA), core.scheduleError({ type: 'cron', cron: '0 9 * * *' }, LA)],
  ['the time is not a date and time (YYYY-MM-DDTHH:MM)', 'the interval is a whole number of minutes, 1 or more', '"Mars/Base" is not a time zone this machine knows',
    'the schedule has no type this version reads', ''], 'a schedule or zone that cannot be used says why');
  eq(core.nextRuns({ schedule: { type: 'cron', cron: 'nope' }, tz: LA }, { from: SAT }), [], 'and gives no times');

  /* ── This machine and this window ── */
  const id = (platform, read, run) => core.machineId({ platform, read, run, fresh: true });
  eq([id('linux', () => '0123456789abcdef0123456789abcdef\n'), id('darwin', null, () => '| "IOPlatformUUID" = "4C4C4544-0042-1010-8030-B2C04F4B3732"\n'),
    id('win32', null, () => '    MachineGuid    REG_SZ    8f0c1a2b-3c4d-4e5f-8a9b-0c1d2e3f4a5b\r\n')],
  ['0123456789abcdef0123456789abcdef', '4C4C4544-0042-1010-8030-B2C04F4B3732', '8f0c1a2b-3c4d-4e5f-8a9b-0c1d2e3f4a5b'], 'the machine id of each system');
  eq(id('linux', () => { throw new Error('ENOENT'); }), require(path.join(root, 'src', 'agent-host', 'dirs.js')).hostName(), 'and the host name where there is none');
  const w = core.writerOf(1234);
  eq([Object.keys(w), w.pid, w.at, typeof w.build, w.version === require(path.join(root, 'package.json')).version],
    [['build', 'version', 'installed', 'pid', 'procStart', 'machine', 'at'], process.pid, 1234, 'string', true], 'the writer stamp names this build, process and machine');
};
