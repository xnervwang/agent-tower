// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 510,
  window: 'main',
  needs: ['notify-waiting'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('notify-waiting');
    await clearToasts();
    await startWorking([...base.map((c) => Object.assign({}, c, { state: 'idle', activity: 'stopped', unseen: false })),
      conv('n-a', 'First of two', 'working', 'working'), conv('n-b', 'Second of two', 'working', 'working')]);
    await patch('n-a', { state: 'prompt', activity: 'waiting' });
    await patch('n-b', { state: 'prompt', activity: 'waiting' });
    const FIRST = '"First of two" is waiting for you.', SECOND = '"Second of two" is waiting for you.';
    if (!canFocus) { check(await noToast('of two', 6000), 'with no window focused, two conversations starting to wait are not announced'); return; }
    const a = await toastWith(FIRST, 10000), b = await toastWith(SECOND, 5000);
    const both = (await toasts()).filter((x) => /of two/.test(x.text));
    check(!!a && !!b && sameList(a.buttons, ['Open', 'Dismiss']) && sameList(b.buttons, ['Open', 'Dismiss']) && both.length === 2,
      'two conversations that start to wait together get one notification each, with Open and Dismiss, and nothing else is shown about them', both);
    /* A notification slides up into place; its box is taken once both have arrived (VS Code's notification-fade-in-done),
       or as they stand after 5 seconds. */
    const boxOf = (settled) => page.evaluate((settled) => {
      const ts = [...document.querySelectorAll('.notification-toast')].filter((e) => e.offsetParent !== null && /of two/.test(e.innerText));
      if (!ts.length || (settled && ts.some((e) => !e.classList.contains('notification-fade-in-done')))) return null;
      const rs = ts.map((e) => e.getBoundingClientRect());
      const x = Math.min(...rs.map((r) => r.left)), y = Math.min(...rs.map((r) => r.top));
      return { x, y, width: Math.max(...rs.map((r) => r.right)) - x, height: Math.max(...rs.map((r) => r.bottom)) - y };
    }, settled);
    const area = await until(() => boxOf(true), 5000, 100) || await boxOf(false);
    await look('notify-several', { toasts: true, expect: 'Two notifications at the bottom right, one above the other in either order: "First of two" is waiting for you. and "Second of two" is waiting for you., each with the buttons Open and Dismiss, and no other notification about either.' },
      area);
    await viaUi('agentTower.openAttention', () => press(SECOND, 'Open'));
    check(!!await frontIs('Second of two'), 'Open on the notification about the second brings the second to the front', await frontTab());
    if ((await toasts()).some((x) => x.text.includes(FIRST))) {
      await viaUi('agentTower.openAttention', () => press(FIRST, 'Open'));
      check(!!await frontIs('First of two'), 'and Open on the one about the first, still on screen, brings the first to the front', await frontTab());
    } else note('the notification about the first had left the screen before its Open was clicked');
    await openNotes();
  })(); },
};
