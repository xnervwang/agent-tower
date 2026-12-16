// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where a Codex conversation's id goes and what a live turn closes with: an id no engine owns that has the shape of
 * Codex's thread ids goes to Codex, which says why it cannot open it, as Codex's own page does, while one of another
 * shape still goes to the default engine; and a live turn whose applied file changes Codex sent no turn/diff/updated
 * for (as after a change the user approved) ends with the same row a replay of it gives, once and only then.
 */
const path = require('path');

module.exports = async ({ eq, bad, root }) => {
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };

  await section('an id no engine owns goes by its shape', async () => {
    const { createBackend } = require(path.join(root, 'src', 'engines', 'index.js'));
    const asked = [];
    const stub = (id) => ({
      createEngine: () => ({
        id, label: id,
        owns: async (sid) => { asked.push([id, sid]); return sid === `known-${id}`; },
        session: async (sid) => { throw new Error(`${id} cannot open ${sid}`); },
        listSessions: async () => [],
        listModels: async () => [],
      }),
    });
    const backend = createBackend({ engines: { opencode: {}, claude: {}, codex: {} }, loadEngine: stub });
    const codexShaped = '01a00000-0000-7000-8000-000000000000';
    const claudeShaped = 'fa4efa4e-0000-4000-8000-000000000008';
    eq([await backend.ownerOf(codexShaped), await backend.ownerOf(claudeShaped), await backend.ownerOf('ses_abc'), await backend.ownerOf('known-claude')],
      ['codex', 'opencode', 'opencode', 'claude'],
      'an id none of the engines owns goes to Codex when it has the shape of a Codex thread id, and to the default engine otherwise; an owned one to its owner');
    const said = await backend.session(codexShaped).then(() => 'opened', (e) => e.message);
    eq(said, `codex cannot open ${codexShaped}`, 'opening it asks Codex, whose refusal is what the tab shows');
  });

  await section('a live turn whose changes Codex gave no diff for', async () => {
    const mapper = require(path.join(root, 'src', 'engines', 'codex', 'mapper.js'));
    const run = (notes) => {
      const evs = [];
      const m = mapper.createLiveMapper((e) => evs.push(e), { now: () => 1797000200000, cwd: () => '/w' });
      for (const [method, p] of notes) m.handle(method, p);
      return evs;
    };
    const fileChange = (id, status, changes) => ({ type: 'fileChange', id, status, changes });
    const added = fileChange('f1', 'completed', [{ path: '/w/notes/limits.md', kind: { type: 'add' }, diff: '# Limits\n\nFood: 100 a month.\n' }]);
    const changed = fileChange('f2', 'completed', [{ path: '/w/budget.py', kind: { type: 'update', move_path: null }, diff: '@@ -1 +1,2 @@\n def f():\n+    """Doc."""\n' }]);
    const declined = fileChange('f3', 'declined', [{ path: '/w/secret.txt', kind: { type: 'add' }, diff: 'no\n' }]);
    const turn = (id, items, extra = []) => [
      ['turn/started', { threadId: 'th', turn: { id, status: 'inProgress', items: [] } }],
      ...items.flatMap((it) => [['item/started', { threadId: 'th', turnId: id, item: { ...it, status: 'inProgress' } }], ['item/completed', { threadId: 'th', turnId: id, item: it }]]),
      ...extra,
      ['item/completed', { threadId: 'th', turnId: id, item: { type: 'agentMessage', id: `a-${id}`, text: 'Done.' } }],
      ['turn/completed', { threadId: 'th', turn: { id, status: 'completed', items: [] } }],
    ];
    const rows = (evs) => evs.filter((e) => e.type === 'other' && e.kind === 'turn/diff/updated');
    const kinds = (evs) => evs.filter((e) => ['other', 'text', 'turnEnd'].includes(e.type)).map((e) => (e.type === 'other' ? e.kind : e.type));

    const live = run(turn('t1', [added, changed]));
    const replay = mapper.historyEvents({ id: 'th', cwd: '/w', turns: [{ id: 't1', status: 'completed', items: [added, changed, { type: 'agentMessage', id: 'a-t1', text: 'Done.' }] }] });
    const pick = (r) => r && [r.id, r.title, r.status, r.detail && r.detail.files, r.text];
    eq([rows(live).length, pick(rows(live)[0])], [1, pick(rows(replay)[0])],
      'with no turn/diff/updated from Codex, the turn ends with the row a replay of it gives: the files its applied changes touched, relative to the folder');
    eq(kinds(live), ['text', 'turn/diff/updated', 'turnEnd'], 'the row comes before the turn\'s end, after its reply');

    const diff = ['diff --git a/budget.py b/budget.py', '--- a/budget.py', '+++ b/budget.py', '@@ -1 +1,2 @@', ' def f():', '+    """Doc."""', ''].join('\n');
    const given = run(turn('t2', [changed], [['turn/diff/updated', { threadId: 'th', turnId: 't2', diff }]]));
    eq(rows(given).map((r) => r.id), ['diff:t2'], 'with Codex\'s own turn/diff/updated, that row is the only one');
    eq(rows(run(turn('t3', [declined]))), [], 'a turn whose only change was declined ends with no such row');
    eq(rows(run([...turn('t4', [added]), ...turn('t5', [])])).map((r) => r.id), ['diff:t4'], 'the next turn, with no changes of its own, gets no row from the turn before it');
  });
};
