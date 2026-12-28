// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 390,
  window: 'main',
  needs: ['plan-follows-tab'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('plan-follows-tab');
    await src('return src.openNew();');
    await showPlanView();
    const shown = await until(async () => { const r = await planRows(); const m = await welcome('agentTower.workPlan'); return (!r || !r.length) && m && m; }, 15000, 300);
    check(shown === 'No work plan for the conversation in front.', 'a tab of the agent with no conversation yet shows the view\'s welcome text and no rows', { rows: await planRows(), welcome: await welcome('agentTower.workPlan') });
    await look('plan-no-conversation', { expect: 'A tab New conversation in front; the Work plan view has no rows and says No work plan for the conversation in front.' },
      page.locator('#workbench\\.parts\\.sidebar'));
    await src('return src.close("");');
    await openNotes();
  })(); },
};
