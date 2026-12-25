// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex engine's lines for Show Status (src/engines/codex/status.js): the codex program, each channel's app-server
 * in this window, whether each CODEX_HOME's config.toml has Codex load the work plan plugin, its state database and the
 * model provider it signs in with, the conversations of this window waiting for the user, and the lines the engine's
 * other parts give with status(). Against the stand-in app-server (test/fake-codex-app-server.js) with
 * test/fake-codex/status.js answering initialize and config/read. Then Agent Tower's Show Status, which gives these lines
 * after its own (src/host.js, src/engine-status.js).
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, ok, bad, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const status = require(path.join(dir, 'status.js'));
  const features = require(path.join(dir, 'features.js'));
  const { createEngine } = require(path.join(dir, 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'status.js');
  const ID = 'agent-work-plan@agent-tower';
  /* The version of the plugin Agent Tower ships (chat/codex-plugin). */
  const shipped = require(path.join(dir, 'plugin.js')).pluginVersion();

  /* ── reading config.toml ── */
  {
    const home = tmp('codex-status-toml');
    const state = (text) => { fs.writeFileSync(path.join(home, 'config.toml'), text); return status.pluginLoadState(home, ID); };
    eq([
      state(`model = "x"\n\n[plugins."${ID}"]\nenabled = true\n`),
      state(`[plugins."${ID}"] # added by Codex\nenabled = false # turned off\n[plugins."other@aim"]\nenabled = true\n`),
      state(`[plugins."${ID}"]\n\n[plugins."other@aim"]\nenabled = false\n`),
      state(`[plugins."other@aim"]\nenabled = false\n[plugins."agent-work-plan@elsewhere"]\nenabled = false\n`),
      state(`[plugins]\n"${ID}" = { enabled = false }\n`),
      state(`plugins."${ID}".enabled = false\n`),
      state(`[plugins.'${ID}']\nenabled = false\n`),
      state(`[[plugins]]\nenabled = false\n`),
    ], ['loaded', 'not loaded', 'loaded', 'no entry', 'not loaded', 'not loaded', 'not loaded', 'no entry'],
    'config.toml\'s entry for the plugin says loaded or not loaded, in a section, an inline table or a dotted key, and another plugin\'s section is passed over');
    eq(status.pluginLoadState(tmp('codex-status-none'), ID), 'no entry', 'a CODEX_HOME without config.toml has no entry for it');
    const cache = path.join(home, 'plugins', 'cache', 'agent-tower', 'agent-work-plan');
    fs.mkdirSync(path.join(cache, '0.2.0', '.codex-plugin'), { recursive: true });
    fs.mkdirSync(path.join(cache, '0.1.0', '.codex-plugin'), { recursive: true });
    fs.mkdirSync(path.join(cache, 'partial'), { recursive: true });
    eq(status.cachedVersions(home, 'agent-tower', 'agent-work-plan'), ['0.1.0', '0.2.0'], 'the versions in Codex\'s plugin cache are the folders that hold a plugin manifest');
    eq([status.versionOf('agent_tower/0.177.4 (Ubuntu 24.4.0; x86_64) xterm (agent_tower; 1.0.0)'), status.versionOf('something else')], ['0.177.4', ''],
      'the Codex version is the one after the client name in initialize\'s user agent');
  }

  /* ── the engine's lines ── */
  {
    const bin = tmp('codex-status-bin');
    const exe = process.platform === 'win32' ? 'codex.exe' : 'codex';
    fs.writeFileSync(path.join(bin, exe), '');
    const homeA = tmp('codex-status-home-a');
    const homeB = tmp('codex-status-home-b');
    fs.writeFileSync(path.join(homeA, 'config.toml'), `[plugins."${ID}"]\nenabled = true\n`);
    fs.mkdirSync(path.join(homeA, 'plugins', 'cache', 'agent-tower', 'agent-work-plan', '0.3.0', '.codex-plugin'), { recursive: true });
    fs.writeFileSync(path.join(homeB, 'config.toml'), 'model_provider = "top-level"\n[profiles.b]\nmodel_provider = "amazon-bedrock"\n[model_providers.amazon-bedrock.aws]\nregion = "us-west-2"\n'
      + '[plugins."agent-work-plan@elsewhere"]\nenabled = true\n[plugins."agent-work-plan@off-too"]\nenabled = false\n');
    for (const n of ['state_5.sqlite', 'state_12.sqlite', 'state_7.sqlite', 'state_x.sqlite', 'goals_9.sqlite']) fs.writeFileSync(path.join(homeB, n), '');
    const channels = () => [
      { name: 'One', program: process.execPath, args: [fake], env: { CODEX_HOME: homeA, FAKE_CODEX_EXTRA: extra, FAKE_CODEX_PROVIDER: 'test-provider', FAKE_CODEX_PROVIDER_NAME: 'Test Provider' } },
      { name: 'Two', program: '', args: ['--profile', 'b'], env: { CODEX_HOME: homeB } },
    ];
    const heard = [];
    const parts = [
      { create: () => ({ status: () => ['Codex wake-ups: none set'] }) },
      { create: () => ({ status: async () => 'Codex commands left running: none\nsecond line' }) },
      { create: () => ({ status: () => { throw new Error('broken'); } }) },
      { create: () => ({ status: () => new Promise(() => {}) }) },
      { create: () => ({ status: () => { heard.push('asked'); return [42, 'Codex last: kept']; } }) },
    ];
    /* Only status.js and these parts: the engine's other parts (wake-ups and the rest) would add their lines too. */
    const own = features.splice(0, features.length);
    features.push(status, ...parts);
    /* How long a part, and the app-server's config/read, may take: the part that never answers waits this long, and the
       stand-in app-server's answer has to come within it on a slow machine. */
    const WAIT = 1000;
    const engine = createEngine({ channels, env: { PATH: bin }, home: tmp('codex-status-userhome'), version: '9.9.9', statusWaitMs: WAIT, findPython: () => null });
    try {
      const before = await engine.statusRows();
      eq(before.slice(0, 3), [
        `Codex program: ${path.join(bin, exe)} (on PATH)`,
        `Codex channel "One" (default): no app-server started in this window; it would run ${process.execPath} ${fake} app-server with CODEX_HOME ${homeA}`,
        `Codex channel "Two": no app-server started in this window; it would run ${path.join(bin, exe)} --profile b app-server with CODEX_HOME ${homeB}`,
      ], 'before anything runs, the lines name the program found and what each channel would start, and with which CODEX_HOME');
      eq(before.slice(3, 9), [
        `Codex work plan plugin in ${homeA}: loaded (${ID} 0.3.0); NOT the copy Agent Tower ships (other version: Agent Tower ships ${shipped})`,
        `Codex state database in ${homeA}: (not found)`,
        `Codex account in ${homeA}: OpenAI (ChatGPT sign-in or an API key) (the model provider in config.toml)`,
        `Codex work plan plugin in ${homeB}: not installed (config.toml has no [plugins."${ID}"]); agent-work-plan@elsewhere, the same plugin from another marketplace, is loaded there instead`,
        `Codex state database in ${homeB}: ${path.join(homeB, 'state_12.sqlite')}`,
        `Codex account in ${homeB}: Amazon Bedrock · us-west-2 (the model provider in config.toml)`,
      ], 'each CODEX_HOME says whether its config.toml has Codex load the plugin, and names the copy from another marketplace that Codex loads, which state database Codex keeps there, the newest, and, with no app-server started, the model provider read from config.toml, the channel\'s --profile choosing its own');
      eq(before[9], 'Codex waiting for you: nothing', 'with no conversation open, nothing waits for the user');
      eq(before.slice(10), ['Codex wake-ups: none set', 'Codex commands left running: none', 'second line',
        'Codex: a part of the engine gave no status: broken', `Codex: a part of the engine gave no status: no answer within ${WAIT} ms`, 'Codex last: kept'],
      'the other parts\' lines follow in their order, a string split into lines and anything not a string left out, and one that fails or does not answer says so');

      const conv = await engine.createSession('/w');
      const after = await engine.statusRows();
      const one = after.find((l) => l.startsWith('Codex channel "One"')) || '';
      const pid = conv._server.pid;
      eq(one, `Codex channel "One" (default): app-server pid ${pid}, Codex 0.177.4, CODEX_HOME ${homeA}, model provider test-provider, 1 conversation open`
        + ' (user agent: agent_tower/0.177.4 (Test OS 1.0; x86_64) (agent_tower; 9.9.9))',
      'a running app-server\'s line has its process, the Codex version and CODEX_HOME its initialize answer gave, the model provider config/read gives, and the conversations open on it');
      eq(after.filter((l) => l.startsWith('Codex channel "Two"')).length === 1 && after.some((l) => l.startsWith('Codex channel "Two": no app-server')), true,
        'and a channel that has not started still says so');
      eq([after.filter((l) => l.startsWith('Codex account in ')), after.find((l) => l.startsWith('Codex waiting for you:'))],
        [[`Codex account in ${homeA}: Test Provider (the model provider in config.toml)`, `Codex account in ${homeB}: Amazon Bedrock · us-west-2 (the model provider in config.toml)`],
          'Codex waiting for you: nothing'],
        'a running app-server\'s CODEX_HOME names the model provider its config/read gives; one not started names the one in its config.toml; an idle conversation waits for nothing');
      conv.dispose();
    } finally {
      await engine.dispose();
      features.splice(0, features.length, ...own);
    }
    eq(heard, ['asked', 'asked'], 'each part is asked once each time');
  }

  /* ── the conversations of this window that wait for the user ── */
  {
    const conv = (id, title, st, kind) => ({ id, title, status: st, waitingKind: kind, _channel: 'One' });
    const open = new Map([
      ['a', conv('a', 'Import the statements', 'waiting', 'permission')],
      ['b', conv('b', 'Busy one', 'working', '')],
      ['c', conv('c', '', 'waiting', 'question')],
      ['d', conv('d', 'Idle one', 'idle', '')],
    ]);
    const api = { ctx: { statusWaitMs: 50 }, log() {}, open, features: [], ownServers: () => [], pick: () => ({ name: 'One' }), server: () => Promise.reject(new Error('none')) };
    const part = status.create(api);
    const lines = await part.engine.statusRows.call({ program: () => '' });
    eq(lines.find((l) => l.startsWith('Codex waiting for you:')),
      'Codex waiting for you: Import the statements (an approval; 1 to decide), c (a question; 1 to decide)',
      'the open conversations waiting for an approval or an answer are named, by title or else by id, with what each waits for and how many to decide');
  }

  /* ── how many requests each waits for: for the user to decide, and those Codex answers by itself ── */
  {
    const leftovers = path.join(root, 'test', 'fake-codex', 'leftovers.js');
    const engine = createEngine({ channels: () => [{ name: 'L', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: leftovers, CODEX_HOME: tmp('codex-status-wait-home') } }],
      env: process.env, home: tmp('codex-status-wait-user'), statusWaitMs: 1000, findPython: () => null });
    try {
      const seen = (c, type) => new Promise((resolve) => { const off = c.on((ev) => { if (ev.type === type) { if (typeof off === 'function') off(); resolve(ev); } }); });
      const a = await engine.createSession('/w');
      const b = await engine.createSession('/w');
      const asked = seen(a, 'permission');
      a.send('edit-choice');
      await asked;
      const later = seen(b, 'question');
      b.send('nonblocking');
      await later;
      const line = (await engine.statusRows()).find((l) => l.startsWith('Codex waiting for you:'));
      eq(line, `Codex waiting for you: ${String(a.title || a.id)} (an approval; 1 to decide), ${String(b.title || b.id)} (0 to decide, 1 Codex will answer itself)`,
        'an approval is one for the user to decide, and a question Codex answers by itself when its time is up is counted apart');
      a.dispose(); b.dispose();
    } finally { await engine.dispose(); }
  }

  /* ── the plugin's line: the version shipped, the launcher its hooks start, and the token mode ── */
  {
    const plugin = require(path.join(dir, 'plugin.js'));
    const names = require(path.join(dir, 'plugin-names.js'));
    const home = tmp('codex-status-plugin-home');
    const stage = path.join(tmp('codex-status-plugin-stage'), 'codex');
    plugin.stageMarketplace(stage, { python: null, platform: 'linux' });
    const cache = path.join(names.cacheDir(home), shipped);
    fs.mkdirSync(path.dirname(cache), { recursive: true });
    fs.cpSync(path.join(stage, 'agent-work-plan'), cache, { recursive: true });
    fs.writeFileSync(path.join(home, 'config.toml'), `[plugins."${ID}"]\nenabled = true\n`);
    const at = { platform: 'linux', machine: 'machine-one' };
    const fitFile = path.join(cache, plugin.DIGEST_FILE);
    const fitted = fs.readFileSync(fitFile, 'utf8');
    const lines = [status.pluginLine(home, { ...at, python: null }), status.pluginLine(home, { ...at, python: plugin.SHIPPED_PYTHON })];
    /* As an earlier build fitted its copy, to start Python. */
    fs.writeFileSync(fitFile, `${fitted.split('\n')[0]}\nrun-python.sh\n`);
    lines.push(status.pluginLine(home, { ...at, python: plugin.SHIPPED_PYTHON }));
    fs.writeFileSync(fitFile, fitted);
    eq(lines,
      [`Codex work plan plugin in ${home}: loaded (${ID} ${shipped}); the same as the copy Agent Tower ships (${shipped})`,
        `Codex work plan plugin in ${home}: loaded (${ID} ${shipped}); the same as the copy Agent Tower ships (${shipped})`,
        `Codex work plan plugin in ${home}: loaded (${ID} ${shipped}); NOT the copy Agent Tower ships (hooks that start another program than this build's launcher, reinstall to update it: Agent Tower ships ${shipped})`],
      'Codex\'s copy names the version Agent Tower ships when it is that copy, with or without a Python found, and one an earlier build fitted to start Python is not current');
    const e2 = createEngine({ channels: () => [{ name: 'P', program: path.join(tmp('codex-status-plugin-none'), 'codex'), args: [], env: { CODEX_HOME: home } }],
      env: { PATH: '' }, home: tmp('codex-status-plugin-user'), platform: 'linux', findPython: () => plugin.SHIPPED_PYTHON });
    try {
      const rows = await e2.statusRows();
      eq(rows.find((l) => l.startsWith('Codex work plan plugin in ')), status.pluginLine(home, { python: plugin.SHIPPED_PYTHON }),
        'Show Status checks the copy against the Python found now');
    } finally { await e2.dispose(); }
    fs.writeFileSync(path.join(home, 'config.toml'), `[plugins."${ID}"]\nenabled = false\n`);
    const before = status.pluginLine(home, { ...at, python: null });
    fs.mkdirSync(names.planDir(home), { recursive: true });
    fs.writeFileSync(path.join(names.planDir(home), plugin.UNLOADED_MARKER), 'now\n');
    eq([before.split(': ').slice(1).join(': ').split(';')[0], status.pluginLine(home, { ...at, python: null })],
      [`INSTALLED BUT NOT LOADED (config.toml sets enabled = false for ${ID}`,
        `Codex work plan plugin in ${home}: not loaded, as the Interface features token mode has it (${ID} ${shipped}); the same as the copy Agent Tower ships (${shipped})`],
      'a plugin config.toml does not load is a fault to fix, unless the token mode unloaded it, which the line says');
  }

  /* ── the plugin's line names the build that staged the copy Codex installs from ── */
  {
    const plugin = require(path.join(dir, 'plugin.js'));
    const names = require(path.join(dir, 'plugin-names.js'));
    const home = tmp('codex-status-stager-home');
    const stage = path.join(tmp('codex-status-stager-stage'), 'codex');
    plugin.stageMarketplace(stage, { python: null, platform: 'linux' });
    const cache = path.join(names.cacheDir(home), shipped);
    fs.mkdirSync(path.dirname(cache), { recursive: true });
    fs.cpSync(path.join(stage, 'agent-work-plan'), cache, { recursive: true });
    fs.writeFileSync(path.join(home, 'config.toml'), `[marketplaces.agent-tower]\nsource = ${JSON.stringify(stage)}\n\n[plugins."${ID}"]\nenabled = true\n`);
    const line = () => status.pluginLine(home, { platform: 'linux', machine: 'machine-one', python: null });
    const base = `Codex work plan plugin in ${home}: loaded (${ID} ${shipped}); the same as the copy Agent Tower ships (${shipped})`;
    const none = line();
    fs.writeFileSync(path.join(stage, plugin.STAGED_BY), `${JSON.stringify({ version: '1.5.0', installed: 0, digest: 'd' })}\n`);
    const old = line();
    const id = '34db0a2da164.20261220T031512345Z';
    fs.writeFileSync(path.join(stage, plugin.STAGED_BY), `${JSON.stringify({ version: '1.6.0', installed: 0, id, digest: 'd' })}\n`);
    eq([none, old, line()], [base, `${base}; staged by Agent Tower 1.5.0`, `${base}; staged by Agent Tower 1.6.0 (build ${id})`],
      'with no record beside the staged copy the line is as it was; a record names the build that staged it, and its package\'s build id where it has one');
  }

  /* ── starting the default channel's app-server for the lines ── */
  {
    const missing = path.join(tmp('codex-status-missing'), 'codex');
    const engine = createEngine({ channels: () => [{ name: 'Gone', program: missing, args: [], env: { CODEX_HOME: tmp('codex-status-home-c') } }], env: { PATH: '' }, home: tmp('codex-status-userhome2') });
    try {
      const quiet = await engine.statusRows();
      const asked = await engine.statusRows({ start: true });
      const desktop = process.platform === 'darwin' || process.platform === 'win32';
      eq([quiet[0], /^Codex channel "Gone" \(default\): no app-server started/.test(quiet[1])],
        [`Codex program: none on PATH, in Codex's VS Code extension${desktop ? ', where its installers put it or in the ChatGPT desktop app' : ' or where its installers put it'}`, true],
        'without start nothing is started, and the line says where a codex was looked for');
      if (asked[1] === `Codex channel "Gone" (default): Codex could not be started: ${missing} does not exist. Set "program" in the Gone channel of the agentTower.chat.codex.channels setting to the path of the codex program, or remove it to use the one Agent Tower finds.`) {
        ok('with start, a channel whose app-server cannot start says why, once');
      }
      else bad(`with start, a channel whose app-server cannot start says why, once: got ${JSON.stringify(asked[1])}`);
    } finally { await engine.dispose(); }
  }

  /* ── Agent Tower: Show Status (src/host.js, src/engine-status.js) ── */
  {
    const fakeVs = require(path.join(root, 'test', 'fake-vscode'));
    /* The core as extension.js starts it, with nothing else; `part` is what the chat pages hand it (chat/index.js). */
    const core = (part, over = {}) => {
      const { vscode, control } = fakeVs.create();
      const undo = fakeVs.install(vscode);
      fakeVs.fresh(root);
      const subs = [];
      const context = { subscriptions: subs, globalState: fakeVs.memento(), workspaceState: fakeVs.memento(),
        globalStorageUri: vscode.Uri.file(tmp('codex-status-storage')), extensionPath: root };
      const api = require(path.join(root, 'src', 'host.js')).start(context, { appendLine: (l) => control.state.log.push(l), show() {} },
        { noticeDelayMs: 0, home: tmp('codex-status-shared'), statusWaitMs: over.waitMs || 2000 });
      const offer = part ? api.offerStatus(part) : null;
      return { control, api, offer, show: () => control.state.handlers['agentTower.showStatus'](),
        close() { for (const d of subs.splice(0)) { try { d.dispose(); } catch (_) { /* gone */ } } undo(); } };
    };
    const HEAD = /^Agent Tower \d+\.\d+\.\d+: protocol 1/;
    const bin = tmp('codex-status-show-bin');
    const exe = process.platform === 'win32' ? 'codex.exe' : 'codex';
    fs.writeFileSync(path.join(bin, exe), '');
    const home = tmp('codex-status-show-home');
    const w = core({ engine: (id) => (id === 'codex' ? engine : null), started: () => true });
    const { createEngine: makeEngine } = require(path.join(dir, 'index.js'));
    const engine = makeEngine({ channels: () => [{ name: 'One', program: process.execPath, args: [fake], env: { CODEX_HOME: home } }],
      env: { PATH: bin }, home: tmp('codex-status-show-user'), statusWaitMs: 50 });
    try {
      const lines = await w.show();
      const first = lines.findIndex((l) => l.startsWith('Codex program:'));
      eq([HEAD.test(lines[0]), lines[first], lines[first + 1], first > lines.findIndex((l) => l.startsWith('Extensions using it:'))],
        [true, `Codex program: ${path.join(bin, exe)} (on PATH)`,
          `Codex channel "One" (default): no app-server started in this window; it would run ${process.execPath} ${fake} app-server with CODEX_HOME ${home}`, true],
        'with the chat pages\' Codex engine there, Show Status gives its lines after the core\'s, the codex program and the channels first');
      eq([lines.some((l) => l.startsWith(`Codex work plan plugin in ${home}: `)), w.control.state.log.slice(-lines.length)],
        [true, lines], 'then the work plan plugin\'s line, and the output channel gets the same lines');
      eq(lines.some((l) => /app-server pid/.test(l)), false, 'and asking starts no app-server');
      w.offer.dispose();
      eq((await w.show()).filter((l) => l.startsWith('Codex')), [], 'once the chat pages take their engines back, Show Status has no Codex lines');
    } finally { w.close(); await engine.dispose(); }

    const said = async (part, over) => {
      const c = core(part, over);
      try { const lines = await c.show(); return { core: HEAD.test(lines[0]) && lines.some((l) => l.startsWith('Workspace trusted:')), codex: lines.filter((l) => l.startsWith('Codex')), log: c.control.state.log.slice() }; }
      finally { c.close(); }
    };
    const none = await said({ engine: () => null, started: () => true });
    const early = await said({ engine: () => null, started: () => false });
    const bare = await said({ engine: () => ({ label: 'Codex' }), started: () => true });
    const broken = await said({ engine: () => ({ statusRows: async () => { throw new Error('the host went away'); } }), started: () => true });
    const thrown = await said({ engine: () => { throw new Error('no backend'); }, started: () => { throw new Error('no backend'); } });
    eq([none, early, bare, broken].map((x) => [x.core, x.codex]), [
      [true, ['Codex: the chat pages run no Codex engine in this window']],
      [true, ['Codex: the chat pages have not started their engines in this window yet']],
      [true, ['Codex: its engine gives no status lines here']],
      [true, ['Codex: its engine gave no status: the host went away']],
    ], 'with no Codex engine, one that has not started, one without statusRows, or one whose statusRows fails, Show Status says so in one line and gives the rest');
    eq([thrown.core, thrown.codex], [true, ['Codex: the chat pages have not started their engines in this window yet']],
      'and a backend that throws when asked is taken as not started');
    const stuck = core({ engine: () => ({ statusRows: () => new Promise(() => {}) }), started: () => true }, { waitMs: 50 });
    try {
      const shown = stuck.show();
      await new Promise((r) => setTimeout(r, 10));
      const before = stuck.control.state.log.slice();
      const late = await shown;
      eq([before.some((l) => HEAD.test(l)), before.some((l) => l.startsWith('Codex')), late.filter((l) => l.startsWith('Codex'))],
        [true, false, ['Codex: its engine gave no status: no answer within 50 ms']],
        'an engine that does not answer holds back none of the core\'s lines, which are written at once, and its own line says it did not answer in time');
    } finally { stuck.close(); }
    const alone = core(null);
    try { eq((await alone.show()).filter((l) => l.startsWith('Codex')), [], 'without the chat pages Show Status has no Codex lines'); }
    finally { alone.close(); }
    const es = require(path.join(root, 'src', 'engine-status.js'));
    eq(es.ENGINES.map((e) => [e.id, e.label]), [['claude', 'Claude Code'], ['codex', 'Codex'], ['antigravity', 'Antigravity']], 'Claude Code\'s engine, Codex\'s and Antigravity\'s, in that order');
    const noClaude = 'Claude Code: the chat pages run no Claude Code engine in this window';
    const noAgy = 'Antigravity: the chat pages run no Antigravity engine in this window';
    const codexOnly = (stub) => (id) => (id === 'codex' ? stub : null);
    eq(await es.engineLines({ engine: codexOnly({ statusRows() { return this === undefined ? ['no this'] : ['Codex one', 7, 'Codex two\nCodex three']; } }) }),
      [noClaude, 'Codex one', 'Codex two', 'Codex three', noAgy], 'statusRows is called as the engine\'s method, and only its strings are kept, split at line breaks');
    const asked = [];
    eq(await es.engineLines({ engine: codexOnly({ statusRows: () => ['Codex program: /bin/codex (on PATH)'] }),
      lines(id) { asked.push([id, this !== undefined]); return Promise.resolve(id === 'codex' ? ['Codex work plan: one', 3, 'Codex plans: /p\nmore'] : []); } }),
    [noClaude, 'Codex program: /bin/codex (on PATH)', 'Codex work plan: one', 'Codex plans: /p', 'more', noAgy], 'the chat pages\' own lines about the engine follow its lines, only strings, split');
    eq(asked, [['claude', true], ['codex', true], ['antigravity', true]], 'asked once for each engine, with its id, as the part\'s method');
    eq(await es.engineLines({ engine: () => null, started: () => true, lines: (id) => (id === 'codex' ? ['Codex work plan: kept'] : []) }),
      [noClaude, 'Codex: the chat pages run no Codex engine in this window', 'Codex work plan: kept', noAgy], 'they come with no engine loaded as well');
    eq(await es.engineLines({ engine: () => null, lines: () => new Promise(() => {}) }, { waitMs: 30 }),
      [noClaude, 'Claude Code: the chat pages gave no status of their own: no answer within 30 ms',
        'Codex: the chat pages run no Codex engine in this window', 'Codex: the chat pages gave no status of their own: no answer within 30 ms',
        noAgy, 'Antigravity: the chat pages gave no status of their own: no answer within 30 ms'],
      'lines that do not come in time give a line saying so');
    const rows = { claude: ['Claude Code: program /bin/claude, on PATH; version 2.1.346 (checked)'], codex: ['Codex program: /bin/codex (on PATH)'], antigravity: ['Antigravity program: /bin/agy, version 1.5.32'] };
    eq(await es.engineLines({ engine: (id) => ({ statusRows: () => rows[id] }) }),
      [...rows.claude, ...rows.codex, ...rows.antigravity], 'Claude Code\'s lines come before Codex\'s, and Antigravity\'s after them');
  }
};
