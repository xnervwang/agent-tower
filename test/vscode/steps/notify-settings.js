// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 530,
  window: 'main',
  needs: ['notify-waiting'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('notify-waiting');
    await openNotes();
    await startWorking([conv('s-wait', 'Waits with waiting off', 'working', 'working'), conv('s-fin', 'Finishes with finished off', 'working', 'working'),
      conv('s-all', 'Waits with notifications off', 'working', 'working')]);
    await setting('agentTower.notifications.waiting', false);
    await patch('s-wait', { state: 'prompt', activity: 'waiting' });
    check(await noToast('Waits with waiting off', 6000), 'with agentTower.notifications.waiting off, a conversation starting to wait is not announced');
    check((await bell()) === 1, 'but the status bar still counts it', await bell());
    await setting('agentTower.notifications.waiting', true);
    await setting('agentTower.notifications.finished', false);
    await patch('s-fin', { state: 'unread', activity: 'stopped', unseen: true });
    check(await noToast('Finishes with finished off', 10000), 'with agentTower.notifications.finished off, a conversation stopping with a reply is not announced');
    check((await bell()) === 1, 'and the status bar does not count it, as it leaves an unread reply to its notification', await bell());
    await setting('agentTower.notifications.finished', true);
    if (canFocus) {
      await patch('s-wait', { state: 'working', activity: 'working' });
      await settle();
      await patch('s-wait', { state: 'prompt', activity: 'waiting' });
      check(!!await toastWith('"Waits with waiting off" is waiting for you.', 10000), 'turned back on, the next wait is announced again', await toasts());
    }
    await clearToasts();
    await setting('agentTower.notifications.enabled', false);
    await settle();
    check((await bell()) === 1, 'with agentTower.notifications.enabled off, the status bar still counts the conversation waiting, as the session list does', await entry('conversations'));
    await patch('s-all', { state: 'prompt', activity: 'waiting' });
    check(await noToast('Waits with notifications off', 6000), 'and a conversation starting to wait is not announced');
    check(!!await until(async () => (await bell()) === 2, 10000, 300), 'but it is counted', await bell());
    await look('notify-settings', { expect: 'The Conversations entry of Agent Tower in the status bar reads 2 conversations need you, its icon and words in blue with no background behind it, as while any conversation needs you, and no notification is on screen.' },
      page.locator('#workbench\\.parts\\.statusbar'));
    await setting('agentTower.notifications.enabled', true);
    await settle();
    check((await bell()) === 2, 'turned back on, the count is the same two', await bell());
    await startWorking([conv('quiet', 'Nothing to see', 'idle', 'stopped')]);
    await clearToasts();
  })(); },
};
