// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A window that reloads and puts a chat tab back without building its page (agentTower.chat.loadRestoredTabs off, the
 * tab not in front) still has the conversation, so the conversation host's own program of it is not an old process
 * whose window is gone (src/supervisors/process-stop.js windowless). Until the tab is clicked its page never attaches,
 * and the row's own process goes on naming the extension host of the window before the reload, which has no entry
 * now; the new window's entry lists the conversation, as src/supervisors/window.js writes it from the window's tabs.
 *
 * First the module, on rows and entries made up here: the engine's own process (kind 'here') of a conversation a live
 * entry lists has a window whatever extension host it names, a process another extension host drives (kind 'vscode')
 * does not, and the stop by itself (autoStop) leaves the first and stops it once no entry lists the conversation.
 * Then the conversation host with the engine of 96b-engine-claude.js on its stand-in program, as in
 * 98zzz-agent-host-claude-autostop.js: a conversation a window showed, which a terminal's claude has open too, both
 * idle; the window reloads with the tab back but not drawn; the host neither stops the program nor tells the lead, also
 * long after the processes have been idle; the tab is clicked, its page attaches to the same program and a message goes
 * through it; once that window goes too, the host stops the program and tells the lead once. The terminal stand-in is
 * named by a session record, which needs /proc, so that half runs on Linux only. Ids are made up.
 */
const fs = require('fs');
const path = require('path');
const childProcess = require('child_process');
const { fakePid } = require('../lib/fake-pids');
const { withScansHere } = require('../lib/scan-here');

const checks = async ({ eq, bad, note, tmp, root, wait }) => {
  const PS = require(path.join(root, 'src', 'supervisors', 'process-stop.js'));
  const windowEntries = require(path.join(root, 'chat', 'src', 'shared', 'window-entries.js'));
  const { ownDomain } = require(path.join(root, 'chat', 'src', 'claude-workplan', 'pythons.js'));
  const domain = ownDomain();
  const AUTO = /Agent Tower stopped its process pid (\d+), started [^,]+, in an extension host whose window is gone, as it was idle and its window was gone\./;

  /* ── The module ── */
  {
    const NOW = Date.UTC(2026, 11, 3, 9, 0, 0);
    const K = '3b9c1d2e-4f50-4a61-8b72-93c4d5e6f708', OTHER = '3b9c1d2e-4f50-4a61-8b72-93c4d5e6f709';
    const OLD_HOST = fakePid(1), SHOWN = fakePid(2);
    const own = { pid: fakePid(3), startedAt: NOW - 600000, kind: 'here', label: 'Agent Tower', host: OLD_HOST, idle: true };
    const term = { pid: fakePid(4), startedAt: NOW - 300000, kind: 'terminal', label: 'a terminal' };
    const driven = { pid: fakePid(5), startedAt: NOW - 900000, kind: 'vscode', label: 'VS Code', host: OLD_HOST, idle: true };
    const listing = [{ pid: SHOWN, name: 'notes', folders: ['/w/notes'], sessions: [K] }];
    const elsewhere = [{ pid: SHOWN, name: 'notes', folders: ['/w/notes'], sessions: [OTHER] }];
    eq([PS.windowless(own, listing, K), PS.windowless(own, elsewhere, K), PS.windowless(own, listing), PS.windowless(own, [], K), PS.windowless(driven, listing, K)],
      [false, true, true, true, true],
      'the engine\'s own process of a conversation a live window lists has a window, whatever extension host it names; with no window listing it, or none named, it is one whose window is gone, and a process another extension host drives is that host\'s alone');
    eq([PS.describe(own, listing, K), PS.describe(own, elsewhere, K)],
      [`pid ${own.pid}, started 2026-12-03 08:50 UTC, in Agent Tower`, `pid ${own.pid}, started 2026-12-03 08:50 UTC, in an extension host whose window is gone`],
      'it is described where its row says it runs, and as one whose window is gone only when no window lists its conversation');
    eq([PS.oldOne([term, own], listing, K).pid, PS.oldOne([term, own], elsewhere, K).pid, PS.oldOne([driven, own], listing, K).pid],
      [term.pid, own.pid, driven.pid],
      'the Stop the old process button picks a process whose window is gone, which the engine\'s own process is not while a window lists the conversation; else the one that started first');

    /* The stop by itself reads the entries beside the table: this process stands for the window that came back, and the
       row's own process names an extension host that has none. */
    const dir = path.join(tmp('autostop-restored-module'), 'supervisors');
    windowEntries.publisher(dir, () => ({ name: 'notes', folders: ['/w/notes'], sessions: [K] }), { domain })();
    const stops = [], told = [];
    const svc = { leadOf: () => OTHER, tell: (l, t) => told.push(t), send: () => {} };
    const row = { key: K, sessionId: K, title: 'Release notes', procs: [own, term] };
    const auto = PS.autoStop({ dir, log: () => {}, stop: async (c, p) => { stops.push(p.pid); return { stopped: true, work: [] }; } });
    await auto.run([row], svc);
    eq([stops, told.length], [[], 0], 'while a live window lists the conversation, its idle own process is not stopped beside the terminal\'s, and its lead hears nothing');
    windowEntries.withdraw(dir, process.pid, domain);
    await auto.run([row], svc);
    eq([stops, told.length, told.length && Number((AUTO.exec(told[0]) || [])[1])], [[own.pid], 1, own.pid],
      'once no window lists it, the same process is stopped by itself, once, and its lead is told it was idle and its window was gone');
  }

  /* ── The conversation host ── */
  if (process.platform !== 'linux') { note('the host\'s own Claude Code program of a tab a reloaded window put back: the terminal stand-in needs /proc, so this runs on Linux only'); return; }
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const { createRunners } = H('runners.js');
  const remote = H('remote.js');
  const modules = H('modules.js');
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const { createSessionManager } = require(path.join(root, 'chat', 'src', 'host', 'session-manager.js'));
  const { projectName } = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const { startOf } = require(path.join(root, 'src', 'engines', 'claude', 'processes.js'));
  const { pidDomain } = require(path.join(root, 'src', 'engines', 'claude', 'machine.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const until = async (f, ms = 15000, step = 50) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const alive = (pid) => { try { const s = fs.readFileSync(`/proc/${pid}/stat`, 'latin1'); return s.slice(s.lastIndexOf(')') + 2)[0] !== 'Z'; } catch (_) { return false; } };

  const fake = path.join(tmp('restored-claude-fake'), 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${fakeProgram.toString()})();\n`);
  const chan = { name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_CHANNEL: 'Fake' } };
  const config = tmp('restored-claude-config');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const plainEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !['TERM_PROGRAM', 'TMUX', 'TMUX_PANE', 'STY'].includes(k)));
  const cwd = tmp('restored-claude-cwd');
  const proj = path.join(config, 'projects', projectName(cwd));
  fs.mkdirSync(proj, { recursive: true });
  fs.mkdirSync(path.join(config, 'sessions'), { recursive: true });
  const base = tmp('restored-claude-host');
  const shared = tmp('restored-claude-shared');
  const sdir = path.join(shared, 'supervisors');
  const d = dirs(base);
  const hostLog = [];
  const runners = createRunners({ d, node: process.execPath, log: (l) => hostLog.push(l) });
  /* The engine's clock for idle times (index.js idleProcess, ownIdle), moved on to make the processes idle. */
  let shift = 0;
  let api = null, mods = null;
  /* The host's passes run only when this check asks for one (passMs); a conversation no window shows goes on far
     longer than the check, and so does its program. */
  const host = createHost({ d, version: 't', log: (l) => hostLog.push(l), runners, idleConversationMs: 600000, idleHostMs: 600000,
    makeBackend: () => createRouter({ engines: { claude: { channels: () => [chan], env, storageDir: tmp('restored-claude-store'), spawn: runners.spawn,
      log: (l) => hostLog.push(l), idleStopMs: 600000, now: () => Date.now() + shift } } }),
    modules: [(a) => { api = a; mods = modules.create({ engines: ['claude'], shared, confirmMs: 3000, pollMs: 50, passMs: 1e9, claimLaterMs: 0,
      verifyMs: 4000, messagePollMs: 100, log: (l) => hostLog.push(l) })(a); return mods; }], runsUnasked: () => false });
  await host.listen();
  const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { claude: { channels: () => [chan], storageDir: base } } });
  const manager = createSessionManager({ makeConversation: ({ id }) => w.session(id), goesOn: () => true, log: () => {} });
  const link = remote.connectWindow({ dirs: d, version: 't', reconnectMs: 100 });
  const kids = [];
  const windowsNow = () => windowEntries.others(sdir, { self: -1, domain });
  const transcript = (id) => fs.writeFileSync(path.join(proj, `${id}.jsonl`), JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'hello' }] },
    uuid: `${id.slice(0, 24)}000000000001`, parentUuid: null, timestamp: new Date().toISOString(), cwd, sessionId: id }) + '\n');
  /* A terminal's claude that has conversation `id` open: a session record names it, idle for ten minutes. */
  const terminal = (id) => {
    const k = childProcess.spawn(process.execPath, ['-e', 'setTimeout(() => {}, 120000)'], { stdio: 'ignore', env: plainEnv });
    kids.push(k);
    fs.writeFileSync(path.join(config, 'sessions', `${k.pid}.json`), JSON.stringify({ pid: k.pid, sessionId: id, cwd, kind: 'interactive', entrypoint: 'cli', status: 'idle',
      startedAt: Date.now() - 60000, statusUpdatedAt: Date.now() - 10 * 60000, procStart: startOf(k.pid), pidDomain: pidDomain() }));
    return k.pid;
  };
  const evs = (hk) => ((api.events(hk, 0) || { events: [] }).events || []).map((e) => (e && e.ev ? e.ev : e));
  const userTexts = (hk) => evs(hk).filter((e) => e && e.type === 'userMessage').map((e) => String(e.text || ''));
  const turnEnds = (hk) => evs(hk).filter((e) => e && e.type === 'turnEnd').length;
  const rowOf = (id) => api.sessions().find((r) => r.sessionId === id) || {};
  const ownOf = (id) => (rowOf(id).procs || []).find((p) => p.kind === 'here') || null;
  const stopLines = () => hostLog.filter((l) => /^supervisors: the old process \d+ of .* was stopped$/.test(l));
  const claims = () => { try { return fs.readdirSync(path.join(sdir, PS.CLAIMS)).length; } catch (_) { return 0; } };
  /* The page of C's tab in a window: opened, attached and given its history, as a chat tab's page is once VS Code
     builds it. */
  const page = async (C) => {
    const r = await manager.open(C);
    if (!r.ok) throw new Error(`the manager could not open ${C}: ${r.error}`);
    const panel = { name: 'tab' };
    manager.attach(C, panel);
    const conv = r.entry.conversation;
    await conv.history();
    const seen = [];
    conv.on((ev) => seen.push(ev));
    return { panel, conv, seen };
  };
  try {
    /* The window before the reload is this process: its entry lists C, whose tab shows it and sends it a message. The
       lead S runs in the host with no window. */
    const C = (await w.createSession(cwd, {})).id;
    transcript(C);
    const kC0 = api.sessionKeyOf(`claude:${C}`);
    const before = windowEntries.publisher(sdir, () => ({ name: 'notes', folders: [cwd], sessions: [kC0] }), { domain });
    before();
    const tab = await page(C);
    manager.send(C, 'hello');
    await until(() => tab.seen.some((e) => e.type === 'turnEnd'), 20000);
    const rec = host.records.get(`claude:${C}`);
    const S = '5e1f2a3b-4c5d-4e6f-8a70-91b2c3d4e5f6';
    transcript(S);
    await api.open(S);
    const hS = `claude:${S}`;
    const r0 = await api.deliver(hS, 'hi');
    if (r0.outcome !== 'submitted') throw new Error(`${S} did not take a message: ${r0.outcome} ${r0.reason || ''}`);
    await until(() => turnEnds(hS) > 0, 20000);
    const kS = api.sessionKeyOf(hS), kC = kC0;
    const ran = await link.module('modules.run', { on: true });
    const svc = await until(() => mods.supervisors.service());
    const t = svc.panel.tick(kS, kC, true);
    const led = await until(() => svc.leadOf(kC) === kS);
    eq([ran && ran.running, t && t.outcome, !!led], [true, 'ticked', true], 'the host carries the supervisors\' requests out, and S leads C');

    /* A terminal's claude has C open too, and both processes have been idle long enough. */
    const termC = terminal(C);
    shift = 3 * 60000;
    const ownC = rec.conv.pid();
    await api.relist();
    const shown = ownOf(C);
    await mods.supervisors.pass();
    eq([shown && shown.pid, shown && shown.host, shown && shown.idle, (rowOf(C).procs || []).length, rec.conv.running(), stopLines().length],
      [ownC, process.pid, true, 2, true, 0], 'while the window shows C, its own process names that window and is not stopped beside the terminal\'s');

    /* The window reloads: the page goes with the extension host, and the new window puts C's tab back without building
       its page, so nothing attaches; its entry, under the new extension host's pid, lists C. */
    manager.detach(C, tab.panel);
    await until(() => rec.clients.size === 0);
    windowEntries.withdraw(sdir, process.pid, domain);
    const next = childProcess.spawn(process.execPath, ['-e', 'setTimeout(() => {}, 120000)'], { stdio: 'ignore' });
    kids.push(next);
    const after = windowEntries.publisher(sdir, () => ({ name: 'notes', folders: [cwd], sessions: [kC] }), { pid: next.pid, domain });
    after();
    shift += 3 * 60000;
    await api.relist();
    const back = ownOf(C);
    const wins = windowsNow();
    await mods.supervisors.pass();
    eq([rec.clients.size, back && back.pid, back && back.host, back && back.idle, wins.map((x) => [x.pid, x.sessions]), PS.windowless(back, wins), PS.windowless(back, wins, kC)],
      [0, ownC, process.pid, true, [[next.pid, [kC]]], true, false],
      'after the reload no page of C is attached and its own process, idle, still names the extension host from before, which has no entry; the new window\'s entry lists C, so the process has a window');
    eq([rec.conv.running(), alive(ownC), alive(termC), stopLines().length, claims(), userTexts(hS).filter((x) => AUTO.test(x)).length],
      [true, true, true, 0, 0, 0],
      'the host does not stop C\'s program as an old one whose window is gone, nor claim it, and C\'s lead hears nothing');

    /* Much later still, with the tab never clicked, the same holds. */
    shift += 10 * 60000;
    await api.relist();
    await mods.supervisors.pass();
    eq([rec.conv.running(), rec.conv.pid(), stopLines().length, userTexts(hS).filter((x) => AUTO.test(x)).length], [true, ownC, 0, 0],
      'nor long after, while the tab is still there');

    /* The tab is clicked: its page is built and attaches to the same program, and a message goes through it. */
    const clicked = await page(C);
    await until(() => rec.clients.size === 1);
    const had = turnEnds(`claude:${C}`);
    manager.send(C, 'again');
    const ended = await until(() => clicked.seen.some((e) => e.type === 'turnEnd'), 20000);
    eq([rec.clients.size, rec.conv.pid(), !!ended, turnEnds(`claude:${C}`) > had, alive(termC)], [1, ownC, true, true, true],
      'once the tab is clicked its page attaches to the program that ran all along, and a message sent from it is answered there');

    /* That window goes too, with no window left that has C: the host stops C's program as an old one, and tells S once. */
    manager.detach(C, clicked.panel);
    await until(() => rec.clients.size === 0);
    windowEntries.withdraw(sdir, next.pid, domain);
    shift += 3 * 60000;
    await api.relist();
    const gone = ownOf(C);
    eq([gone && gone.pid, gone && gone.idle, PS.windowless(gone, windowsNow(), kC)], [ownC, true, true], 'once no window has C, its idle own process is one whose window is gone');
    await mods.supervisors.pass();
    const toldS = await until(() => { const l = userTexts(hS).filter((x) => AUTO.test(x)); return l.length ? l : null; }) || [];
    eq([rec.conv.running(), alive(ownC), alive(termC), stopLines().length, claims(), toldS.length, toldS.length && Number(AUTO.exec(toldS[0])[1])],
      [false, false, true, 1, 1, 1, ownC],
      'the host then stops C\'s program once and tells S it was idle and its window was gone; the terminal\'s claude goes on');
  } catch (e) {
    bad(`the host's own program of a tab a reloaded window put back: ${(e && e.stack) || e}; host log: ${hostLog.slice(-8).join(' | ').slice(0, 1200)}`);
  } finally {
    for (const k of kids) { try { k.kill('SIGKILL'); } catch (_) { /* gone */ } }
    try { link.dispose(); } catch (_) { /* gone */ }
    await w.dispose();
    await host.close({});
    await wait(300);
  }
};

module.exports = withScansHere(checks, ['shells', 'claudeLeftRunning']);
