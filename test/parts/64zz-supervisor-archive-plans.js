// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Archive closed plan rows in the Supervisor panel's heading (src/supervisors/view.js): it hands the core's
 * agentTower.archiveClosedRows every conversation on the supervisor's list, the ones not open too and, with All on,
 * the ones ticked by it; it is greyed out while the list has none, and not while the list cannot be saved, since it
 * changes nothing of the list.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const view = require(path.join(root, 'src', 'supervisors', 'view.js'));
  const NOW = Date.UTC(2026, 11, 1, 12, 0, 0);
  const conv = (id, title, open) => ({ key: `codex:${id}`, sourceId: 'codex', sessionId: id, label: 'Codex', title, open,
    activity: 'stopped', lastActiveAt: NOW - 60000, supervises: true });
  const list = [conv('S1', 'Lead desk', true), conv('A1', 'Open one', true), conv('A2', 'Open two', true), conv('C1', 'Not open', false)];
  const svc = (tbl, more = {}) => ({ sessions: () => list, titleOf: (k) => (list.find((c) => c.key === k) || {}).title || '', roomOf: () => [],
    state: () => ({ table: tbl, leads: {} }), now: () => NOW, panel: {}, ...more });
  const sup = (manages, extra = {}) => ({ manages, names: {}, all: false, since: {}, ...extra });
  const front = { sourceId: 'codex', sessionId: 'S1' };
  const button = (html) => (/<span class="acts"[^>]*><button data-act="archivePlans"[^>]*>Archive closed plan rows<\/button><\/span>/.exec(html) || [''])[0];

  /* ── The button ── */
  {
    const on = button(view.body(view.model(svc({ 'codex:S1': sup(['codex:A1', 'codex:C1']) }), front)));
    const none = button(view.body(view.model(svc({}), front)));
    const all = button(view.body(view.model(svc({ 'codex:S1': sup([], { all: true }) }), front)));
    eq([!!on, /disabled/.test(on), /title="Moves the closed rows of the plans of the conversations on this list/.test(on), /disabled/.test(none),
      /data-why="No conversation is on this list/.test(none), !!all && !/disabled/.test(all)], [true, false, true, true, true, true],
    'the heading has Archive closed plan rows, with what it does on its hover; greyed out with why while the list has no conversation, '
      + 'and not with All on and nothing named');
  }

  /* ── What a click does ── */
  const ran = [];
  const ed = { commands: { executeCommand: async (...a) => { ran.push(a); } }, window: {} };
  const named = view.create({ vscode: ed, front: () => front, service: () => svc({ 'codex:S1': sup(['codex:A1', 'codex:C1']) }) });
  await named.act({ type: 'archivePlans' });
  eq(ran.splice(0), [['agentTower.archiveClosedRows', { conversations: [{ sourceId: 'codex', sessionId: 'A1' }, { sourceId: 'codex', sessionId: 'C1' }] }]],
    'a click hands the core every conversation on the list, one not open too');
  const everyone = view.create({ vscode: ed, front: () => front, service: () => svc({ 'codex:S1': sup(['codex:C1'], { all: true }) }) });
  await everyone.act({ type: 'archivePlans' });
  eq(ran.splice(0).map(([c, a]) => [c, a.conversations.map((x) => x.sessionId).sort()]), [['agentTower.archiveClosedRows', ['A1', 'A2', 'C1']]],
    'with All on, the conversations ticked by it as well');
  const empty = view.create({ vscode: ed, front: () => front, service: () => svc({ 'codex:S1': sup([]) }) });
  await empty.act({ type: 'archivePlans' });
  eq(ran.length, 0, 'with no conversation on the list, nothing is run');
  const stale = view.create({ vscode: ed, front: () => front, service: () => svc({ 'codex:S1': sup(['codex:A2']) }, { dir: '/nowhere' }) });
  const m = stale.model();
  m.stale = true;
  eq(!!button(view.body(m)) && !/disabled/.test(button(view.body(m))), true, 'a list this window cannot save leaves the button as it is');
};
