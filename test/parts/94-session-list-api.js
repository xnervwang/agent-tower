// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the core tells sources about the session list (docs/protocol.md): 'sessionList' among its features,
 * sessionListManages() true while the list archives and deletes on its own in this window and false in Restricted Mode,
 * sessionDeletionDue() with when each conversation will be deleted, and the event that fires when that changes, here
 * because the user turned off agentTower.sessions.deleteArchived.
 */
const path = require('path');
const { boot } = require('../boot');

module.exports = async ({ eq, tmp, root, wait }) => {
  const DAY = 86400e3;
  const at = Date.now() - 30 * DAY;
  const source = (vscode) => {
    const ev = new vscode.EventEmitter();
    return { protocol: 1, id: 'codex', label: 'Codex', features: ['sessions', 'sessionImport'], onDidChangeSessions: ev.event,
      listConversations: async () => [], onDidChangeConversations: ev.event,
      listSessions: async () => ({ sessions: [{ sessionId: 'a', title: 'A', cwd: '/w', running: false, activity: 'stopped', lastActiveAt: at, lastReplyAt: at }], cursor: null }),
      sessionActions: { open: ['tab'], create: [], rename: false, delete: true, own: [] }, runSessionAction: async (a, ids) => ({ results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }),
      importSessions: async () => ({ archived: [{ sessionId: 'a', at }], groups: [], pinned: [], colors: {} }) };
  };

  {
    const b = boot(root, tmp, { config: { 'agentTower.sessions.deleteAfterDays': 90 } });
    b.vscode.workspace.workspaceFolders = [{ uri: b.vscode.Uri.file(tmp('ws')) }];
    const r = b.api.registerSource(source(b.vscode));
    await wait(600);
    const due = b.api.sessionDeletionDue('codex');
    eq([r.accepted, b.api.features.includes('sessionList'), b.api.sessionListManages(), Object.isFrozen(due), Math.round((due.a - at) / DAY)], [true, true, true, true, 90],
      'with the session list here, sessionListManages() is true, and sessionDeletionDue() says when each conversation goes: 90 days after it was archived');
    const heard = [];
    b.api.onDidChangeSessionDeletionDue((e) => heard.push(e));
    b.control.state.config['agentTower.sessions.deleteArchived'] = false;
    b.control.changeConfig(['agentTower.sessions.deleteArchived']);
    await wait(1200);
    eq([heard.slice(0, 1), b.api.sessionDeletionDue('codex').a, b.api.sessionDeletionDue('nobody')], [[{ sourceId: 'codex' }], null, {}],
      'turning off agentTower.sessions.deleteArchived is reported, and then nothing is due; a source with no conversations in the list has none');
    b.close();
  }
  {
    const b = boot(root, tmp, { trusted: false });
    b.api.registerSource(source(b.vscode));
    await wait(400);
    eq(b.api.sessionListManages(), false, 'in Restricted Mode the list archives and deletes nothing, so a source keeps its own clean-up');
    b.close();
  }
  {
    const b = boot(root, tmp, { views: false });
    eq([b.api.sessionListManages(), b.api.sessionDeletionDue('codex')], [false, {}], 'and without the views, neither does the core');
    eq(await b.api.rename({ sourceId: 'codex', sessionId: 'a', title: 'B' }), { sessionId: 'a', outcome: 'refused', reason: 'this window has no session list' },
      'rename() refuses when there are no views');
    b.close();
  }

  /* A source whose list is slow to come, as the conversation host's Claude Code and Codex are while their programs start,
     does not hold back the rows of the others. */
  {
    let views = null;
    const b = boot(root, tmp, { views: (h, o) => (views = require(path.join(root, 'src', 'views.js')).create(h, o)) });
    b.vscode.workspace.workspaceFolders = [{ uri: b.vscode.Uri.file(tmp('ws-slow')) }];
    let release;
    const gate = new Promise((r) => { release = r; });
    const row = (id) => ({ sessionId: id, title: id, cwd: '/w', running: false, activity: 'stopped', lastActiveAt: Date.now(), createdAt: Date.now() });
    const plain = (id, label, list) => ({ protocol: 1, id, label, features: ['sessions'], listConversations: async () => [], listSessions: list,
      sessionActions: { open: ['tab'], create: [], rename: false, delete: false, own: [] }, runSessionAction: async (a, ids) => ({ results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }) });
    b.api.registerSource(plain('codex', 'Codex', async () => { await gate; return { sessions: [row('c-slow')], cursor: null }; }));
    let fast = ['o-fast'];
    const changed = new b.vscode.EventEmitter();
    b.api.registerSource(Object.assign(plain('opencode-agent-plus', 'OpenCode', async () => ({ sessions: fast.map(row), cursor: null })), { onDidChangeSessions: changed.event }));
    await wait(2500);
    eq([views.sessionList.has('opencode-agent-plus', 'o-fast'), views.sessionList.has('codex', 'c-slow')], [true, false],
      'while one source has not answered after a second, the rows of the others are shown');
    fast = ['o-fast', 'o-new'];
    changed.fire();
    await wait(1200);
    eq([views.sessionList.has('opencode-agent-plus', 'o-new'), views.sessionList.has('codex', 'c-slow')], [true, false],
      'and a source that changes meanwhile is read and shown again without waiting for the slow one');
    release();
    await wait(800);
    eq([views.sessionList.has('opencode-agent-plus', 'o-fast'), views.sessionList.has('codex', 'c-slow')], [true, true], 'and the slow one\'s once it answers');
    b.close();
  }

  /* rename(): another extension's way to the Rename action, with who asked for the title. */
  {
    const b = boot(root, tmp, {});
    b.vscode.workspace.workspaceFolders = [{ uri: b.vscode.Uri.file(tmp('ws-rename')) }];
    const calls = [];
    const s = Object.assign(source(b.vscode), { id: 'opencode-plus', label: 'OpenCode',
      sessionActions: { open: ['tab'], create: [], rename: true, delete: false, own: [] },
      runSessionAction: async (a, ids, args) => { calls.push([a, ids, args]); return { results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }; } });
    b.api.registerSource(s);
    await wait(600);
    const sup = await b.api.rename({ sourceId: 'opencode-plus', sessionId: 'a', title: '  Port   the parser ', by: 'supervisor', steward: 'st-1' });
    const plain = await b.api.rename({ sourceId: 'opencode-plus', sessionId: 'a', title: 'Fix the build' });
    eq([b.api.features.includes('rename'), sup, Object.isFrozen(sup), calls[0], plain, calls[1]],
      [true, { sessionId: 'a', outcome: 'done', reason: '' }, true, ['rename', ['a'], { title: 'Port the parser', by: 'supervisor', steward: 'st-1' }],
        { sessionId: 'a', outcome: 'done', reason: '' }, ['rename', ['a'], { title: 'Fix the build', by: 'user', steward: '' }]],
      'rename() calls that source\'s runSessionAction(\'rename\') with the title tidied and with by and steward, by defaulting to the user');
    const refused = await Promise.all([{ sourceId: 'opencode-plus', sessionId: 'a', title: 'X', by: 'self' }, { sessionId: 'a', title: 'X' },
      { sourceId: 'opencode-plus', title: 'X' }, { sourceId: 'opencode-plus', sessionId: 'a', title: '  ' }, null,
      { sourceId: 'nobody', sessionId: 'a', title: 'X' }].map((x) => b.api.rename(x)));
    eq([refused.map((r) => r.reason), calls.length], [['by is "user" or "supervisor"', 'no source was named', 'no conversation was named', 'the title is empty',
      'no source was named', 'its agent is not registered in this window'], 2],
    'rename() refuses another "by", a missing source, conversation or title, and a source not registered here, without asking any source');
    b.close();
  }
};
