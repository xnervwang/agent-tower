// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Work plan view's dialogs whose words can be long (src/views.js, src/long-dialog.js): a row's detail, which has
 * the row's description whole, and Archive Closed Rows of many conversations at once, which names each. Each keeps to
 * what fits on the screen, Show Details opens the whole text read-only and asks again, and its buttons, Cancel and
 * Escape do what they did.
 */
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');

const ME = 'aaaaaaaa-0000-4000-8000-00000000000a', C = 'cccccccc-0000-4000-8000-00000000000c';

module.exports = async ({ eq, tmp, root, wait }) => {
  const { MORE } = require(path.join(root, 'src', 'long-dialog.js'));
  const { probe, lines, longAsked } = require(path.join(root, 'test', 'lib', 'long-dialog-probe.js'));
  const viewOptions = { listWaitMs: 40, slowMs: 300, refreshMs: 1e9, debounceMs: 20 };
  const b = boot(root, tmp, { viewOptions, config: { 'agentTower.notifications.enabled': false } });
  const ws = tmp('ws'), dir = tmp('plans');
  b.vscode.workspace.workspaceFolders = [{ uri: b.vscode.Uri.file(ws) }];
  const at = new Date(Date.now() - 60000).toISOString();
  const ids = Array.from({ length: 30 }, (_, i) => `bbbbbbbb-0000-4000-8000-${String(i).padStart(12, '0')}`);
  for (const id of [ME, ...ids]) fs.writeFileSync(path.join(dir, id + '.json'), JSON.stringify({ nodes: [{ title: 'Done', state: 'done', closed: at }, { title: 'Last', state: 'todo' }] }));
  const opened = [];
  b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', planPath: (id) => path.join(dir, id + '.json'), planDir: () => dir,
    listConversations: async () => [ME, C, ...ids].map((id, i) => ({ sessionId: id, title: `Conversation ${i} ${'with a long title '.repeat(5)}`, cwd: ws, state: 'idle', running: true })),
    open: async (id, row) => { opened.push([id, row.title]); return 'tab'; } });
  await wait(150);
  const p = probe(b.vscode);
  const h = b.control.state.handlers;

  /* ── A row's detail ── */
  const title = `Port the parser ${'and everything it reads '.repeat(10)}`.trim();
  const detail = lines(300, 200, 'Note');
  p.script(MORE, 'OK');
  await h['agentTower.showWorkPlanDetail']({ title, state: 'doing', detail, num: '1' });
  longAsked(eq, p, { label: 'a row with a long description', whole: [title, detail] });
  eq(p.calls[0].buttons, [MORE, 'OK'], 'a row that names no other conversation or row keeps OK beside Show Details');
  p.calls.length = 0;
  p.script(MORE, 'Open "Conversation 1 with a long titl…"');
  await h['agentTower.showWorkPlanDetail']({ title: 'Wait for the review', state: 'waiting', detail, num: '2',
    awaits: { kind: 'session', sourceId: 'codex', sessionId: C, title: 'Conversation 1 with a long title with a long title' } });
  const go = (p.calls[0] || { buttons: [] }).buttons[0];
  eq([p.calls.length, p.calls[0] && p.calls[0].buttons.slice(1)], [2, [MORE]], 'a row waiting for a conversation keeps its Open button, Show Details after it');
  p.calls.length = 0;
  p.script(MORE, go);
  await h['agentTower.showWorkPlanDetail']({ title: 'Wait for the review', state: 'waiting', detail, num: '2',
    awaits: { kind: 'session', sourceId: 'codex', sessionId: C, title: 'Conversation 1 with a long title with a long title' } });
  await wait(40);
  eq(opened.map((o) => o[0]), [C], 'and its Open button on the dialog asked again opens that conversation');

  /* ── Archive Closed Rows of 30 conversations ── */
  const several = { conversations: ids.map((id) => ({ sourceId: 'codex', sessionId: id })) };
  const closed = (id) => fs.existsSync(path.join(dir, 'closed', id + '.json'));
  p.calls.length = 0;
  p.script(MORE);
  await h['agentTower.archiveClosedRows'](several);
  await wait(60);
  eq([p.calls.length, ids.some(closed)], [2, false], 'Archive of 30 conversations: Show Details then Cancel archives nothing');
  p.calls.length = 0;
  p.script(MORE, 'Archive');
  await h['agentTower.archiveClosedRows'](several);
  await wait(60);
  longAsked(eq, p, { label: 'Archive of 30 conversations', whole: ['Conversation 2 ', 'Conversation 31 '] });
  eq(ids.every(closed), true, 'Archive of 30 conversations: Archive on the dialog asked again archives them all');
  p.restore();
};
