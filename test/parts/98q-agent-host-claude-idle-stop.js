// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation's tab closed, as a window closes it, against a conversation host in this process: the
 * window side is the real session manager (chat/src/host/session-manager.js) with goesOn true, as chat/index.js wires
 * it when the backend uses the host, and a tab's close is detach(), what chat-editor.js runs as a panel goes. The
 * conversation stays in the host while its program stops once no window has shown it for the engine's idle time
 * (conversation.js setShown; short here), a turn that runs going on to its end first; its list row is live only while
 * the program runs, and the tab opened again goes on in a program that resumes it. Against the stand-in program of
 * 96b-engine-claude.js.
 */
const fs = require('fs');
const path = require('path');

const IDLE = 2000;

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const { createRunners } = H('runners.js');
  const remote = H('remote.js');
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const { createSessionManager } = require(path.join(root, 'chat', 'src', 'host', 'session-manager.js'));
  const { projectName } = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const until = async (f, ms = 10000, step = 50) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const alive = (pid) => { if (!pid) return false; try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

  const fake = path.join(tmp('host-idle-fake'), 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${fakeProgram.toString()})();\n`);
  const startsLog = path.join(tmp('host-idle-log'), 'starts.jsonl');
  const chan = { name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_CLAUDE_LOG: startsLog, FAKE_CHANNEL: 'Fake' } };
  const config = tmp('host-idle-config');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const cwd = tmp('host-idle-cwd');
  const base = tmp('host-idle');
  const d = dirs(base);
  const hostLog = [];
  const engineLog = [];
  const runners = createRunners({ d, node: process.execPath, log: (l) => hostLog.push(l) });
  /* The host keeps a conversation no window shows for ten minutes: far longer than the check, as its half hour is. */
  const host = createHost({ d, version: 't', log: (l) => hostLog.push(l), runners, idleConversationMs: 600000, idleHostMs: 600000,
    makeBackend: () => createRouter({ engines: { claude: { channels: () => [chan], env, storageDir: tmp('host-idle-store'), spawn: runners.spawn, log: (l) => engineLog.push(l), idleStopMs: IDLE } } }) });
  await host.listen();
  const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { claude: { channels: () => [chan], storageDir: base } } });
  const manager = createSessionManager({ makeConversation: ({ id }) => w.session(id), goesOn: () => true, log: () => {} });
  const starts = () => (fs.existsSync(startsLog) ? fs.readFileSync(startsLog, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.args) : []);
  const pidOf = (id) => { const s = starts().filter((r) => r.args.includes(id)); return (s[s.length - 1] || {}).pid || 0; };
  const key = (id) => `claude:${id}`;
  const rowOf = async (id) => (await w.listSessions({ folders: [cwd] })).find((r) => r.id === id) || null;
  /* The stand-in keeps no transcript; one is written as Claude Code's would be, so that the conversation is listed
     whether its program runs or not. */
  const transcribe = (sid) => {
    const proj = path.join(config, 'projects', projectName(cwd));
    fs.mkdirSync(proj, { recursive: true });
    const u = (n) => `00000000-0000-4000-8000-0000000002${String(n).padStart(2, '0')}`;
    fs.writeFileSync(path.join(proj, `${sid}.jsonl`), [
      JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'hello' }] }, uuid: u(1), parentUuid: null, timestamp: new Date().toISOString(), cwd, sessionId: sid }),
      JSON.stringify({ type: 'assistant', message: { model: 'claude-fake-1', role: 'assistant', content: [{ type: 'text', text: 'echo: hello' }] }, uuid: u(2), parentUuid: u(1), timestamp: new Date().toISOString(), cwd, sessionId: sid }),
    ].join('\n') + '\n');
  };

  /* A conversation opened in a tab: opened by the manager, its page attached, `text` sent. */
  /* Once the host has heard that no window shows conversation `id` any more. */
  const unshown = (id) => until(() => host.records.has(key(id)) && host.records.get(key(id)).clients.size === 0);

  async function inTab(id, text, waitEnd) {
    const r = await manager.open(id);
    if (!r.ok) throw new Error(`the manager could not open ${id}: ${r.error}`);
    const panel = { name: `tab of ${id}` };
    manager.attach(id, panel);
    const conv = r.entry.conversation;
    await conv.history();
    const seen = [];
    conv.on((ev) => seen.push(ev));
    manager.send(id, text);
    if (waitEnd) await until(() => seen.some((e) => e.type === 'turnEnd'), 20000);
    else await until(() => seen.some((e) => e.type === 'turnStart'), 10000);
    return { panel, seen };
  }

  try {
    /* An idle conversation whose tab closes. */
    {
      const made = await w.createSession(cwd, {});
      const id = made.id;
      const a = await inTab(id, 'hello', true);
      transcribe(id);
      const pid = await until(() => pidOf(id), 5000);
      const liveBefore = ((await rowOf(id)) || {}).live;
      const closedAt = Date.now();
      manager.detach(id, a.panel);
      await unshown(id);
      /* A while into the idle time: the program has not been stopped at once. */
      await wait(Math.round(IDLE / 4));
      const soon = [alive(pid), host.records.has(key(id)), host.records.has(key(id)) ? host.records.get(key(id)).clients.size : -1];
      const stopped = await until(() => !alive(pid), IDLE + 8000, 100);
      const took = Date.now() - closedAt;
      /* The engine hears of the exit from the runner a moment after the process is gone; the row is read once it has. */
      await until(() => !host.records.has(key(id)) || !host.records.get(key(id)).conv.running(), 5000, 20);
      const row = await rowOf(id);
      const said = engineLog.find((l) => l.startsWith(`claude (pid ${pid}): the engine stops it:`)) || '';
      eq([a.seen.filter((e) => e.type === 'text').map((e) => e.delta).join(''), liveBefore, soon, !!stopped, took >= IDLE - 50, host.records.has(key(id)),
        /no window showed it for \d+ (s|min) and it had nothing to do$/.test(said), row ? row.live : 'no row'],
      ['echo: hello', true, [true, true, 0], true, true, true, true, undefined],
      'its tab closed, an idle conversation stays in the host while its program stops once no window has shown it for the idle time, said as such, and its row is no longer live');
      const was = starts().length;
      const b = await inTab(id, 'again', true);
      const s = starts().slice(was).pop() || { args: [] };
      eq([b.seen.filter((e) => e.type === 'text').map((e) => e.delta).join(''), s.args[s.args.indexOf('--resume') + 1] === id, ((await rowOf(id)) || {}).live],
        ['echo: again', true, true],
        'opened again in a tab, the conversation goes on in a program that resumes it, and its row is live again');
      manager.detach(id, b.panel);
    }

    /* A conversation whose turn still runs when its tab closes ('pause long' answers after 4 s). */
    {
      const made = await w.createSession(cwd, {});
      const id = made.id;
      const a = await inTab(id, 'pause long', false);
      const pid = await until(() => pidOf(id), 5000);
      manager.detach(id, a.panel);
      await unshown(id);
      const running = [alive(pid), host.records.has(key(id)) ? host.records.get(key(id)).conv.status : 'no record'];
      const over = await until(() => host.records.has(key(id)) && host.records.get(key(id)).conv.status !== 'working', 15000, 50);
      /* The idle time counts from the turn's end, which the engine heard no later than its event says. */
      const endEv = host.records.has(key(id)) ? host.records.get(key(id)).ring.all().filter((e) => e && e.type === 'turnEnd').pop() : null;
      const endedAt = endEv && Number(endEv.at) > 0 ? Number(endEv.at) : Date.now();
      const afterTurn = alive(pid);
      const stopped = await until(() => !alive(pid), IDLE + 8000, 100);
      eq([running, !!over, afterTurn, !!stopped, Date.now() - endedAt >= IDLE - 100, host.records.has(key(id))], [[true, 'working'], true, true, true, true, true],
        'a turn that runs when its tab closes goes on to its end; the program stops the idle time after that, and the conversation stays in the host');
    }
  } catch (e) {
    bad(`a Claude Code conversation's tab closed in the host: ${(e && e.stack) || e}; engine log: ${engineLog.slice(-6).join(' | ').slice(0, 1200)}; host log: ${hostLog.slice(-6).join(' | ').slice(0, 800)}`);
  } finally {
    await w.dispose();
    host.close({});
    await wait(300);
  }
};
