// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 720,
  window: 'main',
  needs: ['sessions-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('sessions-rows');
    await showSessions('agentTower.sessions');
    /* A closed conversation is deleted from its own menu without being archived first, as in the Claude Code panel. */
    await slRowLoc(SLT.ccStop).click({ button: 'right' });
    const m = await slMenu();
    check(!!m && m.includes('Delete...'), 'a closed conversation\'s menu offers Delete, though it is not archived', m);
    await slItem('Delete...').click();
    const d = await until(dialog, 8000, 200);
    check(!!d && d.text.includes('Delete “Claude Code, stopped”?') && d.text.includes('This removes it from this computer. You can’t undo this. Files that Claude changed stay as they are.')
      && sameList(d.buttons.slice().sort(), ['Cancel', 'Delete']), 'deleting asks first, in the Claude Code panel\'s words, naming the conversation', d);
    await look('sessions-delete-confirm', { expect: 'A VS Code confirmation dialog titled Delete “Claude Code, stopped”? with the title in curly quotes, the line "This removes it from this computer. You can’t undo this. Files that Claude changed stay as they are.", and Delete and Cancel buttons.' },
      page.locator('.monaco-dialog-box').first());
    await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: /^Delete$/ }).first().click();
    const gone = await until(async () => (await calls('claude-code')).some((c) => c[0] === 'delete' && sameList(c[1], ['cc-2'])), 8000, 300);
    check(!!gone && !!await slWait((r) => !slFind(r, SLT.ccStop)), 'and on Delete the agent deletes it and it leaves the list');
    /* One open in another window keeps Delete..., which says why it waits and deletes nothing. */
    otherWindow(['sl-other']);
    await slWait((r) => (slFind(r, SLT.other) || {}).stripe === 'elsewhere');
    await slRowLoc(SLT.other).click({ button: 'right' });
    const m2 = await slMenu();
    check(!!m2 && m2.includes('Delete...'), 'one open in another window still has Delete on its menu', m2);
    await slItem('Delete...').click();
    const held = await until(dialog, 8000, 200);
    check(!!held && held.text.includes('Can’t delete “Open in another window” yet') && held.text.includes('It’s open in the VS Code window "proj-b [SSH: host-b]". Close it there first.')
      && sameList(held.buttons, ['OK']), 'and Delete says it cannot delete it yet and where it is open, with only OK, as the Claude Code panel does', held);
    await look('sessions-delete-held', { expect: 'A VS Code dialog titled Can’t delete “Open in another window” yet, with the line "It’s open in the VS Code window "proj-b [SSH: host-b]". Close it there first." and a single OK button.' },
      page.locator('.monaco-dialog-box').first());
    await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: /^OK$/ }).first().click();
    check(!(await calls('codex')).some((c) => c[0] === 'delete' && c[1].includes('sl-other')) && !!slFind(await slRows(), SLT.other),
      'nothing is deleted and the row stays', await calls('codex'));
    /* The steps after this one find the list as it was: sessions-search narrows it to the conversation deleted above. */
    const left = (await src('return src.othersOf(arg);', 'claude-code')) || [];
    await src('return src.setOther(arg[0], arg[1]);', ['claude-code', [...left, ...slClaude(slAt).filter((c) => c.sessionId === 'cc-2')]]);
    await slWait((r) => !!slFind(r, SLT.ccStop));
  })(); },
};
