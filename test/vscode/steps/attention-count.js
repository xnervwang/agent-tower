// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 500,
  window: 'main',
  needs: ['notify-waiting'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('notify-waiting');
    const before = await bell();
    await openConv('n-wait');
    await settle();
    check((await bell()) === before, 'bringing a waiting conversation to the front leaves it in the count', { before, now: await bell() });
    await patch('n-wait', { state: 'working', activity: 'working' });
    await openNotes();
    check(!!await until(async () => (await bell()) === before - 1, 10000, 300), 'and once it is no longer waiting it leaves it', { before, now: await bell() });
  })(); },
};
