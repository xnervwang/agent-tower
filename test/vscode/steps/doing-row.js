// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 230,
  window: 'main',
  needs: ['question-rows', 'brief-page'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('question-rows');
    needs('brief-page');
    await showConversations();
    await viaUi('agentTower.openConversation', () => clickRow('agentTower.conversations', '2. Rewrite the parser'));
    check(!!await frontIs('Asked about the release branch'), 'a click on a doing row brings its conversation\'s tab to the front', await frontTab());
    await look('doing-row', { expect: 'The tab of Asked about the release branch is in front, showing its stand-in page; the Conversations view below has the row 2. Rewrite the parser selected.' });
    await openNotes();
    await exec('agentTower.openConversation', { sourceId: 'codex', sessionId: 'briefed', title: 'Keeps a brief', cwd: profile.folder });
    check(!!await frontIs('Keeps a brief'), 'and Go to a Conversation does the same for any conversation it is handed', await frontTab());
    await clearToasts();
    await exec('agentTower.openConversation', { sourceId: 'codex', sessionId: 'nowhere', title: 'Not open anywhere', cwd: profile.folder });
    check(!!await toastWith('"Not open anywhere" is not open in any VS Code window on this machine.', 15000), 'for a conversation no window shows, it says it is not open anywhere', await toasts());
    await clearToasts();
    await openNotes();
  })(); },
};
