// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 180,
  window: 'main',
  needs: ['answer-sent'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('answer-sent');
    /* Types again the user's draft that the steps before leave in the box, so that this step also runs alone. */
    await answer.locator('#text').fill('From the hotfix branch.');
    await sleep(300);
    const kept = await suggest(SUGGESTION);
    check(!!kept && kept.outcome === 'kept' && (await answerSays(answer)).text === 'From the hotfix branch.',
      'a supervisor\'s suggestion does not replace an answer the user has typed', kept);
    await answer.locator('#text').fill('');
    await sleep(300);
    const last = (await answerSays(answer)).status;
    const r = await suggest(SUGGESTION);
    const shown = await until(async () => { const s = await answerSays(answer); return s.text === SUGGESTION && s; }, 10000, 300);
    const hint = await hintOf(answer);
    check(!!r && r.outcome === 'drafted' && !!shown && shown.send
      && hint === 'Suggested by supervisor "Release supervisor".',
    'in an empty box it becomes the draft, with a line above the box naming the supervisor, and Send is enabled', { r, shown, hint });
    check(!!last && !!shown && shown.status === '', 'and the status line is empty, since the suggestion has not been sent', { last, now: shown && shown.status });
    /* The step before ends with notes.txt in front, which leaves a short window's panel too low for the question and
       Send. */
    await showConversations();
    await look('answer-suggested', { expect: 'The Answer view with the release branch question; above the box, in grey italics, Suggested by supervisor "Release supervisor".; the box holds From main, after the two fixes are merged.; Send is enabled, with no status text beside it.' },
      pane('agentTower.answer'));
    await answer.locator('#text').fill(`${SUGGESTION} Tag it 2.4.`);
    const gone = await hintOf(answer);
    const later = await suggest('From the hotfix branch.');
    check(gone === '' && !!later && later.outcome === 'kept' && (await answerSays(answer)).text === `${SUGGESTION} Tag it 2.4.`,
      'once the user changes it, the line goes and a later suggestion leaves their text alone', { gone, later });
    const before = (await answers()).length;
    await answer.locator('#send').click();
    const got = await until(async () => { const a = await answers(); return a.length > before && a[a.length - 1]; }, 20000, 300);
    check(!!got && got.text === `My answer to row 1 ("${Q1}"):\n${SUGGESTION} Tag it 2.4.`,
      'Send gives the conversation the text in the box as the user\'s answer, exactly like an answer they typed', got);
  })(); },
};
