// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 300,
  window: 'main',
  needs: ['plan-follows-tab'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('plan-follows-tab');
    const file = path.join(profile.plans, 'asks-new.json');
    /* Whole seconds, since some file systems keep modification times only to the second. */
    const stamp = Math.floor(Date.now() / 1000) - 5;
    fs.utimesSync(file, stamp, stamp);
    await openConv('asks-new');
    await showPlanView();
    await exec('agentTower.refreshWorkPlan');
    await until(async () => { const r = await planRows(); return r && r.some((x) => x.title === '2. Rewrite the parser'); }, 15000, 300);
    const text = fs.readFileSync(file, 'utf8');
    fs.writeFileSync(file, text.replace('Rewrite the parser', 'Rewrite the lexers'));
    fs.utimesSync(file, stamp, stamp);
    await sleep(2500);
    const kept = await planRows();
    check(!!kept && kept.some((x) => x.title === '2. Rewrite the parser'), 'a plan rewritten with the same size and modification time is not read again by itself', kept);
    await viaUi('agentTower.refreshWorkPlan', () => page.locator('#workbench\\.parts\\.sidebar .title-actions .action-label[aria-label="Agent Tower: Refresh"]').click({ timeout: 10000 }));
    check(!!await until(async () => { const r = await planRows(); return r && r.some((x) => x.title === '2. Rewrite the lexers'); }, 10000, 300),
      'Refresh in the title bar reads it afresh', await planRows());
    QPLANS();
  })(); },
};
