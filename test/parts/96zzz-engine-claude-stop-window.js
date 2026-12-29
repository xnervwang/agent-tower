// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The supervisors in a window with the processes the Claude Code engine lists for a conversation open in a Tower tab
 * and resumed in a terminal: the engine's own process idle, in the window the conversation host says shows it
 * (setShownIn), and the terminal's idle too (src/engines/claude/index.js ownProcess, idleProcess). The Supervisor panel's
 * Stop the old process stops the one in the terminal, not the one whose tab is open (src/supervisors/view.js), and the
 * supervisors' stop of an idle process whose window is gone (src/supervisors/window.js) leaves the engine's own process
 * alone while its tab is open and stops it once its window is gone. The engine runs the stand-in program of
 * 96b-engine-claude.js, a stand-in stands for the terminal's claude, and the stop the window is offered records what it
 * is asked to stop. Linux only, as the engine reads /proc. Ids are made up.
 */
const fs = require('fs');
const path = require('path');
const childProcess = require('child_process');
const { boot } = require('../boot');
const { fakePid } = require('../lib/fake-pids');
const { withScansHere } = require('../lib/scan-here');

const checks = async ({ eq, note, tmp, root, wait }) => {
  if (process.platform !== 'linux') { note('Stop the old process with the Claude Code engine\'s rows: the engine reads /proc, so these checks run on Linux only'); return; }
  const C = path.join(root, 'src', 'engines', 'claude');
  const S = require(path.join(C, 'sessions.js'));
  const { createEngine } = require(path.join(C, 'index.js'));
  const { startOf } = require(path.join(C, 'processes.js'));
  const { pidDomain } = require(path.join(C, 'machine.js'));
  const view = require(path.join(root, 'src', 'supervisors', 'view.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const ID = '6f7a8b9c-0d1e-4f2a-8b3c-4d5e6f7a8b9c';
  const until = async (f, ms = 15000, step = 25) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await wait(step); } };
  const kids = [];
  const plainEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !['TERM_PROGRAM', 'TMUX', 'TMUX_PANE', 'STY'].includes(k)));

  const fake = path.join(tmp('stopwin-fake'), 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${fakeProgram.toString()})();\n`);
  const chan = { name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_CHANNEL: 'Fake' } };
  const config = tmp('stopwin-config');
  const sdir = path.join(config, 'sessions');
  fs.mkdirSync(sdir, { recursive: true });
  const cwd = tmp('stopwin-cwd');
  const pdir = path.join(config, 'projects', S.projectName(cwd));
  fs.mkdirSync(pdir, { recursive: true });
  fs.writeFileSync(path.join(pdir, `${ID}.jsonl`), JSON.stringify({ parentUuid: null, cwd, sessionId: ID, version: '2.1.346', entrypoint: 'cli', type: 'user',
    message: { role: 'user', content: 'Hello' }, uuid: '6f7a8b9c-aaaa-4aaa-8aaa-000000000001', timestamp: '2026-12-05T10:00:00.000Z', origin: { kind: 'human' } }) + '\n');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  /* Two minutes on, so that the processes that have done nothing since are idle. */
  const shift = 3 * 60000;
  const e = createEngine({ env, storageDir: tmp('stopwin-store'), channels: () => [chan], log: () => {}, now: () => Date.now() + shift });
  let b = null;
  const subs = [];
  try {
    const c = await e.session(ID, { cwd });
    await c.send('hi');
    const own = c.pid();
    /* The terminal's claude, which resumed the conversation before its tab was opened. */
    const k = childProcess.spawn(process.execPath, ['-e', 'setTimeout(() => {}, 120000)'], { stdio: 'ignore', env: plainEnv });
    kids.push(k);
    fs.writeFileSync(path.join(sdir, `${k.pid}.json`), JSON.stringify({ pid: k.pid, sessionId: ID, cwd, kind: 'interactive', entrypoint: 'cli', status: 'idle',
      startedAt: Date.now() - 10 * 60000, statusUpdatedAt: Date.now() - 10 * 60000, procStart: startOf(k.pid), pidDomain: pidDomain() }));
    const procsNow = async () => ((await e.listSessions({ folders: [cwd] })).find((r) => r.id === ID) || {}).procs || [];
    /* The tab is open in this window: the conversation host names this window's extension host. */
    c.setShownIn([process.pid]);
    const open = await procsNow();
    const GONE = fakePid(1);
    c.setShownIn([GONE]);
    const closed = await procsNow();
    c.setShownIn([process.pid]);
    const ownOpen = open.find((p) => p.kind === 'here') || {}, term = open.find((p) => p.kind === 'terminal') || {};
    const ownClosed = closed.find((p) => p.kind === 'here') || {};
    eq([open.map((p) => [p.pid, p.kind, p.host || 0, p.idle === true]), [ownClosed.host, ownClosed.idle]], [[[k.pid, 'terminal', 0, true], [own, 'here', process.pid, true]], [GONE, true]],
      'the engine lists the terminal\'s process and its own, both idle, its own in the window that shows the conversation');

    /* ── The panel ── */
    {
      const NOW = Date.now();
      const rows = [{ key: 'claude:S1', sourceId: 'claude', sessionId: 'S1', label: 'Claude Code', title: 'Lead desk', open: true, activity: 'stopped', lastActiveAt: NOW - 60000, supervises: true },
        { key: `claude:${ID}`, sourceId: 'claude', sessionId: ID, label: 'Claude Code', title: 'Release notes', open: true, activity: 'stopped', lastActiveAt: NOW - 60000, procs: open }];
      const svc = { sessions: () => rows, titleOf: (key) => (rows.find((r) => r.key === key) || {}).title || '', roomOf: () => [], now: () => NOW,
        state: () => ({ table: { 'claude:S1': { manages: [`claude:${ID}`], names: {}, all: false, since: {} } }, leads: { [`claude:${ID}`]: { lead: 'claude:S1', term: 1 } } }),
        leadOf: () => 'claude:S1', tell: () => {}, send: () => {}, panel: {} };
      const windows = [{ pid: process.pid, name: 'notes', folders: [cwd], sessions: [`claude:${ID}`] }];
      const m = view.model(svc, { sourceId: 'claude', sessionId: 'S1' }, { windows, canStop: true });
      const row = m.groups.flatMap((g) => g.rows).find((x) => x.key === `claude:${ID}`) || {};
      eq([row.processes, row.old && row.old.pid], [2, k.pid], 'with its tab open, Stop the old process stops the process in the terminal, not the one whose tab is open');
    }

    /* ── By itself, in a window ── */
    {
      let made = null;
      b = boot(root, tmp, { config: { 'agentTower.notifications.enabled': false },
        views: (host, o) => { made = require(path.join(root, 'src', 'views.js')).create(host, o); return made; },
        viewOptions: { listWaitMs: 40, refreshMs: 1e9, attentionWarmupMs: 0, attentionBatchMs: 10 } });
      const SUP = 'Sup0001', OPEN = 'Conv0002', SHUT = 'Conv0003';
      /* Last in the open conversation's list, an idle process of a window that is gone: its stop says that the pass has
         looked at the processes before it, the engine's own among them. */
      const witness = { pid: fakePid(2), startedAt: Date.now() - 30 * 60000, kind: 'vscode', label: 'VS Code', host: fakePid(3), idle: true };
      const shutOwn = { ...ownClosed, pid: fakePid(4) }, shutTerm = { ...term, pid: fakePid(5) };
      const conv = (sessionId, title, extra = {}) => ({ sessionId, title, cwd: '/w', lastActiveAt: 1000, running: true, state: 'idle', activity: 'stopped', ...extra });
      const rows = () => [conv(SUP, 'Claude supervisor'), conv(OPEN, 'Release notes', { processes: 3, procs: [ownOpen, term, witness] }),
        conv(SHUT, 'Changelog', { processes: 2, procs: [shutOwn, shutTerm] })];
      const delivered = [], stops = [];
      /* Changelog's window is gone: this window has no tab of it, so its entry does not list it. */
      b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['supervise', 'messages', 'shows', 'sessions'],
        listConversations: async () => rows(), listSessions: async () => ({ sessions: rows(), cursor: null }), onDidChangeSessions: () => ({ dispose() {} }),
        shows: (id) => id !== SHUT, canDeliver: () => true,
        deliverAnswer: async (id, text) => { delivered.push([id, text]); return { outcome: 'submitted' }; },
        madeRequest: () => true });
      subs.push(b.api.onDidChangeAllConversations(() => {}));
      await until(() => made && made._parts.supervisors().service() && made._parts.supervisors().service().sessions().length === 3);
      const sup = made._parts.supervisors();
      const f = made._parts.focus;
      f.sourceId = 'codex'; f.sessionId = SUP;
      await sup.view().act({ type: 'tick', key: `codex:${OPEN}`, on: true });
      await sup.view().act({ type: 'tick', key: `codex:${SHUT}`, on: true });
      /* boot() loads the extension's modules afresh: the stop is offered to the process-stop module the window uses. */
      const fresh = require(path.join(root, 'src', 'supervisors', 'process-stop.js'));
      subs.push(fresh.offer(async (id, p) => { stops.push([id, p.pid]); return { stopped: true, work: [] }; }));
      const listed = !!(await until(() => sup.service().sessions().length === 3, 1));
      const done = await until(() => stops.some(([id]) => id === OPEN) && stops.some(([id]) => id === SHUT), 20000);
      const byId = (id) => stops.filter(([x]) => x === id).map(([, pid]) => pid);
      eq([listed, !!done, byId(OPEN), byId(SHUT)], [true, true, [witness.pid], [shutOwn.pid]],
        'with its tab open, the engine\'s idle process is not stopped by itself, while the idle one of a gone window is; once its window is gone, it is');
      eq(delivered.filter(([id, t]) => id === SUP && /Agent Tower stopped its process pid \d+, .*as it was idle and its window was gone\./.test(t)).length >= 1, true,
        'and the lead is told');
    }
  } finally {
    for (const s of subs) { try { s.dispose(); } catch (_) { /* gone */ } }
    if (b) b.close();
    try { await e.dispose(); } catch (_) { /* gone */ }
    for (const k of kids) { try { k.kill('SIGKILL'); } catch (_) { /* gone */ } }
  }
};

module.exports = withScansHere(checks, ['shells', 'claudeLeftRunning']);
