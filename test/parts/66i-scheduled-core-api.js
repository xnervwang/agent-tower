// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * scheduledTasks, through which Agent Tower's own chat pages reach the scheduled tasks of their window (src/host.js,
 * src/views.js scheduledPages(), src/scheduled-tasks/window.js page): of(key) is what a conversation's page shows,
 * nothing while agentTower.chat.scheduledTasks is off; onDidChange() fires when that may differ, the setting turned on
 * or off among it; act() and schedule() do nothing for a button that does not exist and never throw; targets() names
 * the conversations whose tabs have the alarm clock, none while the setting is off. Without the views a page shows
 * nothing. It is for the chat pages, not a feature of the protocol.
 */
const { boot } = require('../boot');

module.exports = async ({ eq, tmp, root, wait }) => {
  const OFF = { on: false, tasks: [], asks: [] };
  {
    const b = boot(root, tmp, {});
    const st = b.api.scheduledTasks;
    eq([typeof st, Object.isFrozen(st), Object.keys(st || {}).sort()], ['object', true, ['act', 'of', 'onDidChange', 'schedule', 'targets']], 'the core hands the chat pages five calls');
    eq([st.targets(), Object.isFrozen(st.targets())], [[], true], 'with the setting off no conversation has the alarm clock');
    eq(st.of('claude:conv-here'), OFF, 'with the setting off a page shows nothing');
    let told = 0;
    const sub = st.onDidChange(() => { told++; });
    b.control.state.config['agentTower.chat.scheduledTasks'] = true;
    b.control.changeConfig(['agentTower.chat.scheduledTasks']);
    await wait(60);
    eq([st.of('claude:conv-here').on, told > 0], [true, true], 'turned on, the pages are told, and a page shows the section');
    eq(await st.act('a1a1a1a1a1a1', 'explode'), false, 'a button that does not exist does nothing');
    eq(await st.act('a1a1a1a1a1a1', 'approve'), false, 'nor does an answer without a revision');
    st.schedule('');
    eq(b.api.features.includes('scheduledTasks'), false, 'it is not a feature of the protocol');
    const n = told;
    b.control.state.config['agentTower.chat.scheduledTasks'] = false;
    b.control.changeConfig(['agentTower.chat.scheduledTasks']);
    await wait(30);
    eq([st.of('claude:conv-here'), told > n], [OFF, true], 'turned off again, the pages are told and show nothing');
    sub.dispose();
    b.close();
  }
  {
    const b = boot(root, tmp, { views: false });
    eq([b.api.scheduledTasks.of('claude:conv-here'), b.api.scheduledTasks.targets()], [OFF, []], 'without the views a page shows nothing and no tab has the alarm clock');
    eq(await b.api.scheduledTasks.act('a1a1a1a1a1a1', 'run'), false);
    b.api.scheduledTasks.schedule('claude:conv-here');
    const sub = b.api.scheduledTasks.onDidChange(() => {});
    eq(typeof sub.dispose, 'function', 'and listening still gives something to dispose');
    sub.dispose();
    b.close();
  }
};
