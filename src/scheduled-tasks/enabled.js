// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * <base>/schedules/enabled.json, the one file of the scheduler a window writes and the host only reads (<base> as
 * src/agent-host/dirs.js home() gives it): whether agentTower.chat.scheduledTasks is on, as
 * { format, writer, enabled }, `writer` this window's stamp (from-core.js writerOf). A window writes it when the setting
 * changes and each time it connects to the host, so a host that starts with no window still reads the last value.
 *
 * The folder is made readable by the user alone and the file 0600, written through a temporary file beside it that is
 * renamed over it, so the host never reads half of it. When schedules/ is a symbolic link, or enabled.json is anything
 * but a plain file, nothing is written: the host follows no link there either.
 *
 *   write(enabled, { base, now })   { written: true } or { written: false, reason }
 *   read(base)                      the file's `enabled`, or null when it is not there or cannot be read
 *
 * No editor API here.
 */
const fs = require('fs');
const path = require('path');
const { privateDir, writeAtomic, readJson } = require('../agent-host/files');
const { FORMAT, writerOf } = require('./from-core');

const FILE = 'enabled.json';
const folderOf = (base) => path.join(base, 'schedules');

const lstat = (p) => { try { return fs.lstatSync(p); } catch (_) { return null; } };

function write(enabled, { base = require('../agent-host/dirs').home(), now = Date.now() } = {}) {
  const dir = folderOf(base), file = path.join(dir, FILE);
  const d = lstat(dir);
  if (d && !d.isDirectory()) return { written: false, reason: `${dir} is not a folder` };
  const f = lstat(file);
  if (f && !f.isFile()) return { written: false, reason: `${file} is not a plain file` };
  try {
    privateDir(dir);
    writeAtomic(file, `${JSON.stringify({ format: FORMAT, writer: writerOf(now), enabled: enabled === true })}\n`, 0o600);
    return { written: true };
  } catch (e) { return { written: false, reason: String((e && e.message) || e).slice(0, 200) }; }
}

function read(base = require('../agent-host/dirs').home()) {
  const v = readJson(path.join(folderOf(base), FILE));
  return v && typeof v.enabled === 'boolean' ? v.enabled : null;
}

module.exports = { write, read, FILE };
