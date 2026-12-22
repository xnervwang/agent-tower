// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 460,
  window: 'main',
  needs: ['notify-waiting'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('notify-waiting');
    await clearToasts();
    await addConv(conv('n-held', NHELD, 'working', 'working'));
    const before = await bell();
    await patch('n-held', { state: 'prompt', activity: 'waiting', waitingFor: { kind: 'heldMessage' } });
    check(!!await until(async () => (await bell()) === before + 1, 10000, 300),
      'a conversation holding back another conversation\'s message for the user to review is counted as waiting', { before, now: await bell() });
    const said = `"${NHELD}" has a message from another conversation for you to review.`;
    if (!canFocus) check(await noToast(NHELD, 6000), `with no window focused (this ${process.platform} runner gave the window none), no notification is shown`);
    else {
      const t = await toastWith(said, 10000);
      check(!!t && sameList(t.buttons, ['Open', 'Dismiss']), 'its notification says it has a message from another conversation to review, with Open and Dismiss', t || await toasts());
      await look('notify-held', { toasts: true, expect: `A notification at the bottom right with the buttons Open and Dismiss, reading ${said}` }, toastLoc(said));
      await press(said, 'Dismiss');
    }
    await dropConv('n-held');
  })(); },
};
