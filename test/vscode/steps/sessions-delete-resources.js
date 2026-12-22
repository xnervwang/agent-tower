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
    const left = (await src('return src.othersOf(arg);', 'claude-code')) || [];
    await src('return src.setOther(arg[0], arg[1]);', ['claude-code', [...left, ...slClaude(slAt).filter((c) => c.sessionId === 'cc-2')]]);
    await slWait((r) => !!slFind(r, SLT.ccStop));
  })(); },
};
