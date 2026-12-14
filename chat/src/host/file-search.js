// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Workspace files for the chat page's @ list. vscode.workspace.findFiles runs where the extension runs, which is the
 * remote machine under Remote-SSH. While @ is typed the list is read again only after `ttlMs`; it holds up to
 * `maxFiles` files and leaves out what files.exclude and search.exclude set to true, plus node_modules and .git. The
 * query is matched here. Files git ignores (.gitignore, .git/info/exclude and git's global excludes, as `git check-ignore`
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
  let loading = null;
  function list() {
    let skip = true;
    try { skip = ignoreGit() !== false; } catch (_) { skip = true; }
    if (cache && cache.skip === skip && now() - cache.at < ttlMs) return Promise.resolve(cache.files);
    if (!loading) {
      loading = Promise.resolve().then(async () => {
        const read = (section) => vscode.workspace.getConfiguration().get(section);
        const uris = await vscode.workspace.findFiles('**/*', excludeGlob(read), maxFiles);
        let files = (uris || []).filter((u) => u && u.scheme === 'file')
          .map((u) => ({ path: u.fsPath, rel: String(vscode.workspace.asRelativePath(u)).split(path.sep).join('/') }));
        const roots = (vscode.workspace.workspaceFolders || []).filter((w) => w.uri && w.uri.scheme === 'file').map((w) => w.uri.fsPath);
        if (skip) files = await withoutIgnored(files, roots, git);
        files = files.concat(foldersOf(files, roots));
        cache = { at: now(), files, skip };
        return files;
      }).finally(() => { loading = null; });
    }
    return loading;
  }
  return {
    /* [{ path, rel, name, folder? }] for the query, at most `limit`. */
    async search(query, limit = 50) {
      const files = await list();
      const opened = openFiles();
      const listed = new Set(files.map((f) => f.path));
      const more = [...opened.keys()].filter((p) => !listed.has(p)).map((p) => ({ path: p, rel: relOf(p) }));
      return rank(more.length ? files.concat(more) : files, query, limit, opened)
        .map((f) => ({ path: f.path, rel: f.rel, name: path.basename(f.path), ...(f.folder ? { folder: true } : {}) }));
    },
    clear() { cache = null; },
  };
}

module.exports = { createFileSearch, rank, excludeGlob, gitIgnored, withoutIgnored, foldersOf, MAX_FILES };
