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
 *   touched  the files of those whose content changed within the turn that ended, and the files deleted since this
 *            working tree was last read here for a turn's end (tracked ones as `git status` names them, untracked ones
 *            once gone from disk); each kept for RECENT_MS from that turn's end. A wholly untracked folder stands for
 *            the files under it, as `git ls-files --others` lists them, so that making and deleting a file in it, which
 *            changes only the folder's own modification time, counts for nothing. A folder with more files on disk than
 *            UNDER_FILES, or than what is left of UNDER_TOTAL for the read, or whose files hold more than UNDER_BYTES or
 *            more unread bytes than what is left of the read's HASH_BUDGET, is taken whole instead: one entry, by the
 *            folder's own modification time, with nothing under it listed, looked at or read. A file's content changed
 *            within the turn when its
 *            modification time falls within the turn and its digest is not the one the reads of this working tree, by
 *            any conversation, have seen for it since before the turn began: a file written again as it was, or only
 *            touched, does not count. A file with no such digest to compare (the working tree's first read here, as
 *            after a restart, a file new to the list, one longer than the digest limit or past a read's budget) counts
 *            by its modification time alone. A folder named as a path, such as a submodule, does not count.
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
 * end while it is read reads it again after. A list of files is cut at MAX_FILES. The files under an untracked folder
 * are counted on disk before git lists them, the count stopped past the limit: `git ls-files` walks the whole folder
 * before it prints anything, so stopping its output early would not bound it. A folder in no repository is not tried
 * again for OUTSIDE_MS, and the default branch of a repository is looked up again after DEFAULT_KEEP_MS. Each read
 * takes a SHA-1 digest of each listed file, a tracked one up to MAX_HASH bytes long, at most HASH_BUDGET bytes in all;
 * it keeps the last digest instead while the file's size, modification and change times and inode stay the same and
 * it was not written within RACY_MS of being read. The digests of the latest read of a working tree are kept, for
 * TREES_KEPT working trees at most.
 *
 *   create({ now, log, maxFiles, maxHash, underFiles, underTotal, underBytes, hashBudget })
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
 *     stats()                         { runs, hashed }: the git commands run and the bytes read for digests so far
 *   filesOf(cwd, { maxFiles, underFiles, underTotal })
 *                                     one read of the working tree at `cwd`, or null outside git: `under` the files of
 *                                     each untracked folder listed ([{ dir, files }]), `inside` all of them, `whole` the
 *                                     folders taken whole for their count of files
 *   gitOptions()                      the options git runs with
 *
 * No editor API here.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const RECENT_MS = 60 * 60000;
const GIT_MS = 10000;
const MAX_FILES = 3000;
/* What one read may cost, on a warm cache about 12 us to look at a file and 1 ms to read 1 MiB: well under a second
   on a slower disk or system. */
const MAX_HASH = 8 * 1024 * 1024;
const HASH_BUDGET = 32 * 1024 * 1024;
const UNDER_FILES = 1000;
const UNDER_TOTAL = 2000;
const UNDER_BYTES = 16 * 1024 * 1024;
/* Files read in one piece rather than as a stream. */
const SMALL_FILE = 1024 * 1024;
/* A file written this close to being read may change again within the same timestamp. */
const RACY_MS = 2000;
const TREES_KEPT = 64;
/* Untracked folders named to one `git ls-files`, and the bytes of its output read per path wanted. */
const DIRS_PER_RUN = 50;
const PATH_BYTES = 512;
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

let runs = 0, hashed = 0;
function gitOptions() {
  const env = { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' };
  for (const k of REPO_VARS) delete env[k];
  return { timeout: GIT_MS, maxBuffer: MAX_BUFFER, windowsHide: true, encoding: 'utf8', env };
}
/* git `args` in folder `cwd`: { ok, code, out, cut }; `code` 1 for a command that answers no that way (merge-base
   --is-ancestor), -1 for one that did not run or was stopped. With `bytes`, git is stopped once it has printed more
   than that: `cut` then, with what it printed up to there. */
const git = (cwd, args, bytes = 0) => new Promise((resolve) => {
  runs++;
  try {
    execFile('git', args, { ...gitOptions(), cwd, ...(bytes ? { maxBuffer: bytes } : {}) }, (err, stdout) => {
      const cut = !!bytes && !!err && err.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER';
      const ok = !err || cut;
      resolve({ ok, code: ok ? 0 : (typeof err.code === 'number' ? err.code : -1), out: ok ? String(stdout || '') : '', cut });
    });
  } catch (_) { resolve({ ok: false, code: -1, out: '', cut: false }); }
});

const real = (p) => { try { return fs.realpathSync.native(p); } catch (_) { return path.resolve(p); } };
/* A folder as compared with another: Windows and macOS name one folder in any case. */
const sameKey = (p) => (process.platform === 'win32' || process.platform === 'darwin' ? p.toLowerCase() : p);
const zsplit = (s) => String(s || '').split('\0').filter(Boolean);
const keep = (map, k, v, max = KEPT) => { if (map.size >= max && !map.has(k)) map.delete(map.keys().next().value); map.set(k, v); return v; };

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

/* The files on disk under folder `dir` of the working tree at `root`, a nested repository's .git left out, counted up
   to `limit` + 1: the walk stops there, reading each folder a batch of entries at a time. */
async function countUnder(root, dir, limit) {
  const todo = [path.join(root, dir)];
  let n = 0;
  while (todo.length && n <= limit) {
    const d = todo.pop();
    let h = null;
    try { h = await fs.promises.opendir(d); } catch (_) { continue; }
    try {
      for await (const e of h) {
        if (e.isDirectory()) { if (e.name !== '.git') todo.push(path.join(d, e.name)); } else if (++n > limit) break;
      }
    } catch (_) { /* counted so far */ }
  }
  return n;
}

/* The files under the wholly untracked folders `dirs` of the working tree at `root`, as `git ls-files --others` lists
   them, so leaving out ignored files and a nested repository's folder: { under: [{ dir, files }], whole }, `whole` the
   folders with more files on disk than `perDir`, or than what is left of `total` for all of them, which git is not run
   for. */
async function inside(root, dirs, perDir, total) {
  const listed = [], whole = [];
  let left = total;
  for (const d of dirs) {
    const n = await countUnder(root, d, Math.min(perDir, left));
    if (n > perDir || n > left) whole.push(d); else { listed.push(d); left -= n; }
  }
  const under = [];
  for (let i = 0; i < listed.length; i += DIRS_PER_RUN) {
    const part = listed.slice(i, i + DIRS_PER_RUN);
    const r = await git(root, ['--literal-pathspecs', 'ls-files', '--others', '--exclude-standard', '-z', '--', ...part], (total + 1) * PATH_BYTES);
    /* A list cut short or not read leaves those folders whole. */
    if (!r.ok || r.cut) { whole.push(...part); continue; }
    const got = zsplit(r.out).filter((p) => !p.endsWith('/'));
    for (const d of part) under.push({ dir: d, files: got.filter((p) => p.startsWith(d)) });
  }
  return { under, whole };
}

/* A digest of the bytes of `file`, `size` long as last looked at: read in one piece up to SMALL_FILE, else as a stream;
   null when it cannot be read. */
const sumOf = (file, size) => new Promise((resolve) => {
  const h = crypto.createHash('sha1');
  if (size <= SMALL_FILE) {
    fs.promises.readFile(file).then((b) => { hashed += b.length; resolve(h.update(b).digest('base64')); }, () => resolve(null));
    return;
  }
  try {
    const s = fs.createReadStream(file);
    s.on('data', (c) => { hashed += c.length; h.update(c); });
    s.on('error', () => resolve(null));
    s.on('end', () => resolve(h.digest('base64')));
  } catch (_) { resolve(null); }
});

/* Path `p` of the working tree at `root` as lstat gives it: its stats, null when it is not on disk, false when it
   cannot be looked at. */
const statOf = (root, p) => fs.promises.lstat(path.join(root, p)).then((s) => s, (e) => (e && (e.code === 'ENOENT' || e.code === 'ENOTDIR') ? null : false));
const sigOf = (s) => `${s.size}:${s.mtimeMs}:${s.ctimeMs}:${s.ino}`;
/* Whether `r`, the last read's record of a file, still gives its digest for stats `s`. */
const reuses = (r, s) => !!r && r.cache && r.sum !== null && r.sig === sigOf(s);

/* What path `p` of the working tree at `root`, with stats `s` (statOf), holds, given `r`, the last read's record of
   it: { m, dir: true } for a folder, else { m, sig, sum, cache }: `m` its modification time, `sum` a digest of its
   bytes (of its target for a symbolic link), or null for a file longer than `limits.file` or than what is left of the
   read's budget `limits.left`; `cache` whether `sum` may be kept while `sig` stays the same. */
async function look(root, p, s, r, limits) {
  if (!s) return { m: 0, sig: '', sum: null, cache: false };
  const m = s.mtimeMs;
  if (s.isDirectory()) return { m, dir: true };
  const sig = sigOf(s);
  const cache = Date.now() - Math.max(m, s.ctimeMs) > RACY_MS;
  if (reuses(r, s)) return { m, sig, sum: r.sum, cache };
  if (s.isSymbolicLink()) {
    try { return { m, sig, sum: `link:${await fs.promises.readlink(path.join(root, p))}`, cache }; } catch (_) { return { m, sig, sum: null, cache }; }
  }
  if (!s.isFile() || s.size > limits.file || s.size > limits.left) return { m, sig, sum: null, cache };
  limits.left -= s.size;
  return { m, sig, sum: await sumOf(path.join(root, p), s.size), cache };
}

/* One read of the working tree at `cwd`: { root, common, head, branch, base, ref, files, status, deleted, under,
   inside, whole, truncated }, `base` the merge base of HEAD and the default branch ('' with none), `status` the paths
   `git status` names, `under`, `inside` and `whole` the files of the untracked folders it names (inside()); null
   outside git. `ref` names the default branch, read again with `refOf` given. */
async function filesOf(cwd, { maxFiles = MAX_FILES, underFiles = UNDER_FILES, underTotal = UNDER_TOTAL, refOf = defaultRef } = {}) {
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
  const status = paths.slice(0, maxFiles);
  const { under, whole } = await inside(w.root, status.filter((p) => p.endsWith('/')), underFiles, underTotal);
  return { ...w, base, ref, files, status, deleted: deleted.slice(0, maxFiles), under, inside: under.flatMap((u) => u.files), whole, truncated };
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
  const count = (v, d) => (Number.isInteger(v) && v >= 0 ? v : d);
  const maxHash = count(deps.maxHash, MAX_HASH), hashBudget = count(deps.hashBudget, HASH_BUDGET);
  const underFiles = count(deps.underFiles, UNDER_FILES), underTotal = count(deps.underTotal, UNDER_TOTAL), underBytes = count(deps.underBytes, UNDER_BYTES);
  /* Each conversation's latest read: { key, cwd, at, w (filesOf), touched: Map(path -> at) }. */
  const tables = new Map();
  /* What each working tree held when last read, by sameKey(root), whichever conversation read it: { gone: the deletions
     `git status` named, seen: Map(path -> { sig, sum, cache, at }) }, `at` when the reads first saw `sum` for the path
     with no other digest seen since. */
  const trees = new Map();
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
    try { w = await filesOf(cwd, { maxFiles, underFiles, underTotal, refOf }); } catch (e) { say(`overlap: ${(e && e.message) || e}`); w = null; }
    if (!w) { keep(outside, cwd, now()); return null; }
    outside.delete(cwd);
    const was = tables.get(row.key);
    const touched = new Map(was && sameKey(was.w.root) === sameKey(w.root) ? was.touched : []);
    const at = turn ? turn.at : now();
    for (const [p, t] of touched) if (!(at - t < RECENT_MS)) touched.delete(p);
    const rootKey = sameKey(w.root), gone = new Set(w.deleted), last = trees.get(rootKey);
    const had = last ? last.seen : new Map();
    /* Every read looks, so that the digests a later turn compares with were taken before it began. */
    const live = [...new Set(w.status.concat(w.files, w.inside))].filter((p) => !p.endsWith('/') && !gone.has(p));
    const stats = new Map();
    for (let i = 0; i < live.length; i += 64) {
      const part = live.slice(i, i + 64);
      (await Promise.all(part.map((p) => statOf(w.root, p)))).forEach((s, j) => stats.set(part[j], s));
    }
    const looks = new Map();
    const lookAll = async (list, limits) => {
      for (let i = 0; i < list.length; i += 64) {
        const part = list.slice(i, i + 64);
        (await Promise.all(part.map((p) => (stats.get(p) === null ? null : look(w.root, p, stats.get(p), had.get(p), limits))))).forEach((l, j) => looks.set(part[j], l));
      }
    };
    const limits = { file: maxHash, left: hashBudget };
    const folderOf = new Map(w.under.flatMap((u) => u.files.map((p) => [p, u.dir])));
    await lookAll(live.filter((p) => !folderOf.has(p)), limits);
    /* An untracked folder is read all or not at all. */
    const whole = [...w.whole];
    for (const u of w.under) {
      let size = 0, unread = 0;
      for (const p of u.files) {
        const s = stats.get(p);
        if (s && s.isFile()) { size += s.size; if (!reuses(had.get(p), s)) unread += s.size; }
      }
      if (size > underBytes || unread > limits.left) { whole.push(u.dir); continue; }
      const mine = { file: underBytes, left: limits.left };
      await lookAll(u.files.filter((p) => stats.has(p)), mine);
      limits.left = mine.left;
    }
    const inWhole = (p) => whole.some((d) => p.startsWith(d));
    const wholeStats = turn ? await Promise.all(whole.map((d) => statOf(w.root, d))) : [];
    /* What the last read here saw that is no longer on disk, with no deletion of it named by `git status`: deleted since. */
    const lost = [...looks].filter(([p, l]) => l === null && had.has(p)).map(([p]) => p);
    const left = [...had.keys()].filter((p) => !gone.has(p) && !looks.has(p) && !inWhole(p));
    for (let i = 0; i < left.length; i += 64) {
      const part = left.slice(i, i + 64);
      (await Promise.all(part.map((p) => statOf(w.root, p)))).forEach((s, j) => { if (s === null) lost.push(part[j]); });
    }
    const seenAt = now(), seen = new Map();
    const lo = turn ? turn.from - SLACK_MS : 0, hi = turn ? turn.at + SLACK_MS : 0;
    for (const [p, l] of looks) {
      if (!l || l.dir) continue;
      const r = had.get(p), same = !!r && l.sum !== null && r.sum === l.sum;
      seen.set(p, { sig: l.sig, sum: l.sum, cache: l.cache, at: same ? r.at : seenAt });
      if (turn && l.m >= lo && l.m <= hi && !(same && r.at <= lo)) touched.set(p, at);
    }
    /* What a folder taken whole held when last listed is kept for when it is listed again. */
    for (const [p, r] of had) if (!seen.has(p) && inWhole(p)) seen.set(p, r);
    if (turn) {
      whole.forEach((d, i) => { const s = wholeStats[i]; if (s && s.mtimeMs >= lo && s.mtimeMs <= hi) touched.set(d, at); });
      if (last) for (const p of gone) if (!last.gone.has(p)) touched.set(p, at);
      for (const p of lost) touched.set(p, at);
    }
    /* A read for no turn, as of a conversation read before another's turn is, leaves the deletions it finds to the next
       read for a turn. */
    if (!turn && last) for (const p of lost) seen.set(p, had.get(p));
    keep(trees, rootKey, { gone: turn || !last ? gone : new Set([...gone].filter((p) => last.gone.has(p))), seen }, TREES_KEPT);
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
    stats: () => ({ runs, hashed }),
  };
}

module.exports = { create, filesOf, gitOptions, both, statusPaths, RECENT_MS, GIT_MS, MAX_FILES, OUTSIDE_MS, SLACK_MS, UNDER_FILES, UNDER_TOTAL, UNDER_BYTES, HASH_BUDGET };
