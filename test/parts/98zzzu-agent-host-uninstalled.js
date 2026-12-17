// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation host whose extension was uninstalled stops once no window is left (src/agent-host/uninstalled.js),
 * with what its conversations run, as OpenCode Agent Plus's programs stopped with the extension host that started
 * them; a host whose extension is still installed, or one a window ran from a source tree, waits for its idle exit.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { installedCopy, gone } = H('uninstalled.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  const exts = tmp('uninstalled-exts');
  const copy = path.join(exts, 'xnervwang.agent-tower-9.9.9');
  fs.mkdirSync(copy, { recursive: true });
  fs.writeFileSync(path.join(copy, 'package.json'), JSON.stringify({ publisher: 'xnervwang', name: 'agent-tower', version: '9.9.9' }));
  const source = path.join(tmp('uninstalled-src'), 'agent-tower');
  fs.mkdirSync(source, { recursive: true });
  fs.writeFileSync(path.join(source, 'package.json'), JSON.stringify({ publisher: 'xnervwang', name: 'agent-tower', version: '9.9.9' }));
  eq([!!installedCopy(copy), installedCopy(source), installedCopy('')], [true, null, null], 'a copy in an extensions folder counts, a source tree does not');
  eq(gone(installedCopy(copy)), false, 'installed');

  async function hostWith(extensionDir) {
    const base = tmp('uninstalled-host');
    const d = dirs(base);
    const fake = createFakeEngine();
    let exited = 0;
    const logs = [];
    const host = createHost({ d, version: 't', log: (l) => logs.push(l), idleConversationMs: 60000, idleHostMs: 60000, uninstallCheckMs: 50,
      makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }),
      onExit: () => { exited++; } });
    await host.listen();
    const window = () => remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, extensionDir,
      engines: { opencode: { channels: () => [], storageDir: base } } });
    return { host, window, exited: () => exited, logs };
  }

  {
    const h = await hostWith(copy);
    const w1 = h.window();
    const c = await w1.createSession(exts, {});
    await c.history();
    await w1.dispose();
    await wait(300);
    eq(h.exited(), 0, 'with the extension installed, the host stays once its window is gone');
    const w2 = h.window();
    await w2.listSessions();
    fs.writeFileSync(path.join(exts, '.obsolete'), JSON.stringify({ 'xnervwang.agent-tower-9.9.9': true }));
    eq(gone(installedCopy(copy)), true, 'VS Code listed the copy in .obsolete on uninstalling it');
    await wait(200);
    eq(h.exited(), 0, 'while a window still runs it, the host stays');
    await w2.dispose();
    eq(await until(() => h.exited() === 1, 12000), true, 'the window gone (reloaded), the host stops at once, the turns it stops given their few seconds');
    eq(h.logs.filter((l) => /the extension was uninstalled/.test(l)).length, 1, 'once, and its log says why');
    fs.rmSync(path.join(exts, '.obsolete'));
  }

  {
    const h = await hostWith(copy);
    const w = h.window();
    await w.listSessions();
    await w.dispose();
    await wait(200);
    eq(h.exited(), 0, 'installed, no window: it stays');
    fs.rmSync(copy, { recursive: true, force: true });
    eq(await until(() => h.exited() === 1, 12000), true, 'and stops once the extension\'s folder is removed, looking again while no window is left');
  }

  {
    fs.mkdirSync(copy, { recursive: true });
    fs.writeFileSync(path.join(copy, 'package.json'), JSON.stringify({ publisher: 'xnervwang', name: 'agent-tower', version: '9.9.9' }));
    const h = await hostWith(source);
    const w = h.window();
    await w.listSessions();
    await w.dispose();
    await wait(400);
    eq(h.exited(), 0, 'a host a window ran from a source tree is left to its idle exit');
    await h.host.close();
  }
};
