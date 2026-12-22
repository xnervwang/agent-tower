// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* A source can learn a tab's conversation after the tab opened, and reports it with onDidFocus only. */
module.exports = {
  order: 650,
  window: 'main',
  needs: ['sessions-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('sessions-rows');
    await showSessions('agentTower.sessions');
    check(!!await slWait((r) => (slFind(r, SLT.run) || {}).stripe === 'here'), 'the conversation in its tab is open here');
    await src('return src.forgetTab(arg);', 'sl-run');
    check(!!await slWait((r) => (slFind(r, SLT.run) || {}).stripe !== 'here'), 'while its source answers \'\' for its tab, the row is not open here');
    const at = Date.now();
    await src('return src.knowTab(arg);', 'sl-run');
    const back = await slWait((r) => (slFind(r, SLT.run) || {}).stripe === 'here', 5000);
    check(!!back, 'once the source learns the tab\'s conversation and fires onDidFocus, the row is open here again within seconds rather than at the list\'s next 30-second check', `${Date.now() - at} ms`);
    if (!back) await src('return src.knowTab(arg);', 'sl-run');
  })(); },
};
