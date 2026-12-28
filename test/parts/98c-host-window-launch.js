// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the conversation host keeps the Claude Code launch (channels) and the engines' settings when windows of two
 * builds configure it (src/agent-host/context.js): each window's values stay with that window, and what a
 * conversation does reads its own window's through ctx.inConversation(); the machine's values, which serve outside a
 * conversation and for one whose window the host does not know, are set only by the newest build (src/build-order.js
 * newerBuild), and a build that cannot be ordered against the one that set them (the same version, no install stamp)
 * leaves them alone.
 *
 * First on the contexts alone: an older and a newer window configure in turn for 20 rounds, the older one with another
 * launch each time; the machine's values stay the newer build's, each conversation reads its own window's even when
 * asked from inside the other window's configure, the listeners hear each change of a window's own launch, and the log
 * has one line for each launch a window sends that differs from its last one, without the values of its variables.
 * Then in a host with the fake engine of test/fake-host-engine.js and two windows of two builds.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { createContexts } = H('context.js');
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 5000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await wait(20); } };
  const programOf = (chs) => (Array.isArray(chs) && chs[0] ? chs[0].program : null);

  const NEWER = { pid: 4101, build: 'aaaaaaaaaaaa', installed: 2000, version: '1.4.0' };
  const OLDER = { pid: 4102, build: 'bbbbbbbbbbbb', installed: 1000, version: '1.1.0' };
  /* No install stamp and the newer build's version: it cannot be ordered against the newer build. */
  const TIED = { pid: 4103, build: 'cccccccccccc', installed: 0, version: '1.4.0' };

  /* ── The contexts alone ── */
  {
    const lines = [];
    const homes = new Map();
    const ctx = createContexts({ log: (l) => lines.push(l), envOf: (engine, id) => homes.get(`${engine}:${id}`) || null });
    const configure = (name, from, program, previous) => ctx.update({ engines: {
      claude: { channels: [{ name: 'Claude Code', program, args: ['--flag'], env: { SECRET_TOKEN: `shh-${name}` } }], storageDir: '',
        claudeSettings: { windowName: name, processWrapper: `/wrap/${name}`, extensionPath: `/ext/${name}` } },
      codex: { channels: [], storageDir: '', codexSettings: { followUpQueueMode: name } },
    }, env: { WINDOW: name } }, previous, from);
    /* The older window configures first, so the newer one has to take the machine's values over from it. */
    configure('older', OLDER, '/older/claude-0');
    let older = ctx.lastEnv();
    configure('newer', NEWER, '/newer/claude');
    let newer = ctx.lastEnv();
    homes.set('claude:conv-newer', newer);
    homes.set('claude:conv-older', older);
    const c = ctx.contexts();
    eq(typeof c.claude.inConversation, 'function', 'each engine context has inConversation');
    const inConv = (id, fn) => (typeof c.claude.inConversation === 'function' ? c.claude.inConversation(id, fn) : fn());
    let channelEvents = 0;
    let settingsEvents = 0;
    c.claude.onDidChangeChannels(() => { channelEvents += 1; });
    c.claude.onDidChangeSettings(() => { settingsEvents += 1; });
    const machine = [];
    const own = [];
    const fromOther = [];
    const heard = [];
    for (let i = 1; i <= 20; i++) {
      const before = channelEvents;
      const program = `/older/claude-${i % 2}`;
      if (i % 2) { configure('older', OLDER, program, older); older = ctx.lastEnv(); configure('newer', NEWER, '/newer/claude', newer); newer = ctx.lastEnv(); }
      else { configure('newer', NEWER, '/newer/claude', newer); newer = ctx.lastEnv(); configure('older', OLDER, program, older); older = ctx.lastEnv(); }
      heard.push(channelEvents - before);
      machine.push([programOf(c.claude.channels()), c.claude.claudeSettings().windowName, c.codex.codexSettings().followUpQueueMode]);
      own.push([programOf(inConv('conv-newer', () => c.claude.channels())), programOf(inConv('conv-older', () => c.claude.channels())),
        inConv('conv-older', () => c.claude.claudeSettings().windowName), inConv('conv-newer', () => c.codex.codexSettings().followUpQueueMode)]);
      /* Asked from inside the older window's own work, as a listener is called inside its configure. */
      fromOther.push(ctx.withEnv(older, () => [programOf(inConv('conv-newer', () => c.claude.channels())), programOf(inConv('not-open', () => c.claude.channels()))]));
    }
    eq(machine, Array(20).fill(['/newer/claude', 'newer', 'newer']), "the machine's channels and settings stay the newer build's through 20 rounds of the older window configuring");
    eq(own, Array.from({ length: 20 }, (_, k) => ['/newer/claude', `/older/claude-${(k + 1) % 2}`, 'older', 'newer']),
      "each conversation reads the channels and settings of its own window in inConversation");
    eq(fromOther, Array(20).fill(['/newer/claude', '/newer/claude']),
      "inside another window's work, inConversation gives a conversation its own window's channels, and the machine's for one the host does not know");
    eq(heard, Array(20).fill(1), "the channel listeners hear each change of the older window's own launch, and nothing when the newer window sends the same again");
    eq(settingsEvents, 0, 'the settings listeners hear nothing when no window\'s settings changed');
    eq(inConv('conv-newer', () => c.claude.env.WINDOW), 'newer', "ctx.env in inConversation is the conversation's window's environment");
    eq(ctx.withEnv(older, () => inConv('not-open', () => c.claude.claudeSettings().windowName)), 'newer',
      "a conversation whose window the host does not know reads the machine's settings, even inside another window's work");
    eq(inConv('conv-newer', () => 7), 7, 'inConversation returns what its function returns');
    /* windowOfConversation: which window the host knows a conversation by, '' for one it does not know. */
    eq(typeof c.claude.windowOfConversation, 'function', 'each engine context has windowOfConversation');
    const ofConv = (id) => (typeof c.claude.windowOfConversation === 'function' ? c.claude.windowOfConversation(id) : undefined);
    const [knownNewer, knownOlder] = [ofConv('conv-newer'), ofConv('conv-older')];
    eq([typeof knownNewer, !!knownNewer, !!knownOlder, knownNewer !== knownOlder], ['string', true, true, true],
      "windowOfConversation names each known conversation's window, a different name for each window");
    eq(ofConv('not-open'), '', "windowOfConversation is '' for a conversation whose window the host does not know");
    eq(ctx.withEnv(older, () => ofConv('conv-newer')), knownNewer, "windowOfConversation gives the same answer inside another window's work");
    const later = inConv('conv-older', async () => { await wait(10); return programOf(c.claude.channels()); });
    eq(await later, '/older/claude-0', 'what inConversation runs keeps its window after an await');

    const of = (who) => lines.filter((l) => l.includes(`window ${who.pid} `) && l.includes('starts Claude Code'));
    eq([of(NEWER).length, of(OLDER).length], [1, 21], "the log has a line for each launch a window sends that differs from its last one");
    const first = of(NEWER)[0] || '';
    eq(['aaaaaaaaaaaa', '1.4.0', '/newer/claude', '/wrap/newer', '/ext/newer', 'SECRET_TOKEN'].map((s) => first.includes(s)), [true, true, true, true, true, true],
      "the line names the window's build and version, each channel's program, the process wrapper, Claude Code's extension folder and the variables' names");
    eq(lines.filter((l) => l.includes('shh-')).length, 0, 'no line holds the value of a variable');
    eq(lines.filter((l) => l.includes(`window ${OLDER.pid} `) && l.includes('keeps its channels and settings for its own conversations')).length, 1,
      "the log says once that the older window's values stay with its own conversations");

    /* A build that cannot be ordered against the newer one: its window keeps its own values, the machine's stay. */
    configure('tied', TIED, '/tied/claude');
    const tied = ctx.lastEnv();
    homes.set('claude:conv-tied', tied);
    eq([programOf(c.claude.channels()), c.claude.claudeSettings().windowName, programOf(inConv('conv-tied', () => c.claude.channels()))],
      ['/newer/claude', 'newer', '/tied/claude'], "a window whose build cannot be ordered against the newer one does not set the machine's values");
    /* The newer build's window again: its values stand; a window of the same build sets them as well. */
    configure('newer', NEWER, '/newer/claude-2', newer);
    newer = ctx.lastEnv();
    configure('second', { ...NEWER, pid: 4104 }, '/newer/second');
    eq([programOf(c.claude.channels()), c.claude.claudeSettings().windowName], ['/newer/second', 'second'], "a window of the build that set the machine's values sets them again");
  }

  /* ── In a host, two windows of two builds ── */
  {
    const base = tmp('host-window-launch');
    const d = dirs(base);
    const fake = createFakeEngine();
    let host = null;
    const lines = [];
    const contexts = createContexts({ d, log: (l) => lines.push(l), envOf: (engine, id) => (host && typeof host.envOf === 'function' ? host.envOf(engine, id) : null) });
    host = createHost({ d, version: 't', log: () => {}, idleConversationMs: 60000, idleHostMs: 60000,
      makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }),
      onConfigure: (p, previous, from) => { contexts.update(p, previous, from); }, currentEnv: () => contexts.lastEnv(), withEnv: (env, fn) => contexts.withEnv(env, fn) });
    eq(await host.listen(), { listening: true }, 'a host listens');
    const windowOf = (name, who) => {
      const launch = { program: `/${name}/claude` };
      const heard = new Set();
      const w = remote.createBackend({ dirs: d, version: who.version, build: who.build, installed: who.installed, start: () => {}, reconnectMs: 100, connectMs: 3000,
        env: { ...process.env, WINDOW: name },
        engines: { opencode: { channels: () => [], storageDir: base },
          claude: { channels: () => [{ name: 'Claude Code', program: launch.program, args: [], env: {} }], storageDir: base, onDidChangeChannels: (fn) => { heard.add(fn); return { dispose: () => heard.delete(fn) }; },
            claudeSettings: () => ({ windowName: name, extensionPath: `/ext/${name}` }) } } });
      return { w, change: (p) => { launch.program = p; for (const fn of [...heard]) fn(); } };
    };
    const N = windowOf('newer', NEWER);
    const O = windowOf('older', OLDER);
    try {
      const cn = await N.w.createSession(base, {});
      const co = await O.w.createSession(base, {});
      const c = contexts.contexts();
      const inConv = (id, fn) => (typeof c.opencode.inConversation === 'function' ? c.opencode.inConversation(id, fn) : fn());
      eq(programOf(c.claude.channels()), '/newer/claude', "in a host, the older window that configured last leaves the machine's channels the newer build's");
      O.change('/older/claude-again');
      await until(() => programOf(contexts.withEnv(contexts.lastEnv(), () => c.claude.channels())) === '/older/claude-again');
      eq([programOf(c.claude.channels()), programOf(inConv(cn.id, () => c.claude.channels())), programOf(inConv(co.id, () => c.claude.channels()))],
        ['/newer/claude', '/newer/claude', '/older/claude-again'], "after the older window changes its launch, each conversation reads its own window's and the machine's stay the newer build's");
      eq(lines.filter((l) => /^window \d+ /.test(l) && l.includes('bbbbbbbbbbbb') && l.includes('/older/claude-again')).length, 1, "the host logs the older window's new launch with its build");
      cn.dispose();
      co.dispose();
    } finally {
      N.w.dispose();
      O.w.dispose();
      await host.close();
    }
  }
};
