// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which linked worktree of the window folder's repository a conversation's folder is in, for the In worktree bar at
 * the top of its page (chat/index.js worktreeOf). The conversation's folder is written as its program had it, a Claude
 * Code transcript's cwd, and a worktree's folder as git's records and the file system give it; on Windows the two spell
 * one folder apart, the drive letter in either case and either separator. Paths are compared as the platform does
 * (src/engines/claude/sessions.js inside): on Windows with either separator, and case aside there and on macOS.
 */
const { inside } = require('../../../src/engines/claude/sessions');

/* Whether the paths `a` and `b` name the same folder on `platform`. */
const sameFolder = (a, b, platform = process.platform) => inside(a, b, platform) && inside(b, a, platform);

/*
 * The worktree of `trees` ([{ name, dir }], git-info.js worktreesOf) that holds the folder `cwd`, the innermost where
 * one holds another, and not one that holds the window folder `home` itself; null for none, and when `cwd` is `home`.
 * `real` gives a path's real path, or the path itself.
 */
function worktreeIn(trees, cwd, home, { platform = process.platform, real = (p) => p } = {}) {
  if (!cwd || !home) return null;
  const at = real(cwd);
  const own = real(home);
  if (sameFolder(at, own, platform)) return null;
  const holds = (dir, p) => inside(p, dir, platform);
  return (Array.isArray(trees) ? trees : []).filter((t) => t && typeof t.dir === 'string' && t.dir && holds(real(t.dir), at) && !holds(real(t.dir), own))
    .sort((a, b) => real(b.dir).length - real(a.dir).length)[0] || null;
}

module.exports = { worktreeIn, sameFolder };
