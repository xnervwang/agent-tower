// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Putting back on disk what a Codex turn changed, as Codex's own panel undoes a turn from the card of files it edited.
 *
 * Codex's panel does not ask Codex for this: thread/revert only drops turns from the history and leaves the files as
 * they are. It builds a patch from each of the turn's applied fileChange items, in the git form its page writes for one
 * (pageDiff below), and has git apply each of them with -R in the repository's root, the turn's last one first. A patch
 * made that way has no index lines, so git applies it whole or not at all, without a three-way merge. The panel will not
 * undo a turn whose files lie outside a git repository's work tree (it has no way to write the patch's paths then), nor
 * one whose patches come to more than a megabyte; git's refusal it shows with the files git skipped or found in
 * conflict, in the words of WORDS.
 *
 * The functions here, all of them for the engine's rewinds (src/engines/codex/branching.js):
 *   batchesOf(turns, cwd)        the applied fileChange items of `turns` in order, each { cwd, changes }: `cwd` the folder
 *                                of the last command before it, as the page reads it, else the conversation's
 *   gitRootOf(dir), insideGitRepo(dir)   the work tree `dir` is in (its real path), as a Promise, or '' outside any;
 *                                and whether there is one, at once. Both read the files as git looks for its
 *                                repository, without running git: an empty .git folder is none, a broken .git file
 *                                stops the search
 *   planOf(batches, root, { reapply })   { patches: [{ cwd, diff }], files } for `root`, or { why } when it cannot be undone:
 *                                'outsideRepo' (a file outside the work tree), 'tooLarge', 'unknownChange' (a kind of
 *                                change Codex 0.177 does not make); `files` what undoing does to
 *                                each file, [{ file, status, additions, deletions, patch }], `status` 'deleted' for one
 *                                undoing removes, 'added' for one it brings back, 'modified', the counts and the patch
 *                                those of undoing it; with `reapply`, of applying the changes again (status 'added' for a
 *                                file that brings back, 'deleted' for one it removes)
 *   applyAll(root, patches, revert)   Promise of { ok: true } or { ok: false, result }: each patch applied in turn (with
 *                                -R when `revert`), and when one fails, those applied before it applied back the other
 *                                way, so that the files are left as they were. `result` is git's answer to the one that
 *                                failed, { status, appliedPaths, skippedPaths, conflictedPaths, errorCode?, output }
 *   failureOf(action, result)    { title, detail } in the words of Codex's panel, `action` 'undo' or 'reapply'
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

/* The most of a turn's changes Codex's panel puts into patches, in characters, past which it will not undo the turn. */
const PATCH_MAX = 1048576;

const WORDS = Object.freeze({
  undo: {
    notGitRepo: 'Undo requires a Git repository', partial: 'Some changes reverted', none: 'No changes reverted',
    failed: 'Failed to revert changes', intro: 'There were issues reverting some files', done: 'Changes reverted',
  },
  reapply: {
    notGitRepo: 'Reapply requires a Git repository', partial: 'Some changes reapplied', none: 'No changes reapplied',
    failed: 'Failed to reapply changes', intro: 'There were issues reapplying some files', done: 'Changes reapplied',
  },
  notGitRepoDetail: 'This action only works when running in a Git repository.',
  noDetails: 'No file details were returned for this patch action.',
});

const posix = (p) => p.split(path.sep).join('/');
/* What Codex 0.177 writes after a moved file's hunks ("Moved to: <its new path>"), which git passes over and the files'
   patches leave out. */
const MOVED_NOTE = /\n+Moved to: [^\n]*\n?$/;

/* The applied fileChange items of `turns`, oldest first, each with the folder Codex's page reads it against: that of
   the last command run before it in the turns, else `cwd`. */
function batchesOf(turns, cwd) {
  const out = [];
  let at = String(cwd || '');
  for (const t of Array.isArray(turns) ? turns : []) {
    for (const it of (t && Array.isArray(t.items) ? t.items : [])) {
      if (!it) continue;
      if (it.type === 'commandExecution') { if (typeof it.cwd === 'string' && it.cwd) at = it.cwd; continue; }
      if (it.type !== 'fileChange' || it.status !== 'completed') continue;
      const changes = (Array.isArray(it.changes) ? it.changes : []).filter((c) => c && typeof c.path === 'string' && c.kind && typeof c.kind.type === 'string');
      if (changes.length) out.push({ cwd: at, changes, turnId: String((t && t.id) || ''), itemId: String(it.id || '') });
    }
  }
  return out;
}

function run(cwd, args, input) {
  return new Promise((resolve) => {
    let out = '';
    let err = '';
    let child;
    try { child = spawn('git', args, { cwd, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }); } catch (e) { resolve({ code: null, stdout: '', stderr: String(e.message) }); return; }
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => resolve({ code: null, stdout: out, stderr: `${err}${e.message}` }));
    child.on('close', (code) => resolve({ code, stdout: out, stderr: err }));
    child.stdin.on('error', () => {});
    child.stdin.end(input || '');
  });
}

/* A path's real form: the real path of the nearest folder of it that exists, with the rest after it, since a file the
   turn removed or added is not there to be resolved itself. */
function realOf(p) {
  const tail = [];
  let at = path.resolve(p);
  for (;;) {
    try { return path.join(fs.realpathSync.native(at), ...tail.reverse()); } catch (_) { /* not there */ }
    const up = path.dirname(at);
    if (up === at) return path.resolve(p);
    tail.push(path.basename(at));
    at = up;
  }
}

async function gitRootOf(dir, env = process.env) {
  try { if (!dir || !fs.statSync(dir).isDirectory()) return ''; } catch (_) { return ''; }
  return workTreeOf(dir, env);
}

/* Whether `d` is a git directory as git tells one: a HEAD that names a ref under refs/ (in the file or as its symbolic
   link) or holds an object id, and an objects and a refs folder, in the common directory a linked work tree's names. */
const HEAD_ID = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/;
function isDir(p) { try { return fs.statSync(p).isDirectory(); } catch (_) { return false; } }
function isGitDir(d) {
  const head = path.join(d, 'HEAD');
  let st;
  try { st = fs.lstatSync(head); } catch (_) { return false; }
  if (st.isSymbolicLink()) {
    try { if (!fs.readlinkSync(head).startsWith('refs/')) return false; } catch (_) { return false; }
  } else {
    let text = '';
    try { text = fs.readFileSync(head, 'utf8').slice(0, 255); } catch (_) { return false; }
    const ref = /^ref:\s*(.*)/.exec(text);
    if (ref ? !ref[1].startsWith('refs/') : !HEAD_ID.test(text.trim())) return false;
  }
  let common = d;
  try { const c = fs.readFileSync(path.join(d, 'commondir'), 'utf8').trim(); if (c) common = path.resolve(d, c); } catch (_) { /* its own */ }
  return isDir(path.join(common, 'objects')) && isDir(path.join(common, 'refs'));
}
/* What git finds at folder `at`: 'tree' a work tree (a .git folder that is a git directory, or a .git file whose
   gitdir: line names one), 'stop' where git stops looking with none (a .git file that is not one, or `at` a bare
   repository's own folder), '' where it looks on above. */
function gitAt(at) {
  const dotGit = path.join(at, '.git');
  let st = null;
  try { st = fs.statSync(dotGit); } catch (_) { st = null; }
  if (st && st.isDirectory() && isGitDir(dotGit)) return 'tree';
  if (st && st.isFile()) {
    let text = '';
    try { text = fs.readFileSync(dotGit, 'utf8'); } catch (_) { return 'stop'; }
    const m = /^gitdir: (.+)$/.exec(text.split(/\r?\n/)[0].trimEnd());
    return m && isGitDir(path.resolve(at, m[1])) ? 'tree' : 'stop';
  }
  return isGitDir(at) ? 'stop' : '';
}
/* The work tree git takes `dir` to be in (its real path, the folder holding its .git), or '' for none, read at once
   and without running git: from `dir` up, as git looks, stopping where git stops (a filesystem's edge unless
   GIT_DISCOVERY_ACROSS_FILESYSTEM is on, the folders GIT_CEILING_DIRECTORIES names). An empty .git folder, as for
   git, is no repository. */
function workTreeOf(dir, env = process.env) {
  if (!dir) return '';
  let at;
  try { at = fs.realpathSync.native(path.resolve(dir)); } catch (_) { return ''; }
  const across = /^(1|true|yes|on)$/i.test(String(env.GIT_DISCOVERY_ACROSS_FILESYSTEM || ''));
  const ceilings = String(env.GIT_CEILING_DIRECTORIES || '').split(path.delimiter).filter((c) => c && path.isAbsolute(c)).map((c) => path.resolve(c));
  let dev = null;
  try { dev = fs.statSync(at).dev; } catch (_) { return ''; }
  for (;;) {
    const found = gitAt(at);
    if (found) return found === 'tree' ? at : '';
    const up = path.dirname(at);
    if (up === at || ceilings.includes(up)) return '';
    let upDev = null;
    try { upDev = fs.statSync(up).dev; } catch (_) { return ''; }
    if (!across && upDev !== dev) return '';
    at = up;
  }
}
const insideGitRepo = (dir, env = process.env) => !!workTreeOf(dir, env);

/* A change's path as the patch writes it, relative to `root` in forward slashes, or null outside it. */
function relativeTo(root, p, cwd) {
  const abs = realOf(path.isAbsolute(p) ? p : path.resolve(cwd || root, p));
  const rel = path.relative(root, abs);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return posix(rel);
}

/* One change in the git form Codex's page writes for it: an update's hunks under a header, an added or removed file's
   content as one hunk. `rel` and `to` are the paths in the patch, `to` an update's new path when it moved. */
function pageDiff(kind, rel, to, text) {
  if (kind === 'update') {
    const body = String(text || '').trimStart();
    let head = body.startsWith('diff --git ') ? '' : `diff --git a/${rel} b/${to}\n`;
    if (body.startsWith('@@') || body === '') head += `--- a/${rel}\n+++ b/${to}\n`;
    return head + body;
  }
  const added = kind === 'add';
  const header = `diff --git a/${rel} b/${rel}\n${added ? 'new' : 'deleted'} file mode 100644\n--- ${added ? '/dev/null' : `a/${rel}`}\n+++ ${added ? `b/${rel}` : '/dev/null'}`;
  const content = String(text || '');
  if (content === '') return header;
  const ends = content.endsWith('\n');
  const lines = (ends ? content.slice(0, -1) : content).split('\n');
  const mark = added ? '+' : '-';
  const range = added ? `-0,0 +1,${lines.length}` : `-1,${lines.length} +0,0`;
  return `${header}\n@@ ${range} @@\n${mark}${lines.join(`\n${mark}`)}${ends ? '\n' : '\n\\ No newline at end of file\n'}`;
}

/* A file's patch turned the other way: what undoing it does, each run of changed lines with its removals first. */
function reversed(diff) {
  const out = [];
  let inHunk = false;
  let run = [];
  const flush = () => {
    for (const sign of ['-', '+']) for (const r of run) if (r.line[0] === sign) out.push(r.line, ...r.tail);
    run = [];
  };
  for (const line of String(diff).split('\n')) {
    if (inHunk && (line.startsWith('+') || line.startsWith('-'))) { run.push({ line: `${line[0] === '+' ? '-' : '+'}${line.slice(1)}`, tail: [] }); continue; }
    if (inHunk && line.startsWith('\\') && run.length) { run[run.length - 1].tail.push(line); continue; }
    flush();
    if (line.startsWith('diff --git ')) {
      inHunk = false;
      const m = /^diff --git a\/(.*) b\/(.*)$/.exec(line);
      out.push(m ? `diff --git a/${m[2]} b/${m[1]}` : line);
      continue;
    }
    const hunk = /^@@ -(\d+(?:,\d+)?) \+(\d+(?:,\d+)?) @@(.*)$/.exec(line);
    if (hunk) { inHunk = true; out.push(`@@ -${hunk[2]} +${hunk[1]} @@${hunk[3]}`); continue; }
    if (!inHunk) {
      if (line.startsWith('--- ')) { out.push(null); out.push(`+++ ${line.slice(4).replace(/^a\//, 'b/')}`); continue; }
      if (line.startsWith('+++ ')) {
        const at = out.lastIndexOf(null);
        const from = `--- ${line.slice(4).replace(/^b\//, 'a/')}`;
        if (at >= 0) out[at] = from; else out.push(from);
        continue;
      }
      if (line.startsWith('new file mode ')) { out.push(`deleted file mode ${line.slice(14)}`); continue; }
      if (line.startsWith('deleted file mode ')) { out.push(`new file mode ${line.slice(18)}`); continue; }
    }
    out.push(line);
  }
  flush();
  return out.filter((l) => l !== null).join('\n');
}

/* The lines a file's patch adds and removes. */
function counts(diff) {
  let add = 0;
  let del = 0;
  let inHunk = false;
  for (const line of String(diff).split('\n')) {
    if (line.startsWith('diff --git ')) { inHunk = false; continue; }
    if (line.startsWith('@@')) { inHunk = true; continue; }
    if (!inHunk) continue;
    if (line.startsWith('+')) add++;
    else if (line.startsWith('-')) del++;
  }
  return { add, del };
}

function planOf(batches, root, { reapply = false } = {}) {
  const patches = [];
  const touched = [];
  let size = 0;
  for (const b of batches) {
    const parts = [];
    for (const c of b.changes) {
      const kind = c.kind.type;
      if (kind !== 'add' && kind !== 'delete' && kind !== 'update') return { why: 'unknownChange' };
      size += String(c.diff || '').length;
      if (size > PATCH_MAX) return { why: 'tooLarge' };
      const rel = relativeTo(root, c.path, b.cwd);
      const moved = kind === 'update' && c.kind.move_path ? relativeTo(root, c.kind.move_path, b.cwd) : rel;
      if (rel === null || moved === null) return { why: 'outsideRepo' };
      const one = pageDiff(kind, rel, moved, c.diff);
      parts.push(one);
      touched.push({ kind, rel, to: moved, diff: one.replace(MOVED_NOTE, '\n') });
    }
    const diff = parts.join('\n');
    if (diff.length > PATCH_MAX) return { why: 'tooLarge' };
    patches.push({ cwd: b.cwd, diff });
  }
  if (patches.reduce((n, p) => n + p.diff.length, 0) > PATCH_MAX) return { why: 'tooLarge' };
  return { patches, files: reapply ? reappliedOf(touched) : filesOf(touched) };
}

/* What undoing `touched` (each change in the order the turns made them) does to each file, newest change first. */
function filesOf(touched) {
  const before = new Map();
  const now = new Map();
  const order = [];
  const seen = (p) => { if (!order.includes(p)) order.push(p); };
  for (const t of touched) {
    if (t.kind === 'add') { if (!before.has(t.rel)) before.set(t.rel, false); now.set(t.rel, true); seen(t.rel); continue; }
    if (!before.has(t.rel)) before.set(t.rel, true);
    seen(t.rel);
    if (t.kind === 'delete') { now.set(t.rel, false); continue; }
    if (t.to !== t.rel) {
      now.set(t.rel, false);
      if (!before.has(t.to)) before.set(t.to, false);
      now.set(t.to, true);
      seen(t.to);
    } else now.set(t.rel, true);
  }
  const files = [];
  for (const p of order) {
    const was = before.get(p);
    const is = now.get(p);
    if (!was && !is) continue;
    const own = touched.filter((t) => t.rel === p).reverse();
    const patch = own.map((t) => reversed(t.diff)).join('\n');
    const c = counts(patch);
    files.push({ file: p, status: is && !was ? 'deleted' : !is && was ? 'added' : 'modified', additions: c.add, deletions: c.del, patch });
  }
  return files;
}

/* What applying `touched` again does to each file: the undone files' own patches, oldest first, the other way round. */
function reappliedOf(touched) {
  const back = { deleted: 'added', added: 'deleted', modified: 'modified' };
  return filesOf(touched).map((f) => {
    const own = touched.filter((t) => t.rel === f.file).map((t) => t.diff).join('\n');
    const c = counts(own);
    return { file: f.file, status: back[f.status], additions: c.add, deletions: c.del, patch: own };
  });
}

/* git apply's report of a patch, read as Codex's panel reads it: the files applied cleanly, skipped, and in conflict. */
function pathsOf(stdout, stderr) {
  const applied = new Set();
  const skipped = new Set();
  const conflicted = new Set();
  let last = null;
  const strip = (s) => {
    const t = s.trim();
    const q = t.charAt(0);
    return (q === '"' || q === "'") && t.charAt(t.length - 1) === q && t.length >= 2 ? t.slice(1, -1) : t;
  };
  const add = (set, p) => { const v = strip(p); if (v) set.add(v); };
  const only = (set, p) => { add(set, p); last = p; for (const s of [applied, skipped, conflicted]) if (s !== set) s.delete(strip(p)); };
  const first = (line, res) => { for (const r of res) { const m = r.exec(line); if (m && m.groups) return m.groups.qpath || m.groups.path; } return null; };
  const cleanly = /^(?:Applied patch(?: to)?\s+(?:(["'])(?<qpath>.+?)\1|(?<path>.+?))\s+cleanly\.?)$/i;
  const withConflicts = /^(?:Applied patch(?: to)?\s+(?:(["'])(?<qpath>.+?)\1|(?<path>.+?))\s+with conflicts\.?)$/i;
  const rejects = /^(?:Applying patch\s+(?:(["'])(?<qpath>.+?)\1|(?<path>.+?))\s+with\s+\d+\s+rejects?\.{0,3})$/i;
  const checking = /^(?:Checking patch\s+(?:(["'])(?<qpath>.+?)\1|(?<path>.+?))\.\.\.)$/i;
  const noMerge = /^Failed to perform three-way merge\.\.\.$/i;
  const unmerged = /^U\s+(?<path>.+)$/;
  const failed = /^error:\s+patch failed:\s+(?<path>.+?)(?::\d+)?(?:\s|$)/i;
  const noApply = /^error:\s+(?<path>.+?):\s+patch does not apply$/i;
  const noBlob = /^(?:error: )?repository lacks the necessary blob to (?:perform|fall back on) 3-?way merge\.?$/i;
  const binaryMerge = /^warning:\s*Cannot merge binary files:\s+(?<path>.+?)\s+\(ours\s+vs\.\s+theirs\)/i;
  const skips = [
    /^error:\s+(?<path>.+?):\s+does not match index\b/i, /^error:\s+(?<path>.+?):\s+does not exist in index\b/i,
    /^error:\s+(?<path>.+?)\s+already exists in (?:the )?working directory\b/i, /^error:\s+patch failed:\s+(?<path>.+?)\s+File exists/i,
    /^error:\s+path\s+(?<path>.+?)\s+has been renamed\/deleted/i, /^error:\s+cannot apply binary patch to\s+['"]?(?<path>.+?)['"]?\s+without full index line$/i,
    /^error:\s+binary patch does not apply to\s+['"]?(?<path>.+?)['"]?$/i, /^error:\s+binary patch to\s+['"]?(?<path>.+?)['"]?\s+creates incorrect result\b/i,
    /^error:\s+cannot read the current contents of\s+['"]?(?<path>.+?)['"]?$/i, /^Skipped patch\s+['"]?(?<path>.+?)['"]\.$/i,
  ];
  for (const raw of [stdout, stderr].filter(Boolean).join('\n').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    let p = first(line, [cleanly]);
    if (p != null) { only(applied, p); continue; }
    p = first(line, [withConflicts, rejects, unmerged, binaryMerge]);
    if (p != null) { only(conflicted, p); continue; }
    p = first(line, [checking]);
    if (p != null) { last = p; continue; }
    p = first(line, [failed, noApply]);
    if (p != null) { add(skipped, p); last = p; continue; }
    p = noMerge.test(line) || noBlob.test(line) ? last : first(line, skips);
    if (p != null) only(skipped, p);
  }
  for (const p of conflicted) { applied.delete(p); skipped.delete(p); }
  for (const p of applied) skipped.delete(p);
  return { appliedPaths: [...applied].sort(), skippedPaths: [...skipped].sort(), conflictedPaths: [...conflicted].sort() };
}

/* git apply of `diff` in `root`, as Codex's panel runs it for a patch without index lines. */
async function applyOne(root, diff, revert) {
  const args = ['-c', 'core.quotepath=off', 'apply', ...(revert ? ['-R'] : []), '-'];
  const r = await run(root, args, diff.endsWith('\n') ? diff : `${diff}\n`);
  const paths = pathsOf(r.stdout, r.stderr);
  const locked = r.code !== 0 && r.stderr.includes("index.lock': File exists.");
  return {
    status: r.code === 0 ? 'success' : 'error', ...paths, ...(locked ? { errorCode: 'index-locked' } : {}),
    output: [r.stdout, r.stderr].filter(Boolean).join('\n').trim(),
  };
}

async function applyAll(root, patches, revert) {
  const done = [];
  for (const p of patches) {
    const result = await applyOne(root, p.diff, revert);
    if (result.status !== 'success') {
      for (const back of done.reverse()) await applyOne(root, back.diff, !revert);
      return { ok: false, result };
    }
    done.push(p);
  }
  return { ok: true };
}

/* The title and the text under it of Codex's panel for a patch action that failed, `result` git's answer or null. */
function failureOf(action, result) {
  const w = WORDS[action] || WORDS.undo;
  const r = result || { appliedPaths: [], skippedPaths: [], conflictedPaths: [] };
  if (r.errorCode === 'not-git-repo') return { title: w.notGitRepo, detail: WORDS.notGitRepoDetail };
  const any = r.appliedPaths.length > 0 || r.skippedPaths.length > 0 || r.conflictedPaths.length > 0;
  const title = r.appliedPaths.length > 0 ? w.partial : r.skippedPaths.length > 0 && r.conflictedPaths.length === 0 ? w.none : w.failed;
  const line = String(r.output || '').split(/\r?\n/).map((l) => l.trim()).find((l) => l.length > 0);
  const short = line ? (line.length <= 180 ? line : `${line.slice(0, 179)}…`) : '';
  const lists = [['Applied cleanly', r.appliedPaths], ['Skipped', r.skippedPaths], ['Conflicts', r.conflictedPaths]]
    .filter(([, l]) => l.length).map(([h, l]) => `${h} (${l.length}):\n${l.map((p) => `  ${p}`).join('\n')}`);
  const detail = any ? [w.intro, ...lists].join('\n\n') : short ? `Git apply error: ${short}` : WORDS.noDetails;
  return { title, detail };
}

module.exports = { batchesOf, gitRootOf, insideGitRepo, workTreeOf, planOf, applyAll, failureOf, pathsOf, pageDiff, reversed, WORDS, PATCH_MAX };
