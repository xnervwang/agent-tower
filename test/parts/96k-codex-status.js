// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex engine's lines for Show Status (src/engines/codex/status.js): the codex program, each channel's app-server
 * in this window, whether each CODEX_HOME's config.toml has Codex load the work plan plugin, and the lines the engine's
 * other parts give with status(). Against the stand-in app-server (test/fake-codex-app-server.js) with
 * test/fake-codex/status.js answering initialize and config/read.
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
  const ID = 'agent-work-plan@agent-plus';
  /* The version of the plugin Agent Plus ships (chat/codex-plugin). */
  const shipped = require(path.join(dir, 'plugin.js')).pluginVersion();

  /* ── reading config.toml ── */
  {
    const home = tmp('codex-status-toml');
    const state = (text) => { fs.writeFileSync(path.join(home, 'config.toml'), text); return status.pluginLoadState(home, ID); };
    eq([
      state(`model = "x"\n\n[plugins."${ID}"]\nenabled = true\n`),
      state(`[plugins."${ID}"] # added by Codex\nenabled = false # turned off\n[plugins."other@aim"]\nenabled = true\n`),
      state(`[plugins."${ID}"]\n\n[plugins."other@aim"]\nenabled = false\n`),
      state(`[plugins."other@aim"]\nenabled = false\n[plugins."agent-work-plan@codex-plus"]\nenabled = false\n`),
      state(`[plugins]\n"${ID}" = { enabled = false }\n`),
      state(`plugins."${ID}".enabled = false\n`),
      state(`[plugins.'${ID}']\nenabled = false\n`),
      state(`[[plugins]]\nenabled = false\n`),
    ], ['loaded', 'not loaded', 'loaded', 'no entry', 'not loaded', 'not loaded', 'not loaded', 'no entry'],
    'config.toml\'s entry for the plugin says loaded or not loaded, in a section, an inline table or a dotted key, and another plugin\'s section is passed over');
    eq(status.pluginLoadState(tmp('codex-status-none'), ID), 'no entry', 'a CODEX_HOME without config.toml has no entry for it');
    const cache = path.join(home, 'plugins', 'cache', 'agent-plus', 'agent-work-plan');
    fs.mkdirSync(path.join(cache, '0.2.0', '.codex-plugin'), { recursive: true });
    fs.mkdirSync(path.join(cache, '0.1.0', '.codex-plugin'), { recursive: true });
    fs.mkdirSync(path.join(cache, 'partial'), { recursive: true });
    eq(status.cachedVersions(home, 'agent-plus', 'agent-work-plan'), ['0.1.0', '0.2.0'], 'the versions in Codex\'s plugin cache are the folders that hold a plugin manifest');
    eq([status.versionOf('agent_plus/0.177.4 (Ubuntu 24.4.0; x86_64) xterm (agent_plus; 1.0.0)'), status.versionOf('something else')], ['0.177.4', ''],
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
    fs.mkdirSync(path.join(homeA, 'plugins', 'cache', 'agent-plus', 'agent-work-plan', '0.3.0', '.codex-plugin'), { recursive: true });
    fs.writeFileSync(path.join(homeB, 'config.toml'), '[plugins."agent-work-plan@codex-plus"]\nenabled = true\n');
    const channels = () => [
      { name: 'One', program: process.execPath, args: [fake], env: { CODEX_HOME: homeA, FAKE_CODEX_EXTRA: extra, FAKE_CODEX_PROVIDER: 'test-provider' } },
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
    const engine = createEngine({ channels, env: { PATH: bin }, home: tmp('codex-status-userhome'), version: '9.9.9', statusWaitMs: 50 });
    try {
      const before = await engine.statusRows();
      eq(before.slice(0, 3), [
        `Codex program: ${path.join(bin, exe)} (on PATH)`,
        `Codex channel "One" (default): no app-server started in this window; it would run ${process.execPath} ${fake} app-server with CODEX_HOME ${homeA}`,
        `Codex channel "Two": no app-server started in this window; it would run ${path.join(bin, exe)} --profile b app-server with CODEX_HOME ${homeB}`,
      ], 'before anything runs, the lines name the program found and what each channel would start, and with which CODEX_HOME');
      eq(before.slice(3, 5), [
        `Codex work plan plugin in ${homeA}: loaded (${ID} 0.3.0); NOT the copy Agent Plus ships (other version: Agent Plus ships ${shipped})`,
        `Codex work plan plugin in ${homeB}: not installed (config.toml has no [plugins."${ID}"]); Codex Plus's agent-work-plan@codex-plus is loaded there instead`,
      ], 'each CODEX_HOME says whether its config.toml has Codex load the plugin, and names Codex Plus\'s copy when that one is what loads');
      eq(before.slice(5), ['Codex wake-ups: none set', 'Codex commands left running: none', 'second line',
        'Codex: a part of the engine gave no status: broken', 'Codex: a part of the engine gave no status: no answer within 50 ms', 'Codex last: kept'],
      'the other parts\' lines follow in their order, a string split into lines and anything not a string left out, and one that fails or does not answer says so');

      const conv = await engine.createSession('/w');
      const after = await engine.statusRows();
      const one = after.find((l) => l.startsWith('Codex channel "One"')) || '';
      const pid = conv._server.pid;
      eq(one, `Codex channel "One" (default): app-server pid ${pid}, Codex 0.177.4, CODEX_HOME ${homeA}, model provider test-provider, 1 conversation open`
        + ' (user agent: agent_plus/0.177.4 (Test OS 1.0; x86_64) (agent_plus; 9.9.9))',
      'a running app-server\'s line has its process, the Codex version and CODEX_HOME its initialize answer gave, the model provider config/read gives, and the conversations open on it');
      eq(after.filter((l) => l.startsWith('Codex channel "Two"')).length === 1 && after.some((l) => l.startsWith('Codex channel "Two": no app-server')), true,
        'and a channel that has not started still says so');
      conv.dispose();
    } finally {
      await engine.dispose();
      features.splice(0, features.length, ...own);
    }
    eq(heard, ['asked', 'asked'], 'each part is asked once each time');
  }

  /* ── starting the default channel's app-server for the lines ── */
  {
    const missing = path.join(tmp('codex-status-missing'), 'codex');
    const engine = createEngine({ channels: () => [{ name: 'Gone', program: missing, args: [], env: { CODEX_HOME: tmp('codex-status-home-c') } }], env: { PATH: '' }, home: tmp('codex-status-userhome2') });
    try {
      const quiet = await engine.statusRows();
      const asked = await engine.statusRows({ start: true });
      eq([quiet[0], /^Codex channel "Gone" \(default\): no app-server started/.test(quiet[1])],
        ['Codex program: none on PATH or in Codex\'s VS Code extension', true], 'without start nothing is started');
      if (/^Codex channel "Gone" \(default\): (?:app-server|codex app-server) did not start: \S/.test(asked[1]) && !/did not start.*did not start/.test(asked[1])) {
        ok('with start, a channel whose app-server cannot start says why, once');
      }
      else bad(`with start, a channel whose app-server cannot start says why, once: got ${JSON.stringify(asked[1])}`);
    } finally { await engine.dispose(); }
  }
};
