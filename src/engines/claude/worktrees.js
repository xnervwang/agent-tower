// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The other working trees of the Git repositories of a window's folders, whose conversations the Claude Code list has
 * as the Codex and OpenCode lists have theirs (src/engines/codex/session-list.js scopeOf, chat/src/host/session-source.js
 * scope): the main tree and every linked one `git worktree add` made, wherever it is, read from the files under .git
 * rather than by running git. A linked tree's .git is a file naming its folder under the repository's .git/worktrees/,
 * whose commondir names the repository's .git; each folder there has a gitdir file naming the tree's .git file. A tree
 * that is one of the folders, or holds one, is not another tree. Trees are real paths.
 *
 * otherTrees(folders) gives [{ dir, name }], `name` the tree's folder name, read again at most every TREES_MS for the
 * same folders: a list asks for them each time it is read.
 */
const fs = require('fs');
const path = require('path');
const { realPath } = require('../../folders');
const { inside } = require('./sessions');

const TREES_MS = 10000;
/* Linked trees read of a repository at most, folders looked up for a .git at most, and folders of a window at most. */
const MAX_TREES = 200;
const MAX_WALK_UP = 64;
const MAX_FOLDERS = 50;

const readText = (file) => { try { return fs.readFileSync(file, 'utf8').trim(); } catch (_) { return ''; } };

/* The shared .git folder of the repository whose working tree holds `dir`, or ''. */
function commonDirOf(dir) {
  let d = path.resolve(dir);
  for (let i = 0; i < MAX_WALK_UP; i++) {
    const dotGit = path.join(d, '.git');
    let st = null;
    try { st = fs.statSync(dotGit); } catch (_) { st = null; }
    if (st && st.isDirectory()) return dotGit;
    if (st && st.isFile()) {
      const m = /^gitdir:\s*(.+?)\s*$/m.exec(readText(dotGit));
      if (!m) return '';
      const gitDir = path.resolve(d, m[1]);
      const back = readText(path.join(gitDir, 'commondir'));
      return back ? path.resolve(gitDir, back) : gitDir;
    }
    const up = path.dirname(d);
    if (up === d) return '';
    d = up;
  }
  return '';
}

/* Every working tree of the repository whose shared .git folder is `common`, as real paths: the main one, and each
   linked one whose folder is still there, among the first MAX_TREES of .git/worktrees/. */
function treesOf(common) {
  const out = [];
  if (path.basename(common) === '.git') out.push(path.dirname(common));
  let names = [];
  try { names = fs.readdirSync(path.join(common, 'worktrees')).slice(0, MAX_TREES); } catch (_) { names = []; }
  for (const n of names) {
    /* An absolute path, or one relative to this folder when worktree.useRelativePaths is set. */
    const gitFile = readText(path.join(common, 'worktrees', n, 'gitdir'));
    if (gitFile) out.push(path.dirname(path.resolve(common, 'worktrees', n, gitFile)));
  }
  return out.filter((d) => { try { return fs.statSync(d).isDirectory(); } catch (_) { return false; } }).map(realPath);
}

/* The working trees of the repositories of `folders` that are not one of them and hold none of them: [{ dir, name }]. */
function treesBeside(folders, { trees: readTrees = treesOf, commonDir = commonDirOf, platform = process.platform } = {}) {
  const real = [...new Set((Array.isArray(folders) ? folders : []).filter((f) => typeof f === 'string' && f).map(realPath))].slice(0, MAX_FOLDERS);
  const out = [];
  const commons = new Set();
  for (const f of real) {
    const common = commonDir(f);
    if (!common || commons.has(common)) continue;
    commons.add(common);
    for (const dir of readTrees(common)) {
      if (real.some((x) => inside(x, dir, platform)) || out.some((t) => inside(t.dir, dir, platform) && inside(dir, t.dir, platform))) continue;
      out.push({ dir, name: path.basename(dir).slice(0, 100) });
    }
  }
  return out;
}

function createTrees({ now = Date.now, read = treesBeside } = {}) {
  let kept = { key: null, at: 0, trees: [] };
  return {
    otherTrees(folders) {
      const key = JSON.stringify(Array.isArray(folders) ? folders : []);
      if (kept.key === key && now() - kept.at < TREES_MS) return kept.trees;
      let trees = [];
      try { trees = read(folders); } catch (_) { trees = []; }
      kept = { key, at: now(), trees };
      return trees;
    },
  };
}

module.exports = { createTrees, treesBeside, treesOf, commonDirOf, TREES_MS };
