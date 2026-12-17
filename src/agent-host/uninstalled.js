// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether the extension the windows of a host ran from has been uninstalled. Each window tells the host its extension
 * folder (remote.js hello `client.extensionDir`). One that is a copy in an extensions folder, named
 * <publisher>.<name>-<version>[-<platform>], counts (installedCopy()); any other, such as a source tree a test or a
 * development window runs from, does not, and with one of those seen the host never decides it was uninstalled. A copy
 * is gone when its extensions folder holds no folder of the extension that is not listed in the folder's .obsolete,
 * which VS Code writes on uninstalling ({ "<folder name>": true }) before it removes the folder.
 */
const fs = require('fs');
const path = require('path');

/* { parent, id, folder } for an installed copy, else null. */
function installedCopy(dir) {
  if (typeof dir !== 'string' || !dir) return null;
  let pkg = null;
  try { pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')); } catch (_) { return null; }
  if (!pkg || typeof pkg.publisher !== 'string' || typeof pkg.name !== 'string' || !pkg.publisher || !pkg.name) return null;
  const id = `${pkg.publisher}.${pkg.name}`.toLowerCase();
  const folder = path.basename(dir);
  if (!folder.toLowerCase().startsWith(`${id}-`)) return null;
  return { parent: path.dirname(dir), id, folder };
}

/* Whether no copy of the extension of `copy` is left in its extensions folder; false when the folder cannot be read. */
function gone(copy) {
  let names;
  try { names = fs.readdirSync(copy.parent); } catch (_) { return false; }
  let obsolete = {};
  try { const v = JSON.parse(fs.readFileSync(path.join(copy.parent, '.obsolete'), 'utf8')); if (v && typeof v === 'object') obsolete = v; } catch (_) { obsolete = {}; }
  return !names.some((n) => n.toLowerCase().startsWith(`${copy.id}-`) && obsolete[n] !== true);
}

module.exports = { installedCopy, gone };
