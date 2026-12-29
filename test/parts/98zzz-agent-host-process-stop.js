// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The supervisors' stop by itself of an idle process whose window is gone (src/supervisors/process-stop.js autoStop),
 * wherever the supervisors' requests are carried out. First the module: of a window and the conversation host that both
 * find such a process, one stops it and the lead is told once; one whose stop failed is not tried by the other; one that
 * cannot be stopped where it was found is left for another to claim; and one the table read anew has busy is left until
 * it is idle again. Then a window booted on the fake VS Code beside a conversation host started in this process, with
 * the fake engine of test/fake-host-engine.js, which lists a conversation's processes as the Claude Code engine does: an
 * idle one in an extension host whose window is gone, and the idle one of the Tower tab this window shows. While the
 * host carries the requests out (src/agent-host/host-supervisors.js), it stops the first with the engine's
 * stopProcess(), tells the lead, and leaves the Tower tab's process alone, and the window stops nothing; once the window
 * carries them out again (src/supervisors/window.js) it stops by itself another such process, as before, and not the one
 * the host stopped. Ids and pids are made up.
 */
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');
const { fakePid } = require('../lib/fake-pids');
const { withScansHere } = require('../lib/scan-here');

const checks = async ({ eq, tmp, root, wait }) => {
  const until = async (f, ms = 15000, step = 25) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const PS = require(path.join(root, 'src', 'supervisors', 'process-stop.js'));
  const windowEntries = require(path.join(root, 'chat', 'src', 'shared', 'window-entries.js'));
  const { ownDomain } = require(path.join(root, 'chat', 'src', 'claude-workplan', 'pythons.js'));
  const AUTO = /Agent Tower stopped its process pid (\d+), .*as it was idle and its window was gone\./;

  /* ── The module ── */
  {
    const NOW = Date.now();
    const OLD = fakePid(1), GONE = fakePid(2), TAB = fakePid(3);
    const old = { pid: OLD, startedAt: NOW - 3600000, kind: 'vscode', label: 'VS Code', host: GONE, idle: true };
    const tab = { pid: TAB, startedAt: NOW - 60000, kind: 'here', label: 'Agent Tower', host: process.pid, idle: true };
    const table = [{ key: 'codex:A1', sourceId: 'codex', sessionId: 'A1', title: 'Port the parser', procs: [old, tab] }];
    /* A folder beside a table, with this process's window entry: the Tower tab's extension host has its window. */
    const folder = () => {
      const dir = path.join(tmp('autostop'), 'supervisors');
      windowEntries.publisher(dir, () => ({ name: 'notes', folders: [], sessions: [] }), { domain: ownDomain() })();
      return dir;
    };
    const told = [];
    const svc = { leadOf: () => 'codex:S1', tell: (l, t) => told.push([l, t]), send: () => {} };
    const stops = [];
    const by = (who, answer = { stopped: true, work: [] }) => async (c, p) => { stops.push([who, c.sessionId, p.pid]); return answer; };

    const dir1 = folder();
    const win = PS.autoStop({ dir: dir1, stop: by('window') }), hostSide = PS.autoStop({ dir: dir1, stop: by('host') });
    await Promise.all([win.run(table, svc), hostSide.run(table, svc)]);
    await hostSide.run(table, svc);
    eq([stops, told.length, told.length && AUTO.test(told[0][1]), fs.readdirSync(path.join(dir1, PS.CLAIMS)).length], [[['window', 'A1', OLD]], 1, true, 1],
      'of a window and the conversation host that both find an idle process whose window is gone, one stops it and the lead is told once; the Tower tab\'s process, whose window is there, is left');

    stops.length = 0;
    const dir2 = folder();
    await PS.autoStop({ dir: dir2, stop: by('window', { stopped: false, reason: 'It has already ended.' }) }).run(table, svc);
    await PS.autoStop({ dir: dir2, stop: by('host') }).run(table, svc);
    eq(stops, [['window', 'A1', OLD]], 'a process whose stop failed is not tried again by the next to carry the requests out');

    stops.length = 0;
    const dir3 = folder();
    await PS.autoStop({ dir: dir3, can: () => false, stop: by('window') }).run(table, svc);
    await PS.autoStop({ dir: dir3, stop: by('host') }).run(table, svc);
    eq(stops, [['host', 'A1', OLD]], 'one that cannot be stopped where it was found is not claimed there, and the other stops it');

    stops.length = 0;
    let busy = true;
    const anew = PS.autoStop({ dir: folder(), stop: by('host'), fresh: async () => [{ ...table[0], procs: [{ ...old, idle: !busy }, tab] }] });
    await anew.run(table, svc);
    const left = stops.length;
    busy = false;
    await anew.run(table, svc);
    eq([left, stops], [0, [['host', 'A1', OLD]]], 'a table that may be some seconds old is read anew before a stop: a process it has busy now is left, and stopped once it is idle again');
  }

  /* ── The conversation host and a window ── */
  {
    const H = (f) => require(path.join(root, 'src', 'agent-host', f));
    const { dirs } = H('dirs.js');
    const { createHost } = H('host.js');
    const remote = H('remote.js');
    const modules = H('modules.js');
    const sourceIds = require(path.join(root, 'src', 'source-ids.js'));
    const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
    const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
    const sid = sourceIds.opencodeId();
    const base = tmp('autostop-host');
    const shared = tmp('autostop-shared');
    const had = process.env.AGENT_TOWER_HOST_HOME;
    process.env.AGENT_TOWER_HOST_HOME = base;
    const d = dirs(base);
    const fake = createFakeEngine();
    let api = null, mods = null, b = null;
    const subs = [];
    const host = createHost({ d, version: 't', log: () => {}, idleHostMs: 60000, actionMs: 1000,
      makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }),
      modules: [(a) => { api = a; mods = modules.create({ engines: ['opencode'], shared, confirmMs: 3000, pollMs: 50, passMs: 150, claimLaterMs: 0,
        verifyMs: 4000, messagePollMs: 100, log: () => {} })(a); return mods; }], runsUnasked: () => false });
    try {
      await host.listen();
      /* Configured by a chat window that is then closed. */
      const chat = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { opencode: { channels: () => [], storageDir: base } } });
      await chat.listSessions();
      await chat.dispose();
      await until(() => api.windows() === 0);
      const S = (await api.create(base, {})).id, C = (await api.create(base, {})).id;
      /* Each gets a first message: a conversation with no message and no window is not one of the user's and is not in
         the host's session table (module-api.js sessions()). */
      for (const id of [S, C]) await api.send(`opencode:${id}`, 'hello');
      const kS = `${sid}:${S}`, kC = `${sid}:${C}`;
      const at = Date.now();
      const OLD = fakePid(11), GONE = fakePid(12), TAB = fakePid(13), WIT = fakePid(14);
      const old = { pid: OLD, startedAt: at - 3600000, kind: 'vscode', label: 'another VS Code window', host: GONE, idle: true };
      const tab = { pid: TAB, startedAt: at - 600000, kind: 'here', label: 'Agent Tower', host: process.pid, idle: true };
      const wit = { pid: WIT, startedAt: at - 1800000, kind: 'vscode', label: 'another VS Code window', host: GONE, idle: true };
      /* The engine lists C's processes once S leads it, as the Claude Code engine lists them (sessions.js processRow). */
      let listed = false;
      const plain = fake.engine.listSessions;
      fake.engine.listSessions = async (o) => (await plain(o)).map((r) => (listed && r.id === C ? { ...r, procs: [old, tab] } : r));
      const hostStops = [];
      fake.engine.stopProcess = async (id, p) => { hostStops.push([id, p.pid]); return { stopped: true, work: [] }; };
      eq([api.canStopProcess(sid), api.canStopProcess('claude-code')], [true, false], 'the host stops a process with the engine of the conversation, where it has stopProcess()');

      let views = null;
      b = boot(root, tmp, { home: shared, config: { 'agentTower.notifications.enabled': false, 'agentTower.chat.runInBackground': true },
        views: (h, o) => { views = require(path.join(root, 'src', 'views.js')).create(h, o); return views; },
        viewOptions: { listWaitMs: 40, refreshMs: 1e9, attentionWarmupMs: 0, attentionBatchMs: 10, messageClaimLaterMs: 0 } });
      /* The window lists the same processes, and one the host does not, once S leads C. */
      const changed = new Set();
      const conv = (sessionId, title, extra = {}) => ({ sessionId, title, cwd: base, lastActiveAt: 1000, running: true, state: 'idle', activity: 'stopped', ...extra });
      const rows = () => [conv(S, 'Supervisor'), conv(C, 'Release notes', listed ? { processes: 3, procs: [old, tab, wit] } : {})];
      const delivered = [];
      b.api.registerSource({ protocol: 1, id: sid, label: 'OpenCode', extensionId: 'xnervwang.agent-tower', features: ['supervise', 'messages', 'shows', 'sessions'],
        listConversations: async () => rows(), listSessions: async () => ({ sessions: rows(), cursor: null }),
        onDidChangeSessions: (fn) => { changed.add(fn); return { dispose: () => changed.delete(fn) }; },
        shows: () => true, canDeliver: () => true, messaging: { generic: true, channels: [] },
        deliverAnswer: async (sessionId, text) => { delivered.push([sessionId, text]); return { outcome: 'submitted' }; },
        madeRequest: () => true });
      subs.push(b.api.onDidChangeAllConversations(() => {}));
      /* boot() loads the extension's modules afresh: the window's chat pages offer the stop to the module it uses. */
      const winStops = [];
      subs.push(require(path.join(root, 'src', 'supervisors', 'process-stop.js')).offer(async (id, p) => { winStops.push([id, p.pid]); return { stopped: true, work: [] }; }));
      await until(() => views && views._parts.supervisors() && views._parts.supervisors().service() && views._parts.supervisors().service().sessions().length === 2);
      const sup = views._parts.supervisors();
      await sup.step();
      await until(() => sup.hostKeeps() && mods.running() && mods.supervisors.service());
      const f = views._parts.focus;
      f.sourceId = sid; f.sessionId = S;
      await sup.view().act({ type: 'tick', key: kC, on: true });
      const hsvc = mods.supervisors.service();
      const led = await until(() => hsvc.leadOf(kC) === kS);
      eq([sup.hostKeeps(), mods.running(), !!led], [true, true, true], 'the window asks the host to carry the requests out, and S leads C there');

      listed = true;
      for (const fn of changed) fn();
      /* The host reads the engines' list again in the background every few seconds; here at once. */
      await api.relist();
      await until(() => hostStops.length > 0);
      const toldS = await until(() => api.events(`opencode:${S}`, 0).events.filter((e) => e.type === 'userMessage').map((e) => e.text).find((t) => AUTO.test(t)));
      /* The window's table has the processes now, and a pass of the window has looked at it since. */
      await until(() => ((sup.service().sessions().find((c) => c.key === kC) || {}).procs || []).length === 3);
      const seen = sup.service().sessions();
      await until(() => sup.service().sessions() !== seen, 10000);
      const seen2 = sup.service().sessions();
      await until(() => sup.service().sessions() !== seen2, 10000);
      eq([hostStops, !!toldS && Number(AUTO.exec(toldS)[1]), winStops], [[[C, OLD]], OLD, []],
        'while the host carries the requests out, it stops the idle process whose window is gone with the engine\'s stopProcess() and tells the lead; it leaves the Tower tab\'s process, and the window stops nothing');

      b.control.state.config['agentTower.chat.runInBackground'] = false;
      await sup.step();
      await until(() => !sup.hostKeeps() && !mods.running());
      await until(() => winStops.length > 0);
      const toldW = await until(() => delivered.filter(([id, t]) => id === S && AUTO.test(t)).map(([, t]) => Number(AUTO.exec(t)[1]))[0]);
      eq([sup.hostKeeps(), winStops, toldW, hostStops.length], [false, [[C, WIT]], WIT, 1],
        'once the window carries them out again, it stops by itself an idle process whose window is gone and tells the lead, as before, and not the one the host stopped');
    } finally {
      for (const s of subs) { try { s.dispose(); } catch (_) { /* gone */ } }
      if (b) b.close();
      await host.close({});
      if (had === undefined) delete process.env.AGENT_TOWER_HOST_HOME; else process.env.AGENT_TOWER_HOST_HOME = had;
    }
  }
};

module.exports = withScansHere(checks, ['sessions']);
