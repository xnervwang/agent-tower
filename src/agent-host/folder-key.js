// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The name of the files kept for one folder (engines-config.js, trust.js): a hash of the folder's real path, so that a
 * folder reached through a link, or written with a trailing separator, is the same folder, and two windows that open it
 * by different paths find the same file. The real path is fs.realpathSync's native form, which on macOS and Windows
 * also gives the folder's casing as the disk keeps it; on Windows, whose paths are compared without case, the hash is
 * taken of the lower-cased path. A folder that does not exist has no real path and no key. sameFolder() compares two
 * real paths by that same rule, for a check that a folder is still the one it was (schedule-dispatch.js): on Windows
 * c:\work and C:\Work are one folder.
 *
 * Used by the windows and by the host alike.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

/* The real path of folder `p`, or '' when it cannot be resolved. */
function realFolder(p, { platform = process.platform, realpath = fs.realpathSync.native || fs.realpathSync } = {}) {
  if (typeof p !== 'string' || !p) return '';
  try {
    const r = realpath(path.resolve(p));
    return platform === 'win32' ? r.replace(/^[a-z]:/, (x) => x.toUpperCase()) : r;
  } catch (_) { return ''; }
}

/* The key of a folder's real path `real`: 16 hex digits. */
function keyOfReal(real, { platform = process.platform } = {}) {
  const r = String(real || '');
  return crypto.createHash('sha256').update(platform === 'win32' ? r.toLowerCase() : r).digest('hex').slice(0, 16);
}

/* Whether real paths `a` and `b` are one folder: the same path, without regard to case on Windows; false for an empty one. */
function sameFolder(a, b, { platform = process.platform } = {}) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  return platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
}

/* { realPath, key } of folder `p`, or null when it cannot be resolved. */
function folderKey(p, opts = {}) {
  const realPath = realFolder(p, opts);
  return realPath ? { realPath, key: keyOfReal(realPath, opts) } : null;
}

const KEY = /^[0-9a-f]{16}$/;

module.exports = { realFolder, keyOfReal, folderKey, sameFolder, KEY };
