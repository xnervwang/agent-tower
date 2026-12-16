// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Stop the old process is offered on the rows whose processes the offered way can stop: the chat pages offer the Claude
 * Code engine's stopProcess() (chat/src/host/claude-process-stop.js), so in a window the Supervisor panel's button, and
 * the supervisors' stop by themselves, are for Claude Code conversations alone, as the conversation host picks the
 * engine of each conversation (src/agent-host/host-supervisors.js). A conversation of another agent that two processes
 * run gets no button, and nothing is stopped for it.
 */
const path = require('path');
const { fakePid } = require('../lib/fake-pids');

module.exports = async ({ eq, root }) => {
  const NOW = Date.UTC(2026, 11, 1, 12, 0, 0);
  const OLD = fakePid(11), NEW = fakePid(12), GONE = fakePid(13), SHOWN = fakePid(14);
  const procs = [{ pid: OLD, startedAt: NOW - 3600000, kind: 'vscode', label: 'VS Code', host: GONE, idle: true },
    { pid: NEW, startedAt: NOW - 60000, kind: 'here', label: 'Agent Tower', host: SHOWN }];
  const LEAD = '7c000000-0000-4000-8000-0000000000e1', CC = '7c000000-0000-4000-8000-0000000000e2', CX = '01a20000-0000-7000-8000-0000000000e3';
  const windows = [{ pid: SHOWN, name: 'budget', folders: ['/w/budget'], sessions: [LEAD, CC, `codex:${CX}`] }];

  const ps = require(path.join(root, 'src', 'supervisors', 'process-stop.js'));
  const view = require(path.join(root, 'src', 'supervisors', 'view.js'));
  const { offerClaudeStop } = require(path.join(root, 'chat', 'src', 'host', 'claude-process-stop.js'));
  const stops = [];
  const sub = offerClaudeStop({ engine: () => ({ stopProcess: async (id, p) => { stops.push([id, p.pid]); return { stopped: true, work: [] }; } }) });
  try {
    eq([ps.available(), ps.available('claude-code'), ps.available('codex')], [true, true, false],
      'the Claude Code engine\'s way to stop a process stops a Claude Code conversation\'s, not a Codex one\'s');
    const r = await ps.stop(CX, procs[0], 'codex');
    eq([r.stopped, stops], [false, []], 'a stop asked for a Codex conversation is not passed to the Claude Code engine');

    const row = (sourceId, sessionId, key, title, extra = {}) => ({ key, sourceId, sessionId, label: sourceId === 'codex' ? 'Codex' : 'Claude Code', title, open: true,
      activity: 'stopped', lastActiveAt: NOW - 60000, supervises: true, ...extra });
    const list = [row('claude-code', LEAD, LEAD, 'Lead desk'), row('claude-code', CC, CC, 'Release notes', { procs }), row('codex', CX, `codex:${CX}`, 'Port the parser', { procs })];
    const svc = { sessions: () => list, titleOf: (k) => (list.find((c) => c.key === k) || {}).title || '', roomOf: () => [], now: () => NOW,
      state: () => ({ table: { [LEAD]: { manages: [CC, `codex:${CX}`], names: {}, all: false, since: {} } }, leads: { [CC]: { lead: LEAD, term: 1 }, [`codex:${CX}`]: { lead: LEAD, term: 1 } } }),
      leadOf: () => LEAD, tell: () => {}, send: () => {}, panel: {} };
    const said = [];
    const ed = { commands: { executeCommand: async () => {} }, window: { showWarningMessage: async (t) => { said.push(t); }, showInformationMessage: async () => {} } };
    const panel = view.create({ vscode: ed, front: () => ({ sourceId: 'claude-code', sessionId: LEAD }), service: () => svc });
    const html = view.body(panel.model());
    eq([/class="twice"[^>]*>2 processes<\/span><button class="stop-old" data-stop-old="7c000000-0000-4000-8000-0000000000e2"/.test(html),
      new RegExp(`data-stop-old="codex:${CX}"`).test(html), (html.match(/class="twice"/g) || []).length], [true, false, 2],
    'both rows say two processes run them, and only the Claude Code one has Stop the old process');
    await panel.act({ type: 'stopOld', key: `codex:${CX}` });
    eq([stops, said], [[], []], 'a click asked for on the Codex row stops nothing');
    await panel.act({ type: 'stopOld', key: CC });
    eq(stops, [[CC, OLD]], 'the Claude Code row\'s stops its old process');
  } finally { sub.dispose(); }
};
