// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The supervisors' stop by itself of the conversation host's own Claude Code program once the window that showed it is
 * gone (src/engines/claude/index.js setShownIn and ownProcess, src/supervisors/process-stop.js autoStop, which
 * src/agent-host/host-supervisors.js runs after each pass). A conversation the host runs for a window's tab, which a
 * terminal's claude has open as well, both idle: while the window shows it, its row's own process names that window's
 * extension host, which has its window, and nothing is stopped. Once the window has gone, the row still names that
 * extension host, so the process counts as one whose window is gone; just after the window left it is not idle yet, as
 * for a window that reloads, and once it is, the host stops it once with the engine's
 * stopProcess(), tells the conversation's lead, and leaves the terminal's process running; another that finds it then
 * does not stop it again, and with one process left nothing more is stopped. A program the host runs for a
 * conversation no window has shown, and one it starts again after the window has gone, name no window and are not
 * stopped. The engine runs the stand-in program of 96b-engine-claude.js and its clock is moved on to make the processes
 * idle; a terminal's claude is a stand-in named by a session record, which needs /proc, so this runs on Linux only. The
 * window is a backend in this process, whose extension host is this process. Ids are made up.
 */
const fs = require('fs');
const path = require('path');
const childProcess = require('child_process');
const { withScansHere } = require('../lib/scan-here');

const checks = async ({ eq, bad, note, tmp, root, wait }) => {
  if (process.platform !== 'linux') { note('the host\'s stop of its own idle Claude Code program whose window is gone: the terminal stand-in needs /proc, so this runs on Linux only'); return; }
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
  const PS = require(path.join(root, 'src', 'supervisors', 'process-stop.js'));
  const windowEntries = require(path.join(root, 'chat', 'src', 'shared', 'window-entries.js'));
  const { ownDomain } = require(path.join(root, 'chat', 'src', 'claude-workplan', 'pythons.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const until = async (f, ms = 15000, step = 50) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const alive = (pid) => { try { const s = fs.readFileSync(`/proc/${pid}/stat`, 'latin1'); return s.slice(s.lastIndexOf(')') + 2)[0] !== 'Z'; } catch (_) { return false; } };
  const AUTO = /Agent Tower stopped its process pid (\d+), started [^,]+, in an extension host whose window is gone, as it was idle and its window was gone\./;

  const fake = path.join(tmp('autostop-claude-fake'), 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${fakeProgram.toString()})();\n`);
  const chan = { name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_CHANNEL: 'Fake' } };
  const config = tmp('autostop-claude-config');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const plainEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !['TERM_PROGRAM', 'TMUX', 'TMUX_PANE', 'STY'].includes(k)));
  const cwd = tmp('autostop-claude-cwd');
  const proj = path.join(config, 'projects', projectName(cwd));
  fs.mkdirSync(proj, { recursive: true });
  fs.mkdirSync(path.join(config, 'sessions'), { recursive: true });
  const base = tmp('autostop-claude-host');
  const shared = tmp('autostop-claude-shared');
  const sdir = path.join(shared, 'supervisors');
  const d = dirs(base);
  const hostLog = [];
  const runners = createRunners({ d, node: process.execPath, log: (l) => hostLog.push(l) });
  /* The engine's clock for idle times (index.js idleProcess, ownIdle), moved on once every process has had its turn. */
  let shift = 0;
  let api = null, mods = null;
  /* The host's passes run only when this test asks for one (passMs); a conversation no window shows goes on far longer
     than the check, and so does its program. */
  const host = createHost({ d, version: 't', log: (l) => hostLog.push(l), runners, idleConversationMs: 600000, idleHostMs: 600000,
    makeBackend: () => createRouter({ engines: { claude: { channels: () => [chan], env, storageDir: tmp('autostop-claude-store'), spawn: runners.spawn,
      log: (l) => hostLog.push(l), idleStopMs: 600000, now: () => Date.now() + shift } } }),
    modules: [(a) => { api = a; mods = modules.create({ engines: ['claude'], shared, confirmMs: 3000, pollMs: 50, passMs: 1e9, claimLaterMs: 0,
      verifyMs: 4000, messagePollMs: 100, log: (l) => hostLog.push(l) })(a); return mods; }], runsUnasked: () => false });
  await host.listen();
  const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { claude: { channels: () => [chan], storageDir: base } } });
  const manager = createSessionManager({ makeConversation: ({ id }) => w.session(id), goesOn: () => true, log: () => {} });
  const link = remote.connectWindow({ dirs: d, version: 't', reconnectMs: 100 });
  const kids = [];
  const domain = ownDomain();
  /* The window's entry beside the supervisors' table, as src/supervisors/window.js writes it: its extension host is
     this process. */
  const showWindow = windowEntries.publisher(sdir, () => ({ name: 'notes', folders: [cwd], sessions: [] }), { domain });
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
  /* A conversation the host opens and gives a message, with no window: it runs a turn in its program. */
  const inHost = async (id) => {
    transcript(id);
    await api.open(id);
    const hk = `claude:${id}`;
    const had = turnEnds(hk);
    const r = await api.deliver(hk, 'hi');
    if (r.outcome !== 'submitted') throw new Error(`${id} did not take a message: ${r.outcome} ${r.reason || ''}`);
    await until(() => turnEnds(hk) > had, 20000);
    return hk;
  };
  const rowOf = (id) => api.sessions().find((r) => r.sessionId === id) || {};
  const ownOf = (id) => (rowOf(id).procs || []).find((p) => p.kind === 'here') || null;
  const stopLines = () => hostLog.filter((l) => /^supervisors: the old process \d+ of .* was stopped$/.test(l));
  const claims = () => { try { return fs.readdirSync(path.join(sdir, PS.CLAIMS)).length; } catch (_) { return 0; } };
  try {
    /* The window shows C in a tab, which sends it a message; the lead S and D, which no window shows, run in the host. */
    showWindow();
    const C = (await w.createSession(cwd, {})).id;
    transcript(C);
    const r = await manager.open(C);
    if (!r.ok) throw new Error(`the manager could not open ${C}: ${r.error}`);
    const panel = { name: 'tab' };
    manager.attach(C, panel);
    const conv = r.entry.conversation;
    await conv.history();
    const seen = [];
    conv.on((ev) => seen.push(ev));
    manager.send(C, 'hello');
    await until(() => seen.some((e) => e.type === 'turnEnd'), 20000);
    const rec = host.records.get(`claude:${C}`);
    const S = '7d1e2f3a-4b5c-4d6e-8f70-81a2b3c4d5e6', D = '7d1e2f3a-4b5c-4d6e-8f70-81a2b3c4d5e7';
    const hS = await inHost(S);
    const hD = await inHost(D);
    const kS = api.sessionKeyOf(hS), kC = api.sessionKeyOf(`claude:${C}`);
    /* A window asks the host to carry the supervisors' requests out, and S leads C. */
    const ran = await link.module('modules.run', { on: true });
    const svc = await until(() => mods.supervisors.service());
    const t = svc.panel.tick(kS, kC, true);
    const led = await until(() => svc.leadOf(kC) === kS);
    eq([ran && ran.running, t && t.outcome, !!led], [true, 'ticked', true], 'the host carries the supervisors\' requests out, and S leads C');

    /* A terminal's claude has C open, and another D; then every process has been idle for long enough. */
    const termC = terminal(C), termD = terminal(D);
    shift = 3 * 60000;
    const ownC = rec.conv.pid(), ownD = host.records.get(hD).conv.pid();
    await api.relist();
    const shown = ownOf(C);
    await mods.supervisors.pass();
    eq([shown && shown.pid, shown && shown.host, shown && shown.idle, (rowOf(C).procs || []).length, PS.windowless(shown, windowsNow()), rec.conv.running(), stopLines().length],
      [ownC, process.pid, true, 2, false, true, 0],
      'while the window shows C, its row\'s own process names that window\'s extension host, which has its window, so it is not stopped though it is idle beside the terminal\'s');

    /* The window goes: its tab detaches and its entry is withdrawn, as when VS Code closes it. Just after, the window may
       be one that reloads, so C's own process is not idle yet and is left. */
    manager.detach(C, panel);
    await until(() => rec.clients.size === 0);
    windowEntries.withdraw(sdir, process.pid, domain);
    await api.relist();
    const left = ownOf(C);
    await mods.supervisors.pass();
    eq([left && left.pid, left && left.host, PS.windowless(left, windowsNow()), !!left && left.idle === true, rec.conv.running(), stopLines().length],
      [ownC, process.pid, true, false, true, 0],
      'once the window has gone, C\'s own process still names the extension host of the window that showed it, which has no window now; just after it left the process is not idle, as for a window that reloads, and is not stopped');

    /* As long again as a process takes to be idle. */
    shift += 3 * 60000;
    await api.relist();
    const gone = ownOf(C), table = api.sessions(), ownOfD = ownOf(D);
    eq([gone && gone.pid, gone && gone.host, gone && gone.idle, PS.windowless(gone, windowsNow()), ownOfD && ownOfD.pid, !!ownOfD && 'host' in ownOfD, PS.windowless(ownOfD, windowsNow())],
      [ownC, process.pid, true, true, ownD, false, false],
      'once its window has been gone as long as a process takes to be idle, C\'s own process is idle and its window gone; D\'s, which no window showed, names none');

    await mods.supervisors.pass();
    const toldS = await until(() => { const l = userTexts(hS).filter((x) => AUTO.test(x)); return l.length ? l : null; }) || [];
    eq([rec.conv.running(), alive(ownC), alive(termC), stopLines().length, claims(), toldS.length, toldS.length && Number(AUTO.exec(toldS[0])[1]),
      host.records.get(hD).conv.running() && host.records.get(hD).conv.pid(), alive(termD)],
    [false, false, true, 1, 1, 1, ownC, ownD, true],
    'the host stops C\'s own program, whose window is gone, once, with the engine\'s stopProcess(), and tells C\'s lead; the terminal\'s claude goes on, and D\'s program, which no window showed, is left');

    /* Another that carries the requests out and finds the same process (a window, as src/supervisors/window.js runs it)
       does not stop it again; nor does the host's next pass, with only the terminal's process left. */
    const otherStops = [], otherLog = [];
    await PS.autoStop({ dir: sdir, log: (l) => otherLog.push(l), stop: async (c, p) => { otherStops.push(p.pid); return { stopped: true, work: [] }; } })
      .run(table, { leadOf: () => kS, tell: () => {}, send: () => {} });
    await api.relist();
    const remaining = (rowOf(C).procs || []).map((p) => [p.pid, p.kind === 'here']);
    await mods.supervisors.pass();
    eq([otherStops, otherLog.some((l) => l.includes(`${ownC}`) && l.includes('has claimed it')), remaining, stopLines().length, userTexts(hS).filter((x) => AUTO.test(x)).length, alive(termC)],
      [[], true, [[termC, false]], 1, 1, true],
      'another that finds the process the host stopped leaves it, as the host claimed it; with the terminal\'s process alone left, the next pass stops nothing and the lead is told once');

    /* C's program started again with no window showing it, once the terminal's claude has ended (the engine starts none
       while a terminal has the conversation open), and then a terminal's claude opens C again: a program no window
       showed names none, and is not stopped. */
    /* Ended once Node has reaped it: until then it is a zombie, which the engine's kill(pid, 0) still counts as alive, so
       the start below would find the conversation open in a terminal. */
    const ends = kids.filter((x) => x.pid === termC).map((k) => (k.exitCode === null && k.signalCode === null ? new Promise((r) => k.once('exit', r)) : null));
    for (const k of kids.filter((x) => x.pid === termC)) k.kill('SIGKILL');
    await Promise.all(ends);
    await rec.conv.start();
    const again = await until(() => (rec.conv.running() ? rec.conv.pid() : 0), 10000);
    const termC2 = terminal(C);
    await api.relist();
    const restarted = ownOf(C);
    await mods.supervisors.pass();
    eq([!!again && again !== ownC, restarted && restarted.pid === again, !!restarted && 'host' in restarted, (rowOf(C).procs || []).length, PS.windowless(restarted, windowsNow()),
      rec.conv.running() && rec.conv.pid() === again, alive(termC2), stopLines().length],
    [true, true, false, 2, false, true, true, 1],
    'C\'s program started again after its window had gone names no window, so it is not stopped beside the terminal\'s');
  } catch (e) {
    bad(`the host's stop of its own idle program whose window is gone: ${(e && e.stack) || e}; host log: ${hostLog.slice(-8).join(' | ').slice(0, 1200)}`);
  } finally {
    for (const k of kids) { try { k.kill('SIGKILL'); } catch (_) { /* gone */ } }
    try { link.dispose(); } catch (_) { /* gone */ }
    await w.dispose();
    await host.close({});
    await wait(300);
  }
};

module.exports = withScansHere(checks, ['shells', 'claudeLeftRunning']);
