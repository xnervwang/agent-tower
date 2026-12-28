// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the Codex engine says when the program of a channel cannot be started (src/engines/codex/program-check.js): a
 * path that does not exist, a file that is not executable, a folder, a bare name not on PATH. Started in this process
 * and through a runner of the conversation host, where such a start comes back only as an exit with no code, and from
 * a window through the host: each time a `notFound` error that names the program, why it cannot start, and the channel
 * of agentTower.chat.codex.channels to set it in. A bare name that is on PATH still starts, and with no program at all
 * the engine says Codex is not installed and how to get it.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, note, tmp, root }) => {
  if (process.platform === 'win32') {
    note('Windows does not say whether a file is executable, and the missing and bare-name cases are the same as here');
    return;
  }
  const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const A = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = A('dirs.js');
  const { createRunners } = A('runners.js');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const SETTING = 'agentTower.chat.codex.channels';

  const base = tmp('codex-program-start');
  const missing = path.join(base, 'nowhere', 'codex');
  const noexec = path.join(base, 'README.md');
  fs.writeFileSync(noexec, '# not a program\n');
  fs.chmodSync(noexec, 0o644);
  const folder = path.join(base, 'a-folder');
  fs.mkdirSync(folder);
  const cases = [['Missing', missing, 'does not exist'], ['NoExec', noexec, 'is not executable'], ['Folder', folder, 'is a folder'], ['Bare', 'codex-nowhere-here', 'is not on PATH']];
  const said = (name, program, why) => `Codex could not be started: ${program} ${why}. Set "program" in the ${name} channel of the ${SETTING} setting to the path of the codex program, or remove it to use the one Agent Tower finds.`;
  const tryStart = async (channel, spawn) => {
    const engine = createEngine({ channels: () => [channel], env: { PATH: path.join(base, 'empty-path') }, home: tmp('codex-program-start-home'), storageDir: tmp('codex-program-start-store'), spawn, log: () => {} });
    try { const c = await engine.createSession(base, {}); c.dispose(); return { started: true }; } catch (e) { return { code: e && e.code, message: String((e && e.message) || e) }; } finally { await engine.dispose(); }
  };

  /* ── started in this process, as a window that runs its conversations itself starts it ── */
  {
    const got = [];
    for (const [name, program] of cases) got.push(await tryStart({ name, program, args: [], env: {} }));
    eq(got, cases.map(([name, program, why]) => ({ code: 'notFound', message: said(name, program, why) })),
      'a channel whose program cannot start says which program, why, and the channel of the setting to change');
  }

  /* ── through a runner, as the conversation host starts it ── */
  {
    const d = dirs(tmp('codex-program-start-host'));
    const runners = createRunners({ d, node: process.execPath, log: () => {} });
    const got = [];
    for (const [name, program] of cases.slice(0, 2)) got.push(await tryStart({ name, program, args: [], env: {} }, runners.spawn));
    eq([got, runners.count()], [cases.slice(0, 2).map(([name, program, why]) => ({ code: 'notFound', message: said(name, program, why) })), 0],
      'through the conversation host\'s runner it says the same, and no runner is started for it');
  }

  /* ── a bare name on PATH starts; no program anywhere says how to get one ── */
  {
    const bin = path.join(base, 'bin');
    fs.mkdirSync(bin);
    fs.symlinkSync(process.execPath, path.join(bin, 'node-for-codex'));
    const engine = createEngine({ channels: () => [{ name: 'OnPath', program: 'node-for-codex', args: [fake], env: {} }], env: { PATH: bin }, home: tmp('codex-program-start-home2'), storageDir: tmp('codex-program-start-store2'), log: () => {} });
    let started = '';
    try { const c = await engine.createSession(base, {}); started = c.id ? 'started' : 'no id'; c.dispose(); } catch (e) { started = String((e && e.message) || e); } finally { await engine.dispose(); }
    const none = await tryStart({ name: 'Codex', program: '', args: [], env: {} });
    eq([started, none.code, /^Codex is not installed: .*Install Codex with Agent Tower: Install an Agent, which runs OpenAI's install script \(.+\), or install OpenAI's Codex extension, or set "program" in a channel of the agentTower\.chat\.codex\.channels setting/.test(none.message)],
      ['started', 'notFound', true],
      'a channel naming a program found on PATH starts it, and with no codex program at all the engine says how to install one or where to name it');
  }

  /* ── from a window, through the conversation host ── */
  {
    const H = (f) => A(f);
    const { createHost } = H('host.js');
    const { createContexts } = H('context.js');
    const remote = H('remote.js');
    const { createBackend } = require(path.join(root, 'src', 'engines', 'index.js'));
    const hb = tmp('codex-program-start-window');
    const d = dirs(hb);
    const hostLog = [];
    const runners = createRunners({ d, node: process.execPath, log: (l) => hostLog.push(l) });
    const contexts = createContexts({ log: (l) => hostLog.push(l), spawn: runners.spawn, d });
    const host = createHost({ d, version: 't', log: (l) => hostLog.push(l), runners, idleConversationMs: 60000, idleHostMs: 60000,
      makeBackend: () => createBackend({ engines: contexts.contexts(), log: (l) => hostLog.push(l) }), onConfigure: (p) => { contexts.update(p); }, onExit: () => {} });
    await host.listen();
    const window = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000,
      engines: { codex: { channels: () => [{ name: 'Missing', program: missing, args: [], env: {} }], storageDir: hb } } });
    try {
      const e = await window.createSession(hb, {}).then(() => null, (err) => err);
      eq(e ? { code: e.code, message: e.message } : null, { code: 'notFound', message: said('Missing', missing, 'does not exist') },
        'a new conversation a window asks the host for fails with the same notFound error, which the window shows as it is');
    } finally {
      await window.dispose();
      await host.close({});
    }
  }
};
