// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 730,
  window: 'main',
  needs: ['sessions-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('sessions-rows');
    await showSessions('agentTower.sessions');
    const made = fs.mkdtempSync(path.join(os.tmpdir(), 'tower-res-'));
    fs.writeFileSync(path.join(made, 'data.bin'), Buffer.alloc(4096));
    const file = registerResources('claude-code', 'cc-2', [[made, 'dir']]);
    /* Only the calls of this step: sessions-delete, before it, deleted cc-2 too. */
    const earlier = ((await calls('claude-code')) || []).length;
    const deleted = async () => ((await calls('claude-code')) || []).slice(earlier).some((c) => c[0] === 'delete' && sameList(c[1], ['cc-2']));
    const open = async () => {
      await slRowLoc(SLT.ccStop).click({ button: 'right' });
      await slMenu();
      await slItem('Delete...').click();
      return pickRows();
    };
    const rows = await open();
    const heading = await page.evaluate(() => { const i = document.querySelector('.quick-input-widget .quick-input-box input'); return i ? i.getAttribute('placeholder') || '' : ''; });
    const row = (rows || []).find((r) => r.text.includes(made));
    check(!!row && /dir · 4 KB · made by this conversation/.test(row.text) && heading === 'You can’t undo this. Checked items go with it.',
      'Delete... on a conversation that registered a folder confirms in a list naming the folder, its kind, size and whose it is', { rows, heading });
    /* Where the box's words end, as its font draws them, and where the count of what is ticked starts over its right end. */
    const fit = await page.evaluate(() => {
      const i = document.querySelector('.quick-input-widget .quick-input-box input');
      const b = document.querySelector('.quick-input-widget .quick-input-count .monaco-count-badge');
      if (!i || !b || !b.getClientRects().length) return null;
      const st = getComputedStyle(i);
      const c = document.createElement('canvas').getContext('2d');
      c.font = `${st.fontStyle} ${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
      const end = i.getBoundingClientRect().left + parseFloat(st.borderLeftWidth) + parseFloat(st.paddingLeft) + c.measureText(i.getAttribute('placeholder') || '').width;
      return { end: Math.round(end), count: Math.round(b.getBoundingClientRect().left), badge: b.textContent.trim() };
    });
    check(!!fit && fit.end <= fit.count, 'and the box\'s words end before the count of what is ticked begins', fit);
    await look('sessions-delete-resources', { expect: 'A VS Code quick pick titled Delete “Claude Code, stopped”? whose box says "You can’t undo this. Checked items go with it." in full, ending before the "1 Selected" at its right end, listing a folder under the temporary folder, ticked, described as "dir · 4 KB · made by this conversation", with a Delete button in its title bar.' },
      page.locator('.quick-input-widget'));
    await page.keyboard.press('Escape');
    await sleep(500);
    check(fs.existsSync(made) && fs.existsSync(file) && !await deleted(),
      'closing the list deletes nothing: the conversation, the folder and its registration stay');
    await open();
    await page.keyboard.press('Enter');
    const gone = await until(async () => await deleted() && !fs.existsSync(made), 10000, 300);
    check(!!gone && !fs.existsSync(file), 'Enter deletes the conversation, then the folder left ticked and the registration go');
    const restore = async () => {
      const left = (await src('return src.othersOf(arg);', 'claude-code')) || [];
      await src('return src.setOther(arg[0], arg[1]);', ['claude-code', [...left, ...slClaude(slAt).filter((c) => c.sessionId === 'cc-2')]]);
      await slWait((r) => !!slFind(r, SLT.ccStop));
    };
    await restore();

    /* Two registered worktrees of a repository with a remote: one whose branch was squash-merged into main, one whose
       branch was not. Each worktree is followed by its branch; the merged one is ticked, and once the deletion is
       confirmed its local branch is gone while the remote's copy and the unmerged branch stay. */
    const cpx = require('child_process');
    const gitEnv = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com' };
    const g = (dir, ...args) => cpx.execFileSync('git', ['-C', dir, '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8', env: gitEnv }).trim();
    const hasRef = (dir, ref) => cpx.spawnSync('git', ['-C', dir, 'rev-parse', '--verify', '-q', ref], { env: gitEnv }).status === 0;
    const gb = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tower-branch-')));
    const remote = path.join(gb, 'remote.git'), repo = path.join(gb, 'repo');
    for (const d of [remote, repo]) fs.mkdirSync(d);
    g(remote, 'init', '-q', '--bare');
    g(remote, 'symbolic-ref', 'HEAD', 'refs/heads/main');
    g(repo, 'init', '-q');
    g(repo, 'symbolic-ref', 'HEAD', 'refs/heads/main');
    fs.writeFileSync(path.join(repo, 'a.txt'), 'a');
    g(repo, 'add', '-A');
    g(repo, 'commit', '-q', '-m', 'a');
    g(repo, 'remote', 'add', 'origin', remote);
    g(repo, 'push', '-q', '-u', 'origin', 'main');
    const done = path.join(gb, 'wt-done'), wip = path.join(gb, 'wt-wip');
    g(repo, 'worktree', 'add', '-q', '-b', 'tower-done', done);
    fs.writeFileSync(path.join(done, 'b.txt'), 'b');
    g(done, 'add', '-A');
    g(done, 'commit', '-q', '-m', 'b');
    g(done, 'push', '-q', 'origin', 'tower-done');
    g(repo, 'merge', '-q', '--squash', 'tower-done');
    g(repo, 'commit', '-q', '-m', 'b');
    g(repo, 'worktree', 'add', '-q', '-b', 'tower-wip', wip);
    fs.writeFileSync(path.join(wip, 'w.txt'), 'w');
    g(wip, 'add', '-A');
    g(wip, 'commit', '-q', '-m', 'w');
    const file2 = registerResources('claude-code', 'cc-2', [[done, 'worktree', { repo }], [wip, 'worktree', { repo }]]);
    const earlier2 = ((await calls('claude-code')) || []).length;
    const deleted2 = async () => ((await calls('claude-code')) || []).slice(earlier2).some((c) => c[0] === 'delete' && sameList(c[1], ['cc-2']));
    await open();
    /* Each row's words and whether its box is ticked, however this VS Code marks it. */
    const ticks = await until(() => page.evaluate(() => {
      const rows = [...document.querySelectorAll('.quick-input-widget .quick-input-list .monaco-list-row')];
      return rows.length >= 4 ? rows.map((r) => {
        const box = r.querySelector('input[type=checkbox]');
        const toggle = r.querySelector('.quick-input-list-checkbox, .monaco-custom-toggle');
        const on = r.getAttribute('aria-checked') === 'true' || (box && box.checked) || (toggle && (toggle.classList.contains('checked') || toggle.getAttribute('aria-checked') === 'true'));
        return { text: r.innerText.replace(/\s+/g, ' ').trim(), on: !!on };
      }) : null;
    }), 10000, 250);
    const at = (needle) => (ticks || []).find((r) => r.text.includes(needle)) || null;
    const rowsOf = [at(done), at('branch tower-done'), at(wip), at('branch tower-wip')];
    check(rowsOf.every(Boolean) && /local branch · merged into main/.test(rowsOf[1].text) && /local branch · 1 file differs from main/.test(rowsOf[3].text)
      && sameList(rowsOf.map((r) => r.on), [true, true, true, false]),
    'each registered worktree is followed by its local branch: the one squash-merged into main ticked, the other not and saying how many files differ', ticks);
    await look('sessions-delete-branches', { expect: 'A VS Code quick pick titled Delete “Claude Code, stopped”? listing four rows: a worktree path ending in wt-done, ticked, described as worktree with a size and made by this conversation (in a window too narrow for the whole row VS Code ends the description in "…", as it does any quick pick\'s); under it "branch tower-done", ticked, described as "local branch · merged into main"; a worktree path ending in wt-wip, ticked; under it "branch tower-wip", unticked, described as "local branch · 1 file differs from main". A Delete button in its title bar.' },
      page.locator('.quick-input-widget'));
    await page.keyboard.press('Enter');
    const went = await until(async () => await deleted2() && !fs.existsSync(done) && !fs.existsSync(wip) && !hasRef(repo, 'refs/heads/tower-done'), 15000, 300);
    check(!!went && hasRef(repo, 'refs/heads/tower-wip') && hasRef(remote, 'refs/heads/tower-done') && hasRef(repo, 'refs/remotes/origin/tower-done') && !fs.existsSync(file2),
      'Enter deletes the conversation and both worktrees, then the merged local branch; the unmerged branch, the remote\'s branch and the remote-tracking one stay',
      { went, wip: hasRef(repo, 'refs/heads/tower-wip'), remote: hasRef(remote, 'refs/heads/tower-done'), tracking: hasRef(repo, 'refs/remotes/origin/tower-done'), file: fs.existsSync(file2) });
    await restore();
  })(); },
};
