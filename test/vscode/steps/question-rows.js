// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 120,
  window: 'main',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    QPLANS();
    await conversations(QCONVS());
    await showConversations();
    const got = await until(async () => {
      const r = await convRows() || [];
      const a = r.find((x) => x.title === 'Asked about the release branch'), b = r.find((x) => x.title === 'Asked days ago');
      return a && b && r.some((x) => x.title === `1. ${Q1}`) && { a, b, q: r.find((x) => x.title === `1. ${Q1}`) };
    }, 15000, 300);
    check(!!got, 'a conversation with a plan question waiting on the user is listed with the question under it', await convRows());
    if (!got) return;
    const red = await themeColor('charts.red'), green = await themeColor('charts.green');
    check(got.a.icon === 'codicon-circle-filled' && got.a.color === red && got.a.expanded === 'true' && /^1 question · \d+ open · needs you$/.test(got.a.description),
      'a question asked after the user\'s last message makes the conversation red, unfolded, and says it needs you', got.a);
    check(got.b.icon === 'codicon-circle-filled' && got.b.color === green && /^1 question · \d+ open · working$/.test(got.b.description),
      'a question asked before it does not turn a running conversation red, nor make it say it needs you', got.b);
    check(got.q.icon === 'codicon-question' && /^asked 1m ago$/.test(got.q.description), 'the question row has a question mark and how long ago it was asked', got.q);
    const badge = () => page.evaluate(() => {
      const a = [...document.querySelectorAll('.part.panel .composite-bar .action-item')].find((x) => /Conversations/.test(x.innerText || x.getAttribute('aria-label') || ''));
      const b = a && a.querySelector('.badge-content');
      return b ? b.innerText.trim() : '';
    });
    /* The status bar entry and the tab's badge are read once they have taken in this list, as the other steps read the
       count: the conversations of the steps before may still be counted there a moment after the rows have changed. */
    const counted = await until(async () => { const s = await entry('conversations'); const b = await badge(); return s && /1 conversation needs you/.test(s.text) && b === '1' ? { s, b } : null; }, 10000, 300);
    const tab = counted ? counted.b : await badge();
    const st = counted ? counted.s : await entry('conversations');
    check(!!st && /1 conversation needs you/.test(st.text) && !st.warning && !st.error,
      'the status bar entry, with no background, says 1 conversation needs you: only the conversation whose question came after the user\'s last message counts', st);
    check(tab === '1', 'and the Conversations tab\'s badge counts the same one conversation, not the two questions', tab);
    await look('question-rows', { expect: 'Asked about the release branch has a red dot; its title may fill the row, leaving no room for what follows it. Where a row has room after its title, what follows starts with its count, such as 1 question on Asked days ago. Under Asked about the release branch are the question Release from main or from the hotfix branch? (amber question mark; it may be cut short, and asked 1m ago after it with it) and the doing row 2. Rewrite the parser. Asked days ago has a green dot, not red, with its own question under it. The Conversations tab shows a badge of 1, and the status bar has 1 conversation needs you with no yellow or red behind it, its icon and words in the theme\'s chart blue.' },
      pane('agentTower.conversations'));
  })(); },
};
