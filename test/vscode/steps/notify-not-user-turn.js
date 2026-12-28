// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 480,
  window: 'main',
  needs: ['notify-waiting'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('notify-waiting');
    await addConv(conv('n-timer', NTIMER, 'working', 'working', false, { lastTurnByUser: false }));
    const before = await bell();
    await patch('n-timer', { state: 'unread', activity: 'stopped', unseen: true });
    check(await noToast(NTIMER, 9000), 'a reply left unread by a timer\'s turn, in which the user wrote nothing, is not announced');
    check((await bell()) === before, 'nor counted in the status bar', { before, now: await bell() });
    await patch('n-timer', { state: 'working', activity: 'working', unseen: false });
    await settle();
    await patch('n-timer', { state: 'prompt', activity: 'waiting' });
    const asks = `"${NTIMER}" is waiting for you.`;
    if (canFocus) {
      check(!!await toastWith(asks, 10000), 'when a timer\'s turn stops to wait for the user, the wait is announced', await toasts());
      await press(asks, 'Dismiss');
    } else check(await noToast(NTIMER, 6000), `with no window focused (this ${process.platform} runner gave the window none), no notification is shown`);
    await dropConv('n-timer');
  })(); },
};
