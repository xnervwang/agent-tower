// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation host that no window configures (src/agent-host/host.js loadWithoutWindow, no-window.js
 * createNoWindowConfigure, context.js update's `alone`).
 *
 * With no configure for noWindowWaitMs the host loads the engines with what noWindowConfigure() gives, once, marked
 * alone and from no window; a window that configures first leaves it nothing to do, and one that configures while it
 * reads wins over what it read. A failure (the environment cannot be read) loads nothing and says why, and may be asked
 * again; nothing to load with loads nothing either. The modules see how the engines were loaded.
 *
 * After such a load the first window's channels and settings replace the kept ones, whatever its build, and OpenCode
 * takes that window's options (its restart(), which waits for the turns that run); a later window of an older build
 * does not, as before.
 *
 * noWindowConfigure() itself: only while schedules/enabled.json says scheduled tasks are on and runInBackground is not
 * off, in a format this build reads; with the newest kept settings and the login shell's environment; 'env-failed' when that cannot be read.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { createContexts } = H('context.js');
  const N = H('no-window.js');
  const E = H('engines-config.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  const KEPT = { engines: { opencode: { channels: [{ name: 'Kept', program: '', args: [], env: {} }], storageDir: '/kept',
    opencode: { binaryPath: '/kept/opencode', env: {}, permissions: true, configs: null, config: null, scratch: false } } }, env: { PATH: '/login/bin', FROM_LOGIN: '1' } };

  /* A host with `load` as its noWindowConfigure and a router over a fake OpenCode; `restarts` hears backend.restart(). */
  const hostWith = async (name, load, extra = {}) => {
    const d = dirs(tmp(name));
    const logs = [];
    const heard = [];
    const made = [];
    const restarts = [];
    const fake = createFakeEngine();
    const contexts = createContexts({ d, log: (l) => logs.push(l) });
    let api = null;
    const host = createHost({ d, version: 't', log: (l) => logs.push(l), idleHostMs: 600000, noWindowWaitMs: extra.waitMs || 200,
      noWindowConfigure: load, modules: [(a) => { api = a; return { dispose() {} }; }],
      onConfigure: (params, previous, from, opts) => { heard.push({ params, from, alone: !!(opts && opts.alone) }); contexts.update(params, previous, from, opts); },
      currentEnv: () => contexts.lastEnv(),
      onRestart: (o) => contexts.setOpenCode(o),
      makeBackend: (engines) => {
        made.push(engines);
        const router = createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) });
        return Object.assign({}, router, { restart: async (next) => { restarts.push(next); } });
      } });
    await host.listen();
    const window = (o = {}) => remote.createBackend({ dirs: d, version: 't', build: o.build || '', installed: o.installed || 0, reconnectMs: 100, connectMs: 5000, notice: () => {}, start: async () => {},
      engines: { opencode: { channels: () => o.channels || [{ name: 'Window', env: { FROM_WINDOW: '1' } }], storageDir: d.base,
        opencode: () => ({ binaryPath: '/window/opencode', env: { AWS_PROFILE: 'from-window' } }) } } });
    return { d, host, logs, heard, made, restarts, contexts, api: () => api, window };
  };

  /* No window: the engines load from what was kept, once. */
  {
    let calls = 0;
    const t = await hostWith('nowin-alone', async () => { calls += 1; return { params: KEPT, incomplete: [{ engine: 'opencode', missing: ['AWS_BEARER_TOKEN_BEDROCK'] }], folder: '/work/proj' }; });
    try {
      eq(t.host.noWindowLoad().state, 'waiting', 'before the wait is over the host waits for a window');
      await until(() => t.made.length > 0, 3000);
      eq([calls, t.heard.length, t.heard[0] && t.heard[0].alone, t.heard[0] && t.heard[0].from], [1, 1, true, null], 'with no window for the wait, the host configures itself once, alone and from no window');
      eq(t.made[0], KEPT.engines, 'the engines load with the kept settings');
      eq([t.contexts.lastEnv(), t.contexts.provisional], [KEPT.env, true], 'with the login shell\'s environment, as the machine\'s until a window comes');
      const s = t.api().noWindowLoad();
      eq([s.state, s.folder, s.incomplete], ['loaded', '/work/proj', [{ engine: 'opencode', missing: ['AWS_BEARER_TOKEN_BEDROCK'] }]], 'the modules see that the engines were loaded without a window, and what is incomplete');
      eq(t.logs.some((l) => /no window configured the host: it loaded the engines .* opencode lacks AWS_BEARER_TOKEN_BEDROCK/.test(l)), true, 'the log says so, naming what is lacking');
      await t.api().loadWithoutWindow();
      eq([calls, t.made.length], [1, 1], 'asked again once loaded, it does nothing');

      /* The first window takes over. */
      const w = t.window({ build: 'old', installed: 1, version: '1.0.0' });
      try {
        await w.listSessions({});
        await until(() => t.restarts.length > 0, 3000);
        eq([t.contexts.provisional, t.contexts.contexts().opencode.channels().map((c) => c.name)], [false, ['Window']], 'the first window\'s channels replace the kept ones, whatever its build');
        eq(t.restarts[0] && t.restarts[0].binaryPath, '/window/opencode', 'OpenCode takes that window\'s options');
        eq(t.contexts.contexts().opencode.opencode().binaryPath, '/window/opencode', 'and starts with them from then on');
        eq(t.api().noWindowLoad().state, 'window', 'the modules see that a window configures the host now');
      } finally { await w.dispose(); }
    } finally { await t.host.close(); }
  }

  /* A window first: nothing is loaded without one. */
  {
    let calls = 0;
    /* The wait is long enough for a window to configure the host within it; the check then lets it pass, by which time
       the host would have loaded the engines without a window had the window's configure not ended the wait. */
    const WAIT = 5000;
    const t = await hostWith('nowin-window-first', async () => { calls += 1; return { params: KEPT }; }, { waitMs: WAIT });
    const listened = Date.now();
    try {
      const w = t.window();
      await w.listSessions({});
      await until(() => t.made.length === 1, WAIT);
      await wait(Math.max(0, listened + WAIT + 300 - Date.now()));
      eq([calls, t.made.length, t.heard.every((h) => !h.alone), t.host.noWindowLoad().state], [0, 1, true, 'window'], 'a window that configures within the wait leaves nothing to load without one');
      await w.dispose();
    } finally { await t.host.close(); }
  }

  /* A window while it reads: the window wins. */
  {
    let release = null;
    const t = await hostWith('nowin-race', () => new Promise((r) => { release = () => r({ params: KEPT }); }), { waitMs: 100 });
    try {
      await until(() => !!release, 3000);
      eq(t.host.noWindowLoad().state, 'reading', 'while noWindowConfigure() runs, the state says so');
      const w = t.window();
      await w.listSessions({});
      release();
      await wait(100);
      eq([t.made.length, t.heard.filter((h) => h.alone).length, t.contexts.contexts().opencode.channels().map((c) => c.name)], [1, 0, ['Window']],
        'a window that configures while the host reads wins: what was read is dropped');
      await w.dispose();
    } finally { await t.host.close(); }
  }

  /* A failure, then asked again. */
  {
    let fail = true;
    const t = await hostWith('nowin-failed', async () => (fail ? { failed: { reason: 'env-failed', detail: 'timeout: the login shell /bin/zsh did not finish within 15 s' } } : { params: KEPT }));
    try {
      await until(() => t.host.noWindowLoad().state === 'failed', 3000);
      const s = t.host.noWindowLoad();
      eq([s.reason, t.made.length, t.heard.length], ['env-failed', 0, 0], 'when the environment cannot be read, nothing is loaded, and the state says why');
      eq(t.logs.some((l) => /loading the engines without one failed \(env-failed\): timeout/.test(l)), true, 'the log says why');
      fail = false;
      const again = await t.api().loadWithoutWindow();
      eq([again.state, t.made.length], ['loaded', 1], 'a module may ask again, which loads once it works');
    } finally { await t.host.close(); }
  }

  /* Nothing to load with. */
  {
    const t = await hostWith('nowin-skip', async () => ({ skip: 'scheduled tasks are off' }));
    try {
      await until(() => t.host.noWindowLoad().state === 'none', 3000);
      eq([t.host.noWindowLoad().reason, t.made.length], ['scheduled tasks are off', 0], 'with nothing to load with, nothing is loaded');
    } finally { await t.host.close(); }
  }

  /* After a window took over, an older one does not set the machine's values. */
  {
    const c = createContexts({});
    c.update({ engines: { claude: { channels: [{ name: 'Kept' }], storageDir: '', claudeSettings: { windowName: 'kept' } } }, env: { A: '1' } }, null, null, { alone: true });
    c.update({ engines: { claude: { channels: [{ name: 'New' }], claudeSettings: { windowName: 'new' } } }, env: { B: '1' } }, null, { pid: 1, build: 'n', installed: 200, version: '2.0.0' });
    c.update({ engines: { claude: { channels: [{ name: 'Old' }], claudeSettings: { windowName: 'old' } } }, env: { C: '1' } }, null, { pid: 2, build: 'o', installed: 100, version: '2.0.0' });
    eq(c.withEnv(null, () => [c.contexts().claude.channels().map((x) => x.name), c.contexts().claude.claudeSettings().windowName]), [['New'], 'new'],
      'once a window has replaced the kept values, an older window keeps its own for its conversations as before');
  }

  /* noWindowConfigure() itself. */
  {
    const d = dirs(tmp('nowin-configure'));
    const folder = path.join(d.base, 'proj');
    fs.mkdirSync(folder, { recursive: true });
    const enabled = (v) => { fs.mkdirSync(path.join(d.base, 'schedules'), { recursive: true }); fs.writeFileSync(path.join(d.base, 'schedules', 'enabled.json'), JSON.stringify(v)); };
    let reads = 0;
    const ok = async () => { reads += 1; return { ok: true, env: { PATH: '/login/bin', AWS_PROFILE: 'work' } }; };
    eq(await N.createNoWindowConfigure({ d, readEnv: ok })(), { skip: 'scheduled tasks are off' }, 'with no enabled.json, scheduled tasks are off and nothing loads');
    enabled({ format: 1, writer: {}, enabled: false });
    eq((await N.createNoWindowConfigure({ d, readEnv: ok })()).skip, 'scheduled tasks are off', 'nor with enabled false');
    /* This build reads up to format 2 (src/schedules/format.js FORMAT). */
    enabled({ format: 3, writer: {}, enabled: true });
    eq((await N.createNoWindowConfigure({ d, readEnv: ok })()).skip, 'scheduled tasks are off', 'nor with a newer format of enabled.json');
    enabled({ format: 1, writer: {}, enabled: true, runInBackground: false });
    eq((await N.createNoWindowConfigure({ d, readEnv: ok })()).skip, 'scheduled tasks are off', 'nor while the windows run their conversations themselves (runInBackground false)');
    enabled({ format: 1, writer: {}, enabled: true });
    eq((await N.createNoWindowConfigure({ d, readEnv: ok })()).skip, 'no window has given settings to keep', 'with scheduled tasks on and nothing kept, nothing loads');
    eq(reads, 0, 'and the login shell is not read for nothing');
    E.save(d, { folder, engines: { claude: { channels: [{ name: 'Bedrock', env: { AWS_PROFILE: 'work', CLAUDE_CODE_USE_BEDROCK: '1' } }], storageDir: '/s' } }, from: { build: 'w' } });
    const r = await N.createNoWindowConfigure({ d, readEnv: ok })();
    eq([r.params.env, r.params.engines.claude.channels[0].env, r.folder, r.incomplete], [{ PATH: '/login/bin', AWS_PROFILE: 'work' }, { AWS_PROFILE: 'work', CLAUDE_CODE_USE_BEDROCK: '1' }, folder, []],
      'with settings kept, the login shell\'s environment and those settings go to configure, the channel with its Bedrock variables');
    const f = await N.createNoWindowConfigure({ d, readEnv: async () => ({ ok: false, reason: 'exit', detail: 'the login shell /bin/zsh ended with code 1' }) })();
    eq(f, { failed: { reason: 'env-failed', detail: 'exit: the login shell /bin/zsh ended with code 1' } }, 'when the environment cannot be read it fails as env-failed, with no environment to fall back on');
  }
};
