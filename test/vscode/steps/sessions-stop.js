// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 725,
  window: 'main',
  needs: ['sessions-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('sessions-rows');
    await showSessions('agentTower.sessions');
    /* Stop... on a running conversation its agent can stop: a confirmation that names what stops, what keeps running and
       the message that waits to go in, with a choice of what becomes of it; then the agent's stop with that choice. */
    await src('return src.configure(arg);', { stopPlan: { stops: ['its turn', 'the background command “npm test”'],
      keeps: ["Codex's app-server, which other Codex conversations use too"], held: ['Then run the linter'], kept: 'Kept messages stay in its queue, as after Stop on its page.' } });
    await src('return src.patch(arg, { stoppable: true });', 'sl-run');
    await sleep(1500);
    await slRowLoc(SLT.quiet).click({ button: 'right' });
    const quiet = await slMenu();
    check(!!quiet && !quiet.includes('Stop...'), 'a conversation its agent does not mark stoppable has no Stop... on its menu', quiet);
    await slClose();
    await slRowLoc(SLT.run).click({ button: 'right' });
    const m = await slMenu();
    check(!!m && m.includes('Stop...'), 'a running conversation its agent can stop has Stop... on its menu', m);
    await slItem('Stop...').click();
    const d = await until(dialog, 8000, 200);
    /* The lines of the dialog's detail, in the order the list gave them. */
    const lines = ['This stops:', '• its turn', '• the background command “npm test”', 'These keep running:', "• Codex's app-server, which other Codex conversations use too",
      'A message waits to go in:', '• “Then run the linter”', 'Kept messages stay in its queue, as after Stop on its page.'];
    const at = d ? lines.map((l) => d.text.indexOf(l)) : [];
    check(!!d && d.text.includes('Stop “Fix the sessions page filter”?') && at.every((x, i) => x >= 0 && (i === 0 || x > at[i - 1]))
      && sameList(d.buttons.slice().sort(), ['Cancel', 'Stop and Discard Messages', 'Stop and Keep Messages']),
    'Stop... asks first, naming what stops, what keeps running and the message that waits, with a choice to discard or keep it', d);
    await look('sessions-stop-confirm', { expect: 'A VS Code confirmation dialog titled Stop “Fix the sessions page filter”? with the title in curly quotes. Under it, "This stops:" over two bulleted lines, its turn and the background command “npm test”; then "These keep running:" over one bulleted line about Codex\'s app-server; then "A message waits to go in:" over the bulleted message “Then run the linter” and the line "Kept messages stay in its queue, as after Stop on its page." The buttons are Stop and Discard Messages, Stop and Keep Messages and Cancel.' },
      page.locator('.monaco-dialog-box').first());
    await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: /^Stop and Keep Messages$/ }).first().click();
    const sent = await until(async () => (await calls('codex')).some((c) => c[0] === 'stop' && sameList(c[1], ['sl-run']) && !!c[2] && c[2].discardHeld === false), 8000, 300);
    check(!!sent, 'on Stop and Keep Messages the agent is sent its stop, with the waiting message kept', await calls('codex'));
    /* The steps after this one find the list as it was. */
    await src('return src.patch(arg, { stoppable: false });', 'sl-run');
    await src('return src.configure(arg);', { stopPlan: null });
  })(); },
};
