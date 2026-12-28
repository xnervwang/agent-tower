// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 440,
  window: 'main',
  needs: ['notify-waiting'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('notify-waiting');
    const before = await bell();
    await patch('n-env', { unseen: true });
    check(await noToast(NENV, 9000), 'a conversation that had already stopped and only gains a bell is not announced');
    check((await bell()) === before, 'nor counted in the status bar', { before, now: await bell() });
  })(); },
};
