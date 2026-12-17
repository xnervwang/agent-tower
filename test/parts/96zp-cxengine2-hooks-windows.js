// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two VS Code windows that each load the Codex engine (no conversation host), each with a Codex page open on a
 * conversation in the same folder, and Codex's hooks trusted in one of them: the other window's app-server reads
 * config.toml again and its page reads its hooks again, so its Review hooks button follows without reopening, as it
 * does in the window that trusted them (src/engines/codex/config-reload.js).
 *
 * Each window is an engine of its own with its own stand-in app-server, the two sharing one CODEX_HOME whose
 * config.toml holds the stand-in's settings (test/fake-codex/settings.js), written as Codex writes it, and each page
 * has the host's part of Review hooks (chat/src/host/codex-hooks.js) with its window's engine. What is waited for is a
 * message to a page, never a set time; a window looks at config.toml every configWatchMs.
 *
 * Then the watch itself, driven by hand on a made-up engine: a change to config.toml has the app-servers of that home,
 * and those only, read it again once; a write that leaves it as it was, or a look with nothing changed, has none read
 * it again.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

/* Loaded into each stand-in through FAKE_CODEX_EXTRA, before the settings it answers with (FAKE_SETTINGS_MODULE): the
   settings file is written as Codex writes config.toml, by a new file put in its place, and a config/batchWrite of no
   edits leaves it as it is (codex-cli 0.177.4 measured). */
const AS_CODEX_WRITES = `'use strict';
const fs = require('fs');
const file = process.env.FAKE_CODEX_SETTINGS_FILE;
const write = fs.writeFileSync;
fs.writeFileSync = function (f, data, ...rest) {
  if (f !== file) return write.call(fs, f, data, ...rest);
  const next = f + '.' + process.pid + '.next';
  write.call(fs, next, data, ...rest);
  fs.renameSync(next, f);
};
const settings = require(process.env.FAKE_SETTINGS_MODULE);
exports.handle = (method, params, fake) => {
  if (method === 'config/batchWrite' && !((params && params.edits) || []).length) {
    fake.reply({ status: 'ok', version: 'v0', filePath: file, overriddenMetadata: null });
    return true;
  }
  return settings.handle(method, params, fake);
};
`;

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const { createCodexHooks } = require(path.join(root, 'chat', 'src', 'host', 'codex-hooks.js'));
  const settingsFake = path.join(root, 'test', 'fake-codex', 'settings.js');
  const { HOOK_KEY } = require(settingsFake);
  const USER_HOOK = 'user:hooks.json:stop:0:0';
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const until = async (cond, ms = 15000) => {
    for (const end = Date.now() + ms; !cond();) { if (Date.now() >= end) return false; await wait(20); }
    return true;
  };
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };

  await section('two windows, each with its own engine', async () => {
    const base = tmp('cxengine2-hooks-windows');
    const home = path.join(base, 'codex-home');
    fs.mkdirSync(home);
    const config = path.join(home, 'config.toml');
    fs.writeFileSync(config, JSON.stringify({ config: {} }, null, 1));
    const extra = path.join(base, 'as-codex-writes.js');
    fs.writeFileSync(extra, AS_CODEX_WRITES);
    const windows = [];
    const open = async (name) => {
      const log = path.join(base, `${name}.jsonl`);
      const lines = [];
      const engine = createEngine({
        channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: log, FAKE_CODEX_EXTRA: extra, FAKE_SETTINGS_MODULE: settingsFake, FAKE_CODEX_SETTINGS_FILE: config, CODEX_HOME: home } }],
        env: { ...process.env, CODEX_HOME: home }, home: path.join(base, 'user'), configWatchMs: 50, log: (l) => lines.push(l) });
      const w = { name, engine, lines, posts: [] };
      windows.push(w);
      w.conv = await engine.createSession('/w', {});
      w.page = createCodexHooks({ conversation: w.conv, engine: () => engine, post: (m) => w.posts.push(m), vscode: { commands: { executeCommand: async () => {} } } });
      /* The hooks the page was last told of wait for trust, by key. */
      w.shown = () => { const m = [...w.posts].reverse().find((x) => x.type === 'codexHooks'); return m ? m.hooks.map((h) => h.key) : null; };
      w.reloads = () => { try { return readJsonLines(log).filter((r) => r.method === 'config/batchWrite' && r.params.reloadUserConfig === true && !(r.params.edits || []).length).length; } catch (_) { return 0; } };
      await w.page.ready();
      return w;
    };
    try {
      const a = await open('A');
      const b = await open('B');
      eq([a.shown(), b.shown()], [[HOOK_KEY, USER_HOOK], [HOOK_KEY, USER_HOOK]], 'both pages say the two hooks wait for trust');

      a.page.onMessage({ type: 'codexTrustHooks', keys: [HOOK_KEY] });
      await until(() => a.posts.some((m) => m.type === 'codexHooksDone') && String(a.shown()) === USER_HOOK);
      eq([a.posts.find((m) => m.type === 'codexHooksDone'), a.shown()], [{ type: 'codexHooksDone', ok: true }, [USER_HOOK]], 'trusting one in window A: its page says only the other waits');
      eq([await until(() => String(b.shown()) === USER_HOOK), b.shown()], [true, [USER_HOOK]],
        'window B\'s page, open since before, reads its hooks again: only the other waits there too');
      eq(b.reloads() >= 1, true, 'and window B\'s app-server read config.toml again, so its conversation runs the hook trusted in A from its next turn');
      const told = b.posts.length;
      b.page.onMessage({ type: 'codexHooksRead' });
      await until(() => b.posts.length > told);
      eq(b.shown(), [USER_HOOK], 'a read of its own gives the same: Codex answers with what config.toml holds');

      a.page.onMessage({ type: 'codexTrustHooks', keys: [USER_HOOK] });
      eq([await until(() => String(a.shown()) === '' && String(b.shown()) === ''), a.shown(), b.shown()], [true, [], []],
        'trusting the other in A: neither page has any waiting, so neither shows the button');
    } finally {
      for (const w of windows) { try { w.page.dispose(); } catch (_) { /* gone */ } await w.engine.dispose(); }
    }
  });

  await section('the watch, looked with by hand', async () => {
    const part = require(path.join(root, 'src', 'engines', 'codex', 'config-reload.js'));
    const base = tmp('cxengine2-config-watch');
    const one = path.join(base, 'one');
    const two = path.join(base, 'two');
    for (const d of [one, two]) { fs.mkdirSync(d); fs.writeFileSync(path.join(d, 'config.toml'), 'model = "a"\n'); }
    /* Channels A and B run with home `one`, C with `two`. */
    const servers = [{ name: 'A', pid: 1, info: { codexHome: one } }, { name: 'B', pid: 2, info: { codexHome: one } }, { name: 'C', pid: 3, info: { codexHome: two } }];
    const asked = [];
    const told = [];
    let inQuiet = false;
    const p = part.create({
      ctx: { configWatchMs: 0 }, log: () => {},
      ownServers: () => servers, codexHomeOf: (s) => (s && s.info && s.info.codexHome) || '',
      quietly: (fn) => { inQuiet = true; try { return fn(); } finally { inQuiet = false; } },
      server: (name) => { const quiet = inQuiet; return Promise.resolve({ request: async (method, params) => { asked.push({ name, method, params, quiet }); return {}; } }); },
      features: [{ configReloaded: (name) => told.push(name) }],
    });
    let writes = 0;
    const rewrite = (dir, text) => {
      const f = path.join(dir, 'config.toml');
      fs.writeFileSync(f, text);
      /* A time of its own, so that a write in the same instant as the last one still differs in its times. */
      const t = new Date(Date.now() + 1000 * ++writes);
      fs.utimesSync(f, t, t);
    };
    const looked = async () => { asked.length = 0; told.length = 0; const r = await p.configWatch.check(); return [r, asked.map((x) => x.name).sort(), told.slice().sort()]; };
    try {
      p.conversation({ _server: servers[0] });
      eq(await looked(), [[], [], []], 'nothing changed since the conversation was made: no app-server reads config.toml again');
      rewrite(one, 'model = "b"\n');
      const changed = await looked();
      eq(changed, [['A', 'B'], ['A', 'B'], ['A', 'B']], 'config.toml of a home changed: the app-servers of that home, and those only, read it again, and the hooks are told changed');
      eq(asked.map((x) => [x.method, x.params.edits, x.params.reloadUserConfig, x.quiet]), [['config/batchWrite', [], true, true], ['config/batchWrite', [], true, true]],
        'each with a write of no edits that asks it to read the file again, in a background read\'s context');
      eq(await looked(), [[], [], []], 'looked at again with nothing changed: none reads it again');
      rewrite(one, 'model = "b"\n');
      eq(await looked(), [[], [], []], 'written again as it was, as an editor saving it unchanged writes it: no change');
      rewrite(two, 'model = "c"\n');
      eq(await looked(), [['C'], ['C'], ['C']], 'a change in the other home has its own app-server read it again');
      rewrite(one, 'model = "d"\n');
      const r = await p.engine.reloadUserConfig();
      eq([r.reloaded, await looked()], [['A', 'B', 'C'], [[], [], []]], 'what reloadUserConfig() had every app-server read again is not read again at the next look');
    } finally { p.dispose(); }
  });
};
