// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A window that reloads with a Claude Code conversation's tab behind another, against a conversation host in this
 * process: the tab comes back without a page, so the window after the reload never attaches to the conversation, and
 * the host stops its program once no window has shown it for the engine's idle time (conversation.js setShown; short
 * here). The tab clicked then, its page attaches to the conversation the host kept: it gets the turns so far and the
 * mode and model chosen in it, with nothing added by the stop, and starts the program as a page does when it opens
 * (chat/src/ui/chat-panel.js startProgram), before any message, resuming the conversation on that model and mode; the
 * next message goes to that program. Against the stand-in program of 96b-engine-claude.js.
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

  const fake = path.join(tmp('host-idle-restored-fake'), 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${fakeProgram.toString()})();\n`);
  const startsLog = path.join(tmp('host-idle-restored-log'), 'starts.jsonl');
  const chan = { name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_CLAUDE_LOG: startsLog, FAKE_CHANNEL: 'Fake' } };
  const config = tmp('host-idle-restored-config');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const cwd = tmp('host-idle-restored-cwd');
  const base = tmp('host-idle-restored');
  const d = dirs(base);
  const hostLog = [];
  const engineLog = [];
  const runners = createRunners({ d, node: process.execPath, log: (l) => hostLog.push(l) });
  const host = createHost({ d, version: 't', log: (l) => hostLog.push(l), runners, idleConversationMs: 600000, idleHostMs: 600000,
    makeBackend: () => createRouter({ engines: { claude: { channels: () => [chan], env, storageDir: tmp('host-idle-restored-store'), spawn: runners.spawn, log: (l) => engineLog.push(l), idleStopMs: IDLE } } }) });
  await host.listen();
  /* A window: its connection to the host and its session manager, as chat/index.js wires them. */
  const windowOf = () => {
    const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { claude: { channels: () => [chan], storageDir: base } } });
    return { w, manager: createSessionManager({ makeConversation: ({ id }) => w.session(id), goesOn: () => true, log: () => {} }) };
  };
  const starts = () => (fs.existsSync(startsLog) ? fs.readFileSync(startsLog, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.args) : []);
  const startsOf = (id) => starts().filter((r) => r.args.includes(id));
  const pidOf = (id) => { const s = startsOf(id); return (s[s.length - 1] || {}).pid || 0; };
  const argOf = (r, flag) => (r && r.args.includes(flag) ? r.args[r.args.indexOf(flag) + 1] : '');
  const key = (id) => `claude:${id}`;
  const transcribe = (sid) => {
    const proj = path.join(config, 'projects', projectName(cwd));
    fs.mkdirSync(proj, { recursive: true });
    const u = (n) => `00000000-0000-4000-8000-0000000003${String(n).padStart(2, '0')}`;
    fs.writeFileSync(path.join(proj, `${sid}.jsonl`), [
      JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'hello' }] }, uuid: u(1), parentUuid: null, timestamp: new Date().toISOString(), cwd, sessionId: sid }),
      JSON.stringify({ type: 'assistant', message: { model: 'claude-fake-2', role: 'assistant', content: [{ type: 'text', text: 'echo: hello' }] }, uuid: u(2), parentUuid: u(1), timestamp: new Date().toISOString(), cwd, sessionId: sid }),
    ].join('\n') + '\n');
  };
  /* Events that only say the conversation's state, which its page takes as it is now: the rest are drawn as rows. */
  const STATE = new Set(['options', 'pending', 'commands', 'modelsChanged', 'context', 'status']);
  /* What a page draws of a conversation: its rows, its turns' words, and its mode and model. */
  const shownOf = async (conv) => {
    const events = await conv.history();
    return {
      rows: events.map((e) => e.type).filter((t) => !STATE.has(t)),
      words: events.filter((e) => e.type === 'text').map((e) => e.delta).join(''),
      mode: ((conv.options() || []).find((o) => o.id === 'mode') || {}).value,
      model: conv.getModel(),
    };
  };

  let before = windowOf(), after = null;
  try {
    const made = await before.w.createSession(cwd, {});
    const id = made.id;
    const r = await before.manager.open(id);
    if (!r.ok) throw new Error(`the manager could not open ${id}: ${r.error}`);
    const panel = { name: 'tab' };
    before.manager.attach(id, panel);
    const conv = r.entry.conversation;
    await conv.history();
    await conv.setModel('claude/claude-fake-2');
    await conv.setOption('mode', 'acceptEdits');
    const seen = [];
    conv.on((ev) => seen.push(ev));
    before.manager.send(id, 'hello');
    await until(() => seen.some((e) => e.type === 'turnEnd'), 20000);
    transcribe(id);
    const pid = await until(() => pidOf(id), 5000);
    const was = await shownOf(conv);
    /* The reload: the window before it goes, and the one after it connects with the tab back but no page of it. */
    before.manager.detach(id, panel);
    await before.w.dispose();
    before = null;
    after = windowOf();
    await after.w.listSessions({ folders: [cwd] });
    const stopped = await until(() => !alive(pid), IDLE + 8000, 100);
    const said = engineLog.find((l) => l.startsWith(`claude (pid ${pid}): the engine stops it:`)) || '';
    const rec = host.records.get(key(id));
    eq([!!stopped, /no window showed it for \d+ (s|min) and it had nothing to do$/.test(said), !!rec, rec ? rec.clients.size : -1],
      [true, true, true, 0],
      'reloaded with its tab behind another, the conversation stays in the host while its program stops once no window has shown it for the idle time');
    /* The tab is clicked: its page attaches and starts the program, as it does when it opens. */
    const startsBefore = startsOf(id).length;
    const r2 = await after.manager.open(id);
    if (!r2.ok) throw new Error(`the manager could not open ${id} again: ${r2.error}`);
    after.manager.attach(id, { name: 'tab after the reload' });
    const conv2 = r2.entry.conversation;
    const now = await shownOf(conv2);
    eq(now, was, 'its page, attached once the tab is clicked, shows the turns so far and the mode and model chosen in it, with nothing added by the stop');
    await conv2.start();
    const s = await until(() => startsOf(id).length > startsBefore && startsOf(id).slice(-1)[0], 5000);
    eq([!!s, argOf(s, '--resume'), argOf(s, '--model'), argOf(s, '--permission-mode')], [true, id, 'claude-fake-2', 'acceptEdits'],
      'the page starts the program before any message, resuming the conversation on its model and mode');
    const seen2 = [];
    conv2.on((ev) => seen2.push(ev));
    after.manager.send(id, 'again');
    await until(() => seen2.some((e) => e.type === 'turnEnd'), 20000);
    eq([seen2.filter((e) => e.type === 'text').map((e) => e.delta).join(''), startsOf(id).length - startsBefore, pidOf(id) === (s && s.pid)],
      ['echo: again', 1, true], 'the next message goes to that program');
  } catch (e) {
    bad(`a Claude Code conversation's tab restored behind another after its program stopped idle: ${(e && e.stack) || e}; engine log: ${engineLog.slice(-6).join(' | ').slice(0, 1200)}; host log: ${hostLog.slice(-6).join(' | ').slice(0, 800)}`);
  } finally {
    if (before) await before.w.dispose();
    if (after) await after.w.dispose();
    host.close({});
    await wait(300);
  }
};
