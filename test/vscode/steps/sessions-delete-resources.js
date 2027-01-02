// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 730,
  window: 'main',
  needs: ['sessions-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('sessions-rows');
    await showSessions('agentTower.sessions');
    /* The conversations this step deletes, none of them open in a chat here: one that is waits for its chat to close
       ("A chat has it open"), as on the Claude Code panel, and a step before this one may have left one open
       (sessions-unread-open opens Nothing going on). Their tabs are closed, and their rows no longer say open here. */
    const deleting = [SLT.ccStop, SLT.quiet, SLT.ocOld];
    await call('for (const g of vscode.window.tabGroups.all) for (const t of g.tabs) if (arg.includes(t.label)) await vscode.window.tabGroups.close(t); return true;', deleting);
    const shut = await slWait((r) => deleting.every((t) => !r.some((x) => x.title === t && x.stripe === 'here')));
    check(!!shut, 'none of the conversations the step deletes is open in a chat here as it starts',
      (await slRows()).filter((x) => deleting.includes(x.title)).map((x) => ({ title: x.title, stripe: x.stripe })));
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
    const boxWords = () => page.evaluate(() => { const i = document.querySelector('.quick-input-widget .quick-input-box input'); return i ? i.getAttribute('placeholder') || '' : ''; });
    const heading = await boxWords();
    const row = (rows || []).find((r) => r.text.includes(made));
    check(!!row && /dir · 4 KB · made by this conversation/.test(row.text) && heading === 'You can’t undo this. Unchecked items stay; the conversation goes.'
      && !!rows[0] && rows[0].text.includes(`“${SLT.ccStop}”`) && rows[0].text.includes('conversation · Claude Code'),
    'Delete... on a conversation that registered a folder confirms in a list: a row for the conversation, then the folder with its kind, size and whose it is', { rows, heading });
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
    await look('sessions-delete-resources', { expect: 'A VS Code quick pick titled Delete “Claude Code, stopped”? whose box says "You can’t undo this. Unchecked items stay; the conversation goes." in full, ending before the "2 Selected" at its right end; its first row, ticked, is “Claude Code, stopped” described as "conversation · Claude Code", and under it a folder under the temporary folder, ticked, described as "dir · 4 KB · made by this conversation"; a Delete button in its title bar.' },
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

    /* Three conversations selected, of three agents, one of them archived, and only one with a registered folder: the
       list has a row for each conversation, the one with the folder followed by it, and its box says that an item left
       unticked stays while the conversations go. Then the two with nothing registered: the dialog, with a line for
       each. Escape and Cancel delete nothing. */
    const made3 = fs.mkdtempSync(path.join(os.tmpdir(), 'tower-res-'));
    fs.writeFileSync(path.join(made3, 'data.bin'), Buffer.alloc(4096));
    const file3 = registerResources('claude-code', 'cc-2', [[made3, 'dir']]);
    const agents3 = ['claude-code', 'codex', 'opencode'];
    const earlier3 = [];
    for (const id of agents3) earlier3.push(((await calls(id)) || []).length);
    const deletedAny = async () => {
      for (const [i, id] of agents3.entries()) if (((await calls(id)) || []).slice(earlier3[i]).some((c) => c[0] === 'delete')) return true;
      return false;
    };
    await slOpen('Archived sessions');
    const several = [SLT.ccStop, SLT.quiet, SLT.ocOld];
    for (const t of several) await slRowLoc(t).click({ modifiers: ['ControlOrMeta'] });
    await slRowLoc(SLT.ccStop).click({ button: 'right' });
    await slMenu();
    await slItem('Delete...').click();
    const rows3 = await pickRows();
    const words3 = await boxWords();
    /* The title of the list on screen: a list closed before keeps its last title in the page. With no list, the dialog
       shown in its place. */
    const title3 = await page.evaluate(() => { const w = document.querySelector('.quick-input-widget'); const t = w && w.offsetParent ? w.querySelector('.quick-input-title') : null; return t ? t.textContent.trim() : ''; });
    const instead3 = rows3 ? null : await dialog();
    const at3 = (needle) => (rows3 || []).findIndex((r) => r.text.includes(needle));
    check(title3 === 'Delete 3 conversations?' && several.every((t) => at3(`“${t}”`) >= 0) && at3(made3) === at3(`“${SLT.ccStop}”`) + 1
      && words3 === 'You can’t undo this. Unchecked items stay; the conversations go.',
    'Delete... on three conversations, one with a registered folder: a row for each conversation, the folder under its own, and the box saying that unticked items stay', { title3, rows3, words3, dialog: instead3 });
    await look('sessions-delete-several-resources', { expect: 'A VS Code quick pick titled Delete 3 conversations? whose box says "You can’t undo this. Unchecked items stay; the conversations go." in full; a ticked row for each of “Claude Code, stopped”, “Nothing going on” and “Archived long ago”, each described as "conversation · " and its agent (Claude Code, Codex with ": its stand-in record", OpenCode), and right under “Claude Code, stopped” a ticked folder row described as "dir · 4 KB · made by this conversation"; a Delete button in its title bar.' },
      page.locator('.quick-input-widget'));
    await page.keyboard.press('Escape');
    await sleep(500);
    check(fs.existsSync(made3) && fs.existsSync(file3) && !await deletedAny(), 'closing the list deletes none of them');
    await slRowLoc(SLT.ccStop).click({ modifiers: ['ControlOrMeta'] });
    await slRowLoc(SLT.quiet).click({ button: 'right' });
    await slMenu();
    await slItem('Delete...').click();
    const d4 = await until(dialog, 8000, 200);
    check(!!d4 && d4.message === 'Delete 2 conversations?' && !!d4.detail && d4.detail.includes(`“${SLT.quiet}” (Codex): its stand-in record`) && d4.detail.includes(`“${SLT.ocOld}” (OpenCode)`)
      && d4.detail.startsWith('This removes them from this computer. You can’t undo this. Files that Codex and OpenCode changed stay as they are.'),
    'Delete... on two conversations with nothing registered confirms in the dialog, with a line for each', d4);
    await look('sessions-delete-several', { expect: 'A VS Code confirmation dialog titled Delete 2 conversations? with the line "This removes them from this computer. You can’t undo this. Files that Codex and OpenCode changed stay as they are.", then a line for each conversation: “Nothing going on” (Codex): its stand-in record, and “Archived long ago” (OpenCode); Delete and Cancel buttons.' },
      page.locator('.monaco-dialog-box').first());
    /* Cancel; a dialog with no Cancel (one that says the deletion waits, with OK alone) is closed with its OK, so that it
       is not left over the window for the steps after this one. */
    await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: d4 && !d4.buttons.includes('Cancel') ? /^OK$/ : /^Cancel$/ }).first().click();
    await sleep(500);
    check(!await deletedAny() && !!slFind(await slRows(), SLT.quiet) && !!slFind(await slRows(), SLT.ocOld), 'and Cancel deletes neither');
    for (const t of [SLT.quiet, SLT.ocOld]) await slRowLoc(t).click({ modifiers: ['ControlOrMeta'] });
    check(!!await until(() => sl.evaluate(() => !document.querySelector('.sl-row.sl-selected')), 5000, 200), 'and the selection is cleared for what follows');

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
    await look('sessions-delete-branches', { expect: 'A VS Code quick pick titled Delete “Claude Code, stopped”? listing first the conversation’s row, ticked, described as "conversation · Claude Code", then four rows: a worktree path ending in wt-done, ticked, described as worktree with a size and made by this conversation (in a window too narrow for the whole row VS Code ends the description in "…", as it does any quick pick\'s); under it "branch tower-done", ticked, described as "local branch · merged into main"; a worktree path ending in wt-wip, ticked; under it "branch tower-wip", unticked, described as "local branch · 1 file differs from main". A Delete button in its title bar.' },
      page.locator('.quick-input-widget'));
    await page.keyboard.press('Enter');
    const went = await until(async () => await deleted2() && !fs.existsSync(done) && !fs.existsSync(wip) && !hasRef(repo, 'refs/heads/tower-done'), 15000, 300);
    check(!!went && hasRef(repo, 'refs/heads/tower-wip') && hasRef(remote, 'refs/heads/tower-done') && hasRef(repo, 'refs/remotes/origin/tower-done') && !fs.existsSync(file2),
      'Enter deletes the conversation and both worktrees, then the merged local branch; the unmerged branch, the remote\'s branch and the remote-tracking one stay',
      { went, wip: hasRef(repo, 'refs/heads/tower-wip'), remote: hasRef(remote, 'refs/heads/tower-done'), tracking: hasRef(repo, 'refs/remotes/origin/tower-done'), file: fs.existsSync(file2) });
    await restore();
  })(); },
};
