// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation's steerSignal (src/engines/contract.js) through the conversation host: the host's snapshot of it and
 * a window's view (src/agent-host/host.js, src/agent-host/remote.js), and the view the window's chat pages and its
 * session manager hold (chat/src/host/model-choice.js), each with each agent in a host of this process and its stand-in
 * program. Codex's conversation says it gives a userMessageTaken of a message steered into the running turn once Codex
 * took it there; Claude Code's and OpenCode's do not.
 *
 * Then a message the window's session manager sends (chat/src/host/session-manager.js send, as engine-source.js hands
 * one on) to a Codex conversation of the host whose turn runs, which the conversation steers into that turn
 * (turn/steer), with the stand-in app-server of test/fake-codex-app-server.js, whose "wait" turn runs until it is
 * interrupted, and test/fake-codex/host-stop.js, under which a turn/steer of a message that begins with "hold" gets no
 * answer. The window's receipt (src/delivery-receipt.js) says the message was steered once the window has the
 * userMessageTaken of its clientId, which the engine gives as Codex answers the turn/steer, and not on the message
 * showing: while Codex has not answered, it does not say so.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, note, tmp, root, wait }) => {
  if (process.platform === 'win32') { note('the stand-in programs here are started as on Linux and macOS'); return; }
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const { createRunners } = H('runners.js');
  const { createContexts } = H('context.js');
  const remote = H('remote.js');
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const { createSessionManager } = require(path.join(root, 'chat', 'src', 'host', 'session-manager.js'));
  const { withModelChoice } = require(path.join(root, 'chat', 'src', 'host', 'model-choice.js'));
  const until = async (f, ms = 8000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  /* The window's own view of a conversation, as chat/index.js gives its session manager and pages. */
  const viewOf = (conv) => withModelChoice(conv, { needsChoice: false, choose: async () => null, tell: () => {} });
  const codexHome = tmp('steersig-codex-home');
  const homeWas = process.env.CODEX_HOME;
  process.env.CODEX_HOME = codexHome;
  const started = [];

  /* A host of `engine` and how a window reaches it: { host, window(), cwd, log }. */
  async function hostOf(engine, base) {
    const d = dirs(base);
    const hostLog = [];
    const runners = createRunners({ d, node: process.execPath, log: (l) => hostLog.push(l) });
    let ctx, win;
    let contexts = null;
    let requests = '';
    if (engine === 'claude') {
      const { fakeProgram } = require('./96b-engine-claude.js');
      const fake = path.join(base, 'fake-claude.js');
      fs.writeFileSync(fake, `'use strict';\n(${fakeProgram.toString()})();\n`);
      const chan = { name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_CLAUDE_LOG: path.join(base, 'claude.jsonl'), FAKE_CHANNEL: 'Fake' } };
      const env = { ...process.env, CLAUDE_CONFIG_DIR: tmp('steersig-claude-config') };
      for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
      const store = tmp('steersig-claude-store');
      ctx = () => createRouter({ engines: { claude: { channels: () => [chan], env, storageDir: store, spawn: runners.spawn, log: () => {} } } });
      win = { claude: { channels: () => [chan], storageDir: base } };
    } else if (engine === 'codex') {
      requests = path.join(base, 'requests.jsonl');
      const env = { FAKE_CODEX_LOG: requests, FAKE_CODEX_EXTRA: path.join(root, 'test', 'fake-codex', 'host-stop.js') };
      contexts = createContexts({ log: (l) => hostLog.push(l), spawn: runners.spawn, d });
      ctx = () => createRouter({ engines: contexts.contexts(), log: (l) => hostLog.push(l) });
      win = { codex: { channels: () => [{ name: 'Test', program: process.execPath, args: [path.join(root, 'test', 'fake-codex-app-server.js')], env }], storageDir: base, codexSettings: () => ({}) } };
    } else {
      const chat = path.join(base, 'chat');
      fs.mkdirSync(chat, { recursive: true });
      const exe = path.join(base, 'opencode');
      fs.writeFileSync(exe, `#!/bin/sh\nFAKE_OPENCODE_LOG="${path.join(base, 'agent.log')}" exec "${process.execPath}" "${path.join(root, 'test', 'fake-opencode.js')}" "$@"\n`, { mode: 0o755 });
      const oc = () => ({ binaryPath: exe, root: chat, permissions: true });
      ctx = () => createRouter({ engines: { opencode: { channels: () => [], storageDir: chat, opencode: oc, spawn: runners.spawn, env: process.env } } });
      win = { opencode: { channels: () => [], storageDir: chat, opencode: oc } };
    }
    const host = createHost({ d, version: 't', log: (l) => hostLog.push(l), runners, idleConversationMs: 600000, idleHostMs: 600000, makeBackend: ctx,
      ...(contexts ? { onConfigure: (p) => { contexts.update(p); } } : {}), onExit: () => {} });
    started.push({ host, runners });
    await host.listen();
    const window = () => remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 8000, engines: win });
    return { host, window, requests, hostLog };
  }

  try {
    /* ── steerSignal through the host, for each agent ── */
    const read = {}, taken = {};
    for (const engine of ['claude', 'codex', 'opencode']) {
      const base = tmp(`steersig-${engine}`);
      const { window } = await hostOf(engine, base);
      const w = window();
      try {
        const c = await w.createSession(tmp(`steersig-${engine}-cwd`), {});
        read[engine] = [c.steerSignal === true, viewOf(c).steerSignal === true];
        taken[engine] = [c.takenSignal === true, viewOf(c).takenSignal === true];
        c.dispose();
      } finally {
        await w.dispose();
      }
    }
    eq(read.codex, [true, true], "a window's view of a Codex conversation in the host says it gives a userMessageTaken of a message steered into the running turn (steerSignal), and so does the view its chat pages and session manager hold");
    eq([read.claude, read.opencode], [[false, false], [false, false]], "the views of a Claude Code and of an OpenCode conversation in the host do not say so");
    eq([taken.claude, taken.opencode, taken.codex], [[true, true], [true, true], [false, false]],
      "the views of a Claude Code and of an OpenCode conversation in the host, and the view its chat pages and session manager hold, say they give a userMessageTaken of a message that begins a turn (takenSignal); a Codex one's do not");

    /* ── A message a window sends into a Codex conversation's running turn ── */
    {
      const base = tmp('steersig-window');
      const { host, window, requests } = await hostOf('codex', base);
      const textOf = (params) => ((params && params.input) || []).filter((c) => c && c.type === 'text').map((c) => c.text).join('');
      /* How many requests of `method` with the message `words` the stand-in got. */
      const asked = (method, words) => readJsonLines(requests).filter((r) => r.method === method && textOf(r.params) === words).length;
      const w0 = window();
      const c = await w0.createSession(tmp('steersig-window-cwd'), {});
      await c.send('warm');
      await w0.dispose();
      const key = `codex:${c.id}`;
      await until(() => { const r = host.records.get(key); return !!r && r.conv.status !== 'working'; });
      const waits = asked('turn/start', 'wait');
      host.moduleApi().send(key, 'wait');
      const running = await until(() => { const r = host.records.get(key); return !!r && r.conv.status === 'working' && asked('turn/start', 'wait') > waits; });
      eq(!!running, true, 'a turn of the Codex conversation runs in the app-server');

      const backend = window();
      const manager = createSessionManager({ makeConversation: async ({ id }) => viewOf(await backend.session(id)), info: async (id, conv) => ({ id, cwd: conv.cwd, status: conv.status }),
        isLooking: () => false, goesOn: () => true, unshownMs: 60000 });
      try {
        const opened = await manager.open(c.id);
        const conv = opened && opened.entry ? opened.entry.conversation : null;
        manager.attach(c.id, {});
        eq(!!(await until(() => conv && conv.status === 'working')), true, 'the window sees the turn run');
        /* What the window heard, in order: the userMessage of each text (with its clientId) and each userMessageTaken. */
        const heard = [];
        conv.on((ev) => { if (ev && (ev.type === 'userMessage' || ev.type === 'userMessageTaken')) heard.push(ev); });
        const clientOf = (words) => { const m = heard.find((ev) => ev.type === 'userMessage' && ev.text === words); return m && typeof m.clientId === 'string' ? m.clientId : ''; };
        const tookIt = (words) => { const id = clientOf(words); return !!id && heard.some((ev) => ev.type === 'userMessageTaken' && ev.clientId === id); };

        /* Codex answers the turn/steer. */
        {
          const words = 'steered through a window';
          let tookFirst = null;
          const r = await manager.send(c.id, words, { followUp: 'steer' }).then((x) => { tookFirst = tookIt(words); return x; });
          eq([r && r.how, tookFirst, asked('turn/steer', words), asked('turn/start', words)], ['steered', true, 1, 0],
            "Codex, a message a window steers into the running turn: the window's receipt says it was steered once the window has the userMessageTaken of its clientId, Codex having answered its turn/steer");
        }

        /* Codex does not answer the turn/steer. */
        {
          const words = 'hold: steered through a window, unanswered';
          let said = null;
          manager.send(c.id, words, { followUp: 'steer' }).then((x) => { said = x; });
          const shown = await until(() => asked('turn/steer', words) === 1 && !!clientOf(words));
          eq(!!shown, true, 'the app-server gets the turn/steer of the message, and the window sees the message shown');
          /* What the receipt makes of the message showing is decided by the next turn of the event loop. */
          for (let i = 0; i < 3; i++) await new Promise((r) => setImmediate(r));
          await Promise.resolve();
          eq([!!(said && said.how === 'steered'), tookIt(words)], [false, false],
            "Codex, a message a window steers into the running turn, whose turn/steer Codex has not answered: the window's receipt does not say it was steered");
        }
      } finally {
        manager.disposeAll({ abort: false });
        await backend.dispose();
      }
    }
  } finally {
    for (const s of started) { await s.host.close({}).catch(() => {}); await s.runners.stopAll({ waitMs: 2000 }).catch(() => {}); }
    if (homeWas === undefined) delete process.env.CODEX_HOME; else process.env.CODEX_HOME = homeWas;
  }
};
