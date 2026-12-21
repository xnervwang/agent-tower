// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether the program path a channel names is one on another machine, for the error that says the program does not
 * exist. User settings go from machine to machine with Settings Sync, so a channel added in a window on one machine
 * reaches windows on others, where its path names nothing; said as only "does not exist", it reads as something missing
 * from this machine. A path counts as another machine's only when the path itself shows it:
 *   - a POSIX absolute path on Windows, or a Windows absolute path (a drive letter, or \\ for a share) elsewhere;
 *   - a path in a home folder (/home/<name>/, /Users/<name>/, <drive>:\Users\<name>\) that is neither this machine's
 *     home folder nor a folder here at all.
 * Any other path is taken as this machine's, whose program is only missing here.
 *
 *   foreignPath(p, { platform, home, exists })   true or false; `home` is this machine's home folder (os.homedir()),
 *                                                 `exists(dir)` stands in for fs.existsSync
 *   foreignNote(p, opts)                          the sentence an error adds after its own when foreignPath(p), else ''
 *   windowsAbsolute(p)                            whether `p` is a Windows absolute path
 */
const fs = require('fs');
const os = require('os');

const WIN_ABSOLUTE = /^(?:[a-zA-Z]:[\\/]|\\\\)/;
const HOME_FOLDERS = [/^\/home\/[^/]+(?=\/)/, /^\/Users\/[^/]+(?=\/)/, /^[a-zA-Z]:[\\/]Users[\\/][^\\/]+(?=[\\/])/i];
const NOTE = 'The path looks like one on another machine, and the setting may have come here from there with Settings Sync: '
  + 'set "program" to a path on this machine, or remove it.';

const windowsAbsolute = (p) => WIN_ABSOLUTE.test(String(p || ''));

/* A folder as compared: without a trailing separator, and for a Windows path with \ and in one case. */
const folderKey = (d) => {
  const t = String(d || '').replace(/[\\/]+$/, '');
  return windowsAbsolute(`${t}\\`) ? t.replace(/\//g, '\\').toLowerCase() : t;
};

function foreignPath(p, { platform = process.platform, home = os.homedir(), exists = fs.existsSync } = {}) {
  const s = String(p || '');
  if (!s) return false;
  if (platform === 'win32' ? s.startsWith('/') && !s.startsWith('//') : windowsAbsolute(s)) return true;
  for (const re of HOME_FOLDERS) {
    const m = re.exec(s);
    if (!m) continue;
    if (home && folderKey(m[0]) === folderKey(home)) return false;
    try { return !exists(m[0]); } catch (_) { return false; }
  }
  return false;
}

const foreignNote = (p, opts) => (foreignPath(p, opts) ? NOTE : '');

module.exports = { foreignPath, foreignNote, windowsAbsolute, NOTE };
