// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A command a Claude Code conversation left running detached ends while the conversation runs in the conversation host
 * (src/engines/claude/notices.js, followed by the engine there): with its tab closed, the conversation is told once in
 * a turn of its own; with its tab open, once as well, the windows running no engine of their own; once the host has let
 * go of the conversation, not at all. Against the stand-in program of 96b-engine-claude.js and real processes: a
 * command started with `setsid` from a shell that exits, carrying the conversation's CLAUDE_CODE_SESSION_ID, which the
 * engine finds in /proc (left-running.js). Linux only.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, note, tmp, root, wait }) => {
  if (process.platform !== 'linux') { note('the host\'s Claude Code notices of detached commands are checked on Linux only: they are read from /proc'); return; }
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const { createRunners } = H('runners.js');
  const remote = H('remote.js');
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const { createSessionManager } = require(path.join(root, 'chat', 'src', 'host', 'session-manager.js'));
  const { projectName } = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const { NOTICE_HEAD } = require(path.join(root, 'src', 'engines', 'claude', 'notices.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const until = async (f, ms = 10000, step = 50) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  const fake = path.join(tmp('host-cc-ends-fake'), 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${fakeProgram.toString()})();\n`);
  const chan = { name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_CHANNEL: 'Fake' } };
  const config = tmp('host-cc-ends-config');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_PID']) delete env[k];
  const cwd = tmp('host-cc-ends-cwd');
  const base = tmp('host-cc-ends');
  const d = dirs(base);
  const hostLog = [];
  const runners = createRunners({ d, node: process.execPath, log: (l) => hostLog.push(l) });
  let api = null;
  const host = createHost({ d, version: 't', log: (l) => hostLog.push(l), runners, idleConversationMs: 600000, idleHostMs: 600000,
    makeBackend: () => createRouter({ engines: { claude: { channels: () => [chan], env, storageDir: tmp('host-cc-ends-store'), spawn: runners.spawn, log: () => {} } } }),
    modules: [(a) => { api = a; return { dispose() {} }; }] });
  await host.listen();
  const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { claude: { channels: () => [chan], storageDir: base } } });
  const manager = createSessionManager({ makeConversation: ({ id }) => w.session(id), goesOn: () => true, log: () => {} });
  const kids = [];
  const key = (id) => `claude:${id}`;
  const recOf = (id) => host.records.get(key(id));

  /* A conversation opened in a tab whose Bash call named `script`, with `script` then running detached; its tab closed
     when `close`. */
  async function conversation(script, { close }) {
    const id = (await w.createSession(cwd, {})).id;
    const r = await manager.open(id);
    if (!r.ok) throw new Error(`the manager could not open ${id}: ${r.error}`);
    const panel = { name: `tab of ${id}` };
    manager.attach(id, panel);
    const conv = r.entry.conversation;
    await conv.history();
    const seen = [];
    conv.on((ev) => seen.push(ev));
    manager.send(id, 'hello');
    await until(() => seen.some((e) => e.type === 'turnEnd'), 20000);
    const rec = recOf(id);
    const events = [];
    rec.conv.on((ev) => events.push(ev));
    /* The transcript names the program, as the Bash call that left it running would. */
    const proj = path.join(config, 'projects', projectName(cwd));
    fs.mkdirSync(proj, { recursive: true });
    const ts = new Date().toISOString();
    fs.appendFileSync(path.join(proj, `${id}.jsonl`), `${[
      JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'hello' }] }, uuid: `u1-${id}`, parentUuid: null, timestamp: ts, cwd, sessionId: id }),
      JSON.stringify({ type: 'assistant', message: { model: 'claude-fake-1', role: 'assistant', content: [{ type: 'tool_use', id: `toolu_${id.slice(0, 8)}`, name: 'Bash', input: { command: `setsid ${script} &` } }] },
        uuid: `u2-${id}`, parentUuid: `u1-${id}`, timestamp: ts, cwd, sessionId: id }),
    ].join('\n')}\n`);
    /* `setsid` from a shell that exits: the command is under no process of this test, as one a Bash call left. */
    const sh = cp.spawn('sh', ['-c', `setsid ${script} > /dev/null 2>&1 < /dev/null &`], { stdio: 'ignore', env: { ...env, CLAUDE_CODE_SESSION_ID: id } });
    await new Promise((res) => sh.on('exit', res));
    /* A Bash call of its own makes the engine read /proc soon after. */
    const n = seen.length;
    manager.send(id, 'step');
    await until(() => seen.slice(n).some((e) => e.type === 'turnEnd'), 20000);
    const running = await until(() => events.find((e) => e.type === 'background' && e.kind === 'detached' && e.status === 'running'), 30000, 100);
    if (close) { manager.detach(id, panel); await until(() => rec.clients.size === 0); }
    return { id, rec, events, seen, pid: running ? running.pid : 0, panel };
  }
  const told = (events) => events.filter((e) => e.type === 'userMessage' && String(e.text || '').startsWith(NOTICE_HEAD));

  try {
    const dir = tmp('host-cc-ends-scripts');
    const script = (name) => { const f = path.join(dir, `${name}.sh`); fs.writeFileSync(f, '#!/bin/sh\nsleep 600\n', { mode: 0o755 }); return f; };
    const [a, b, c] = await Promise.all([
      conversation(script('watch-build'), { close: true }),
      conversation(script('serve-docs'), { close: false }),
      conversation(script('nightly-sync'), { close: true }),
    ]);
    kids.push(a.pid, b.pid, c.pid);
    eq([a.pid > 0, b.pid > 0, c.pid > 0], [true, true, true], 'set up: each conversation\'s detached command is listed as running');
    /* A command not seen running has no pid to end, and what follows would only time out. */
    if (!(a.pid > 0 && b.pid > 0 && c.pid > 0)) return;
    /* The third one the host lets go of before its command ends. */
    api.close(key(c.id), {});
    await until(() => !recOf(c.id));
    for (const x of [a, b, c]) { try { if (x.pid > 0) process.kill(x.pid, 'SIGTERM'); } catch (_) { /* gone */ } }
    const both = await until(() => told(a.events).length > 0 && told(b.events).length > 0, 90000, 200);
    /* The tab's copy of its notice comes after the host's; the pause after it is for a notice that should not come. */
    await until(() => told(b.seen).length > 0, 90000, 200);
    await wait(3000);
    eq([!!both, told(a.events).length, a.rec.clients.size, a.events.some((e) => e.type === 'turnStart')], [true, 1, 0, true],
      'its tab closed, the conversation running in the host is told once that its detached command ended, in a turn of its own');
    eq([told(b.events).length, told(b.seen).length], [1, 1], 'with its tab open, it is told once, and the tab shows that one notice');
    eq([!!recOf(c.id), told(c.events).length], [false, 0], 'once the host has let go of the conversation, it is not told');
  } catch (e) {
    bad(`the host's Claude Code notices of detached commands: ${(e && e.stack) || e}; host log: ${hostLog.slice(-6).join(' | ').slice(0, 800)}`);
  } finally {
    /* Each command leads the process group `setsid` gave it, with the `sleep` its script runs, which a signal to the
       script's shell alone leaves running. */
    const groupGone = (pid) => { try { process.kill(-pid, 0); return false; } catch (e) { return e.code !== 'EPERM'; } };
    for (const pid of kids.filter((p) => p > 0)) {
      try { process.kill(-pid, 'SIGKILL'); } catch (_) { try { process.kill(pid, 'SIGKILL'); } catch (__) { /* gone */ } }
    }
    await until(() => kids.filter((p) => p > 0).every(groupGone), 10000);
    await w.dispose();
    host.close({});
    await wait(300);
  }
};
