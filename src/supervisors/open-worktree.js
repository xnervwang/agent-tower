// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The git worktree of a conversation a supervisor opens with --worktree <name> [--base <ref>] (supervise_open's
 * `worktree` and `base`), for the two places that open one: the conversation host (src/agent-host/host-supervisors.js)
 * and a window (src/supervisors/window.js).
 *
 * prepare() checks everything before anything is made: the name, the start, that the folder is in a git repository with
 * a work tree, that neither the worktree's folder nor its branch exists, and it resolves the start to a commit. The
 * worktree goes in the repository's main work tree, <main>/.claude/worktrees/<name>, where Claude Code makes its own
 * (src/engines/claude/sessions.js worktreeOf), on a new branch <name> from that commit: the start named, else the
 * folder's HEAD. make() first has git leave .claude/worktrees/ out of `git status` where nothing does yet, adding the
 * line Claude Code writes to the repository's info/exclude, then runs `git worktree add`. register() records it as the
 * new conversation's worktree resource, the record the conversation's own resources tool writes
 * (shared/plugin/hooks/resources.js), so that deleting the conversation removes it (src/resources.js). undo() takes
 * back a worktree whose conversation did not start: `git worktree remove` without --force, so that git keeps one
 * something wrote into, and its branch only while it still points at the commit it was made from.
 *
 * sameRepo() says whether two folders are in working trees of the same repository, by their shared .git folder.
 *
 * No editor API here.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const { commonDirOf } = require('../engines/claude/worktrees');
const { realPath } = require('../folders');

/* One folder name and branch name: letters, digits, dots, underscores and dashes, starting with a letter or a digit. */
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const MAX_BASE = 200;
const WORKTREES = ['.claude', 'worktrees'];
/* The line Claude Code writes to a repository's info/exclude for the worktrees it makes. */
const EXCLUDE = '**/.claude/worktrees/';
const GIT_MS = 10000;
/* A checkout of a large repository takes a while. */
const ADD_MS = 120000;

/* Why `name` cannot name a worktree and its branch, or ''. */
function nameFault(name) {
  if (typeof name !== 'string' || !name) return 'the worktree has no name';
  if (!NAME.test(name)) return `the worktree name ${JSON.stringify(name.slice(0, 80))} is not 1 to 64 letters, digits, dots, underscores and dashes starting with a letter or a digit`;
  if (name.includes('..') || name.endsWith('.') || name.endsWith('.lock')) return `the worktree name ${JSON.stringify(name)} cannot be a branch name`;
  return '';
}

/* Why `base` cannot name the commit a worktree starts from, or ''; '' for none given. */
function baseFault(base) {
  if (base === undefined || base === null || base === '') return '';
  if (typeof base !== 'string') return 'the start of the worktree is not a string';
  if ([...base].length > MAX_BASE) return `the start of the worktree is longer than ${MAX_BASE} characters`;
  if (/[\s\u0000-\u001f\u007f]/.test(base) || base.startsWith('-')) return `the start of the worktree ${JSON.stringify(base.slice(0, 80))} is not a commit, branch or tag name`;
  return '';
}

/* git -C `dir` with `args`, through execFile and no shell: { ok, code, out, err }. */
function runGit(dir, args, { timeout = GIT_MS } = {}) {
  return new Promise((resolve) => {
    try {
      cp.execFile('git', ['-C', dir, ...args], { timeout, windowsHide: true, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => resolve({
        ok: !err, code: !err ? 0 : Number.isInteger(err.code) ? err.code : -1, out: String(stdout || ''), err: String(stderr || (err && err.message) || '') }));
    } catch (e) { resolve({ ok: false, code: -1, out: '', err: String((e && e.message) || e) }); }
  });
}
const lastLine = (text) => String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).pop() || '';
const lexists = (p) => { try { fs.lstatSync(p); return true; } catch (_) { return false; } };

/*
 * What opening a conversation in a new worktree `name` of `folder`'s repository needs, checked: { why } when it cannot
 * be done, else { folder, name, base, main, common, dir, branch, start }, `main` the repository's main work tree,
 * `common` its shared .git folder, `dir` the worktree to make, `start` the commit it starts from.
 */
async function prepare(folder, { name, base = '' } = {}, { git = runGit } = {}) {
  const why = nameFault(name) || baseFault(base);
  if (why) return { why };
  let isDir = false;
  try { isDir = fs.statSync(folder).isDirectory(); } catch (_) { isDir = false; }
  if (!isDir) return { why: `${folder} is not a folder on this machine` };
  const top = await git(folder, ['rev-parse', '--show-toplevel', '--git-common-dir']);
  const lines = top.ok ? top.out.split(/\r?\n/).filter(Boolean) : [];
  if (lines.length < 2) return { why: `${folder} is not in a git repository with a work tree, so no worktree can be made for it` };
  const common = path.resolve(folder, lines[1]);
  /* The main work tree, the first that git lists, unless the repository is bare: then the folder's own. */
  const listed = await git(folder, ['worktree', 'list', '--porcelain']);
  const first = listed.ok ? listed.out.split(/\r?\n/).slice(0, 3) : [];
  const main = first[0] && first[0].startsWith('worktree ') && !first.includes('bare') ? path.resolve(first[0].slice(9)) : path.resolve(lines[0]);
  const dir = path.join(realPath(main), ...WORKTREES, name);
  if (lexists(dir)) return { why: `${dir} already exists; name another worktree` };
  const ref = await git(main, ['check-ref-format', '--branch', name]);
  if (!ref.ok) return { why: `${name} cannot be a branch name in ${main}` };
  const has = await git(main, ['show-ref', '--verify', '--quiet', `refs/heads/${name}`]);
  if (has.ok) return { why: `the branch ${name} already exists in ${main}; name another worktree` };
  if (has.code !== 1) return { why: `git could not tell whether the branch ${name} exists in ${main}: ${lastLine(has.err) || 'no answer'}` };
  const from = base || 'HEAD';
  const sha = await git(folder, ['rev-parse', '--verify', '--quiet', `${from}^{commit}`]);
  const start = sha.ok ? sha.out.trim() : '';
  if (!/^[0-9a-f]{40,64}$/.test(start)) {
    return { why: base ? `${base} is not a commit in the repository of ${folder}` : `${folder} has no commit yet to start a worktree from` };
  }
  return { folder, name, base, main, common, dir, branch: name, start };
}

/* Has git leave `prep.dir` out of `git status`: when nothing in the repository ignores it yet, Claude Code's line goes
   into the repository's info/exclude. A file that cannot be written leaves `git status` listing the folder, and that
   is all. */
async function exclude(prep, { git = runGit } = {}) {
  const rel = path.relative(prep.main, prep.dir).split(path.sep).join('/');
  const ignored = await git(prep.main, ['check-ignore', '-q', '--no-index', '--', `${rel}/`]);
  if (ignored.ok) return true;
  const file = path.join(prep.common, 'info', 'exclude');
  try {
    let had = '';
    try { had = fs.readFileSync(file, 'utf8'); } catch (_) { had = ''; }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, `${had && !had.endsWith('\n') ? '\n' : ''}${EXCLUDE}\n`);
    return true;
  } catch (_) { return false; }
}

/* Makes the worktree `prep` describes: { dir } with its real path, or { why }. */
async function make(prep, { git = runGit } = {}) {
  await exclude(prep, { git });
  const r = await git(prep.main, ['worktree', 'add', '-b', prep.branch, prep.dir, prep.start], { timeout: ADD_MS });
  if (!r.ok) return { why: `git worktree add did not make ${prep.dir}: ${lastLine(r.err) || 'no answer'}` };
  return { dir: path.join(realPath(path.dirname(prep.dir)), path.basename(prep.dir)) };
}

/* Takes back the worktree make() made, and its branch while it is where make() left it: { removed, why }. */
async function undo(prep, { git = runGit } = {}) {
  const r = await git(prep.main, ['worktree', 'remove', prep.dir]);
  if (!r.ok && lexists(prep.dir)) return { removed: false, why: `git kept ${prep.dir}: ${lastLine(r.err) || 'no answer'}` };
  const b = await git(prep.main, ['update-ref', '-d', `refs/heads/${prep.branch}`, prep.start]);
  return b.ok ? { removed: true, why: '' } : { removed: true, why: `the branch ${prep.branch} was kept: ${lastLine(b.err) || 'no answer'}` };
}

/* Records `made.dir` as the worktree of conversation `sourceId`/`sessionId` (src/resources.js register()): '' once
   recorded, else why not. */
async function register(resources, sourceId, sessionId, prep, made) {
  if (!resources || typeof resources.register !== 'function') return 'this place cannot register resources';
  try {
    await resources.register(sourceId, sessionId, { path: made.dir, kind: 'worktree', repo: prep.main });
    return '';
  } catch (e) { return String((e && e.message) || e).slice(0, 300); }
}

/* Whether folders `a` and `b` are in working trees of one repository: the same shared .git folder. */
function sameRepo(a, b) {
  if (!a || !b) return false;
  const ca = commonDirOf(a), cb = commonDirOf(b);
  if (!ca || !cb) return false;
  const fold = process.platform === 'win32' || process.platform === 'darwin' ? (s) => s.toLowerCase() : (s) => s;
  return fold(realPath(ca)) === fold(realPath(cb));
}

module.exports = { NAME, MAX_BASE, EXCLUDE, nameFault, baseFault, prepare, make, undo, register, sameRepo, runGit, exclude };
