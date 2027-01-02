// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 240,
  window: 'main',
  needs: ['question-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('question-rows');
    /* The step before may have changed the listed conversations; the count catches up once the list is rebuilt. */
    const st = await until(async () => { const e = await entry('conversations'); return e && /1 conversation needs you/.test(e.text) && e; }, 10000, 300)
      || await entry('conversations');
    check(!!st && /1 conversation needs you/.test(st.text), 'the status bar entry says 1 conversation needs you', st);
    const tip = await hoverText(entryLoc('conversations'));
    check(tip.startsWith('1 conversation needs you:') && tip.includes('Asked about the release branch · 1 question') && !tip.includes('Asked days ago')
      && tip.split('Asked about the release branch').length === 2,
    'hovering it lists that conversation once, with how many questions it has, and not Asked days ago', tip);
    const bold = await page.evaluate(() => { const h = [...document.querySelectorAll('.monaco-hover, .workbench-hover')].find((e) => e.offsetParent && e.innerText.trim());
      return h ? [...h.querySelectorAll('strong, b')].map((x) => x.innerText.trim()) : null; });
    check(sameList(bold || [], ['Waiting for your answer to a question in their plan:']), 'the group\'s heading is in bold, the other lines are not', bold);
    await look('status-hover', { pointer: true, toasts: true, expect: 'A hover box above the status bar entry 1 conversation needs you, reading 1 conversation needs you:, then the group\'s heading Waiting for your answer to a question in their plan: in bold, then Asked about the release branch · 1 question on a line of its own. That conversation is named only once, and Asked days ago is not in it.' },
      page.locator('.monaco-hover, .workbench-hover').first());
    await unhover();
    await exec('workbench.action.closePanel');
    await clearToasts();
    await viaUi('agentTower.showConversations', () => entryLoc('conversations').click());
    check(!!await until(async () => !!await convRows(), 10000, 300), 'a click on it shows the Conversations view');
    await exec('workbench.action.closePanel');
    await showPlanView();
    await viaUi('agentTower.showConversations', async () => (await planButton('Agent Tower: Show Conversations')).click({ timeout: 10000 }));
    check(!!await until(async () => !!await convRows(), 10000, 300), 'and so does the Conversations button in the Work plan view\'s title bar');
    await conversations([conv('run', 'Running a turn', 'working', 'working'), conv('bg', 'Only background work left', 'working', 'background')]);
    const idle = await until(async () => { const e = await entry('conversations'); return e && /Conversations 2/.test(e.text) && !e.error && !e.warning && e; }, 15000, 300);
    check(!!idle, 'with no question waiting it counts the running conversations instead, on no background', idle || await entry('conversations'));
    await look('status-entry', { expect: 'The status bar at the bottom right has a speech-bubble entry Conversations 2 on the plain status bar colour, beside the token mode entry Token mode: All; the Conversations view is open in the panel.' },
      page.locator('#workbench\\.parts\\.statusbar'));
    const idleTip = await hoverText(entryLoc('conversations'));
    check(idleTip === 'Agent Tower: 2 conversations running in this workspace. Click to show its conversations.',
      'hovering it then names Agent Tower, as another extension\'s entry may also read Conversations, and says that the number counts the running conversations of this workspace', idleTip);
    await unhover();
  })(); },
};
