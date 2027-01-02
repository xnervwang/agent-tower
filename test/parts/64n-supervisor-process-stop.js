// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Stop the old process (src/supervisors/process-stop.js): the Supervisor panel offers the
 * button on a conversation two or more processes run, while a chat page offers a way to stop one; the button stops the
 * process whose extension host has no window, else the oldest; the supervisors in a window stop by themselves an idle
 * one whose window is gone while another process has a window; and after a stop the lead is told which process was
 * stopped and why, and the conversation which of its background work stopped with it.
 */
const path = require('path');
const { boot } = require('../boot');
const { fakePid } = require('../lib/fake-pids');

module.exports = async ({ eq, tmp, root, wait }) => {
  const until = async (fn, n = 150) => { for (let i = 0; i < n && !fn(); i++) await wait(20); };
  const NOW = Date.UTC(2026, 11, 1, 12, 0, 0);
  const OLD = fakePid(1), NEW = fakePid(2), GONE = fakePid(3), SHOWN = fakePid(4);
  const procs = [{ pid: OLD, startedAt: NOW - 3600000, kind: 'vscode', label: 'VS Code', host: GONE, idle: true },
    { pid: NEW, startedAt: NOW - 60000, kind: 'here', label: 'Agent Tower', host: SHOWN }];
  const windows = [{ pid: SHOWN, name: 'budget', folders: ['/w/budget'], sessions: ['codex:S1', 'codex:A1'] }];

  /* ── The module ── */
  {
    const ps = require(path.join(root, 'src', 'supervisors', 'process-stop.js'));
    eq([ps.available(), (await ps.stop('A1', procs[0])).stopped], [false, false], 'with no chat page offering a way to stop one, nothing is stopped');
    const calls = [];
    let can = false;
    const sub = ps.offer(async (id, p) => { calls.push([id, p.pid]); return { stopped: true, work: [{ id: 'b1', type: 'shell', command: 'npm test' }] }; }, { can: () => can });
    eq(ps.available(), false, 'nor while the engine that would stop it is not loaded');
    can = true;
    eq([ps.available(), ps.oldOne(procs, windows).pid, ps.oldOne(procs.slice().reverse(), windows).pid, ps.oldOne(procs, [...windows, { pid: GONE, sessions: [] }]).pid,
      ps.oldOne(procs.slice(0, 1), windows)], [true, OLD, OLD, OLD, null],
    'the button stops the process whose extension host has no window, else the one that started first; none with one process');
    eq([ps.windowless(procs[0], windows), ps.windowless(procs[1], windows), ps.windowless({ pid: 9, kind: 'other', host: 0 }, windows)], [true, false, false],
      'a process runs where its window is gone when its extension host has no window entry');
    /* Processes on copies of the transcript in different folders: only the one on the old copy is old;
       while no copy is old, no process is offered or stopped by itself. */
    {
      const onCopies = (a, b) => [{ ...procs[0], copy: a }, { ...procs[1], copy: b }];
      const row = (list) => [{ key: 'codex:A1', procs: list }];
      eq([ps.oldOne(onCopies('current', 'stale'), windows).pid, ps.oldOne(onCopies('stale', 'current'), windows).pid, ps.oldOne(onCopies('current', 'current'), windows)],
        [NEW, OLD, null], 'the button stops the process on the old copy, though another has no window or started first, and is not offered while no copy is old');
      eq([ps.idleWindowless(row(onCopies('stale', 'current')), windows).map(({ p }) => p.pid), ps.idleWindowless(row(onCopies('current', 'stale')), windows).length,
        ps.idleWindowless(row(onCopies('current', 'current')), windows).length, ps.idleWindowless(row(procs), windows).map(({ p }) => p.pid)],
      [[OLD], 0, 0, [OLD]], 'an idle process whose window is gone is stopped by itself only when it runs the old copy, and as before when there are no copies');
      const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
      eq([S.processRow({ pid: 5, startedAt: 1 }, S.HERE, { copy: 'stale' }).copy, S.processRow({ pid: 5, startedAt: 1 }, S.HERE, { copy: 'current' }).copy,
        'copy' in S.processRow({ pid: 5, startedAt: 1 }, S.HERE), 'copy' in S.processRow({ pid: 5, startedAt: 1 }, S.HERE, { copy: 'other' })],
      ['stale', 'current', false, false], 'a process row says which copy it runs only when it is told one');
      /* The Supervisor panel reads the processes from the session list's row (src/session-list.js sessionOf), which keeps
         which copy each runs, so that its button stops the one on the old copy rather than the one that started first. */
      const L = require(path.join(root, 'src', 'session-list.js'));
      const listed = L.sessionOf({ sessionId: 'A1', title: 'T', procs: [{ ...procs[1], copy: 'current' }, { ...procs[0], host: SHOWN, idle: false, startedAt: NOW - 30000, copy: 'stale' }] }).procs;
      eq([listed.map((p) => p.copy), ps.oldOne(listed, windows, 'codex:A1').pid,
        'copy' in L.sessionOf({ sessionId: 'A1', title: 'T', procs: [{ ...procs[0], copy: 'other' }] }).procs[0]],
      [['current', 'stale'], OLD, false], 'the session list keeps which copy each process runs, and the button stops the one on the old copy though it started later');
    }
    const r = await ps.stop('A1', procs[0]);
    eq([r.stopped, r.work.length, calls], [true, 1, [['A1', OLD]]], 'a stop goes to the offered way with the conversation and the process');
    eq(ps.describe(procs[0], windows), `pid ${OLD}, started 2026-12-01 11:00 UTC, in an extension host whose window is gone`, 'a process is described by its pid, its start and where it runs');
    const told = [], sent = [];
    await ps.tellAbout('auto', { key: 'codex:A1', title: 'Port the parser', proc: procs[0], windows, work: r.work,
      leadOf: () => 'codex:S1', tell: (l, t) => told.push([l, t]), send: (k, t) => sent.push([k, t]) });
    eq(told, [['codex:S1', `- "Port the parser" (codex:A1): Agent Tower stopped its process pid ${OLD}, started 2026-12-01 11:00 UTC, in an extension host whose window is gone, as it was idle and its window was gone.`]],
      'its lead is told which process was stopped and that it was idle with its window gone');
    eq([sent.length && sent[0][0], /^Agent Tower notice, not a message from the user: another process was also running this conversation and has been stopped\. The background work below was running in it and stopped with it; this process does not have it\. Start again whatever is still needed\.\nProcess \d+ whose window was gone, stopped [^\n]+:\n- shell b1 - `npm test`\n\[End of this Agent Tower notice\. [^\n]+\]$/.test(sent.length ? sent[0][1] : '')],
    ['codex:A1', true], 'and the conversation which of its background work stopped with the old process');
    const told2 = [], sent2 = [];
    await ps.tellAbout('button', { key: 'codex:A1', title: 'Port the parser', proc: procs[0], windows, work: [], leadOf: () => 'codex:S1',
      tell: (l, t) => told2.push(t), send: (k, t) => sent2.push(t) });
    eq([/from the Stop the old process button\.$/.test(told2[0] || ''), sent2.length], [true, 0], 'a stop from the button says so, and no background work means no message to the conversation');
    sub.dispose();
    eq(ps.available(), false, 'once the chat pages go, nothing is offered');
  }

  /* ── The panel ── */
  {
    const view = require(path.join(root, 'src', 'supervisors', 'view.js'));
    const ps = require(path.join(root, 'src', 'supervisors', 'process-stop.js'));
    const conv = (id, title, extra = {}) => ({ key: `codex:${id}`, sourceId: 'codex', sessionId: id, label: 'Codex', title, open: true, activity: 'stopped',
      lastActiveAt: NOW - 60000, supervises: true, ...extra });
    const list = [conv('S1', 'Lead desk'), conv('A1', 'Port the parser', { procs })];
    const told = [];
    const svc = { sessions: () => list, titleOf: (k) => (list.find((c) => c.key === k) || {}).title || '', roomOf: () => [], now: () => NOW,
      state: () => ({ table: { 'codex:S1': { manages: ['codex:A1'], names: {}, all: false, since: {} } }, leads: { 'codex:A1': { lead: 'codex:S1', term: 1 } } }),
      leadOf: () => 'codex:S1', tell: (l, t) => told.push([l, t]), send: () => {}, panel: {} };
    const front = { sourceId: 'codex', sessionId: 'S1' };
    const m = view.model(svc, front, { windows, canStop: true });
    const row = m.groups.flatMap((g) => g.rows).find((x) => x.key === 'codex:A1');
    eq([row.processes, row.old && row.old.pid], [2, OLD], 'a conversation two processes run has its old process picked out');
    const html = view.body(m);
    eq([/<button class="stop-old" data-stop-old="codex:A1" title="Stops pid \d+, started [^"]+, in VS Code; the conversation itself does not stop">Stop the old process<\/button>/.test(html),
      /data-stop-old/.test(view.body(view.model(svc, front, { windows, canStop: false })))], [true, false],
    'the row has Stop the old process while a chat page can stop one, and not otherwise; its hover says which process it stops and that the conversation itself does not stop');
    const stops = [];
    const sub = ps.offer(async (id, p) => { stops.push([id, p.pid]); return true; });
    const said = [];
    const ed = { commands: { executeCommand: async () => {} }, window: { showWarningMessage: async (t) => { said.push(t); }, showInformationMessage: async () => {} } };
    const panel = view.create({ vscode: ed, front: () => front, service: () => svc });
    await panel.act({ type: 'stopOld', key: 'codex:A1' });
    eq([stops, told.length && /^- "Port the parser" \(codex:A1\): Agent Tower stopped its process pid \d+, .*from the Stop the old process button\.$/.test(told[0][1]), said],
      [[['A1', OLD]], true, []], 'the button stops the old process and its lead is told');
    sub.dispose();
  }

  /* ── By itself, in a window ── */
  {
    let made = null;
    const b = boot(root, tmp, { config: { 'agentTower.notifications.enabled': false },
      views: (host, o) => { made = require(path.join(root, 'src', 'views.js')).create(host, o); return made; },
      viewOptions: { listWaitMs: 40, refreshMs: 1e9, attentionWarmupMs: 0, attentionBatchMs: 10 } });
    const ps = require(path.join(root, 'src', 'supervisors', 'process-stop.js'));
    const X1 = 'Sup0001', X2 = 'Conv0002', X3 = 'Conv0003';
    const delivered = [], stops = [];
    const two = (idle) => [{ pid: OLD, startedAt: NOW - 3600000, kind: 'vscode', label: 'VS Code', host: GONE, idle },
      { pid: NEW, startedAt: NOW - 60000, kind: 'here', label: 'Agent Tower', host: process.pid }];
    const conv = (sessionId, title, extra = {}) => ({ sessionId, title, cwd: '/w', lastActiveAt: 1000, running: true, state: 'idle', activity: 'stopped', ...extra });
    const rows = () => [conv(X1, 'Codex supervisor'), conv(X2, 'Port the parser', { processes: 2, procs: two(true) }), conv(X3, 'Busy one', { processes: 2, procs: two(false) })];
    b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['supervise', 'messages', 'shows', 'sessions'],
      listConversations: async () => rows(), listSessions: async () => ({ sessions: rows(), cursor: null }), onDidChangeSessions: () => ({ dispose() {} }),
      shows: () => true, canDeliver: () => true,
      deliverAnswer: async (id, text) => { delivered.push([id, text]); return { outcome: 'submitted' }; },
      madeRequest: () => true });
    const listen = b.api.onDidChangeAllConversations(() => {});
    await until(() => made && made._parts.supervisors().service() && made._parts.supervisors().service().sessions().length === 3);
    const sup = made._parts.supervisors();
    const f = made._parts.focus;
    f.sourceId = 'codex'; f.sessionId = X1;
    await sup.view().act({ type: 'tick', key: `codex:${X2}`, on: true });
    const sub = ps.offer(async (id, p) => { stops.push([id, p.pid]); return true; });
    await until(() => stops.length > 0, 500);
    await wait(200);
    eq(stops, [[X2, OLD]], 'an idle process whose window is gone is stopped by itself while another process of the conversation has a window; a busy one is not');
    eq(delivered.filter(([id, t]) => id === X1 && /Agent Tower stopped its process pid \d+, .*as it was idle and its window was gone\./.test(t)).length, 1,
      'and its lead is told');
    listen.dispose();
    sub.dispose();
    b.close();
  }
};
