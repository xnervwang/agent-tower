// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A row opened in the first seconds of an `opencode run` that goes on with it: the list does not know yet that the run
 * has it open, but its source does and refuses to open it, naming the run in the result's `openIn`. The user is told
 * in the words the list has for a row it already lists open in another program (src/session-list.js opening), and an
 * extension that asked to open it gets the same reason. A refusal that names no place keeps its own reason.
 */
const path = require('path');

const ID = 'ses_d82d90000ffeFakeSession002';
const RUN = 'opencode run in ~/proj';
const SAID = `"Parser" is open in ${RUN}. Close it there first, so that two programs do not write the same conversation.`;

module.exports = async ({ eq, tmp, root }) => {
  const L = require(path.join(root, 'src', 'session-list.js'));
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const NOW = Date.now();

  const { vscode, control } = fake.create({ trusted: true });
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file('/w') }];
  let elsewhere = [];
  let refusal = { outcome: 'refused', reason: `Not opened: it is in use elsewhere (${RUN}); close it there first.`, openIn: RUN };
  const calls = [];
  const changed = new fake.EventEmitter();
  const conv = () => ({ sessionId: ID, title: 'Parser', cwd: '/w', running: false, activity: 'stopped', createdAt: NOW - 3600e3, lastActiveAt: NOW - 60000, elsewhere });
  const source = { protocol: 1, id: 'opencode', label: 'OpenCode', features: ['sessions', 'shows'],
    listSessions: async () => ({ sessions: [conv()], cursor: null }), onDidChangeSessions: changed.event,
    sessionActions: { open: ['tab'], create: ['tab'], rename: true, delete: true },
    runSessionAction: async (action, ids) => { calls.push(action); return { results: ids.map((x) => ({ sessionId: x, ...refusal })) }; },
    shows: () => false };
  const entries = [{ id: 'opencode', source }];
  const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null, entry: (id) => entries.find((e) => e.id === id) || null };
  const list = L.createSessionList({ vscode, registry, trusted: () => true, memento: fake.memento(), globalMemento: fake.memento(),
    shared: (n) => path.join(tmp('held-shared'), n), asksOf: () => false, open: async () => 'sent', settings: () => ({}) },
  { now: () => NOW, since: NOW - 400 * 24 * 3600e3 });
  const key = JSON.stringify(['opencode', ID]);
  const told = () => control.state.said.map((x) => x.message.replace(/^\[[^\]]*\] /, ''));

  await list.refresh();
  eq([await list.open(key), calls, told()], ['elsewhere', ['open'], [SAID]],
    'before the list knows the run has it, the source refuses and names the run, and the user is told it is open there, in the list\'s words');
  const asked = await list.openFor('opencode', ID);
  eq([asked.outcome, asked.reason], ['elsewhere', `it is open in ${RUN}; close it there first, so that two programs do not write the same conversation`],
    'an extension that asks to open it gets the reason the list gives for one it lists open there');

  /* Once the list knows, the same words, and the source is not asked. */
  elsewhere = [{ kind: 'exec', label: RUN, detail: [], running: true }];
  changed.fire();
  await list.refresh();
  eq([await list.open(key), calls.length, told().slice(-1)], ['elsewhere', 2, [SAID]], 'once the row is listed open in the run, the user is told the same');

  /* A refusal that names no place is said as its source words it. */
  elsewhere = [];
  refusal = { outcome: 'refused', reason: 'Not opened: it is running a turn.' };
  changed.fire();
  await list.refresh();
  eq([await list.open(key), told().slice(-1)], ['refused', ['"Parser" could not be opened: Not opened: it is running a turn.']],
    'a refusal for another reason keeps its own words');
  list.dispose();
};
