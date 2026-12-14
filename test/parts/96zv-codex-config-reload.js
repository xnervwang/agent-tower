// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * reloadUserConfig() of the Codex engine (src/engines/codex/config-reload.js), against the stand-in app-server: each
 * app-server that has started is asked to read config.toml again with a write of no edits, the conversations open in it
 * stay as they are and go on, none is started for it, and one that refuses is named with its reason. A window reaches
 * it through the conversation host.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'config-reload.js');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const logDir = tmp('codex-config-reload-log');
  const logs = { A: path.join(logDir, 'a.jsonl'), B: path.join(logDir, 'b.jsonl') };
  const requests = (ch) => (fs.existsSync(logs[ch]) ? fs.readFileSync(logs[ch], 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const sent = (ch, method) => requests(ch).filter((r) => r.method === method).map((r) => r.params);
  const fail = { A: '', B: '' };
  const channel = (name) => ({ name, program: process.execPath, args: [fake],
    env: { FAKE_CODEX_LOG: logs[name], FAKE_CODEX_EXTRA: extra, ...(fail[name] ? { FAKE_CODEX_RELOAD_FAIL: fail[name] } : {}) } });
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const turnEnds = (conv) => new Promise((resolve) => {
    const sub = conv.on((ev) => { if (ev && ev.type === 'turnEnd') { if (sub && sub.dispose) sub.dispose(); resolve(true); } });
    setTimeout(() => resolve(false), 5000);
  });

  const engine = createEngine({ channels: () => [channel('A'), channel('B')], env: process.env, storageDir: tmp('codex-config-reload-store') });
  try {
    await section('the engine method', async () => {
      eq([typeof engine.reloadUserConfig, (engine.remoteCalls || []).includes('reloadUserConfig')], ['function', true],
        'the engine has its app-servers read config.toml again, and a window reaches that through the conversation host');
      eq(await engine.reloadUserConfig(), { reloaded: [], failed: [] }, 'with no app-server started, there is none to ask');
      eq([requests('A').length, requests('B').length], [0, 0], 'and none is started for it');
    });

    await section('app-servers holding conversations', async () => {
      const a = await engine.createSession('/w', { channel: 'A' });
      await a.send('hello');
      await wait(50);
      const before = requests('A').length;
      eq(await engine.reloadUserConfig(), { reloaded: ['A'], failed: [] }, 'the app-server that has started is asked');
      eq(sent('A', 'config/batchWrite'), [{ edits: [], filePath: null, expectedVersion: null, reloadUserConfig: true }],
        'with a write of no edits that has Codex read config.toml again, which leaves the file as it is');
      eq(requests('A').slice(before).map((r) => r.method), ['config/batchWrite'],
        'and nothing else: the conversation is not opened again, so what it was opened and set with stays');
      const ended = turnEnds(a);
      await a.send('again');
      eq(await ended, true, 'the open conversation goes on with its next turn');
      eq(sent('A', 'turn/start').length, 2, 'on the same thread');

      const b = await engine.createSession('/w', { channel: 'B' });
      eq(await engine.reloadUserConfig(), { reloaded: ['A', 'B'], failed: [] }, 'each channel\'s app-server is asked');
      a.dispose();
      b.dispose();
    });
  } finally {
    await engine.dispose();
  }

  fail.B = 'config.toml: expected a table';
  const other = createEngine({ channels: () => [channel('A'), channel('B')], env: process.env, storageDir: tmp('codex-config-reload-store2') });
  try {
    await section('an app-server that refuses', async () => {
      const a = await other.createSession('/w', { channel: 'A' });
      const b = await other.createSession('/w', { channel: 'B' });
      const r = await other.reloadUserConfig();
      eq([r.reloaded, r.failed.map((f) => f.channel), /expected a table/.test((r.failed[0] || {}).error || '')], [['A'], ['B'], true],
        'is named with what it said, and the others are still asked');
      a.dispose();
      b.dispose();
    });
  } finally {
    await other.dispose();
  }
};
