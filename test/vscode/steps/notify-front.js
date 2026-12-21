// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 490,
  window: 'main',
  needs: ['notify-waiting'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('notify-waiting');
    await openConv('n-front');
    await frontIs(NFRONT);
    await settle();
    const before = await bell();
    await patch('n-front', { state: 'prompt', activity: 'waiting' });
    check(await noToast(NFRONT, 6000), 'the conversation in front of the focused window starting to wait is not announced');
    check((await bell()) === before + 1, 'but it is counted, as its red dot in the session list is', { before, now: await bell() });
    await patch('n-front', { state: 'working', activity: 'working' });
    await settle();
    check((await bell()) === before, 'and leaves the count once it works again', { before, now: await bell() });
    await patch('n-front', { state: 'unread', activity: 'stopped', unseen: true });
    check(await noToast(NFRONT, 9000), 'nor is it announced when it then stops with a reply');
    check((await bell()) === before, 'which is not counted either while it is in front', { before, now: await bell() });
    await openNotes();
    await settle();
    check((await bell()) === before, 'and once another tab is in front it is still not counted', { before, now: await bell() });
    check(await noToast(NFRONT, 4000), 'but not announced after the fact');
    await look('attention-count', { expect: 'The status bar at the bottom right has N conversations need you, its icon and words in blue with no background behind it; there is no separate bell entry of Agent Tower, and no notification is on screen.' },
      page.locator('#workbench\\.parts\\.statusbar'));
  })(); },
};
