// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation that the official Claude Code or Codex panel in this window has open (a place with `official` and
 * `thisWindow`): the session list draws it open somewhere else, with the hollow stripe, but the icon at the row's end
 * names that panel and the row keeps the usual pointer, since a click on it brings the panel's tab to the front
 * (src/session-list.js opening), unlike a row open in a terminal, which a click only says where it is.
 */
const path = require('path');

const DAY = 24 * 3600e3;

module.exports = async ({ eq, tmp, root }) => {
  const L = require(path.join(root, 'src', 'session-list.js'));
  const Row = require(path.join(root, 'src', 'page', 'session-row.js'));
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const now0 = 400 * DAY;
  const { vscode } = fake.create({ trusted: true });
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(tmp('ws')) }];
  const shared = tmp('shared');
  const entries = [];
  const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null, entry: (id) => entries.find((e) => e.id === id) || null };
  const host = { vscode, registry, trusted: () => true, memento: fake.memento(), globalMemento: fake.memento(), shared: (name) => path.join(shared, name),
    asksOf: () => 0, open: async () => 'sent', settings: () => ({}) };
  const conv = (id, title, elsewhere) => ({ sessionId: id, title, cwd: tmp('ws'), running: false, activity: 'stopped', createdAt: now0 - 3 * DAY,
    lastActiveAt: now0 - DAY, lastReplyAt: now0 - DAY, viewedAt: now0 - DAY / 2, elsewhere });
  const PANELS = { 'claude-code': "Claude Code's panel in this window", codex: "Codex's panel in this window" };
  const calls = [];
  const sourceOf = (id, label) => {
    const s = {
      protocol: 1, id, label, features: ['sessions'],
      sessions: [
        conv(`${id}-panel`, `${label} in its panel`, [{ kind: 'other', label: PANELS[id], official: id === 'codex' ? 'codex' : 'claude', thisWindow: true, pid: 4242 }]),
        conv(`${id}-term`, `${label} in a terminal`, [{ kind: 'terminal', label: 'tmux "work"' }]),
      ],
      planDir: () => '',
      listSessions: async () => ({ sessions: s.sessions, cursor: null }),
      onDidChangeSessions: new fake.EventEmitter().event,
      sessionActions: { open: ['tab'], create: ['tab'], rename: true, delete: true },
      runSessionAction: async (action, ids) => { calls.push([id, action, ids]); return { results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }; },
      reveal: async (sid) => { calls.push([id, 'reveal', [sid]]); return true; },
    };
    return s;
  };
  entries.push({ id: 'claude-code', source: sourceOf('claude-code', 'Claude Code') }, { id: 'codex', source: sourceOf('codex', 'Codex') });
  const list = L.createSessionList(host, { now: () => now0, since: now0 - 300 * DAY });
  await list.refresh();
  const rows = list.model().sections.find((s) => s.key === 'ungrouped').rows;
  const by = (t) => rows.find((r) => r.title === t) || {};
  for (const [id, label] of [['claude-code', 'Claude Code'], ['codex', 'Codex']]) {
    const panel = by(`${label} in its panel`), term = by(`${label} in a terminal`);
    eq([panel.stripe, panel.elsewhere, panel.away, panel.awayWhere], ['elsewhere', true, 'panel', PANELS[id]],
      `${label}: a conversation its official panel in this window has open is drawn open somewhere else, its icon at the end marking that panel`);
    eq([Row.awayWords(panel), Row.rowName(panel).startsWith(`Open in ${PANELS[id]}`)], [`Open in ${PANELS[id]}`, true],
      `${label}: the icon's hover and the row's name for a screen reader name the panel, not a terminal`);
    eq([term.away, Row.awayWords(term)], ['terminal', 'Open in a terminal or another program'], `${label}: a row open in a terminal keeps the terminal icon and its words`);
    calls.length = 0;
    const out = await list.open(panel.key);
    eq([out, calls], ['here', [[id, 'reveal', [`${id}-panel`]]]], `${label}: clicking it brings the panel's tab to the front, asking its agent to open nothing`);
  }
  list.dispose();
};
