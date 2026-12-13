// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Workspace files for the chat page's @ list. vscode.workspace.findFiles runs where the extension runs, which is the
 * remote machine under Remote-SSH. While @ is typed the list is read again only after `ttlMs`; it holds up to
 * `maxFiles` files and leaves out what files.exclude and search.exclude set to true, plus node_modules and .git. The
 * query is matched here.
 *
 * The files open in the editor come first, as in Claude Code's panel: the one in front, which `current()` gives while
 * the chat tab has the focus, then the other editors shown, then the other tabs. They are offered even when the list
 * leaves them out.
 */
const path = require('path');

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
  scored.sort((a, b) => a[0] - b[0] || openRank(a[1]) - openRank(b[1]) || a[1].rel.length - b[1].rel.length || a[1].rel.localeCompare(b[1].rel));
  return scored.slice(0, limit).map((x) => x[1]);
}

/* `current()` optional: the file editor the user was last in, which VS Code's activeTextEditor no longer is once the
   chat tab has the focus. */
function createFileSearch({ vscode, current = null, now = Date.now, maxFiles = MAX_FILES, ttlMs = TTL_MS }) {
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
    if (cache && now() - cache.at < ttlMs) return Promise.resolve(cache.files);
    if (!loading) {
      loading = Promise.resolve().then(async () => {
        const read = (section) => vscode.workspace.getConfiguration().get(section);
        const uris = await vscode.workspace.findFiles('**/*', excludeGlob(read), maxFiles);
        const files = (uris || []).filter((u) => u && u.scheme === 'file')
          .map((u) => ({ path: u.fsPath, rel: String(vscode.workspace.asRelativePath(u)).split(path.sep).join('/') }));
        cache = { at: now(), files };
        return files;
      }).finally(() => { loading = null; });
    }
    return loading;
  }
  return {
    /* [{ path, rel, name }] for the query, at most `limit`. */
    async search(query, limit = 50) {
      const files = await list();
      const opened = openFiles();
      const listed = new Set(files.map((f) => f.path));
      const more = [...opened.keys()].filter((p) => !listed.has(p)).map((p) => ({ path: p, rel: relOf(p) }));
      return rank(more.length ? files.concat(more) : files, query, limit, opened).map((f) => ({ path: f.path, rel: f.rel, name: path.basename(f.path) }));
    },
    clear() { cache = null; },
  };
}

module.exports = { createFileSearch, rank, excludeGlob, MAX_FILES };
