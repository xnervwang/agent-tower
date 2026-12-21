// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 450,
  window: 'main',
  needs: ['notify-waiting'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('notify-waiting');
    const before = await bell();
    await patch('n-queue', { state: 'unread', activity: 'stopped', unseen: true });
    await sleep(1500);
    await patch('n-queue', { state: 'working', activity: 'working' });
    check(await noToast(NQUEUE, 9000), 'a conversation that stops and starts working again within five seconds, as it does with a queued message, is not announced');
    check((await bell()) === before, 'and, working again, is not counted', { before, now: await bell() });
  })(); },
};
