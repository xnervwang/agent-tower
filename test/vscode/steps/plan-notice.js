// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 370,
  window: 'main',
  needs: ['plan-follows-tab'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('plan-follows-tab');
    await openConv('asks-new');
    await showPlanView();
    await src('return src.setNotice(arg);', { title: 'The work plan plugin is not installed', description: 'click to install it',
      detail: 'The made-up agent could not install its plugin.', command: 'agentTowerTest.installPlugin', arguments: [] });
    const row = await until(async () => { const r = await planRows(); return r && r[0] && r[0].title === 'The work plan plugin is not installed' && r[0]; }, 15000, 300);
    check(!!row && row.icon === 'codicon-warning' && row.description === 'click to install it', 'the agent\'s notice is the first row of the plan, with a warning icon', row || await planRows());
    await look('plan-notice', { expect: 'The Work plan view\'s first row is The work plan plugin is not installed, with an orange warning icon and click to install it beside it; a side bar this narrow may cut the title and leave no room for click to install it. The plan\'s rows follow.' },
      page.locator('#workbench\\.parts\\.sidebar'));
    const hover = await hoverText(rowLoc('agentTower.workPlan', 'The work plan plugin is not installed'));
    check(hover.includes('click to install it') && hover.includes('could not install its plugin'),
      'the row\'s hover shows the description and the detail, which a narrow side bar cuts off', hover);
    await look('plan-notice-hover', { pointer: true, toasts: true, expect: 'A hover box beside the row The work plan plugin is not installed in the Work plan view, with three lines: the title The work plan plugin is not installed, then click to install it, then The made-up agent could not install its plugin.' },
      page.locator('.monaco-hover, .workbench-hover').first());
    await unhover();
    await clickRow('agentTower.workPlan', 'The work plan plugin is not installed');
    check(!!await until(async () => (await src('return src.state.ran;')).includes('installPlugin'), 10000, 300), 'a click on it runs the agent\'s command');
    await src('return src.setNotice(null);');
    check(!!await until(async () => { const r = await planRows(); return r && r[0] && r[0].title !== 'The work plan plugin is not installed'; }, 10000, 300), 'and it goes once the agent takes it back');
  })(); },
};
