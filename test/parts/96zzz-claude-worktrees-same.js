// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The other working trees of a window's folders (src/engines/claude/worktrees.js treesBeside) are told apart by the
 * key of each folder's path (sessions.js folderKey) rather than by comparing each with every tree taken before it: a
 * repository has up to two hundred, and a listing asks for them. What it gives is the same, in the same order, as
 * comparing each with every one before it: each tree once however its path is written (a separator at its end, its
 * case on Windows and macOS), none that is one of the folders or holds one. Stand-ins for the trees of a repository,
 * with made-up paths.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const W = require(path.join(root, 'src', 'engines', 'claude', 'worktrees.js'));
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  /* What comparing each tree with every one taken before gives, as the trees were told apart before. */
  function slow(folders, { trees, commonDir, platform }) {
    const out = [], commons = new Set();
    for (const f of folders) {
      const common = commonDir(f);
      if (!common || commons.has(common)) continue;
      commons.add(common);
      for (const dir of trees(common)) {
        if (folders.some((x) => S.inside(x, dir, platform)) || out.some((t) => S.inside(t.dir, dir, platform) && S.inside(dir, t.dir, platform))) continue;
        out.push({ dir, name: path.basename(dir).slice(0, 100) });
      }
    }
    return out;
  }
  const many = Array.from({ length: 200 }, (_, i) => `/w/repo-trees/t${i}`);
  const listed = ['/w/repo', ...many, '/w/repo-trees/t3/', '/w/Repo-Trees/T4', '/w/repo/inner', '/w/repo-trees/t7/../t7', '/w/other'];
  const opts = (platform) => ({ trees: () => listed, commonDir: (f) => (f.startsWith('/w/repo') || f.startsWith('/w/Repo') ? '/w/repo/.git' : ''), platform });
  for (const platform of ['linux', 'darwin', 'win32']) {
    for (const folders of [['/w/repo'], ['/w/repo/inner'], ['/w/repo', '/w/repo-trees/t9']]) {
      const got = W.treesBeside(folders, Object.assign(opts(platform), { trees: () => listed }));
      eq(JSON.stringify(got), JSON.stringify(slow(folders, opts(platform))), `${platform}, folders ${folders.join(' and ')}: the same trees in the same order as comparing each with every one before it`);
    }
  }
  eq(W.treesBeside(['/w/repo'], opts('linux')).length, 203, 'on Linux the two hundred trees, each path written another way counted once, the one in another case apart, one below the folder and the one outside it, not the folder itself');
  eq(W.treesBeside(['/w/repo'], opts('darwin')).length, 202, 'on macOS the one in another case is the same tree');
};
