// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A message relayed to a conversation at the moments it could be lost, for each agent against its stand-in program in a
 * conversation host of this process: what deliver() answers, and whether the program got the message. Through the host
 * itself (module-api.js deliver(), as a supervisor's word or another conversation's message reaches a conversation no
 * window shows): idle; while a turn runs (Claude Code); the program killed just before; the host letting go of the
 * conversation, and the host stopping, as the message comes. Through a window's session manager (as engine-source.js
 * deliver() hands it on): its tab closing, the window reloading, opened with no page and let go of, the program killed
 * just before, and the host handing over to the next as the message comes.
 *
 * What it answers has to match what happened: 'submitted' only when the program got the message, 'notReceived' only
 * when it did not; 'uncertain' says neither. Where the moment decides the outcome, the outcome is checked too.
 */
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

module.exports = async ({ eq, note, tmp, root, wait }) => {
  if (process.platform === 'win32') { note('the stand-in programs are killed by pid here on Linux and macOS'); return; }
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const { createRunners } = H('runners.js');
  const { createContexts } = H('context.js');
  const remote = H('remote.js');
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const { createSessionManager } = require(path.join(root, 'chat', 'src', 'host', 'session-manager.js'));
  const { outcomeOf } = require(path.join(root, 'src', 'delivery-receipt.js'));
  const until = async (f, ms = 8000, step = 25) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const lines = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean) : []);
  const json = (f) => lines(f).map((l) => { try { return JSON.parse(l); } catch (_) { return null; } }).filter(Boolean);

  /* Each agent's host, its windows, whether its program got a text, and its program to kill. */
  function setupOf(engine) {
    const base = tmp(`relay-${engine}`);
    const d = dirs(base);
    const logs = [];
    let ctx, win, got, kill, runs = null, long = '';
    if (engine === 'claude') {
      const { fakeProgram } = require('./96b-engine-claude.js');
      const fake = path.join(base, 'fake-claude.js');
      fs.writeFileSync(fake, `'use strict';\n(${fakeProgram.toString()})();\n`);
      const log = path.join(base, 'claude.jsonl');
      const chan = { name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_CLAUDE_LOG: log, FAKE_CHANNEL: 'Fake' } };
      const env = { ...process.env, CLAUDE_CONFIG_DIR: tmp('relay-claude-config') };
      for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
      const store = tmp('relay-claude-store');
      ctx = (runners) => createRouter({ engines: { claude: { channels: () => [chan], env, storageDir: store, spawn: runners.spawn, log: () => {} } } });
      win = { claude: { channels: () => [chan], storageDir: base } };
      got = (t) => json(log).some((r) => typeof r.ran === 'string' && r.ran.split('\n').includes(t));
      /* How many times its programs started on `t`, one line each. */
      runs = (t) => json(log).filter((r) => typeof r.ran === 'string' && r.ran.split('\n').includes(t)).length;
      kill = () => { const p = json(log).filter((r) => r.args).map((r) => r.pid).pop(); try { process.kill(p, 'SIGKILL'); } catch (_) { /* gone */ } };
      long = 'pause long';
    } else if (engine === 'codex') {
      const fake = path.join(root, 'test', 'fake-codex-app-server.js');
      const log = path.join(base, 'requests.jsonl');
      ctx = (runners, contexts) => createRouter({ engines: contexts.contexts(), log: () => {} });
      win = { codex: { channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: log } }], storageDir: base, codexSettings: () => ({}) } };
      got = (t) => json(log).some((r) => (r.method === 'turn/start' || r.method === 'turn/steer') && JSON.stringify((r.params && r.params.input) || []).includes(t));
      /* How many times its app-servers were asked to run `t`: a killed one logs nothing. */
      runs = (t) => json(log).filter((r) => (r.method === 'turn/start' || r.method === 'turn/steer') && JSON.stringify((r.params && r.params.input) || []).includes(t)).length;
      kill = (rec) => { const s = rec && rec.conv && rec.conv._server; try { process.kill(s.pid, 'SIGKILL'); } catch (_) { /* gone */ } };
    } else {
      const chat = path.join(base, 'chat');
      fs.mkdirSync(chat, { recursive: true });
      const log = path.join(base, 'agent.log');
      const exe = path.join(base, 'opencode');
      const mark = path.join(base, 'this-run.js');
      fs.writeFileSync(mark, '');
      fs.writeFileSync(exe, `#!/bin/sh\nFAKE_OPENCODE_LOG="${log}" exec "${process.execPath}" --require "${mark}" "${path.join(root, 'test', 'fake-opencode.js')}" "$@"\n`, { mode: 0o755 });
      const oc = () => ({ binaryPath: exe, root: chat, permissions: true });
      ctx = (runners) => createRouter({ engines: { opencode: { channels: () => [], storageDir: chat, opencode: oc, spawn: runners.spawn, env: process.env } } });
      win = { opencode: { channels: () => [], storageDir: chat, opencode: oc } };
      got = (t) => lines(log).some((l) => l.includes('session/prompt') && l.includes(t));
      const agents = () => String(cp.spawnSync('ps', ['-A', '-ww', '-o', 'pid=,args='], { encoding: 'utf8', maxBuffer: 64 << 20 }).stdout || '').split('\n')
        .map((l) => /^\s*(\d+)\s+(.*)$/.exec(l)).filter((m) => m && m[2].includes('fake-opencode.js acp') && m[2].includes(mark)).map((m) => Number(m[1]));
      kill = () => { for (const p of agents()) { try { process.kill(p, 'SIGKILL'); } catch (_) { /* gone */ } } };
    }
    const hosts = [];
    const startHost = async () => {
      const runners = createRunners({ d, node: process.execPath, log: (l) => logs.push(l) });
      /* Codex's engine context comes from the window's configure, as main.js wires it. */
      const contexts = engine === 'codex' ? createContexts({ log: (l) => logs.push(l), spawn: runners.spawn, d }) : null;
      const host = createHost({ d, version: 't', log: (l) => logs.push(l), runners, idleConversationMs: 600000, idleHostMs: 600000, makeBackend: () => ctx(runners, contexts),
        ...(contexts ? { onConfigure: (p) => { contexts.update(p); } } : {}), onExit: () => {} });
      await host.listen();
      hosts.push({ host, runners });
      return host;
    };
    const window = () => remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 8000, engines: win });
    return { engine, got, runs, kill, long, startHost, window, hosts, cwd: tmp(`relay-${engine}-cwd`) };
  }

  /* Whether the reason of a message that came as the program was killed says so. OpenCode's stand-in keeps no
     conversation across its restarts, so a message that reaches the one started after it fails as no such session. */
  const exitedWhy = (engine, why) => (/exited/.test(why) || (engine === 'opencode' && /no such session/.test(why)) ? 'says it exited' : why);
  /* 'submitted' only with the message there, 'notReceived' only without it; what did not match, said. */
  const matching = (r, there) => ((r.outcome === 'submitted' ? there : r.outcome === 'notReceived' ? !there : r.outcome === 'uncertain') ? 'matches'
    : `${r.outcome} (${r.reason || ''}) though the program ${there ? 'got' : 'did not get'} the message`);

  for (const engine of ['claude', 'codex', 'opencode']) {
    const s = setupOf(engine);
    const label = { claude: 'Claude Code', codex: 'Codex', opencode: 'OpenCode' }[engine];
    let host = await s.startHost();
    try {
      const w0 = s.window();
      const c = await w0.createSession(s.cwd, {});
      await c.send('warm');
      await w0.dispose();
      const api = host.moduleApi();
      const key = `${engine}:${c.id}`;
      const idle = (k, h = host) => until(() => { const r = h.records.get(k); return !r || r.conv.status !== 'working'; }, 10000);
      /* Whether the program got `t`, waiting for it where it should have. */
      const reached = async (r, t) => !!(await until(() => s.got(t), r.outcome === 'notReceived' ? 1500 : 8000));

      /* ── Through the host ── */
      await until(() => api.windows() === 0, 3000);
      let r = await api.deliver(key, 'relay-idle');
      eq([r.outcome, await reached(r, 'relay-idle')], ['submitted', true], `${label}, through the host: a message to an idle conversation is submitted and reaches the program`);
      await idle(key);
      if (s.long) {
        api.send(key, s.long);
        await until(() => host.records.get(key).conv.status === 'working', 3000);
        r = await api.deliver(key, 'relay-midturn');
        /* Answered while the turn still runs: it did not wait for the turn's end. */
        const during = host.records.get(key).conv.status === 'working';
        eq([r.outcome, during], ['submitted', true], `${label}, through the host: one that comes while a turn runs is submitted as soon as its engine writes it to the program`);
        eq(await until(() => s.got('relay-midturn'), 10000), true, 'and the program starts on it after that turn');
        await idle(key);
      }
      s.kill(host.records.get(key));
      r = await api.deliver(key, 'relay-exited');
      /* Claude Code's engine writes a message its program exited before taking to the next process; Codex's sends one its
         app-server exited before answering to the next app-server, when that one's record does not have it. */
      if (engine !== 'opencode') {
        eq([r.outcome, await reached(r, 'relay-exited')], ['submitted', true],
          `${label}, through the host: with the program killed just before, it is submitted, and the next process gets it`);
      } else {
        eq([r.outcome, exitedWhy(engine, r.reason), await reached(r, 'relay-exited')], ['notReceived', 'says it exited', false],
          `${label}, through the host: with the program killed just before, it is not received, and the reason says the program exited`);
      }
      await idle(key);
      if (s.runs) eq(s.runs('relay-exited'), 1, `${label}: and its programs run it once`);
      await api.send(key, 'warm again');
      await idle(key);
      {
        const p = api.deliver(key, 'relay-letgo');
        api.close(key, { abort: false });
        r = await p;
        eq(matching(r, await reached(r, 'relay-letgo')), 'matches', `${label}, through the host: let go of as the message comes, the answer matches what happened`);
        if (engine !== 'codex') eq(r.outcome, 'notReceived', `${label}: the conversation let go of before its engine handed the message on did not take it`);
      }

      /* ── Through a window ── a conversation of its own, since OpenCode's stand-in keeps none across its restarts */
      const w1 = s.window();
      const c2 = await w1.createSession(s.cwd, {});
      await c2.send('warm');
      await w1.dispose();
      const key2 = `${engine}:${c2.id}`;
      const managed = () => {
        const backend = s.window();
        const manager = createSessionManager({ makeConversation: ({ id }) => backend.session(id), info: async (id, conv) => ({ id, cwd: conv.cwd, status: conv.status }),
          isLooking: () => false, goesOn: () => true, unshownMs: 60000 });
        const deliver = (text) => Promise.resolve(manager.send(c2.id, text, engine === 'codex' ? { followUp: 'steer' } : undefined)).then(outcomeOf);
        return { backend, manager, deliver };
      };
      {
        const m = managed();
        await m.manager.open(c2.id);
        const page = {};
        m.manager.attach(c2.id, page);
        await idle(key2);
        const p = m.deliver('win-tab');
        m.manager.detach(c2.id, page);
        r = await p;
        eq(matching(r, await reached(r, 'win-tab')), 'matches', `${label}, through a window: its tab closing as the message comes, the answer matches what happened`);
        await idle(key2);
        await m.backend.dispose();
      }
      {
        const m = managed();
        await m.manager.open(c2.id);
        m.manager.attach(c2.id, {});
        const p = m.deliver('win-reload');
        m.manager.disposeAll({ abort: false });
        m.backend.dispose();
        r = await p;
        eq(matching(r, await reached(r, 'win-reload')), 'matches', `${label}, through a window: the window reloading as the message comes, the answer matches what happened`);
        await idle(key2);
      }
      {
        const m = managed();
        await m.manager.openUnshown(c2.id);
        r = await m.deliver('win-unshown');
        eq([r.outcome, await reached(r, 'win-unshown')], ['submitted', true], `${label}, through a window: opened with no page and let go of after the message, it is submitted and reaches the program`);
        eq(await until(() => !m.manager.has(c2.id), 3000), true, 'and the window lets go of it once the message is taken');
        await idle(key2);
        await m.backend.dispose();
      }
      /* ── A conversation that gives no end for its turn ── */
      {
        const m = managed();
        await m.manager.openUnshown(c2.id);
        const rec = host.records.get(key2);
        const send = rec.conv.send;
        rec.conv.send = (...a) => { send.apply(rec.conv, a); return Promise.resolve(); };
        r = await m.deliver('win-noend');
        rec.conv.send = send;
        eq([r.outcome, await reached(r, 'win-noend')], ['submitted', true], `${label}, through a window: a conversation whose send gives no end is told as sent, not as dropped`);
        await idle(key2);
        await m.backend.dispose();
      }

      {
        const m = managed();
        await m.manager.open(c2.id);
        m.manager.attach(c2.id, {});
        await idle(key2);
        s.kill(host.records.get(key2));
        r = await m.deliver('win-exited');
        if (engine !== 'opencode') {
          eq([r.outcome, await reached(r, 'win-exited')], ['submitted', true],
            `${label}, through a window: with the program killed just before, it is submitted, and the next process gets it`);
        } else {
          eq([r.outcome, exitedWhy(engine, r.reason), await reached(r, 'win-exited')], ['notReceived', 'says it exited', false],
            `${label}, through a window: with the program killed just before, it is not received, and the reason says the program exited`);
        }
        await idle(key2);
        if (s.runs) eq(s.runs('win-exited'), 1, `${label}: and its programs run it once`);
        m.manager.disposeAll({ abort: false });
        await m.backend.dispose();
      }
      {
        const m = managed();
        await m.manager.openUnshown(c2.id);
        await idle(key2);
        const p = m.deliver('win-handover');
        const closing = host.close({ handoff: true });
        await closing;
        host = await s.startHost();
        r = await p;
        eq(matching(r, await reached(r, 'win-handover')), 'matches', `${label}, through a window: the host handing over as the message comes, the answer matches what happened`);
        await m.backend.dispose();
      }

      /* ── The host stopping as the message comes ── */
      {
        const api2 = host.moduleApi();
        const rec = await api2.create(s.cwd, {});
        await api2.send(rec.key, 'warm last');
        await idle(rec.key);
        const p = api2.deliver(rec.key, 'relay-stop');
        const closing = host.close({});
        r = await p;
        await closing;
        eq(matching(r, await reached(r, 'relay-stop')), 'matches', `${label}, through the host: the host stopping as the message comes, the answer matches what happened`);
      }
    } finally {
      for (const h of s.hosts) { await h.host.close({}).catch(() => {}); await h.runners.stopAll({ waitMs: 2000 }).catch(() => {}); }
    }
  }
};
