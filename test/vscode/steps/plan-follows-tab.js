// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* ── the Work plan view ── */
module.exports = {
  order: 250,
  window: 'main',
  needs: ['question-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('question-rows');
    QPLANS();
    writeBriefed(Date.now());
    await conversations([...QCONVS(), conv('briefed', 'Keeps a brief', 'working', 'working')]);
    await openConv('asks-new');
    await showPlanView();
    await sideBarWidth(640);
    const a = await until(async () => { const r = await treeRows('agentTower.workPlan'); return r && sameList(r.map((x) => x.title), ['3. Update the changelog', '2. Rewrite the parser', '1. Pick the release branch']) && r; }, 15000, 300);
    check(!!a, 'with a conversation\'s tab in front, the Work plan view shows its plan, the newest row first, each numbered by its place in the file', await planRows());
    const head = await page.evaluate(() => { const h = document.querySelector('#workbench\\.view\\.extension\\.agentTower .pane-header'); return h ? h.getAttribute('aria-label') : ''; });
    check(/^Work plan - Codex/.test(head || ''), 'and names the agent', head);
    const badge = await page.evaluate((re) => {
      const a = [...document.querySelectorAll('.activitybar .action-item')].find((x) => { const l = x.querySelector('.action-label'); return !!l && new RegExp(re).test(l.getAttribute('aria-label') || ''); });
      const b = a && a.querySelector('.badge-content');
      return b ? b.innerText.trim() : '';
    }, PLAN_ENTRY);
    check(badge === '1', 'its badge in the activity bar counts the one row still to do', badge);
    if (a) {
      const blue = await themeColor('charts.blue'), amber = await themeColor('charts.yellow'), purple = await themeColor('charts.purple');
      const opened = /\d\d\/\d\d \d\d:\d\d$/;
      check(a[1].icon === 'codicon-debug-start' && a[1].color === blue && opened.test(a[1].description) && /^for 10m · /.test(a[1].description)
        && a[2].icon === 'codicon-question' && a[2].color === amber && /^for 1m · /.test(a[2].description)
        && a[0].icon === 'codicon-circle-large-outline' && a[0].color === purple && opened.test(a[0].description) && !/for/.test(a[0].description),
      'each row\'s icon shows its state, or a question mark on a row waiting for the user\'s answer, with when it was opened beside it, and a doing or waiting row says how long it has been in that state', a);
      check(/ for 10m\b/.test(a[1].shown) && / for 1m\b/.test(a[2].shown), 'and the duration is not cut off at the side bar\'s width', a.map((r) => r.shown));
    }
    await look('plan-follows-tab', { expect: 'The Agent Tower side bar shows the Work plan of Asked about the release branch, top to bottom: 3. Update the changelog with a purple ring, 2. Rewrite the parser with a blue triangle and for 10m, 1. Pick the release branch with an amber question mark and for 1m; on each row the for comes first, before the date and time it was opened, and is not cut off. Below the plan, the side bar has a closed AGENT FILES section header. The Agent Tower icon in the activity bar carries a badge of 1.' },
      page.locator('#workbench\\.parts\\.sidebar'));
    await viaUi('agentTower.answerQuestionOf', () => clickRow('agentTower.workPlan', '1. Pick the release branch'));
    const asked = await answerFrame({ title: 'Asked about the release branch' });
    check(!!asked && (await answerSays(asked)).question === Q1, 'a click on that row opens its question in the Answer view', asked && await answerSays(asked));
    await showConversations();
    const firstRow = await until(async () => {
      const top = (await convRows() || []).filter((r) => r.level === 1 && !/ not running, with open rows$|^Could not list/.test(r.title));
      return top[0] && top[0].title === 'Asked about the release branch' && top.map((r) => r.title);
    }, 10000, 300);
    check(!!firstRow, 'the conversation in front heads the Conversations view', await convRows());
    await openConv('briefed');
    const b = await until(async () => { const r = await planRows(); return r && sameList(r.map((x) => x.title), ['2. Write the tests', '1. Port the importer']) && r; }, 15000, 300);
    check(!!b, 'bringing another conversation\'s tab to the front shows that one\'s plan', await planRows());
    await openNotes();
    await sleep(1000);
    const kept = await planRows();
    check(!!kept && sameList(kept.map((x) => x.title), ['2. Write the tests', '1. Port the importer']), 'and a tab that is no conversation leaves the view where it was', kept);
  })(); },
};
