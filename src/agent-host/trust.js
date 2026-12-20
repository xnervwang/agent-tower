// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether the user trusts a folder (VS Code's workspace trust), as the window that opened it last said, for the host to
 * check before it runs a scheduled task there with no window open: schedules/trust/<folder key>.json under the host's
 * folder (dirs.js home()), the key that of the folder's real path (folder-key.js):
 *
 *   { format, writer, folder, realPath, trusted, at }
 *
 * The windows write these (writeTrust(), from trust-recorder.js), one for each folder they have open, when they open it
 * and when the user grants trust; nothing else in schedules/ is written by a window but enabled.json. Written whole
 * through a temporary file, 0600 in 0700 folders, never through a link; a file of a newer format than FORMAT is left as
 * it is.
 *
 * trustOf() reads what holds for a folder, nearest first: the record of its own real path, else that of the nearest
 * folder above it that has one, as a task's folder may be a folder inside the one a window opened. A record another
 * machine wrote (writer.machine, src/schedules/machine.js machineId()) is passed over, since machines that share a home folder may have
 * different folders at the same path. With no record, the state is 'unknown': the window that made a task trusted it
 * then (the task keeps that), and nothing has said otherwise since; what the scheduler does with that is its own.
 *
 * trustedFolders() lists the folders this machine's windows recorded as trusted, for the form that makes a task that
 * starts a new conversation: it offers them beside the window's own.
 */
const fs = require('fs');
const path = require('path');
const { privateDir, writeAtomic, readJson } = require('./files');
const { home } = require('./dirs');
const { folderKey, realFolder, keyOfReal } = require('./folder-key');
const { machineId } = require('../schedules/machine');

const FORMAT = 1;

const trustDir = (base = home()) => path.join(base, 'schedules', 'trust');

function isLink(p) {
  try { return fs.lstatSync(p).isSymbolicLink(); } catch (_) { return false; }
}

/*
 * Records whether `folder` is trusted. `writer` is the window's stamp (src/schedules/format.js writerStamp()),
 * whose `machine` trustOf() compares. Returns { written,
 * file, why }, `why` one of 'no-folder' (it cannot be resolved), 'link' (a folder on the way or the file is a link),
 * 'newer-format'.
 */
function writeTrust({ base = home(), folder, trusted, writer = null, now = Date.now } = {}) {
  const k = folderKey(folder);
  if (!k) return { written: false, file: '', why: 'no-folder' };
  const schedules = path.join(base, 'schedules');
  const dir = trustDir(base);
  const file = path.join(dir, `${k.key}.json`);
  if (isLink(schedules) || isLink(dir) || isLink(file)) return { written: false, file, why: 'link' };
  const before = readJson(file);
  if (before && Number(before.format) > FORMAT) return { written: false, file, why: 'newer-format' };
  privateDir(schedules);
  privateDir(dir);
  writeAtomic(file, `${JSON.stringify({ format: FORMAT, writer, folder: String(folder), realPath: k.realPath, trusted: trusted === true, at: now() }, null, 1)}\n`, 0o600);
  return { written: true, file, why: '' };
}

/*
 * What holds for folder `p`: { state, of, realPath?, folder?, at?, writer? }. `state` is 'trusted' or 'untrusted' from
 * the nearest record (`realPath` the folder it is for), 'newer' when that record is of a newer format (not read), and
 * 'unknown' when there is none or `p` cannot be resolved; `of` is `p`'s real path, '' when it cannot be resolved.
 */
function trustOf(p, { base = home(), machine } = {}) {
  const of = realFolder(p);
  if (!of) return { state: 'unknown', of: '' };
  const dir = trustDir(base);
  if (isLink(dir)) return { state: 'unknown', of };
  const mine = machine || machineId();
  for (let at = of; ; at = path.dirname(at)) {
    const file = path.join(dir, `${keyOfReal(at)}.json`);
    const rec = isLink(file) ? null : readJson(file);
    if (rec && Number.isInteger(rec.format) && rec.format >= 1) {
      if (rec.format > FORMAT) return { state: 'newer', of, realPath: at };
      const elsewhere = rec.writer && typeof rec.writer.machine === 'string' && rec.writer.machine && rec.writer.machine !== mine;
      if (rec.realPath === at && !elsewhere) {
        return { state: rec.trusted === true ? 'trusted' : 'untrusted', of, realPath: at, folder: String(rec.folder || ''), at: Number(rec.at) || 0, writer: rec.writer || null };
      }
    }
    if (path.dirname(at) === at) break;
  }
  return { state: 'unknown', of };
}

/* The folders this machine's windows recorded as trusted, by their real paths, sorted; [] when none can be read. */
function trustedFolders({ base = home(), machine } = {}) {
  const dir = trustDir(base);
  if (isLink(dir)) return [];
  let names = [];
  try { names = fs.readdirSync(dir); } catch (_) { return []; }
  const mine = machine || machineId();
  const out = new Set();
  for (const n of names) {
    if (!n.endsWith('.json')) continue;
    const file = path.join(dir, n);
    const rec = isLink(file) ? null : readJson(file);
    if (!rec || rec.format !== FORMAT || rec.trusted !== true || typeof rec.realPath !== 'string' || !path.isAbsolute(rec.realPath)) continue;
    if (rec.writer && typeof rec.writer.machine === 'string' && rec.writer.machine && rec.writer.machine !== mine) continue;
    if (realFolder(rec.realPath) !== rec.realPath) continue;
    out.add(rec.realPath);
  }
  return [...out].sort();
}

module.exports = { FORMAT, trustDir, writeTrust, trustOf, trustedFolders };
