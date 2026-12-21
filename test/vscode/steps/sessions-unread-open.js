// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 670,
  window: 'main',
  needs: ['sessions-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('sessions-rows');
    await showSessions('agentTower.sessions');
    const envelope = (section) => sl.evaluate(([t, sec]) => [...document.querySelectorAll(`.sl-section[data-key="${sec}"] .sl-row`)]
      .some((r) => r.querySelector('.sl-title').textContent === t && !!r.querySelector('.sl-unread svg')), [SLT.quiet, section]);
    const markUnread = async () => {
      await slRowLoc(SLT.quiet, 'archived').click({ button: 'right' });
      await slMenu();
      await slItem('Mark as Unread').click();
      await page.mouse.move(5, 5);
      return !!await until(() => envelope('archived'), 8000, 200);
    };
    await slRowLoc(SLT.quiet).click();
    check(!!await frontIs(SLT.quiet), 'a conversation opened from the list is in front');
    /* Its row moves up into the rows open here once the list hears it is open, which can come after the tab is in front. */
    await slWait((r) => (slFind(r, SLT.quiet) || {}).stripe === 'here');
    await slAct(SLT.quiet, 'archive');
    await slWait((r) => slFind(r, SLT.quiet, 'archived'));
    await slOpen('Archived sessions');
    const shown = await markUnread();
    await sleep(3000);
    check(shown && await envelope('archived') && !!await frontIs(SLT.quiet),
      'marked unread from the list while in front, an archived conversation shows the bell and still has it three seconds later');
    const told = (await src('return src.state.seen.length;')) || 0;
    await slRowLoc(SLT.quiet, 'archived').click();
    check(!!await until(async () => !await envelope('archived'), 8000, 300), 'opening it from the list then clears the bell, though it was already in front');
    check(!!await until(async () => (await src('return src.state.seen;')).slice(told).some(([ids, seen]) => seen === true && ids.includes('sl-quiet')), 5000, 300),
      'and its agent is told it has been seen');
    await slRowLoc(SLT.ask).click();
    check(!!await frontIs(SLT.ask), 'with another conversation in front');
    const again = await markUnread();
    await slRowLoc(SLT.quiet, 'archived').click();
    check(again && !!await frontIs(SLT.quiet) && !!await until(async () => !await envelope('archived'), 8000, 300),
      'an archived conversation marked unread while another was in front loses the bell once it is opened from the list');
    await slAct(SLT.quiet, 'unarchive', 'archived');
    await slWait((r) => slFind(r, SLT.quiet, 'ungrouped'));
  })(); },
};
