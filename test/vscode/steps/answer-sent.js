// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 140,
  window: 'main',
  needs: ['question-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('question-rows');
    await showConversations();
    await viaUi('agentTower.answerQuestion', () => clickRow('agentTower.conversations', `1. ${Q1}`));
    answer = await answerFrame({ title: 'Asked about the release branch' });
    check(!!answer, 'a click on the question shows it in the Answer view, under its conversation\'s title');
    if (!answer) return;
    const shown = await answerSays(answer);
    check(shown.question === Q1 && /^Row 1: Pick the release branch · asked 1m ago$/.test(shown.row) && shown.box && !shown.send
      && /Ctrl\+Enter sends it/.test(shown.placeholder),
      'with its row, how long ago it was asked, and an empty box to answer in that says Ctrl+Enter sends, Send disabled until something is typed', shown);
    await look('answer-question', { expect: 'The Answer view, right of Conversations: Asked about the release branch in bold, Row 1: Pick the release branch · asked 1m ago, the question Release from main or from the hotfix branch?, a folded Row details, an empty box with its placeholder, and the buttons Go to the conversation and Send, Send greyed out.' },
      pane('agentTower.answer'));
    const before = (await answers()).length;
    await clearToasts();
    await answer.locator('#text').fill('From main.');
    await answer.locator('#send').click();
    const got = await until(async () => { const a = await answers(); return a.length > before && a[a.length - 1]; }, 20000, 300);
    check(!!got && got.sessionId === 'asks-new' && got.text === `My answer to row 1 ("${Q1}"):\nFrom main.` && !!got.deliveryId,
      'Send hands the conversation the answer with its row and question, through the window that shows it', got);
    const sent = await until(async () => { const s = await answerSays(answer); return /^Sent at \d\d:\d\d\.$/.test(s.status) && s; }, 15000, 300);
    check(!!sent && sent.text === '', 'and the view says when it was sent and empties the box', sent || await answerSays(answer));
    const listed = await until(async () => { const l = await answerLog(answer); return l.items.length === 1 && l; }, 15000, 300);
    check(!!listed && listed.between && listed.head === 'Your answers' && /^\d\d:\d\d · Sent$/.test(listed.items[0].when) && listed.items[0].text === 'From main.',
      'between the question and the box, the answer is listed with when it was sent and that it was sent', listed || await answerLog(answer));
    await look('answer-sent', { expect: 'The Answer view with the same question, an empty box, and Sent at HH:MM. in grey beside the buttons, or on a line of its own above them where the view is narrow. No error text.' }, pane('agentTower.answer'));
  })(); },
};
