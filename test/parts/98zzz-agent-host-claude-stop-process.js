// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation in the conversation host, as Stop the old process needs it (src/agent-host/host.js
 * noteState, src/engines/claude/index.js setShownIn and stopProcess): while a tab shows the conversation, the session
 * row's own process names the extension host of that tab's window, and still that one once the tab is closed, so that
 * the process is found once that window is gone; and a window stops another process that has the conversation open through the host, as
 * chat/index.js offers it (chat/src/host/claude-process-stop.js). The window side and the host run in this process,
 * the engine against the stand-in program of 96b-engine-claude.js. The stand-in for a terminal's claude needs /proc,
 * so that part runs on Linux only. Ids are made up.
 */
const fs = require('fs');
const path = require('path');
const childProcess = require('child_process');
const { withScansHere } = require('../lib/scan-here');

const checks = async ({ eq, bad, note, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const { createRunners } = H('runners.js');
  const remote = H('remote.js');
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const { createSessionManager } = require(path.join(root, 'chat', 'src', 'host', 'session-manager.js'));
  const { projectName } = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const { startOf } = require(path.join(root, 'src', 'engines', 'claude', 'processes.js'));
  const { pidDomain } = require(path.join(root, 'src', 'engines', 'claude', 'machine.js'));
  const PS = require(path.join(root, 'src', 'supervisors', 'process-stop.js'));
  const { offerClaudeStop } = require(path.join(root, 'chat', 'src', 'host', 'claude-process-stop.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const until = async (f, ms = 10000, step = 50) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const alive = (pid) => { try { const s = fs.readFileSync(`/proc/${pid}/stat`, 'latin1'); return s.slice(s.lastIndexOf(')') + 2)[0] !== 'Z'; } catch (_) { return false; } };

  const fake = path.join(tmp('host-stop-fake'), 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${fakeProgram.toString()})();\n`);
  const chan = { name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_CHANNEL: 'Fake' } };
  const config = tmp('host-stop-config');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const cwd = tmp('host-stop-cwd');
  const base = tmp('host-stop');
  const d = dirs(base);
  const hostLog = [];
  const runners = createRunners({ d, node: process.execPath, log: (l) => hostLog.push(l) });
  /* The program of a conversation no window shows goes on far longer than the check. */
  const host = createHost({ d, version: 't', log: (l) => hostLog.push(l), runners, idleConversationMs: 600000, idleHostMs: 600000,
    makeBackend: () => createRouter({ engines: { claude: { channels: () => [chan], env, storageDir: tmp('host-stop-store'), spawn: runners.spawn, log: () => {}, idleStopMs: 600000 } } }) });
  await host.listen();
  const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { claude: { channels: () => [chan], storageDir: base } } });
  const manager = createSessionManager({ makeConversation: ({ id }) => w.session(id), goesOn: () => true, log: () => {} });
  const kids = [];
  let offered = null;
  const ownOf = async (id) => (((await w.listSessions({ folders: [cwd] })).find((r) => r.id === id) || {}).procs || []).find((p) => p.kind === 'here') || null;
  try {
    const made = await w.createSession(cwd, {});
    const id = made.id;
    const proj = path.join(config, 'projects', projectName(cwd));
    fs.mkdirSync(proj, { recursive: true });
    fs.writeFileSync(path.join(proj, `${id}.jsonl`), JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'hello' }] },
      uuid: '00000000-0000-4000-8000-000000000301', parentUuid: null, timestamp: new Date().toISOString(), cwd, sessionId: id }) + '\n');
    const r = await manager.open(id);
    if (!r.ok) throw new Error(`the manager could not open ${id}: ${r.error}`);
    const panel = { name: 'tab' };
    manager.attach(id, panel);
    const conv = r.entry.conversation;
    await conv.history();
    const seen = [];
    conv.on((ev) => seen.push(ev));
    manager.send(id, 'hello');
    await until(() => seen.some((e) => e.type === 'turnEnd'), 20000);
    const rec = host.records.get(`claude:${id}`);
    const shown = await until(() => ownOf(id));
    manager.detach(id, panel);
    await until(() => rec && rec.clients.size === 0);
    const closed = await ownOf(id);
    eq([!!rec && typeof rec.conv.setShownIn, shown && shown.host, closed && closed.host, closed && closed.pid === shown.pid], ['function', process.pid, process.pid, true],
      'while its tab is open, the row\'s own process names the extension host of the tab\'s window (the host is told which windows show it), and still that one once the tab is closed, the last window that showed its program');

    if (process.platform !== 'linux') { note('a window stopping a process through the conversation host: the stand-in needs /proc, so this runs on Linux only'); return; }
    offered = offerClaudeStop({ engine: () => w.engine('claude') });
    const can = await until(() => PS.available(), 5000);
    const k = childProcess.spawn(process.execPath, ['-e', 'setTimeout(() => {}, 120000)'], { stdio: 'ignore' });
    kids.push(k);
    fs.mkdirSync(path.join(config, 'sessions'), { recursive: true });
    const startedAt = Date.now() - 60000;
    fs.writeFileSync(path.join(config, 'sessions', `${k.pid}.json`), JSON.stringify({ pid: k.pid, sessionId: id, cwd, kind: 'interactive', entrypoint: 'cli', status: 'idle',
      startedAt, procStart: startOf(k.pid), pidDomain: pidDomain() }));
    const stop = await PS.stop(id, { pid: k.pid, startedAt, kind: 'terminal', label: 'a terminal', host: 0 });
    eq([can, stop.stopped, stop.work, alive(k.pid), alive(shown.pid)], [true, true, [], false, true],
      'a window offers the stop through the conversation host, which stops the terminal\'s process and leaves the conversation\'s own program running');
  } catch (e) {
    bad(`Stop the old process through the conversation host: ${(e && e.stack) || e}; host log: ${hostLog.slice(-6).join(' | ').slice(0, 800)}`);
  } finally {
    if (offered) offered.dispose();
    for (const k of kids) { try { k.kill('SIGKILL'); } catch (_) { /* gone */ } }
    await w.dispose();
    host.close({});
    await wait(300);
  }
};

module.exports = withScansHere(checks, ['shells', 'claudeLeftRunning']);
