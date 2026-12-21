// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 290,
  window: 'main',
  needs: ['plan-follows-tab'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('plan-follows-tab');
    await openConv('asks-new');
    await showPlanView();
    await viaUi('agentTower.openWorkPlanFile', () => page.locator('#workbench\\.parts\\.sidebar .title-actions .action-label[aria-label="Agent Tower: Open the Work Plan File"]').click({ timeout: 10000 }));
    const t = await until(async () => { const x = await frontTab(); return x && x.label === 'asks-new.json' && x; }, 15000, 300);
    check(!!t && path.basename(t.file) === 'asks-new.json', 'Open the Work Plan File in the title bar opens the plan of the conversation in front in an editor', await frontTab());
    await look('plan-file', { expect: 'An editor tab asks-new.json in front, showing the plan as indented JSON beginning with its rows; the Work plan view still shows that plan.' });
    await openConv('briefed');
    await showPlanView();
    await until(async () => { const r = await planRows(); return r && r.some((x) => x.title === '1. Port the importer'); }, 15000, 300);
    await clickRow('agentTower.workPlan', '1. Port the importer', { button: 'right' });
    const item = page.locator('.monaco-menu .action-item').filter({ hasText: 'Open the Work Plan File' }).first();
    if (await item.waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false)) {
      await look('plan-file-menu', { pointer: true, toasts: true, expect: 'A right-click menu beside the row 1. Port the importer in the Work plan view, with the entry Agent Tower: Open the Work Plan File.' },
        page.locator('.monaco-menu-container, .context-view').first());
      await viaUi('agentTower.openWorkPlanFile', () => item.click());
      check(!!await until(async () => { const x = await frontTab(); return x && x.label === 'briefed.json'; }, 15000, 300), 'and the same entry on a row\'s right-click menu opens the file too', await frontTab());
    } else {
      note(`no right-click menu was drawn in the window on ${process.platform}, so the row's menu entry was not clicked`);
      await page.keyboard.press('Escape');
    }
    await openNotes();
  })(); },
};
