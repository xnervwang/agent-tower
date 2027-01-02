// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 60,
  window: 'main',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    await openNotes();
    await conversations(DOTS.map(([id, title, state, activity, unseen]) => conv(id, title, state, activity, unseen)));
    await showConversations();
    const listed = await until(async () => { const r = await convRows(); return r && DOTS.every(([, t]) => r.some((x) => x.title === t)) && r; }, 20000, 300);
    check(!!listed, `the Conversations view lists the ${DOTS.length} conversations of the stand-in source`, await convRows());
    const wrong = await until(async () => { const x = await dotsWrong(COLOUR); return x.length ? null : x; }, 10000, 500) || await dotsWrong(COLOUR);
    check(!wrong.length, 'each row\'s icon says its activity: a green dot running a turn, a green ring with only background work left, a red dot at a permission prompt, none stopped; and the dark theme\'s bell ends each row with a reply not read, and no other', wrong);
    const run = await convRow('Running a turn');
    check(!!run && run.description === 'working', 'a row\'s description says its state, and not that it keeps no work plan, which its hover says', run && run.description);
    await look('conversation-dots', { expect: 'The Conversations view in the panel lists eight conversations. Running a turn and Running, with a reply not read yet have a filled green dot; Only background work left and Background work, reply not read have a hollow green ring; At a permission prompt has a filled red dot, the only red one; Stopped with a reply not read, Stopped, nothing new and the row with the long title have no dot, their titles lined up with the others. A bell ends the rows Running, with a reply not read yet; Background work, reply not read; Stopped with a reply not read; and the long one, and no other row. No row has a blue dot; the blue count on the panel\'s Conversations tab is not a row\'s dot.' },
      pane('agentTower.conversations'));
  })(); },
};
