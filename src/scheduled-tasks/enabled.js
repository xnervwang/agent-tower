// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * <base>/schedules/enabled.json, the one file of the scheduler a window writes and the host only reads (<base> as
 * src/agent-host/dirs.js home() gives it): { format, writer, enabled, runInBackground, autostart? }, whether
 * agentTower.chat.scheduledTasks is on and whether agentTower.chat.runInBackground is, `writer` this window's stamp. The
 * host runs the tasks only while both are on, and it cannot read a window's settings itself. `autostart` is the user's
 * answer to writing the system's entry that starts the host while VS Code is closed (true or false; left out before
 * the user answered), which the host keeps the entry by (src/agent-host/schedules.js). `newConversations` is whether
 * agentTower.chat.scheduledNewConversations is on: the host runs the tasks that start a new conversation only then.
 * `deleteAfterMinutes` is agentTower.temporaryConversations.deleteAfterMinutes: how long the host keeps a temporary
 * conversation such a task started once its turn has ended (src/agent-host/schedule-temps.js). `removeOneTimeAfterDays`
 * is agentTower.chat.scheduledTasksRemoveOneTimeAfterDays, the days a one-time task stays once it has run or was
 * missed, after which the host removes it (0 keeps them; left out when not a whole number, which the host takes as 3).
 * `commands` is agentTower.chat.scheduledCommands: the host runs the tasks that run a command only then. The file is
 * written in the oldest format (src/schedules/format.js BASE_FORMAT), which every build reads: one written in a newer
 * format would turn the scheduled tasks off for a host of an earlier build.
 * A window writes it when any of these settings changes and each time it connects to the host, so a host that starts
 * with no window reads the last values.
 *
 * It is written as the scheduler's own files are (src/schedules/store.js safeDir and writeJson): the folder this user's
 * and 0700, never a link; the file 0600, written to a new temporary file renamed over it, which replaces a link there
 * rather than writing through it.
 *
 *   write(enabled, { base, now, runInBackground, autostart, newConversations, commands, deleteAfterMinutes, removeOneTimeAfterDays })
 *                                                    { written: true } or { written: false, reason }
 *   read(base)                                       the file's { enabled, runInBackground, newConversations, commands,
 *                                                    deleteAfterMinutes?, autostart?, removeOneTimeAfterDays? }, or null
 *                                                    when it is not there or cannot be read (no autostart when not
 *                                                    answered, no deleteAfterMinutes when not a whole number from 1 to
 *                                                    1440)
 *
 * No editor API here.
 */
const fs = require('fs');
const path = require('path');
const { safeDir, writeJson, readJson } = require('../schedules/store');
const { BASE_FORMAT } = require('../schedules/format');
const { writerStamp } = require('./from-core');

const FILE = 'enabled.json';
const folderOf = (base) => path.join(base, 'schedules');

const minutesOf = (v) => (Number.isInteger(v) && v >= 1 && v <= 1440 ? v : null);
/* A count of days a file may say. */
const daysOk = (v) => Number.isInteger(v) && v >= 0 && v <= 3650;

function write(enabled, { base = require('../agent-host/dirs').home(), now = Date.now(), runInBackground = true, autostart = null, newConversations = false,
  commands = false, deleteAfterMinutes = null, removeOneTimeAfterDays = null } = {}) {
  try {
    fs.mkdirSync(base, { recursive: true, mode: 0o700 });
    const dir = safeDir(folderOf(base));
    writeJson(path.join(dir, FILE), { format: BASE_FORMAT, writer: writerStamp({}, now), enabled: enabled === true, runInBackground: runInBackground !== false,
      newConversations: newConversations === true, commands: commands === true, ...(minutesOf(deleteAfterMinutes) ? { deleteAfterMinutes } : {}), ...(typeof autostart === 'boolean' ? { autostart } : {}),
      ...(daysOk(removeOneTimeAfterDays) ? { removeOneTimeAfterDays } : {}) });
    return { written: true };
  } catch (e) { return { written: false, reason: String((e && e.message) || e).slice(0, 200) }; }
}

function read(base = require('../agent-host/dirs').home()) {
  const v = readJson(path.join(folderOf(base), FILE));
  return v && typeof v.enabled === 'boolean' ? { enabled: v.enabled, runInBackground: v.runInBackground !== false, newConversations: v.newConversations === true,
    commands: v.commands === true,
    ...(minutesOf(v.deleteAfterMinutes) ? { deleteAfterMinutes: v.deleteAfterMinutes } : {}), ...(typeof v.autostart === 'boolean' ? { autostart: v.autostart } : {}),
    ...(daysOk(v.removeOneTimeAfterDays) ? { removeOneTimeAfterDays: v.removeOneTimeAfterDays } : {}) } : null;
}

module.exports = { write, read, FILE };
