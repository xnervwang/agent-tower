// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Gaps the second side-by-side check against Codex's own panel found in the Codex engine: a folder that becomes a git
 * repository while the engine runs gets /review, as Codex's panel offers it once the folder is one.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const review = require(path.join(dir, 'review-init.js'));

  /* ── a folder made a repository after it was first asked about ── */
  {
    const folder = tmp('codex-recheck-repo');
    const t0 = Date.parse('2026-12-01T10:00:00Z');
    eq(review.inRepository(folder, t0), false, 'a folder with no .git is not in a repository');
    fs.mkdirSync(path.join(folder, '.git'));
    fs.writeFileSync(path.join(folder, '.git', 'HEAD'), 'ref: refs/heads/main\n');
    eq(review.inRepository(folder, t0 + 1000), false, 'the answer is kept for a moment, as the page asks for the commands often');
    eq(review.inRepository(folder, t0 + 60000), true, 'a minute later the folder git init made a repository is in one, so /review is offered');
    fs.renameSync(path.join(folder, '.git'), path.join(folder, 'old-git'));
    eq(review.inRepository(folder, t0 + 120000), false, 'and once its .git is gone it is no longer in one');
  }
};
