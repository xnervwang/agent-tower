// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 270,
  window: 'main',
  needs: ['plan-follows-tab'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('plan-follows-tab');
    await openConv('asks-new');
    await showPlanView();
    await viaUi('agentTower.showWorkPlanDetail', () => clickRow('agentTower.workPlan', '2. Rewrite the parser'));
    const d = await until(dialog, 10000, 300);
    check(!!d && /Rewrite the parser/.test(d.text) && /doing for \d+m/.test(d.text) && /The old parser reads only the first format/.test(d.text),
      'clicking a row with no question opens a dialog with its title, state and description', d);
    await look('plan-row-detail', { toasts: true, expect: 'A dialog in the middle of the window titled Rewrite the parser, with doing for some minutes, the date and time the row was opened, then after a blank line the sentence about the old parser, and an OK button.' },
      page.locator('.monaco-dialog-box').first());
    await page.keyboard.press('Escape');
    check(!!await until(async () => !await dialog(), 5000, 200), 'and Escape closes it');
  })(); },
};
