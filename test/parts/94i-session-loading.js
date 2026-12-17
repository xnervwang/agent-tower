// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Until each agent that lists its conversations has answered once, the empty list says it is loading them, as the
 * Claude Code panel's Sessions view says Loading sessions... before its first list; after that an empty list says
 * there are none.
 */
const fs = require('fs');
const path = require('path');

const DAY = 24 * 3600e3;

module.exports = async ({ eq, tmp, root }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const now0 = 400 * DAY;
  const now = () => now0;

  const { vscode } = fake.create({ trusted: true });
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(tmp('ws')) }];
  let answer = null;
  const slow = { protocol: 1, id: 'codex', label: 'Codex', features: ['sessions'],
    listSessions: () => new Promise((resolve) => { answer = resolve; }), onDidChangeSessions: new fake.EventEmitter().event,
    sessionActions: { open: ['tab'], create: [], rename: false, delete: false, own: [] }, runSessionAction: async () => ({ results: [] }) };
  /* An agent with no list of its own is not waited for. */
  const listless = { protocol: 1, id: 'other', label: 'Other', features: [] };
  const entries = [{ id: 'codex', source: slow }, { id: 'other', source: listless }];
  const list = L.createSessionList({ vscode, registry: { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source }, trusted: () => true,
    memento: fake.memento(), globalMemento: fake.memento(), shared: (n) => path.join(tmp('shared'), n), asksOf: () => 0,
    open: async () => 'sent', settings: () => ({}) }, { now, since: now0 - 300 * DAY });

  const first = list.model();
  eq([first.empty, first.loading], [true, true], 'before the agent has listed its conversations once, the empty list is loading');
  const going = list.refresh();
  for (let i = 0; i < 50 && !answer; i++) await new Promise((r) => setTimeout(r, 10));
  if (answer) answer({ sessions: [], cursor: null });
  await going;
  const after = list.model();
  eq([after.empty, after.loading], [true, false], 'once it has answered with no conversations, the list is empty and not loading');

  const page = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.css'), 'utf8');
  eq([/el\('div', 'sl-loading-text', 'Loading conversations\\u2026'\)/.test(page),
    /loadingBox\.classList\.toggle\('sl-hidden', !model\.loading\);/.test(page),
    /nullText\.classList\.toggle\('sl-hidden', !model\.empty \|\| on \|\| !!model\.loading\);/.test(page),
    /\.sl-spinner \{[^}]*width: 16px; height: 16px;[^}]*border: 2px solid var\(--vscode-progressBar-background\); border-top-color: transparent;[^}]*animation: sl-turn 1s linear infinite;/.test(css)],
  [true, true, true, true], 'the page shows Loading conversations... under a turning ring while the list loads, in place of No conversations yet');
  list.dispose();
};
