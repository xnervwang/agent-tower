// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of Review PR #N on a Claude Code conversation's empty page (media/claude-review-offer.js): the number
 * of the open GitHub pull request of the branch checked out in the conversation's folder, as the GitHub CLI finds it
 * (`gh pr view --json number,state`, which looks up the current branch's pull request), or null.
 *
 * As the Claude Code panel offers it, only for a folder of a trusted workspace: git and gh read the repository's own
 * configuration. An answer is kept for ANSWER_MS for that folder and branch, as the panel asks again after ten
 * minutes; a branch checked out since then is looked up afresh. Asks for the same folder and branch while one is
 * being answered share its answer. No gh, no sign-in, no remote on GitHub, no pull request, or one merged or closed:
 * null, and nothing is said.
 */
const path = require('path');
const { execFile } = require('child_process');
const { realPath } = require('../../../src/folders');

const ANSWER_MS = 10 * 60 * 1000;
/* How long git and gh get; gh asks GitHub over the network. */
const GIT_MS = 5000;
const GH_MS = 15000;
/* gh asks nothing and checks for no newer release of its own. */
const GH_ENV = Object.freeze({ GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1', NO_COLOR: '1' });

/* The pull request's number in what `gh pr view --json number,state` printed, while it is open; null otherwise. */
function numberOf(out) {
  let v;
  try { v = JSON.parse(String(out || '')); } catch (_) { return null; }
  if (!v || typeof v !== 'object' || v.state !== 'OPEN') return null;
  return Number.isInteger(v.number) && v.number > 0 ? v.number : null;
}

/* Whether `dir` is `root` or a folder under it, as named or with the symbolic links on both sides resolved: a
   conversation opened from the session list has its folder's real path, while the window can name it through a link. */
function within(root, dir) {
  const inside = (a, b) => { const rel = path.relative(a, b); return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel)); };
  return inside(path.resolve(root), path.resolve(dir)) || inside(realPath(root), realPath(dir));
}

/* Runs `cmd` with `args` in `cwd`; its standard output, or null when it could not run, failed or took too long. */
function runIn(cmd, args, cwd, { timeout, env } = {}) {
  return new Promise((resolve) => {
    try {
      execFile(cmd, args, { cwd, timeout, maxBuffer: 1 << 20, windowsHide: true, env: env ? { ...process.env, ...env } : process.env },
        (err, out) => resolve(err ? null : String(out || '')));
    } catch (_) { resolve(null); }
  });
}

/*
 * `run(cmd, args, cwd, opts)` runs a program as runIn() does; `now()` is the clock. Returns { ask({ cwd, trusted,
 * folders }) }, which resolves to the number or null: `trusted` whether the workspace is trusted, `folders` the
 * workspace folders' paths.
 */
function create({ run = runIn, now = () => Date.now() } = {}) {
  const kept = new Map();
  const asking = new Map();
  async function ask({ cwd, trusted, folders } = {}) {
    if (typeof cwd !== 'string' || !cwd || !path.isAbsolute(cwd) || trusted !== true) return null;
    if (!(Array.isArray(folders) ? folders : []).some((f) => typeof f === 'string' && f && within(f, cwd))) return null;
    const branch = String((await run('git', ['rev-parse', '--abbrev-ref', 'HEAD'], cwd, { timeout: GIT_MS })) || '').trim();
    if (!branch || branch === 'HEAD') return null;
    const key = `${cwd}\0${branch}`;
    const was = kept.get(key);
    if (was && now() - was.at < ANSWER_MS) return was.number;
    if (asking.has(key)) return asking.get(key);
    const p = run('gh', ['pr', 'view', '--json', 'number,state'], cwd, { timeout: GH_MS, env: GH_ENV })
      .then((out) => { const number = numberOf(out); kept.set(key, { at: now(), number }); return number; })
      .finally(() => asking.delete(key));
    asking.set(key, p);
    return p;
  }
  return { ask };
}

module.exports = { create, numberOf, within, runIn, ANSWER_MS, GH_ENV };
