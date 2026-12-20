// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the Scheduled tasks view and form take from the scheduler (src/scheduled-tasks/from-core.js): its own functions
 * of src/schedules/time.js, machine.js and format.js, not copies, so that a window shows the times the host runs a task
 * at and stamps its file as the host does. The rules of the times are checked with the scheduler, in
 * 98t-schedules-time.js; here only that each name is the scheduler's and that the few the view adds agree with them.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const core = require(path.join(root, 'src', 'scheduled-tasks', 'from-core.js'));
  const time = require(path.join(root, 'src', 'schedules', 'time.js'));
  const machine = require(path.join(root, 'src', 'schedules', 'machine.js'));
  const format = require(path.join(root, 'src', 'schedules', 'format.js'));

  eq([core.zoneOk === time.zoneOk, core.wallOf === time.wallOf, core.atLocal === time.atLocal, core.instantOf === time.instantOf,
    core.checkSchedule === time.checkSchedule, core.scheduleError === time.checkSchedule, core.upcoming === time.upcoming],
  [true, true, true, true, true, true, true], 'the time functions are the scheduler\'s own');
  eq([core.machineId === machine.machineId, core.machineLabel === machine.machineLabel], [true, true], 'so is the machine\'s id');
  eq([core.FORMAT === format.FORMAT, core.writerStamp === format.writerStamp, core.tooNew === format.tooNew], [true, true, true], 'and the format and the writer stamp');

  const LA = 'America/Los_Angeles';
  const SAT = Date.UTC(2026, 11, 19, 20, 0);
  const task = { id: 'a1b2c3d4e5f6', schedule: { type: 'cron', cron: '3 9 * * 1-5' }, tz: LA };
  eq(core.nextRuns(task, { from: SAT, count: 3 }), time.upcoming(task, SAT, 3).map((r) => r.at), 'nextRuns() gives the times the scheduler runs the task at, its offset included');
  eq(core.nextRuns(task, { from: SAT, count: 1 }).map((t) => new Date(t - time.offsetOf(task.id)).toISOString()), ['2026-12-21T17:03:00.000Z'],
    'which is its slot in its own zone with the task\'s offset after it');
  eq([core.cronError('3 9 * * 1-5'), core.cronError('3 9 * *'), core.cronError('60 * * * *') !== ''],
    ['', time.checkSchedule({ type: 'cron', cron: '3 9 * *' }, 'UTC'), true], 'cronError() gives the scheduler\'s reason for a line it cannot read');
};
