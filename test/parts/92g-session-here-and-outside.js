// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation open in this window that another program also has open, as a `claude -p`, a `codex exec` or an
 * `opencode run` that goes on with it: the session list's hover names that program, its folder and its process after
 * the line for this window, in the words the hover has for it once the tab is closed (src/session-list.js rowView). The
 * row is still drawn as open here: its stripe, its icon at the end and its place among the rows do not change.
 */
const path = require('path');
const { fakePid } = require('../lib/fake-pids');

const CC = 'c1a0d000-1111-4222-8333-444455557001';
const CX = '01a20000-0000-7000-8000-0000000d7001';
const OC = 'ses_d82d90000ffeFakeSession001';

module.exports = async ({ eq, tmp, root }) => {
  const L = require(path.join(root, 'src', 'session-list.js'));
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const NOW = Date.now();

  /* Each agent's place for the other program, as its engine words it (src/engines/claude/sessions.js placeOf,
     src/engines/codex/holders.js placeOf, chat/src/opencode/elsewhere.js runPlace). */
  const places = {
    'claude-code': { kind: 'exec', label: 'a claude -p run', detail: [`pid ${fakePid(1)}, running for 2m`, 'in ~/proj'], running: true },
    codex: { kind: 'exec', label: 'codex exec in ~/proj', detail: [`process ${fakePid(2)}`, 'folder /w/proj', 'command codex exec resume'], running: true },
    opencode: { kind: 'exec', label: 'opencode run in ~/proj', detail: [`Process ${fakePid(3)}, started 2026-12-01 09:00`], running: true },
  };
  const ids = { 'claude-code': CC, codex: CX, opencode: OC };
  const labels = { 'claude-code': 'Claude Code', codex: 'Codex', opencode: 'OpenCode' };
  const said = {
    'claude-code': ['Runs in a claude -p run', `  pid ${fakePid(1)}, running for 2m`, '  in ~/proj'],
    codex: ['Runs in codex exec in ~/proj', `  process ${fakePid(2)}`, '  folder /w/proj', '  command codex exec resume'],
    opencode: ['Runs in opencode run in ~/proj', `  Process ${fakePid(3)}, started 2026-12-01 09:00`],
  };

  const { vscode } = fake.create({ trusted: true });
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file('/w') }];
  const shown = new Set(Object.values(ids));
  const conv = (id, o) => Object.assign({ sessionId: id, title: id, cwd: '/w', running: true, activity: 'working', createdAt: NOW - 3600e3, lastActiveAt: NOW - 60000 }, o);
  const sourceOf = (id) => ({ protocol: 1, id, label: labels[id], features: ['sessions', 'shows'],
    listSessions: async () => ({ sessions: [conv(ids[id], { title: `${labels[id]} parser`, processes: 2, elsewhere: [places[id]] })], cursor: null }),
    onDidChangeSessions: () => ({ dispose() {} }), sessionActions: { open: ['tab'], create: ['tab'], rename: true, delete: true },
    runSessionAction: async () => ({ results: [] }), shows: (x) => shown.has(x) });
  const entries = Object.keys(ids).map((id) => ({ id, source: sourceOf(id) }));
  const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null, entry: (id) => entries.find((e) => e.id === id) || null };
  const list = L.createSessionList({ vscode, registry, trusted: () => true, memento: fake.memento(), globalMemento: fake.memento(),
    shared: (n) => path.join(tmp('outside-shared'), n), asksOf: () => false, open: async () => 'sent', settings: () => ({}) },
  { now: () => NOW, since: NOW - 400 * 24 * 3600e3 });

  const rowOf = (id) => list.model().sections.flatMap((x) => x.rows).find((r) => r.s === id);
  /* The hover's lines from the one for this window, or from the first place when no tab is open, to the count. */
  const where = (id) => {
    const h = rowOf(id).hover.split('\n');
    const from = h.findIndex((l) => l.startsWith('Open in this window') || /^(Runs|Open) in /.test(l));
    const to = h.findIndex((l) => /processes at once/.test(l));
    return from < 0 ? [] : h.slice(from, to < 0 ? undefined : to);
  };

  await list.refresh();
  for (const id of Object.keys(ids)) {
    eq(where(id), ['Open in this window', ...said[id]],
      `${labels[id]}: a conversation open in this window and in another program says in its hover, after this window, which program, its folder and its process`);
    const r = rowOf(id);
    eq([r.stripe, r.here, r.elsewhere, r.away, r.processes], ['here', true, false, '', 2],
      `${labels[id]}: that row is still drawn as open here, with the count of its processes`);
  }

  /* Its tab closed, the hover has the same lines for the other program, without the one for this window. */
  shown.clear();
  await list.refresh();
  for (const id of Object.keys(ids)) {
    eq(where(id), said[id], `${labels[id]}: with no tab open the conversation's hover has the same lines for the other program`);
  }
  list.dispose();
};
