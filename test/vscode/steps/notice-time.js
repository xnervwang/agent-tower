// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 40,
  window: 'main',
  needs: ['request-limit'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('request-limit');
    /* The Answer view's page runs on the reader's machine and reports its time zone. */
    await exec('agentTower.answer.focus');
    let last = '';
    const said = await until(async () => {
      await clearToasts();
      await exec('agentTower.showAttention');
      const t = await toastWith('No conversation needs you now.', 5000);
      last = t ? t.text : '';
      const s = stampOf(last);
      return s && !s.zone && last;
    }, 20000, 500);
    const s = stampOf(said || last);
    check(!!said && isNow(s.time) && said.endsWith('] No conversation needs you now.'),
      'once a page has reported the reader\'s zone, a notification starts with the hour and minute there and names no zone', last);
    await look('notice-time', { toasts: true, expect: 'A notification at the bottom right with the time in square brackets before its text, No conversation needs you now. The time is two-digit hours and minutes, such as [14:05], with nothing else in the brackets, and the text is not cut off.' },
      toastLoc('No conversation needs you now.'));
    await clearToasts();
  })(); },
};
