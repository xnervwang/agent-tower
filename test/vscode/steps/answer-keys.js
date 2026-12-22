// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* Alt+Enter (Option+Enter on a Mac) starts a new line in the box, as in the chat pages' boxes, and sends nothing. */
module.exports = {
  order: 150,
  window: 'main',
  needs: ['answer-sent'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('answer-sent');
    const before = (await answers()).length;
    const box = answer.locator('#text');
    await box.fill('one');
    await box.press('Alt+Enter');
    await box.pressSequentially('two');
    const got = await until(async () => { const s = await answerSays(answer); return s.text === 'one\ntwo' ? s : null; }, 5000, 100);
    check(!!got, 'Alt+Enter in the box starts a new line where the caret is', got || await answerSays(answer));
    await sleep(600);
    const after = await answers();
    check(after.length === before, 'and sends nothing', after.slice(before));
    await box.fill('');
  })(); },
};
