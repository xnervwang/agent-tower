// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the Scheduled tasks view and its form take from the scheduler's own files, the ones the conversation host runs
 * the tasks by (src/schedules/time.js, machine.js, format.js), so that a window shows the times the host keeps and
 * stamps its file as the host does. Every file of the view requires these from here and nowhere else.
 *
 *   FORMAT, writerStamp(info, now), tooNew(doc)          format.js
 *   machineId(), machineLabel()                         machine.js
 *   zoneOk(tz), wallOf(ms, tz), atLocal(text), instantOf(local, tz), checkSchedule(schedule, tz), upcoming(task, after, n),
 *   parseCron(text), MACROS                             time.js
 *   nextRuns(task, { from, count })   the times (epoch ms) of upcoming()'s runs, earliest first: when the task runs,
 *                                     its offset included
 *   scheduleError(schedule, tz)       checkSchedule's reason, '' for a schedule a task can have
 *   cronError(text)                   why a cron line cannot be read, '' when it can
 *
 * No editor API here.
 */
const time = require('../schedules/time');
const machine = require('../schedules/machine');
const format = require('../schedules/format');

const nextRuns = (task, { from = Date.now(), count = 3 } = {}) => time.upcoming(task, from, count).map((r) => r.at);
const cronError = (text) => time.checkSchedule({ type: 'cron', cron: String(text || '') }, 'UTC');

module.exports = {
  FORMAT: format.FORMAT, writerStamp: format.writerStamp, tooNew: format.tooNew,
  machineId: machine.machineId, machineLabel: machine.machineLabel,
  zoneOk: time.zoneOk, wallOf: time.wallOf, atLocal: time.atLocal, instantOf: time.instantOf, checkSchedule: time.checkSchedule, upcoming: time.upcoming,
  parseCron: time.parseCron, MACROS: time.MACROS, nextRuns, scheduleError: time.checkSchedule, cronError,
};
