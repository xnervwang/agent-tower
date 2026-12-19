// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code page drawn again from the whole history its conversation gives (src/ui/chat-panel.js, the engine's
 * historyReplaced event of src/engines/contract.js): the view is the one built from those events, the turn no longer in
 * them gone, and the page is sent it whole; a Codex or an OpenCode page leaves its view as it is. The conversation is the
 * fake one of chat/test/ui; ids and words are made up.
 */
const path = require('path');

module.exports = async ({ eq, root, wait }) => {
  const { ChatPanel } = require(path.join(root, 'chat', 'src', 'ui', 'chat-panel.js'));
  const { createFakeVscode, createFakePanel, Uri } = require(path.join(root, 'chat', 'test', 'ui', 'fake-vscode.js'));
  const { createFakeConversation } = require(path.join(root, 'chat', 'test', 'ui', 'fake-conversation.js'));
  const turn = (id, text, reply, at) => [
    { type: 'turnStart', turnId: id, at }, { type: 'userMessage', text, messageId: id.replace(/^turn-/, ''), at },
    { type: 'text', delta: reply, at }, { type: 'turnEnd', turnId: id, reason: 'endTurn', at: at + 1 },
  ];
  const users = (chat) => chat.state.items.filter((it) => it.kind === 'user').map((it) => it.text);
  for (const engine of ['claude', 'codex', 'opencode']) {
    const c = createFakeConversation({ turns: [] });
    c.engine = engine;
    const panel = createFakePanel();
    const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(path.join(root, 'chat')), conversation: c, listModels: async () => [], respond() {} });
    try {
      chat.replay(turn('turn-a1', 'First here', 'First reply', 1000));
      panel.fromPage({ type: 'ready' });
      await wait(20);
      for (const ev of turn('turn-b2', 'Second here', 'Second reply', 2000)) c.emit(ev);
      for (const ev of turn('turn-c3', 'From the panel', 'Panel reply', 3000)) c.emit(ev);
      await wait(40);
      const resets = () => panel.posted.filter((m) => m.type === 'reset').length;
      const before = resets();
      c.emit({ type: 'historyReplaced', events: [...turn('turn-a1', 'First here', 'First reply', 1000), ...turn('turn-c3', 'From the panel', 'Panel reply', 3000)], at: 4000 });
      await wait(40);
      if (engine === 'claude') {
        eq([users(chat), resets() > before], [['First here', 'From the panel'], true],
          'claude: the view is drawn again from the history the event gives, without the turn no longer in it, and sent whole');
      } else {
        eq([users(chat), resets()], [['First here', 'Second here', 'From the panel'], before], `${engine}: the view stays as it is`);
      }
    } finally { chat.dispose(); }
  }
};
