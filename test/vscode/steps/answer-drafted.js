// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 160,
  window: 'main',
  needs: ['answer-sent'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('answer-sent');
    await src('return src.configure({ outcome: { outcome: "drafted" } });');
    const before = (await answers()).length;
    await answer.locator('#text').fill('From the hotfix branch.');
    await answer.locator('#text').press('Control+Enter');
    check(!!await until(async () => (await answers()).length > before, 20000, 300), 'Ctrl+Enter sends it too');
    const said = await until(async () => { const s = await answerSays(answer); return /^Put in the conversation's input box at \d\d:\d\d, not sent\./.test(s.status) && s; }, 15000, 300);
    check(!!said && said.text === 'From the hotfix branch.', 'for an answer left in the conversation\'s input box, the view says it is there and was not sent, and keeps the draft', said || await answerSays(answer));
    const listed = await answerLog(answer);
    const end = listed.items.slice(-2);
    check(end.length === 2 && end[0].text === 'From main.' && /^\d\d:\d\d · Sent$/.test(end[0].when)
      && end[1].text === 'From the hotfix branch.' && /^\d\d:\d\d · In the conversation's input box, not sent$/.test(end[1].when) && !end[1].failed,
    'the list has it after the answer sent before, saying it is in the conversation\'s input box and not sent', listed);
    const fits = await answerFits(answer);
    check(fitsWide(fits), 'in the panel\'s half width that line takes at least half the view, and nothing runs past the view\'s edge', fits);
    await look('answer-drafted', { expect: 'The Answer view keeps From the hotfix branch. in the box, and says it was put in the conversation\'s input box at a time, not sent, and to press Enter there. That text runs across the view, on its own lines above the buttons where it does not fit beside them; both buttons are whole, inside the view, and nothing scrolls sideways.' }, pane('agentTower.answer'));
  })(); },
};
