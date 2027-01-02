// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

/* ── the view settings and Show Status ── */
module.exports = {
  order: 570,
  window: 'main',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    await startWorking([conv('run', 'Running a turn', 'working', 'working'), conv('s-wait', 'Still waits', 'prompt', 'waiting')]);
    await setting('agentTower.workPlanView', false);
    /* The Agent Files view is in the same side bar, so the side bar and its activity bar entry stay, with that view alone. */
    await showPlanView();
    const left = await until(async () => { const r = await page.evaluate((re) => {
      const box = document.getElementById('workbench.view.extension.agentTower');
      const bar = [...document.querySelectorAll('.activitybar .action-item .action-label')].some((a) => new RegExp(re).test(a.getAttribute('aria-label') || ''));
      return { bar, sections: box && box.offsetParent ? [...box.querySelectorAll('.pane > .pane-header')].map((h) => h.getAttribute('aria-label') || '') : null };
    }, PLAN_ENTRY); return r.bar && r.sections && r.sections.length === 1 && /^Agent Files/.test(r.sections[0]) ? r : null; }, 10000, 300);
    check(!!left, 'with agentTower.workPlanView off, the Work plan view goes, and the Agent Tower side bar and its activity bar entry stay with the Agent Files view alone', left);
    await setting('agentTower.workPlanView', true);
    await showPlanView();
    check(!!await until(async () => !!await planRows() || !!await welcome('agentTower.workPlan'), 10000, 300), 'turned back on, it is there again');
    await setting('agentTower.conversationsView', false);
    const off = await until(async () => {
      const tabs = await page.evaluate(() => [...document.querySelectorAll('.part.panel .composite-bar .action-label')].map((a) => (a.getAttribute('aria-label') || a.innerText || '').trim()));
      return !tabs.some((t) => /^Conversations/.test(t)) && tabs;
    }, 10000, 300);
    check(!!off, 'with agentTower.conversationsView off, the Conversations and Answer views go', off);
    check((await bell()) === 1, 'while the status bar entry still counts the conversation waiting', await entry('conversations'));
    await look('view-settings-off', { expect: 'No Conversations tab in the panel; the status bar has 1 conversation needs you, its icon and words in blue with no background behind it, and the token mode entry Token mode: All.' },
      page.locator('#workbench\\.parts\\.statusbar'));
    await setting('agentTower.conversationsView', true);
    await showConversations();
    check(!!await until(async () => !!await convRows() && !!await entry('conversations'), 10000, 300), 'turned back on, the Conversations view and its status bar entry are back');
    await sleep(2000);
    const missingCsp = walk(path.join(profile.user, 'logs')).filter((f) => /exthost\.log$/.test(f) && fs.statSync(f).mtimeMs > launchedAt)
      .flatMap((f) => fs.readFileSync(f, 'utf8').split('\n')).filter((l) => /xnervwang\.agent-tower created a webview without a content security policy/.test(l));
    check(!missingCsp.length, 'and VS Code reports no missing content security policy for the Answer view it builds again', missingCsp);
    await startWorking([conv('quiet', 'Nothing to see', 'idle', 'stopped')]);
  })(); },
};
