// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Supervisor panel's model (src/supervisors/view.js): besides the conversations a window shows, it lists those no
 * window shows, after them and the most recent first, each with how long ago it was active, and they can be ticked.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const view = require(path.join(root, 'src', 'supervisors', 'view.js'));
  const NOW = Date.UTC(2026, 11, 1, 12, 0, 0);
  const conv = (id, title, open, minutesAgo, extra = {}) => ({ key: `codex:${id}`, sourceId: 'codex', sessionId: id, label: 'Codex', title, open,
    activity: 'stopped', lastActiveAt: minutesAgo === null ? 0 : NOW - minutesAgo * 60000, supervises: true, ...extra });
  const list = [conv('S1', 'Lead desk', true, 0), conv('A1', 'Zeta open', true, 1, { activity: 'working' }), conv('A2', 'Alpha open', true, 50),
    conv('C1', 'Old one', false, 3 * 24 * 60), conv('C2', 'Recent one', false, 5), conv('C3', 'Hours ago', false, 125), conv('C4', 'No time', false, null)];
  const tableOf = (manages) => ({ 'codex:S1': { manages, names: {}, all: false } });
  const svc = (manages) => ({ sessions: () => list, titleOf: (k) => (list.find((c) => c.key === k) || {}).title || '', roomOf: () => [],
    state: () => ({ table: tableOf(manages), leads: {} }), now: () => NOW });
  const m = view.model(svc([]), { sourceId: 'codex', sessionId: 'S1' });
  eq(m.groups.map((g) => [g.label, g.rows.map((r) => [r.title, r.open, r.ago, r.dot])]), [['Codex', [
    ['Alpha open', true, '', ''], ['Zeta open', true, '', 'working'],
    ['Recent one', false, '5m ago', ''], ['Hours ago', false, '2h ago', ''], ['Old one', false, '3d ago', ''], ['No time', false, '', ''],
  ]]], 'the open ones first by title, then the ones no window shows, the most recent first, with how long ago');
  const ticked = view.model(svc(['codex:C1']), { sourceId: 'codex', sessionId: 'S1' });
  eq([ticked.groups[0].rows[0].title, ticked.groups[0].rows[0].ticked, ticked.closed], ['Old one', true, 1], 'a ticked one comes first, and counts as not open');
  const html = view.body(m);
  eq([/Recent one<\/span> <span class="dim">not open · 5m ago<\/span>/.test(html), /data-key="codex:C2"(?![^>]*disabled)/.test(html)], [true, true],
    'its row says it is not open and when it was active, and its box can be ticked');
  const picked = [];
  const acting = { ...svc([]), panel: { selectAll: async (me, keys) => { picked.push(me, keys); } } };
  await view.create({ vscode: null, front: () => ({ sourceId: 'codex', sessionId: 'S1' }), service: () => acting }).act({ type: 'selectAll' });
  eq(picked, ['codex:S1', ['codex:A2', 'codex:A1']], 'Select all ticks the rows a window shows, not the others listed');
  eq(/Agent Tower lists no other conversation/.test(view.body(view.model({ ...svc([]), sessions: () => [list[0]] }, { sourceId: 'codex', sessionId: 'S1' }))), true,
    'with no other conversation it says so');
};
