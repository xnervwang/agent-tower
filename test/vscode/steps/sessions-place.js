// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* What shows() finds may be in a sidebar or in a tab behind another one that sessionForTab could not match, so the
   hover names the sidebar only when the source's shownIn says so. */
module.exports = {
  order: 640,
  window: 'main',
  needs: ['sessions-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('sessions-rows');
    await showSessions('agentTower.sessions');
    /* The hover box is filled when the pointer enters the row, so each try moves the pointer off the row and back. */
    const placeSaid = async (place, want) => {
      await src('return src.showIn(arg[0], arg[1], arg[2]);', ['opencode', ['oc-1'], place]);
      if (!await slWait((r) => (slFind(r, SLT.oc) || {}).stripe === 'here')) return null;
      let last = '';
      const got = await until(async () => {
        await page.mouse.move(5, 5);
        await sleep(200);
        await slRowLoc(SLT.oc).hover();
        last = await until(async () => { const t = await slHover(); return /Open in this window/.test(t) && t; }, 2000, 100) || '';
        return want(last) && last;
      }, 10000, 300);
      return got || last;
    };
    const plain = (t) => /Open in this window/.test(t) && !/in the sidebar/.test(t);
    const none = await placeSaid({}, plain);
    check(plain(none || ''), 'a conversation that shows() finds, with no place given, gets the solid stripe, and its hover says Open in this window and no place', none || await slHover());
    const side = await placeSaid({ 'oc-1': 'sidebar' }, (t) => /Open in this window, in the sidebar/.test(t));
    check(/Open in this window, in the sidebar/.test(side || ''), 'when shownIn answers sidebar, the hover says Open in this window, in the sidebar', side || await slHover());
    const tab = await placeSaid({ 'oc-1': 'tab' }, plain);
    check(plain(tab || ''), 'and when it answers tab, for a tab sessionForTab could not match, the hover does not name the sidebar', tab || await slHover());
    await page.mouse.move(5, 5);
    await src('return src.showIn(arg[0], arg[1], arg[2]);', ['opencode', [], {}]);
    check(!!await slWait((r) => (slFind(r, SLT.oc) || {}).stripe !== 'here'), 'once the source no longer shows it, the row is not open here');
  })(); },
};
