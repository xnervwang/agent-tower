// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The worktree of a conversation a supervisor opens with --worktree (Agent Tower's src/supervisors/open-worktree.js and
 * src/resources.js), as the installed Agent Tower makes it in this window's extension host, with the machine's own git
 * and paths: in a new repository in the system's temporary folder, a name that exists is refused before anything is
 * made; the worktree goes in <main work tree>/.claude/worktrees/<name>, on a new branch from HEAD, in the same
 * repository; info/exclude keeps it out of git status; its registration as a conversation's worktree is offered,
 * ticked, by the plan of that conversation's deletion, its branch with it; and taking it back removes the folder and the
 * branch. On Windows the paths git prints with forward slashes and the temporary folder's short names meet the real
 * paths here.
 */
module.exports = {
  order: 372,
  needs: [],
  runs: ['fake'],
  run: async ({ call, check }) => {
    const r = await call(`
      const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
      const tower = vscode.extensions.getExtension('xnervwang.agent-tower');
      const W = require(path.join(tower.extensionPath, 'src', 'supervisors', 'open-worktree.js'));
      const R = require(path.join(tower.extensionPath, 'src', 'resources.js'));
      const git = (d, ...a) => cp.execFileSync('git', ['-C', d, ...a], { encoding: 'utf8', windowsHide: true }).trim();
      const base = fs.mkdtempSync(path.join(os.tmpdir(), 'at-open-wt-'));
      const repo = path.join(base, 'repo');
      fs.mkdirSync(repo);
      git(repo, 'init', '-q', '-b', 'main');
      git(repo, '-c', 'user.name=t', '-c', 'user.email=t@e', 'commit', '-q', '--allow-empty', '-m', 'one');
      git(repo, 'branch', 'taken');
      const head = git(repo, 'rev-parse', 'HEAD');
      const refused = await W.prepare(repo, { name: 'taken' });
      const prep = await W.prepare(repo, { name: 'reader' });
      const made = prep.why ? { why: prep.why } : await W.make(prep);
      const real = (p) => fs.realpathSync.native(p);
      const want = path.join(real(repo), '.claude', 'worktrees', 'reader');
      const res = R.createResources({ home: () => path.join(base, 'chat') });
      const id = 'b1b1b1b1-0000-4000-8000-000000000001';
      let plan = [];
      if (made.dir) {
        await res.register('claude-code', id, { path: made.dir, kind: 'worktree', repo: prep.main });
        plan = await res.plan([{ sourceId: 'claude-code', sessionId: id }], { workspace: [repo], branches: true });
      }
      const out = { refused: refused.why || '', why: made.why || '', dir: made.dir || '', want, there: !!made.dir && fs.existsSync(path.join(made.dir, '.git')),
        sameRepo: !!made.dir && W.sameRepo(repo, made.dir), head, at: made.dir ? git(made.dir, 'rev-parse', 'HEAD') : '',
        branch: made.dir ? git(made.dir, 'rev-parse', '--abbrev-ref', 'HEAD') : '', status: git(repo, 'status', '--porcelain'),
        entries: res.read('claude-code', id).entries.map((e) => [e.kind, e.path === made.dir, e.repo === prep.main]),
        items: (plan[0] ? plan[0].items : []).map((i) => [i.kind, i.picked, i.locked, i.why]) };
      if (prep.why) return out;
      const undone = await W.undo(prep);
      let left = '';
      try { left = git(repo, 'rev-parse', '--verify', '-q', 'refs/heads/reader'); } catch (_) { left = ''; }
      Object.assign(out, { undone, gone: !fs.existsSync(made.dir), left });
      try { fs.rmSync(base, { recursive: true, force: true }); } catch (_) { /* the temporary folder */ }
      return out;
    `);
    const ok = !!r && !r.why;
    check(!!r && /the branch taken already exists/.test(r.refused), 'a worktree whose branch exists is refused before anything is made', r && r.refused);
    check(ok && r.dir.toLowerCase() === r.want.toLowerCase() && r.there && r.sameRepo && r.at === r.head && r.branch === 'reader',
      'the worktree is made in the main work tree\'s .claude/worktrees/reader, on a new branch reader from HEAD, in the same repository', r);
    check(ok && r.status === '', 'git status in the main work tree leaves the worktree out', r && r.status);
    check(ok && JSON.stringify(r.entries) === JSON.stringify([['worktree', true, true]])
      && JSON.stringify(r.items.map((i) => [i[0], i[1], i[2]])) === JSON.stringify([['worktree', true, false], ['branch', true, false]]),
    'registered as a conversation\'s worktree, its deletion offers the worktree and its branch, both ticked', r && [r.entries, r.items]);
    check(ok && r.undone && r.undone.removed === true && !r.undone.why && r.gone && r.left === '', 'taking it back removes the worktree and its branch', r && [r.undone, r.gone, r.left]);
  },
};
