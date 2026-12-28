// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 280,
  window: 'main',
  needs: ['plan-follows-tab'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('plan-follows-tab');
    await openConv('asks-new');
    await showPlanView();
    await src('src.state.prefilled.length = 0; src.configure({ prefillOutcome: { outcome: "drafted" } }); return true;');
    const row = rowLoc('agentTower.workPlan', '2. Rewrite the parser');
    const pen = row.locator('.action-label[aria-label="Agent Tower: Write About This Row in Its Conversation"]');
    await row.hover();
    await look('write-about-row', { pointer: true, expect: 'The row 2. Rewrite the parser in the Work plan view, under the pointer, with a pen button at its right end.' },
      page.locator('#workbench\\.parts\\.sidebar'));
    await viaUi('agentTower.writeAboutRow', () => pen.click({ timeout: 10000 }));
    const got = await until(async () => { const p = await src('return src.state.prefilled;'); return p && p.length && p; }, 10000, 300);
    check(!!got && got[0].sessionId === 'asks-new' && got[0].text === 'About row 2 (Rewrite the parser): ',
      'the pen on a row asks the conversation\'s agent to put "About row 2 (Rewrite the parser): " in its message box', got);
    await src('src.configure({ prefillOutcome: { outcome: "notReceived", reason: "no message box here" } }); return true;');
    await clearToasts();
    await row.hover();
    await pen.click({ timeout: 10000 });
    const t = await toastWith('could not put it in the conversation', 10000);
    const clip = await call('return vscode.env.clipboard.readText();');
    check(!!t && /no message box here/.test(t.text) && clip === 'About row 2 (Rewrite the parser): ',
      'when the agent could not put it there, the text is on the clipboard and a notification says why', { toast: t, clip });
    await src('src.configure({ prefillOutcome: { outcome: "drafted" } }); return true;');
    await clearToasts();
  })(); },
};
