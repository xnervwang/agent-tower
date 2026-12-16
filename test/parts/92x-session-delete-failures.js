// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the user is told when a confirmed delete does not go through. One conversation: the Claude Code panel's own
 * error, "Couldn't delete <title>: <reason>". Several: one error that counts them and points to the Agent Tower output
 * channel, where each is listed with its reason, so that a long selection does not make a notification too long to read.
 */
const path = require('path');

const DAY = 24 * 3600e3;

module.exports = async ({ eq, tmp, root }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const now0 = 400 * DAY;
  const now = () => now0;

  function setup(refuse) {
    const { vscode, control } = fake.create({ trusted: true });
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(tmp('ws')) }];
    const said = [];
    const s = { protocol: 1, id: 'codex', label: 'Codex', features: ['sessions'], calls: [],
      sessions: ['a', 'b', 'c'].map((id) => ({ sessionId: id, title: `Conv ${id.toUpperCase()}`, cwd: '/w', running: false, activity: 'stopped',
        createdAt: now0 - 30 * DAY, lastActiveAt: now0 - DAY, lastReplyAt: now0 - DAY })),
      listSessions: async () => ({ sessions: s.sessions, cursor: null }), onDidChangeSessions: new fake.EventEmitter().event,
      sessionActions: { open: ['tab'], create: [], rename: false, delete: true, own: [] },
      runSessionAction: async (action, ids) => ({ results: ids.map((x) => (refuse.includes(x)
        ? { sessionId: x, outcome: 'refused', reason: `Not deleted: it is open in codex exec (pid ${x === 'a' ? 1 : 2}). Close it there first.` }
        : { sessionId: x, outcome: 'done' })) }) };
    const entries = [{ id: 'codex', source: s }];
    const shared = tmp('shared');
    const list = L.createSessionList({ vscode, registry: { entries, get: () => s }, trusted: () => true, memento: fake.memento(), globalMemento: fake.memento(),
      shared: (n) => path.join(shared, n), asksOf: () => 0, open: async () => 'nowhere', settings: () => ({}), say: (l) => said.push(l) }, { now, since: now0 - 300 * DAY });
    control.answer('Delete', 'Delete');
    return { control, list, said };
  }
  const told = (control) => control.state.said.filter((x) => x.kind === 'error' || /Not deleted|Couldn/.test(x.message)).map((x) => [x.kind, x.message]);

  {
    const { control, list, said } = setup(['a']);
    await list.refresh();
    await list.act('delete', ['["codex","a"]']);
    eq([told(control), said.filter((l) => /couldn’t delete/.test(l))],
      [[['error', 'Couldn’t delete “Conv A”: it is open in codex exec (pid 1). Close it there first.']],
        ['session list: couldn’t delete “Conv A”: it is open in codex exec (pid 1). Close it there first.']],
      'one that its agent refuses: the Claude Code panel\'s error with the title and the agent\'s reason, the agent\'s own "Not deleted:" left off; and a line in the output channel');
    list.dispose();
  }
  {
    const { control, list, said } = setup(['a', 'c']);
    await list.refresh();
    await list.act('delete', ['["codex","a"]', '["codex","b"]', '["codex","c"]']);
    eq([told(control), said.filter((l) => /couldn’t delete/.test(l))],
      [[['error', 'Couldn’t delete 2 conversations. The Agent Tower output channel lists them with the reasons.']],
        ['session list: couldn’t delete “Conv A”: it is open in codex exec (pid 1). Close it there first.',
          'session list: couldn’t delete “Conv C”: it is open in codex exec (pid 2). Close it there first.']],
      'several refused: one error that counts them and says where they are listed, and each in the output channel with its reason');
    list.dispose();
  }
};
