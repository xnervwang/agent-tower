// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 520,
  window: 'main',
  needs: ['notify-waiting'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('notify-waiting');
    await startWorking([conv('n-a', 'First of two', 'prompt', 'waiting'), conv('n-fin2', 'Stopped while you were away', 'unread', 'stopped', true)]);
    await clearToasts();
    await start('agentTower.showAttention');
    const rows = await pickRows();
    check(!!rows && rows.some((r) => /First of two.*waiting for you/.test(r.text)) && rows.some((r) => /Stopped while you were away.*finished/.test(r.text)),
      'Show the Conversations That Need You lists the conversations waiting for you and those that finished with a reply not read', rows);
    const heading = await page.evaluate(() => { const i = document.querySelector('.quick-input-widget .quick-input-box input'); return i ? i.getAttribute('placeholder') || '' : ''; });
    check(heading === 'Conversations waiting for you or with an unread reply', 'and its heading says it holds both kinds', heading);
    await look('attention-list', { toasts: true, expect: 'A list at the top of the window headed Conversations waiting for you or with an unread reply, with First of two (waiting for you) and Stopped while you were away (finished), each with the folder under it.' },
      page.locator('.quick-input-widget'));
    await pick('Stopped while you were away');
    check(!!await frontIs('Stopped while you were away'), 'picking one brings it to the front', await frontTab());
    await openNotes();
    await startWorking([conv('quiet', 'Nothing to see', 'idle', 'stopped')]);
    await clearToasts();
    await exec('agentTower.showAttention');
    check(!!await toastWith('No conversation needs you now.', 10000), 'with nothing counted, Show the Conversations That Need You says so', await toasts());
    check((await bell()) === 0, 'and the status bar counts none', await entry('conversations'));
    await clearToasts();
  })(); },
};
