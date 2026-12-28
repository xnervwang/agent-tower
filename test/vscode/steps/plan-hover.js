// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 260,
  window: 'main',
  needs: ['plan-follows-tab'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('plan-follows-tab');
    await openConv('asks-new');
    await showPlanView();
    await until(async () => { const r = await planRows(); return r && r.some((x) => x.title === '1. Pick the release branch'); }, 15000, 300);
    const tip = await hoverText(rowLoc('agentTower.workPlan', '1. Pick the release branch'));
    check(/Pick the release branch/.test(tip) && /waiting on you for \d+m/.test(tip) && tip.includes(`Question: ${Q1}`) && /The hotfix branch has two fixes/.test(tip),
      'hovering a row shows its title, who it waits on and for how long, its question and its description', tip);
    /* The step before leaves this question in the Answer view; in a short window the panel is too low for all of it. */
    const af = await answerFrame({ title: 'Asked about the release branch' });
    const tall = af && (await answerFits(af)).tall;
    console.log(`  tall ${JSON.stringify(tall)}`);
    check(!!tall && tall.page <= 0, 'the Answer view\'s page itself does not scroll up and down: a question too long for the panel scrolls inside the page\'s margins, where its scroll bar is in view', tall);
    await look('plan-hover', { pointer: true, toasts: true, expect: 'A hover box beside the row 1. Pick the release branch in the Work plan view, with the title in bold, waiting on you for some minutes, Question: Release from main or from the hotfix branch?, the date and time the row was opened, and the sentence about the hotfix branch.' },
      page.locator('.monaco-hover, .workbench-hover').first());
    await unhover();
  })(); },
};
