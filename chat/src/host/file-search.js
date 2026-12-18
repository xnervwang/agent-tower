// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Workspace files for the chat page's @ list. vscode.workspace.findFiles runs where the extension runs, which is the
 * remote machine under Remote-SSH. While @ is typed the list is read again once clear() is called, which
 * clearOnFileChanges does when a file is made or deleted in the workspace, and otherwise after `ttlMs`; one read runs at
 * a time. It holds up to `maxFiles` files and leaves out what files.exclude and search.exclude set to true, plus
 * node_modules and .git. The
 * query is matched here: for a Claude Code or OpenCode page as Claude Code's panel matches it (claudeRank), for a
 * Codex page by rank. Files git ignores (.gitignore, .git/info/exclude and git's global excludes, as `git check-ignore`
 * reads them) are left out too while `ignoreGit()` says so, as Claude Code's panel leaves them out while
 * claudeCode.respectGitIgnore is on; a file git tracks is never ignored. The folders the files are in are listed too
 * (`folder: true`), each once, as Claude Code's and Codex's panels list them.
 *
 * The files open in the editor come first, as in Claude Code's panel: the one in front, which `current()` gives while
 * the chat tab has the focus, then the other editors shown, then the other tabs. They are offered even when the list
 * leaves them out.
 */
const path = require('path');
const { spawn } = require('child_process');

const MAX_FILES = 5000;
const TTL_MS = 30000;
const ALWAYS = Object.freeze(['**/node_modules/**', '**/.git/**']);

/* One glob of the patterns to leave out. Patterns with braces or commas of their own cannot sit in the group. */
function excludeGlob(read) {
  const keys = [...ALWAYS];
  for (const section of ['files.exclude', 'search.exclude']) {
    let o = null;
    try { o = read(section); } catch (_) { o = null; }
    for (const [k, v] of Object.entries(o && typeof o === 'object' ? o : {})) {
      if (v === true && !/[{},]/.test(k) && !keys.includes(k)) keys.push(k);
    }
  }
  return `{${keys.join(',')}}`;
}

/* How long `git check-ignore` may take for one workspace folder before its files are kept as they are. */
const GIT_MS = 10000;

/*
 * The paths of `rels` (relative to `root`, forward slashes) that git ignores in `root`, as a Set; empty when git is not
 * there, `root` is in no repository, or git takes longer than `timeoutMs`.
 */
function gitIgnored(root, rels, { timeoutMs = GIT_MS, spawnFn = spawn } = {}) {
  if (!rels.length) return Promise.resolve(new Set());
  return new Promise((resolve) => {
    let out = '';
    let done = false;
    const finish = (set) => { if (!done) { done = true; clearTimeout(timer); resolve(set); } };
    let child;
    try {
      child = spawnFn('git', ['-C', root, 'check-ignore', '--stdin', '-z'], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    } catch (_) { resolve(new Set()); return; }
    const timer = setTimeout(() => { try { child.kill(); } catch (_) { /* gone */ } finish(new Set()); }, timeoutMs);
    child.on('error', () => finish(new Set()));
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d) => { out += d; });
    /* 0: some are ignored, 1: none; anything else (128: not a repository) leaves them all in. */
    child.on('close', (code) => finish(code === 0 ? new Set(out.split('\0').filter(Boolean)) : new Set()));
    child.stdin.on('error', () => { /* git ended early */ });
    child.stdin.end(rels.join('\0'));
  });
}

/*
 * `files` ({ path, rel }) without those git ignores, read per workspace folder of `roots` (absolute paths): a file is
 * asked about in the innermost folder it is in, and one in none of them is kept.
 */
async function withoutIgnored(files, roots, opts = {}) {
  const byRoot = new Map();
  const sorted = roots.filter(Boolean).slice().sort((a, b) => b.length - a.length);
  for (const f of files) {
    const root = sorted.find((r) => f.path === r || f.path.startsWith(r.endsWith(path.sep) ? r : r + path.sep));
    if (!root) continue;
    if (!byRoot.has(root)) byRoot.set(root, []);
    byRoot.get(root).push(f);
  }
  const ignored = new Set();
  await Promise.all([...byRoot].map(async ([root, list]) => {
    const rels = list.map((f) => path.relative(root, f.path).split(path.sep).join('/'));
    const got = await gitIgnored(root, rels, opts);
    list.forEach((f, i) => { if (got.has(rels[i])) ignored.add(f.path); });
  }));
  return ignored.size ? files.filter((f) => !ignored.has(f.path)) : files;
}

/* The folders `files` ({ path, rel }) are in, each once, as { path, rel, folder: true }: every folder between a file
   and the workspace folder of `roots` it is in, which is itself left out. */
function foldersOf(files, roots) {
  const top = new Set(roots.filter(Boolean));
  const out = new Map();
  for (const f of files) {
    let dir = path.dirname(f.path);
    let rel = f.rel.includes('/') ? f.rel.slice(0, f.rel.lastIndexOf('/')) : '';
    while (rel && !top.has(dir) && !out.has(dir)) {
      out.set(dir, { path: dir, rel, folder: true });
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
      rel = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '';
    }
  }
  return [...out.values()];
}

function inOrder(s, q) {
  let i = 0;
  for (const ch of s) if (ch === q[i]) i += 1;
  return i === q.length;
}

/*
 * Files for a query, best first, in four tiers: name prefix, name substring, path substring, then the query's letters
 * in order anywhere in the path.
 */
function rank(files, query, limit = 50, opened = new Map()) {
  const q = String(query || '').toLowerCase();
  /* Within a tier, files open in the editor come first, the active one before the rest. */
  const openRank = (f) => (opened.has(f.path) ? opened.get(f.path) : Infinity);
  const scored = [];
  for (const f of files) {
    const rel = f.rel.toLowerCase();
    const name = rel.slice(rel.lastIndexOf('/') + 1);
    const score = !q ? 3 : name.startsWith(q) ? 0 : name.includes(q) ? 1 : rel.includes(q) ? 2 : inOrder(rel, q) ? 3 : -1;
    if (score >= 0) scored.push([score, f]);
  }
  /* With nothing typed yet, files come before folders. */
  const folderLast = (f) => (!q && f.folder ? 1 : 0);
  scored.sort((a, b) => a[0] - b[0] || openRank(a[1]) - openRank(b[1]) || folderLast(a[1]) - folderLast(b[1]) || a[1].rel.length - b[1].rel.length || a[1].rel.localeCompare(b[1].rel));
  return scored.slice(0, limit).map((x) => x[1]);
}

/* ---------- Claude Code's order ---------- */

/* What a letter of the query earns where it falls in a path, as Claude Code's file index scores it: a letter matched
   at all, at a word's start after a separator, at a capital after a small letter, next to the one before, at the
   path's start; a gap costs GAP_OPEN and GAP a character. At most MAX_LETTERS letters of the query count. */
const FUZZ = Object.freeze({ LETTER: 16, AFTER_SEPARATOR: 8, CAMEL: 6, ADJACENT: 4, AT_START: 8, GAP_OPEN: 3, GAP: 1, MAX_LETTERS: 64 });
const NON_ASCII = /[^\0-\x7f]/;
/* A path's letters without their accents, as the index compares them. */
const plainLetters = (s) => (NON_ASCII.test(s) ? s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC') : s);
const isSeparator = (c) => c === 47 || c === 92 || c === 45 || c === 95 || c === 46 || c === 32;
function letterBonus(p, at) {
  if (at === 0) return FUZZ.AT_START;
  const before = p.charCodeAt(at - 1);
  if (isSeparator(before)) return FUZZ.AFTER_SEPARATOR;
  const now = p.charCodeAt(at);
  return before >= 97 && before <= 122 && now >= 65 && now <= 90 ? FUZZ.CAMEL : 0;
}
const bonusOf = (p, places, n) => { let s = 0; for (let i = 0; i < n; i++) s += letterBonus(p, places[i]); return s; };
const letterMask = (s) => { let m = 0; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i) | 32; if (c >= 97 && c <= 122) m |= 1 << (c - 97); } return m; };

/*
 * The `limit` best of `paths` for `query`, best first, as Claude Code's file index finds them: every letter of the
 * query in order in the path, each at its first place after the one before, or, when that leaves gaps and the file's
 * name holds them all, from the start of its name where that scores higher; scored by the letters (FUZZ) and the more
 * the shorter the path. Each is { index, score }, `index` the path's place in `paths` and the score its place among
 * them over their number, a path with "test" in it put 5% further down. The query is matched as typed when it has a capital, else in small letters.
 */
function fuzzyFind(paths, query, limit) {
  if (limit <= 0 || !query) return [];
  const caseful = query !== query.toLowerCase();
  const n = Math.min(query.length, FUZZ.MAX_LETTERS);
  const want = [];
  let mask = 0;
  for (let i = 0; i < n; i++) {
    const c = query.charAt(i);
    want.push(c);
    const code = c.charCodeAt(0);
    if (code >= 97 && code <= 122) mask |= 1 << (code - 97);
  }
  const most = n * (FUZZ.LETTER + FUZZ.AFTER_SEPARATOR) + FUZZ.AT_START + 32;
  const places = new Int32Array(FUZZ.MAX_LETTERS);
  const fromName = new Int32Array(FUZZ.MAX_LETTERS);
  const best = [];
  let least = -Infinity;
  paths.forEach((p, index) => {
    const lower = p.toLowerCase();
    const len = lower.length;
    let nameAt = 0;
    let nameMask = 0;
    for (let c = 0; c < len; c++) {
      const code = lower.charCodeAt(c);
      if ((code | 32) >= 97 && (code | 32) <= 122) nameMask |= 1 << ((code | 32) - 97);
      else if ((code === 47 || code === 92) && c < len - 1) { nameAt = c + 1; nameMask = 0; }
    }
    if (len !== p.length) nameAt = 0;
    if ((letterMask(lower) & mask) !== mask) return;
    const w = caseful ? p : lower;
    let at = w.indexOf(want[0]);
    if (at < 0) return;
    places[0] = at;
    let gaps = 0;
    let close = 0;
    let last = at;
    for (let i = 1; i < n; i++) {
      at = w.indexOf(want[i], last + 1);
      if (at < 0) return;
      places[i] = at;
      const gap = at - last - 1;
      if (gap === 0) close += FUZZ.ADJACENT; else gaps += FUZZ.GAP_OPEN + gap * FUZZ.GAP;
      last = at;
    }
    let named = -Infinity;
    if (gaps > 0 && places[0] < nameAt && (nameMask & mask) === mask) {
      named = 0;
      let prev = nameAt - 1;
      for (let i = 0; i < n; i++) {
        const k = w.indexOf(want[i], prev + 1);
        if (k < 0) { named = -Infinity; break; }
        fromName[i] = k;
        const gap = k - prev - 1;
        if (i > 0) named += gap === 0 ? FUZZ.ADJACENT : -(FUZZ.GAP_OPEN + gap * FUZZ.GAP);
        prev = k;
      }
    }
    if (best.length === limit && most + Math.max(close - gaps, named) <= least) return;
    let score = close - gaps + bonusOf(p, places, n);
    if (named !== -Infinity) score = Math.max(score, named + bonusOf(p, fromName, n));
    score += n * FUZZ.LETTER + Math.max(0, 32 - (len >> 2));
    if (best.length < limit) {
      best.push({ index, score });
      if (best.length === limit) { best.sort((a, b) => a.score - b.score); least = best[0].score; }
    } else if (score > least) {
      let lo = 0;
      let hi = best.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (best[mid].score < score) lo = mid + 1; else hi = mid; }
      best.splice(lo, 0, { index, score });
      best.shift();
      least = best[0].score;
    }
  });
  best.sort((a, b) => b.score - a.score);
  return best.map(({ index }, i) => {
    const place = i / best.length;
    return { index, score: paths[index].includes('test') ? Math.min(place * 1.05, 1) : place };
  });
}

/* How Claude Code's list ranks a path for the query's last part: 0 for the file of that name (or its name without
   the extension when the query has none), 1 for the name without the extension when the query has one, else 2. */
function nameTier(p, query) {
  const want = plainLetters(String(query).split('\\').join('/').toLowerCase().replace(/^\.?\//, '').replace(/^.*\//, ''));
  const { base, name } = path.posix.parse(plainLetters(p.toLowerCase()));
  if (base === want) return 0;
  if (name !== want) return 2;
  return want.includes('.') ? 1 : 0;
}
/* `list` in the order of the keys `keyOf` gives each (an array of numbers), a stable sort. */
const sortedBy = (list, keyOf) => list.map((item, i) => ({ item, i, k: keyOf(item) }))
  .sort((a, b) => { for (let x = 0; x < a.k.length; x++) if (a.k[x] !== b.k[x]) return a.k[x] - b.k[x]; return a.i - b.i; }).map((x) => x.item);

/* The most files Claude Code's list shows for a query, and the most it scores before it orders them by name. */
const CLAUDE_SHOWN = 100;
const CLAUDE_SCORED = 1000;
/* The most files open in the editor that lead the list. */
const CLAUDE_OPEN = 20;

/*
 * Files ({ path, rel, folder? }) for a query as Claude Code's panel lists them: with words, the files and folders
 * fuzzyFind finds in the path relative to the folder the words name before their last "/" (when the list has that
 * folder; else the whole path), at most CLAUDE_SCORED; when it finds none in a named folder, those whose path holds
 * the words; then by nameTier, a path with "test" in it half a step down, at most CLAUDE_SHOWN. Without words, the
 * entries at the top of the folder named (or of the project), by name. Before them come the files open in the editor
 * (`opened`, path -> place, 0 for the one in front) whose name starts with the words, at most CLAUDE_OPEN, in their
 * place; all of it in nameTier order. A folder's path counts with a "/" at its end.
 */
function claudeRank(files, query, opened = new Map()) {
  const entry = new Map();
  const paths = [];
  for (const f of files) {
    const p = `${f.rel}${f.folder ? '/' : ''}`;
    if (!entry.has(p)) { entry.set(p, f); paths.push(p); }
  }
  const words = String(query || '').split('\\').join('/').toLowerCase().replace(/^\.?\//, '');
  const typedDir = words.slice(0, words.lastIndexOf('/') + 1);
  let root = '';
  let scope = paths;
  if (typedDir) {
    const dir = paths.find((p) => p.toLowerCase() === typedDir) || paths.find((p) => p.endsWith('/') && plainLetters(p.toLowerCase()) === plainLetters(typedDir));
    const inside = dir ? paths.filter((p) => p.startsWith(dir)) : [];
    if (inside.length) { root = dir; scope = inside; }
  }
  const rest = plainLetters(words.slice(root ? typedDir.length : 0));
  let found;
  if (!rest) found = scope.filter((p) => !p.slice(root.length, -1).includes('/')).sort().slice(0, CLAUDE_SHOWN);
  else {
    const hits = fuzzyFind(scope.map((p) => plainLetters(p.slice(root.length))), rest, CLAUDE_SCORED)
      .sort((a, b) => a.score - b.score).map((x) => scope[x.index]);
    const got = hits.length || !root ? hits : paths.filter((p) => plainLetters(p.toLowerCase()).includes(plainLetters(words)));
    found = sortedBy(got, (p) => { const t = nameTier(p, words); return [t < 2 && p.includes('test') ? t + 0.5 : t]; }).slice(0, CLAUDE_SHOWN);
  }
  const lead = plainLetters(String(query || '').toLowerCase());
  const open = sortedBy(paths.filter((p) => opened.has(entry.get(p).path) && !entry.get(p).folder
    && plainLetters(path.posix.basename(p).toLowerCase()).startsWith(lead)), (p) => [opened.get(entry.get(p).path)]).slice(0, CLAUDE_OPEN);
  const out = [...new Set([...open, ...found])];
  return sortedBy(out, (p) => [nameTier(p, lead)]).map((p) => entry.get(p));
}

/* `current()` optional: the file editor the user was last in, which VS Code's activeTextEditor no longer is once the
   chat tab has the focus. `ignoreGit()` optional: whether files git ignores are left out (true when not given). */
function createFileSearch({ vscode, current = null, ignoreGit = () => true, now = Date.now, maxFiles = MAX_FILES, ttlMs = TTL_MS, git = {} }) {
  let cache = null;
  /* Path -> its place among the open files, 0 for the one in front. */
  const openFiles = () => {
    const out = new Map();
    const add = (u) => { if (u && u.scheme === 'file' && !out.has(u.fsPath)) out.set(u.fsPath, out.size); };
    const uriOf = (ed) => (ed && ed.document ? ed.document.uri : null);
    try { add(uriOf(typeof current === 'function' ? current() : null)); } catch (_) { /* none */ }
    try {
      add(uriOf(vscode.window.activeTextEditor));
      for (const ed of vscode.window.visibleTextEditors || []) add(uriOf(ed));
      for (const g of (vscode.window.tabGroups && vscode.window.tabGroups.all) || []) {
        for (const t of g.tabs) add(t.input && t.input.uri);
      }
    } catch (_) { /* no tabs to read */ }
    return out;
  };
  const relOf = (file) => {
    try { return String(vscode.workspace.asRelativePath(vscode.Uri.file(file))).split(path.sep).join('/'); } catch (_) { return file; }
  };
  /* The read under way or waiting for it, { promise, started, cleared }: `cleared` is the count of clear() calls when it
     started. A read that started before a clear() is not kept, and a search after that clear() waits for it and reads
     again, so that reads never run side by side however often files come and go. */
  let loading = null;
  let cleared = 0;
  function list() {
    let skip = true;
    try { skip = ignoreGit() !== false; } catch (_) { skip = true; }
    if (cache && cache.skip === skip && now() - cache.at < ttlMs) return Promise.resolve(cache.files);
    if (loading && (!loading.started || loading.cleared === cleared)) return loading.promise;
    const before = loading ? loading.promise.then(() => {}, () => {}) : Promise.resolve();
    const read = { started: false, cleared: 0, promise: null };
    read.promise = before.then(async () => {
      read.started = true;
      read.cleared = cleared;
      const setting = (section) => vscode.workspace.getConfiguration().get(section);
      const uris = await vscode.workspace.findFiles('**/*', excludeGlob(setting), maxFiles);
      let files = (uris || []).filter((u) => u && u.scheme === 'file')
        .map((u) => ({ path: u.fsPath, rel: String(vscode.workspace.asRelativePath(u)).split(path.sep).join('/') }));
      const roots = (vscode.workspace.workspaceFolders || []).filter((w) => w.uri && w.uri.scheme === 'file').map((w) => w.uri.fsPath);
      if (skip) files = await withoutIgnored(files, roots, git);
      files = files.concat(foldersOf(files, roots));
      if (read.cleared === cleared) cache = { at: now(), files, skip };
      return files;
    }).finally(() => { if (loading === read) loading = null; });
    loading = read;
    return read.promise;
  }
  return {
    /* [{ path, rel, name, folder? }] for the query, at most `limit`; with `order` 'claude' as Claude Code's panel
       lists them (claudeRank), else as rank orders them. */
    async search(query, limit = 50, { order = '' } = {}) {
      const files = await list();
      const opened = openFiles();
      const listed = new Set(files.map((f) => f.path));
      const more = [...opened.keys()].filter((p) => !listed.has(p)).map((p) => ({ path: p, rel: relOf(p) }));
      const all = more.length ? files.concat(more) : files;
      return (order === 'claude' ? claudeRank(all, query, opened) : rank(all, query, limit, opened))
        .map((f) => ({ path: f.path, rel: f.rel, name: path.basename(f.path), ...(f.folder ? { folder: true } : {}) }));
    },
    /* The list is read again at the next search. */
    clear() { cache = null; cleared += 1; },
  };
}

/*
 * Clears `files` (a createFileSearch) when VS Code's file watcher reports a file made or deleted in the workspace, a
 * rename being both, also when another program made it, and when a workspace folder comes or goes; a change to a
 * file's contents leaves the list as it is. The pattern is a glob string rather than a RelativePattern, which VS Code
 * serves from the watcher it already runs on the workspace folders (files.watcherExclude applies) instead of starting
 * another. Returns a disposable.
 */
function clearOnFileChanges({ vscode, files }) {
  const subs = [];
  const ws = vscode.workspace;
  const clear = () => files.clear();
  try {
    if (typeof ws.createFileSystemWatcher === 'function') {
      const w = ws.createFileSystemWatcher('**/*', false, true, false);
      subs.push(w, w.onDidCreate(clear), w.onDidDelete(clear));
    }
    if (typeof ws.onDidChangeWorkspaceFolders === 'function') subs.push(ws.onDidChangeWorkspaceFolders(clear));
  } catch (_) { /* no watcher here: the list waits out ttlMs */ }
  return { dispose() { for (const d of subs.splice(0)) { try { d.dispose(); } catch (_) { /* gone */ } } } };
}

module.exports = { createFileSearch, clearOnFileChanges, rank, claudeRank, fuzzyFind, nameTier, excludeGlob, gitIgnored, withoutIgnored, foldersOf, MAX_FILES };
