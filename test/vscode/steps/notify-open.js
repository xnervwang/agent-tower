// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 430,
  window: 'main',
  needs: ['notify-finished'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('notify-finished');
    const before = await bell();
    if (canFocus && (await toasts()).some((x) => x.text.includes(`"${NFIN}" finished.`))) {
      await viaUi('agentTower.openAttention', () => press(`"${NFIN}" finished.`, 'Open'));
    } else {
      if (canFocus) note('the notification had left the screen before Open was clicked, so Open a Conversation That Needs You was run directly');
      await exec('agentTower.openAttention', 'codex', 'n-fin');
    }
    check(!!await frontIs(NFIN), 'Open brings the conversation\'s tab to the front', await frontTab());
    await settle();
    check((await bell()) === before, 'and the status bar count does not change', { before, now: await bell() });
    await openNotes();
  })(); },
};
