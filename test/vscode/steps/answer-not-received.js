// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 170,
  window: 'main',
  needs: ['answer-drafted'],
  run: (context) => { with (context) return (async () => { 'use strict';
    /* It sends the draft that the answer-drafted step leaves in the box. */
    needs('answer-drafted');
    await src('return src.configure({ canDeliver: false, outcome: { outcome: "submitted" } });');
    await clearToasts();
    await answer.locator('#send').click();
    const said = await until(async () => { const s = await answerSays(answer); return /^Not sent: no VS Code window with this conversation open took it\. Copied to the clipboard\.$/.test(s.status) && s; }, 40000, 500);
    check(!!said, 'when no window takes an answer in 15 seconds, the view says it was not sent and copies it to the clipboard', said || await answerSays(answer));
    const listed = await answerLog(answer);
    const end = listed.items.slice(-1)[0];
    check(!!end && end.text === 'From the hotfix branch.' && /^\d\d:\d\d · Not sent; copied to the clipboard$/.test(end.when) && end.failed,
      'the list has it last, in red, saying it was not sent and is on the clipboard', listed);
    const fits = await answerFits(answer);
    check(fitsWide(fits), 'that line too takes at least half the view, and nothing runs past the view\'s edge', fits);
    const clip = await call('return vscode.env.clipboard.readText();');
    check(clip === `My answer to row 1 ("${Q1}"):\nFrom the hotfix branch.`, 'the clipboard holds the answer as it would have been sent', clip);
    await look('answer-not-received', { expect: 'The Answer view keeps the draft and says, in red, Not sent: no VS Code window with this conversation open took it. Copied to the clipboard. The text runs across the view rather than in a narrow column, the buttons are whole and inside the view, and there is no sideways scroll bar.' }, pane('agentTower.answer'));
    await src('return src.configure({ canDeliver: true });');
    await openNotes();
    await clearToasts();
    await answer.locator('#open').click();
    check(!!await frontIs('Asked about the release branch'), 'Go to the conversation in the Answer view brings the conversation\'s tab to the front', await frontTab());
    await openNotes();
  })(); },
};
