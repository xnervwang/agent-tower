// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The project folders of a folder (src/engines/claude/sessions.js folderProjects) are found by their names, through the
 * names of the projects folder kept by name and by the folder whose worktree each is, rather than by comparing every
 * name with each folder asked about: a window on a repository with two hundred worktrees asks about each of them. What
 * it finds is the same, in the same order, as comparing every name: the folder's own project, its worktrees' (those of
 * a worktree's worktree too), under both forms of its path, each once; for a name Claude Code cut short, every one that
 * begins with the cut name; with `below`, the folders below it too; folded on Windows and macOS. Made-up folders.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const WT = '--claude-worktrees-';
  const NAME_MAX = 200;
  const config = tmp('folder-projects-same');
  const projects = path.join(config, 'projects');
  fs.mkdirSync(projects, { recursive: true });
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  const base = '/w/repo';
  const long = `/w/${'deep-'.repeat(45)}end`;
  const names = [S.projectName(base), `${S.projectName(base)}${WT}one`, `${S.projectName(base)}${WT}two${WT}nested`, `${S.projectName(base)}-sub`,
    `${S.projectName(base)}${WT}`, S.projectName('/w/Repo'), `${S.projectName('/w/Repo')}${WT}Three`, `${S.projectName('/real/repo')}${WT}four`, S.projectName('/real/repo'),
    `${S.projectName(long).slice(0, NAME_MAX)}-1a2b3c`, `${S.projectName(long).slice(0, NAME_MAX)}-9z8y7x`, S.projectName('/w/other'), `${S.projectName('/w')}${WT}x`];
  for (const n of names) fs.mkdirSync(path.join(projects, n));
  /* What comparing every name gives, as the list did before. */
  function slow(folder, { platform, realpath, below = false }) {
    const fold = (t) => (platform === 'win32' || platform === 'darwin' ? t.toLowerCase() : t);
    const entries = fs.readdirSync(projects, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => ({ name: e.name, key: fold(e.name) }));
    const forms = [folder];
    try { const r = realpath(folder); if (r && r !== folder) forms.push(r); } catch (_) { /* none */ }
    const out = [], taken = new Set();
    for (const form of forms) {
      const name = fold(S.projectName(form));
      if (!name || /^-+$/.test(name)) continue;
      const head = name.slice(0, NAME_MAX), cut = name.length > NAME_MAX;
      for (const e of entries) {
        if (taken.has(e.name)) continue;
        const match = cut ? e.key.startsWith(head + '-') : e.key === name || e.key.startsWith(name + (below ? '-' : WT));
        if (match) { taken.add(e.name); out.push({ dir: path.join(projects, e.name), folder: form, ...(cut ? { cut: true } : {}) }); }
      }
    }
    return out;
  }
  const cases = [];
  for (const platform of ['linux', 'darwin', 'win32']) {
    for (const [folder, real] of [[base, '/real/repo'], [base, base], ['/w/Repo', '/w/Repo'], [long, long], ['/w', '/w'], ['/w/none', '/w/none']]) {
      for (const below of [false, true]) cases.push({ folder, platform, realpath: () => real, below });
    }
  }
  const got = cases.map((c) => JSON.stringify(S.folderProjects(c.folder, { env, platform: c.platform, realpath: c.realpath, below: c.below })));
  const want = cases.map((c) => JSON.stringify(slow(c.folder, c)));
  eq(got.filter((g, i) => g !== want[i]).length, 0, `each of ${cases.length} folders, forms, platforms and depths finds the same project folders in the same order as comparing every name`);
  eq(S.folderProjects(base, { env, platform: 'linux', realpath: () => base }).map((x) => path.basename(x.dir)).sort(),
    [S.projectName(base), `${S.projectName(base)}${WT}`, `${S.projectName(base)}${WT}one`, `${S.projectName(base)}${WT}two${WT}nested`].sort(),
    'a repository\'s own project and its worktrees\', a worktree\'s worktree among them, not a folder below it');
};
