// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 220,
  window: 'main',
  needs: ['brief-page'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('brief-page');
    await openNotes();
    const row = rowLoc('agentTower.conversations', 'Keeps a brief');
    await showConversations();
    await clearToasts();
    await row.hover();
    await viaUi('agentTower.goToConversation', () => row.locator('.action-label[aria-label="Agent Tower: Go to the Conversation"]').click({ timeout: 10000 }));
    check(!!await frontIs('Keeps a brief'), 'the arrow at the end of a conversation\'s row brings its tab to the front', await frontTab());
    await openNotes();
    await viaUi('agentTower.showBrief', () => clickRow('agentTower.conversations', 'Keeps a brief'));
    const f = await answerFrame({ brief: true, title: 'Keeps a brief' });
    await clearToasts();
    if (f) await f.locator('#bopen').click({ timeout: 10000 });
    check(!!f && !!await frontIs('Keeps a brief'), 'and so does the button at the top of its brief', await frontTab());
    await openNotes();
  })(); },
};
