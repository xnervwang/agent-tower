// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which files each conversation has changed in its git working tree, and which two conversations of one repository
 * changed the same ones, for the supervisors' `overlap` notice (src/supervisors/notices.js). It only reports: no write
 * is held back.
 *
 * A conversation's files are read when one of its turns ends (ended()), never on a timer, in the working tree that
 * holds its folder (`cwd`):
 *
 *   files    its branch's changes: `git diff --name-only` from the merge base of HEAD and the repository's default
 *            branch to the working tree, and every path `git status --porcelain` names (staged, unstaged and untracked;
 *            a wholly untracked folder is one entry ending in "/"). The default branch is the one origin/HEAD names,
 *            else origin/main, origin/master, main or master, the first the repository has; with none, or no commit
 *            yet, only the changes since HEAD count.
 *   touched  the files of those whose modification time falls within the turn that ended, and the deletions that
 *            appeared since this working tree was last read here; each kept for RECENT_MS from that turn's end.
 *
 * Working trees are grouped by repository (`git rev-parse --git-common-dir`), so the worktrees of one repository are one
 * group. Once a conversation's files are read, it is compared with each other conversation of its repository active
 * within RECENT_MS (a turn of it ended then, or its source says it was active):
 *
 *   tree     both are in one working tree (the same top-level folder) and each touched files there within RECENT_MS:
 *            their edits mix in that working tree. `files` gives what each touched, by conversation.
 *   branch   they are in different working trees and both branches changed the same path: merging the two brings
 *            those files together. A path both branches only took from a history they share does not count: when the
 *            merge base of the two HEADs is later than a branch's own merge base with the default branch, that branch's
 *            changes are read again from the pair's merge base. `files` gives the paths.
 *
 * A conversation of the list active within RECENT_MS that has no files read here yet, as after a restart, is read when
 * another conversation's turn ends (at most LAZY_MAX at a time), for its branch's files: what it touched needs a turn
 * of its own.
 *
 * Cost: git runs with no shell, with GIT_OPTIONAL_LOCKS=0 so that `git status` takes no index lock from the
 * conversation's own git commands, and each call is stopped after GIT_MS. One read of a conversation at a time: a turn
 * end while it is read reads it again after. A list of files is cut at MAX_FILES. A folder in no repository is not
 * tried again for OUTSIDE_MS, and the default branch of a repository is looked up again after DEFAULT_KEEP_MS.
 *
 *   create({ now, log, maxFiles })
 *     ended(row, { from, at }, rows)  a turn of conversation `row` ({ key, cwd }) ended at `at`, having begun no later
 *                                     than `from`; `rows`, the session table ([{ key, cwd, lastActiveAt }]), says who
 *                                     else was active
 *     take()                          the findings made since the last take(): [{ kind, pair, a, b, at, files, trees }],
 *                                     `a` the conversation whose turn ended, `pair` the same for either order, `trees`
 *                                     { [key]: { root, branch } }, branch '' for a detached HEAD
 *     current()                       the pairs that overlap now, for the marks of the Supervisor panel and the graphs
 *                                     (overlap-marks.js), from the reads already made, with no git run: each pair's
 *                                     latest finding, kept until a later comparison of the two finds nothing, either
 *                                     is no longer active within RECENT_MS, or, for `tree`, one of them has touched
 *                                     nothing there within RECENT_MS. [{ kind, pair, a, b, at, active, trees, files }],
 *                                     `active` { [key]: when it was last active }; `files` the paths for `branch`, and
 *                                     for `tree` { [key]: [[path, when touched]] }
 *     idle()                          a promise that resolves once nothing is being read
 *     stats()                         { runs }: the git commands run so far
 *   filesOf(cwd, { maxFiles })        one read of the working tree at `cwd`, or null outside git
 *   gitOptions()                      the options git runs with
 *
 * No editor API here.
 */
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const RECENT_MS = 60 * 60000;
const GIT_MS = 10000;
const MAX_FILES = 3000;
const OUTSIDE_MS = 10 * 60000;
const DEFAULT_KEEP_MS = 10 * 60000;
/* How much earlier than the pass that saw a turn start its first file may have been written: a pass every few seconds,
   and a turn's start counted once it has held. */
const SLACK_MS = 10000;
const LAZY_MAX = 8;
const KEPT = 500;
const MAX_BUFFER = 32 * 1024 * 1024;
const DEFAULTS = ['refs/remotes/origin/HEAD', 'refs/remotes/origin/main', 'refs/remotes/origin/master', 'refs/heads/main', 'refs/heads/master'];
/* Variables that would point git at another repository than the folder's. */
const REPO_VARS = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES'];

let runs = 0;
function gitOptions() {
  const env = { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' };
  for (const k of REPO_VARS) delete env[k];
  return { timeout: GIT_MS, maxBuffer: MAX_BUFFER, windowsHide: true, encoding: 'utf8', env };
}
/* git `args` in folder `cwd`: { ok, code, out }; `code` 1 for a command that answers no that way (merge-base
   --is-ancestor), -1 for one that did not run or was stopped. */
const git = (cwd, args) => new Promise((resolve) => {
  runs++;
  try {
    execFile('git', args, { ...gitOptions(), cwd }, (err, stdout) => {
      resolve({ ok: !err, code: err ? (typeof err.code === 'number' ? err.code : -1) : 0, out: err ? '' : String(stdout || '') });
    });
  } catch (_) { resolve({ ok: false, code: -1, out: '' }); }
});

const real = (p) => { try { return fs.realpathSync.native(p); } catch (_) { return path.resolve(p); } };
/* A folder as compared with another: Windows and macOS name one folder in any case. */
const sameKey = (p) => (process.platform === 'win32' || process.platform === 'darwin' ? p.toLowerCase() : p);
const zsplit = (s) => String(s || '').split('\0').filter(Boolean);
const keep = (map, k, v) => { if (map.size >= KEPT && !map.has(k)) map.delete(map.keys().next().value); map.set(k, v); return v; };

/* The working tree that holds `cwd`: { root, common, head, branch }, head '' with no commit yet; null outside git. */
async function treeOf(cwd) {
  let r = await git(cwd, ['rev-parse', '--show-toplevel', '--git-common-dir', 'HEAD', '--symbolic-full-name', 'HEAD']);
  let lines = r.ok ? r.out.split(/\r?\n/) : [];
  let head = '', branch = '';
  if (r.ok && lines.length >= 4) {
    head = /^[0-9a-f]{40,64}$/.test(lines[2]) ? lines[2] : '';
    branch = lines[3].startsWith('refs/heads/') ? lines[3].slice('refs/heads/'.length) : '';
  } else {
    r = await git(cwd, ['rev-parse', '--show-toplevel', '--git-common-dir']);
    lines = r.ok ? r.out.split(/\r?\n/) : [];
    if (!r.ok || lines.length < 2 || !lines[0] || !lines[1]) return null;
  }
  return { root: real(path.resolve(cwd, lines[0])), common: real(path.resolve(cwd, lines[1])), head, branch };
}

/* The default branch's ref in the repository at `cwd`, the first of DEFAULTS it has (origin/HEAD as the ref it names);
   '' when it has none. */
async function defaultRef(cwd) {
  const r = await git(cwd, ['for-each-ref', '--format=%(refname)%00%(symref)', ...DEFAULTS]);
  if (!r.ok) return '';
  const have = new Map(r.out.split(/\r?\n/).filter(Boolean).map((l) => { const [ref, sym] = l.split('\0'); return [ref, sym || '']; }));
  for (const ref of DEFAULTS) if (have.has(ref)) return have.get(ref) || ref;
  return '';
}

/* The paths `git status --porcelain -z` names, and those of them deleted from the working tree. */
function statusPaths(out) {
  const t = zsplit(out), paths = [], deleted = [];
  for (let i = 0; i < t.length; i++) {
    const xy = t[i].slice(0, 2), p = t[i].slice(3);
    if (!p) continue;
    paths.push(p);
    if (xy.includes('D')) deleted.push(p);
    /* A rename or copy names the path it came from next. */
    if ((xy[0] === 'R' || xy[0] === 'C') && t[i + 1]) paths.push(t[++i]);
  }
  return { paths, deleted };
}

/* Up to `max` distinct paths of `lists`, in order, and whether some were left out. */
function capped(lists, max) {
  const out = new Set();
  let truncated = false;
  for (const l of lists) for (const p of l) { if (out.has(p)) continue; if (out.size >= max) { truncated = true; break; } out.add(p); }
  return { files: [...out], truncated };
}

/* One read of the working tree at `cwd`: { root, common, head, branch, base, ref, files, status, deleted, truncated },
   `base` the merge base of HEAD and the default branch ('' with none), `status` the paths `git status` names; null
   outside git. `ref` names the default branch, read again with `refOf` given. */
async function filesOf(cwd, { maxFiles = MAX_FILES, refOf = defaultRef } = {}) {
  const w = await treeOf(cwd);
  if (!w) return null;
  const st = git(w.root, ['status', '--porcelain', '-z']);
  const ref = w.head ? await refOf(w.root, w.common) : '';
  const mb = ref ? await git(w.root, ['merge-base', 'HEAD', ref]) : { ok: false, out: '' };
  const base = mb.ok ? mb.out.trim() : '';
  const from = base || (w.head ? 'HEAD' : '');
  const diff = from ? await git(w.root, ['diff', '--name-only', '-z', '--no-renames', from]) : { ok: true, out: '' };
  const s = await st;
  if (!s.ok || !diff.ok) return null;
  const { paths, deleted } = statusPaths(s.out);
  const { files, truncated } = capped([zsplit(diff.out), paths], maxFiles);
  return { ...w, base, ref, files, status: paths.slice(0, maxFiles), deleted: deleted.slice(0, maxFiles), truncated };
}

/* The paths both lists name, a folder entry ("dir/") naming each path under it. */
function both(a, b) {
  const sb = new Set(b), out = new Set();
  for (const p of a) if (sb.has(p)) out.add(p);
  const dirs = (l) => l.filter((p) => p.endsWith('/'));
  for (const d of dirs(a)) for (const p of b) if (p !== d && p.startsWith(d)) out.add(p);
  for (const d of dirs(b)) for (const p of a) if (p !== d && p.startsWith(d)) out.add(p);
  return [...out].sort();
}

function create(deps = {}) {
  const now = () => (deps.now ? deps.now() : Date.now());
  const say = (l) => { try { if (deps.log) deps.log(l); } catch (_) { /* not logged */ } };
  const maxFiles = Number.isInteger(deps.maxFiles) && deps.maxFiles > 0 ? deps.maxFiles : MAX_FILES;
  /* Each conversation's latest read: { key, cwd, at, w (filesOf), touched: Map(path -> at) }. */
  const tables = new Map();
  /* The deletions each working tree had when last read, by sameKey(root). */
  const deletedOf = new Map();
  const outside = new Map(), refs = new Map(), bases = new Map(), ancestors = new Map();
  const reading = new Map(), again = new Map();
  let lastSeen = new Map(), findings = [];
  /* The latest finding of each pair that overlapped when last compared, by pair (current()). */
  const live = new Map();

  const refOf = async (cwd, common) => {
    const k = sameKey(common), had = refs.get(k);
    if (had && now() - had.at < DEFAULT_KEEP_MS) return had.ref;
    return keep(refs, k, { ref: await defaultRef(cwd), at: now() }).ref;
  };
  const mergeBase = async (cwd, a, b) => {
    const k = [a, b].sort().join(' ');
    if (bases.has(k)) return bases.get(k);
    const r = await git(cwd, ['merge-base', a, b]);
    return r.ok ? keep(bases, k, r.out.trim()) : '';
  };
  const isAncestor = async (cwd, a, b) => {
    const k = `${a} ${b}`;
    if (ancestors.has(k)) return ancestors.get(k);
    const r = await git(cwd, ['merge-base', '--is-ancestor', a, b]);
    return r.ok || r.code === 1 ? keep(ancestors, k, r.ok) : false;
  };
  const activeAt = (k) => Math.max(Number(lastSeen.get(k)) || 0, (tables.get(k) || {}).ended || 0);

  /* Reads conversation `row`'s working tree. With `turn` ({ from, at }), what it touched in that turn is kept too. */
  const read = async (row, turn) => {
    const cwd = String(row.cwd || '');
    if (!cwd || !path.isAbsolute(cwd)) return null;
    const out = outside.get(cwd);
    if (out && now() - out < OUTSIDE_MS) return null;
    let w = null;
    try { w = await filesOf(cwd, { maxFiles, refOf }); } catch (e) { say(`overlap: ${(e && e.message) || e}`); w = null; }
    if (!w) { keep(outside, cwd, now()); return null; }
    outside.delete(cwd);
    const was = tables.get(row.key);
    const touched = new Map(was && sameKey(was.w.root) === sameKey(w.root) ? was.touched : []);
    const at = turn ? turn.at : now();
    for (const [p, t] of touched) if (!(at - t < RECENT_MS)) touched.delete(p);
    const rootKey = sameKey(w.root), gone = new Set(w.deleted), before = deletedOf.get(rootKey);
    if (turn) {
      const lo = turn.from - SLACK_MS, hi = turn.at + SLACK_MS;
      const live = [...new Set(w.status.concat(w.files))].filter((p) => !gone.has(p));
      for (let i = 0; i < live.length; i += 64) {
        const stats = await Promise.all(live.slice(i, i + 64).map((p) => fs.promises.stat(path.join(w.root, p)).then((s) => s.mtimeMs, () => 0)));
        stats.forEach((m, j) => { if (m >= lo && m <= hi) touched.set(live[i + j], at); });
      }
      if (before) for (const p of gone) if (!before.has(p)) touched.set(p, at);
    }
    keep(deletedOf, rootKey, gone);
    const t = { key: row.key, cwd, at: now(), ended: turn ? turn.at : (was && was.ended) || 0, w, touched };
    keep(tables, row.key, t);
    return t;
  };

  /* The paths of `z`'s branch to compare with another branch whose merge base with it is `pb`. */
  const ownFrom = async (z, pb, cwd) => {
    if (!pb || z.w.base === pb) return z.w.files;
    if (z.w.base && !(await isAncestor(cwd, z.w.base, pb))) return z.w.files;
    const d = await git(z.w.root, ['diff', '--name-only', '-z', '--no-renames', pb]);
    return d.ok ? capped([zsplit(d.out), z.w.status], maxFiles).files : z.w.files;
  };
  const pairOf = (kind, a, b) => [kind, ...[a, b].sort()].join('\n');
  const treesOf = (...list) => Object.fromEntries(list.map((z) => [z.key, { root: z.w.root, branch: z.w.branch }]));

  /* Compares `x`, read just now, with each other conversation of its repository active within RECENT_MS. */
  const compare = async (x, at) => {
    const xRoot = sameKey(x.w.root), xCommon = sameKey(x.w.common);
    for (const y of [...tables.values()]) {
      if (y.key === x.key || sameKey(y.w.common) !== xCommon || !(at - activeAt(y.key) < RECENT_MS)) continue;
      const tp = pairOf('tree', x.key, y.key), bp = pairOf('branch', x.key, y.key);
      if (sameKey(y.w.root) === xRoot) {
        live.delete(bp);
        const mine = [...x.touched].filter(([, t]) => at - t < RECENT_MS).map(([p]) => p).sort();
        const theirs = [...y.touched].filter(([, t]) => at - t < RECENT_MS).map(([p]) => p).sort();
        if (!mine.length || !theirs.length) { live.delete(tp); continue; }
        const f = { kind: 'tree', pair: tp, a: x.key, b: y.key, at, files: { [x.key]: mine, [y.key]: theirs }, trees: treesOf(x, y) };
        findings.push(f);
        live.set(tp, f);
        continue;
      }
      live.delete(tp);
      if (!both(x.w.files, y.w.files).length) { live.delete(bp); continue; }
      const pb = x.w.head && y.w.head ? await mergeBase(x.w.root, x.w.head, y.w.head) : '';
      const files = both(await ownFrom(x, pb, x.w.root), await ownFrom(y, pb, x.w.root));
      if (!files.length) { live.delete(bp); continue; }
      const f = { kind: 'branch', pair: bp, a: x.key, b: y.key, at, files, trees: treesOf(x, y) };
      findings.push(f);
      live.set(bp, f);
    }
  };

  const ended = (row, turn, rows) => {
    if (!row || typeof row.key !== 'string' || !row.cwd) return;
    const at = Number(turn && turn.at) || now();
    lastSeen = new Map((Array.isArray(rows) ? rows : []).filter((c) => c && c.key).map((c) => [c.key, Number(c.lastActiveAt) || 0]));
    lastSeen.set(row.key, Math.max(lastSeen.get(row.key) || 0, at));
    for (const k of [...tables.keys()]) if (!(at - activeAt(k) < RECENT_MS)) tables.delete(k);
    if (reading.has(row.key)) { again.set(row.key, { row, turn: { from: Math.min(again.has(row.key) ? again.get(row.key).turn.from : Infinity, Number(turn && turn.from) || at), at } }); return; }
    const job = (async () => {
      let cur = { row, turn: { from: Number(turn && turn.from) || at, at } };
      while (cur) {
        const lazy = (Array.isArray(rows) ? rows : []).filter((c) => c && c.key !== cur.row.key && c.cwd && !tables.has(c.key) && !reading.has(c.key)
          && cur.turn.at - (Number(c.lastActiveAt) || 0) < RECENT_MS).slice(0, LAZY_MAX);
        for (const c of lazy) await read(c, null);
        const x = await read(cur.row, cur.turn);
        if (x) await compare(x, cur.turn.at);
        cur = again.get(row.key) || null;
        again.delete(row.key);
      }
    })().catch((e) => say(`overlap: ${(e && e.message) || e}`)).finally(() => reading.delete(row.key));
    reading.set(row.key, job);
  };

  /* The pairs that overlap now (see current() above): a pair whose two conversations are no longer of one repository,
     in one working tree for `tree` and two for `branch`, or not both active within RECENT_MS, is dropped. */
  const current = () => {
    const at = now(), out = [];
    for (const [pair, f] of [...live]) {
      const x = tables.get(f.a), y = tables.get(f.b);
      const sameRoot = !!x && !!y && sameKey(x.w.root) === sameKey(y.w.root);
      if (!x || !y || sameKey(x.w.common) !== sameKey(y.w.common) || sameRoot !== (f.kind === 'tree')
        || !(at - activeAt(f.a) < RECENT_MS) || !(at - activeAt(f.b) < RECENT_MS)) { live.delete(pair); continue; }
      const active = { [f.a]: activeAt(f.a), [f.b]: activeAt(f.b) };
      if (f.kind === 'branch') { out.push({ kind: f.kind, pair, a: f.a, b: f.b, at: f.at, active, trees: f.trees, files: f.files.slice() }); continue; }
      const fresh = (z) => [...z.touched].filter(([, t]) => at - t < RECENT_MS).sort((p, q) => (p[0] < q[0] ? -1 : p[0] > q[0] ? 1 : 0));
      const mine = fresh(x), theirs = fresh(y);
      if (!mine.length || !theirs.length) { live.delete(pair); continue; }
      out.push({ kind: f.kind, pair, a: f.a, b: f.b, at: f.at, active, trees: treesOf(x, y), files: { [f.a]: mine, [f.b]: theirs } });
    }
    return out;
  };

  return {
    ended,
    take: () => { const out = findings; findings = []; return out; },
    current,
    idle: async () => { while (reading.size) await Promise.all([...reading.values()]); },
    stats: () => ({ runs }),
  };
}

module.exports = { create, filesOf, gitOptions, both, statusPaths, RECENT_MS, GIT_MS, MAX_FILES, OUTSIDE_MS, SLACK_MS };
