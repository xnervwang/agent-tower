// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 470,
  window: 'main',
  needs: ['notify-waiting'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('notify-waiting');
    await clearToasts();
    const row = (question, at) => ({ title: question, state: 'waiting', waitingOn: 'user', question, asked: iso(at), since: iso(at) });
    const first = row(QPLAN, Date.now() - 60e3);
    writePlan('n-plan', { nodes: [first] });
    await addConv(conv('n-plan', NPLAN, 'working', 'working'));
    const turn = async () => { await patch('n-plan', { state: 'working', activity: 'working' }); await settle(); await patch('n-plan', { state: 'idle', activity: 'stopped', lastActiveAt: Date.now() }); };
    const said = `"${NPLAN}" has a question for you in its plan: ${QPLAN}`;
    await patch('n-plan', { state: 'idle', activity: 'stopped', lastActiveAt: Date.now() });
    if (!canFocus) {
      check(await noToast(NPLAN, 6000), `with no window focused (this ${process.platform} runner gave the window none), no notification is shown`);
      await dropConv('n-plan');
      return;
    }
    const t = await toastWith(said, 10000);
    check(!!t && sameList(t.buttons, ['Open', 'Dismiss']), 'the notification quotes the question and has Open and Dismiss', t || await toasts());
    await look('notify-plan-question', { toasts: true, expect: `A notification at the bottom right with the buttons Open and Dismiss, reading ${said}` }, toastLoc(said));
    await press(said, 'Dismiss');
    await turn();
    await turn();
    check(await noToast(NPLAN, 9000), 'after two more turns on the same question, nothing more is announced');
    writePlan('n-plan', { nodes: [first, row(QNEWER, Date.now())] });
    await turn();
    const newer = `"${NPLAN}" has a question for you in its plan: ${QNEWER}`;
    check(!!await toastWith(newer, 10000), 'a newer question in the plan is announced', await toasts());
    await press(newer, 'Dismiss').catch(() => {});
    await dropConv('n-plan');
  })(); },
};
