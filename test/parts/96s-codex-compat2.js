// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * More of the Codex engine where macOS and Windows differ from Linux, each with stand-ins so that it runs on any
 * system: a queued message whose turn is over before Codex's list of the queue comes back, as on a slower machine
 * (test/fake-codex/late-queue.js); a settings file Windows refuses to replace for a moment (src/engines/codex/settings.js,
 * through src/files.js writeAtomic); where /init is offered, with Windows' folders (src/engines/codex/review-init.js); and what the
 * part that finds commands left running gives the session list on a system with no /proc
 * (src/engines/codex/background.js, with ctx.platform standing in for the system).
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const until = async (fn) => { for (let i = 0; i < 500 && !fn(); i++) await wait(10); return fn(); };

  await section('a queued message whose turn ends before the list of the queue comes back', async () => {
    const state = path.join(tmp('codex-compat2-queue'), 'state.json');
    fs.writeFileSync(state, '{}');
    const engine = createEngine({ home: tmp('codex-compat2-queue-home'), env: process.env,
      channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
        env: { FAKE_CODEX_EXTRA: path.join(root, 'test', 'fake-codex', 'late-queue.js'), FAKE_CONV_STATE: state } }] });
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      const evs = [];
      conv.on((ev) => evs.push(ev));
      const lastQueue = () => (evs.filter((e) => e.type === 'queue').pop() || { items: null }).items;
      const holding = conv.send('hold');
      await until(() => conv.status === 'working');
      const queued = conv.send('queued one');
      await until(() => (lastQueue() || []).length === 1);
      await conv._server.request('fake/holdQueueLists', {});
      await conv._server.request('fake/release', {});
      await holding;
      const end = await queued;
      eq([end && end.reason, conv.queued().items, lastQueue()], ['endTurn', [], []],
        'a message Codex started from its queue leaves the queue as its turn starts, before Codex\'s list of the queue answers');
      await conv._server.request('fake/giveQueueLists', {});
      const after = await conv.send('after it');
      eq([after && after.reason, conv.queued().items, lastQueue()], ['endTurn', [], []], 'and the list that answers late does not bring it back');
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  await section('a settings file Windows refuses to replace for a moment', async () => {
    const home = tmp('codex-compat2-settings-home');
    const engine = createEngine({ home: tmp('codex-compat2-settings-user'), env: process.env,
      channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { CODEX_HOME: home } }] });
    const file = path.join(home, 'AGENTS.md');
    const realRename = fs.renameSync;
    const platform = Object.getOwnPropertyDescriptor(process, 'platform');
    /* Windows' refusal of a rename onto AGENTS.md, `times` times (Infinity: for good). The system is Windows from the
       first refusal until the write it is part of ends, which it does before any other code runs: the engine's
       app-server is started as on this system. */
    const refuse = (times) => {
      let n = 0;
      fs.renameSync = function renameRefused(from, to) {
        if (path.resolve(String(to)) === path.resolve(file) && n < times) {
          if (!n) {
            Object.defineProperty(process, 'platform', { value: 'win32', configurable: true });
            queueMicrotask(() => Object.defineProperty(process, 'platform', platform));
          }
          n++;
          throw Object.assign(new Error(`EPERM: operation not permitted, rename '${from}' -> '${to}'`), { code: 'EPERM' });
        }
        return realRename.apply(fs, arguments);
      };
      return () => n;
    };
    const strays = () => fs.readdirSync(home).filter((n) => n.startsWith('AGENTS.md') && n !== 'AGENTS.md');
    const text = () => { try { return fs.readFileSync(file, 'utf8'); } catch (_) { return null; } };
    try {
      const twice = refuse(2);
      let error = '';
      try { await engine.saveInstructions({ contents: 'Keep it short.\n' }); } catch (e) { error = e.code || e.message; }
      fs.renameSync = realRename;
      eq([error, twice(), text(), strays()], ['', 2, 'Keep it short.\n', []],
        'AGENTS.md is put in place although Windows refuses the rename twice, and no written copy is left beside it');
      const always = refuse(Infinity);
      try { await engine.saveInstructions({ contents: 'Never written.\n' }); } catch (e) { error = e.code || e.message; }
      fs.renameSync = realRename;
      eq([error, always() > 1, text(), strays()], ['EPERM', true, 'Keep it short.\n', []],
        'a refusal that does not pass fails the save after trying again, leaves AGENTS.md as it was and no copy beside it');
    } finally {
      fs.renameSync = realRename;
      Object.defineProperty(process, 'platform', platform);
      await engine.dispose();
    }
  });

  await section('where /init is offered, with Windows\' folders', async () => {
    const { initOffered } = require(path.join(dir, 'review-init.js'));
    const win = (cwd) => initOffered(cwd, 'C:\\Users\\me', 'win32');
    eq(['c:\\Users\\me', 'C:\\users\\ME\\', 'C:\\', 'd:/', '\\\\server\\share\\', 'c:\\Users\\me\\project'].map(win), [false, false, false, false, false, true],
      'on Windows /init is offered in a project\'s folder, not in the home folder however its drive letter and case are written, nor at a drive\'s or a share\'s root');
    const posix = (cwd) => initOffered(cwd, '/home/me', 'linux');
    eq(['/', '~', '/home/me', '/home/me/', '/home/me/project', '/Home/me'].map(posix), [false, false, false, false, true, true],
      'elsewhere it is not offered at the root, at ~ or in the home folder, which is told by its exact name');
  });

  await section('the session list\'s rows on a system with no /proc', async () => {
    const bg = require(path.join(dir, 'background.js'));
    const store = tmp('codex-compat2-bg-store');
    const OPEN = '01a2cccc-0000-7000-8000-000000000001';
    const OTHER = '01a2cccc-0000-7000-8000-000000000002';
    let hear = () => {};
    const conv = { id: OPEN, title: 'Here', status: 'idle', on: (fn) => { hear = fn; return () => {}; },
      backgroundWork: () => [{ command: 'npm run watch', startedMs: 1797000000000 }] };
    const told = [];
    const part = bg.create({ ctx: { platform: 'darwin', storageDir: store }, log: () => {}, open: new Map([[OPEN, conv]]), ownServers: () => [],
      fireSessions: (ev) => told.push(ev) });
    try {
      part.conversation(conv);
      hear({ type: 'subagent', childId: '01a2cccc-0000-7000-8000-0000000000c1', status: 'running', title: 'Explorer' });
      const mine = part.sessionInfo({ id: OPEN });
      const other = part.sessionInfo({ id: OTHER });
      const scanned = await part.engine.scanLeftRunning();
      await wait(0);
      eq([mine, other, scanned, fs.existsSync(path.join(store, 'left-running')), told],
        [{ hover: ['A sub-agent is still running', 'A background command is still running'] }, {}, false, false, []],
        'an open conversation\'s row names the sub-agents and the commands Codex still runs; a row of one not open here gets nothing, no process list is read or shared, and the list is told nothing');
      eq(part.status().filter((r) => /^Commands that left Codex/.test(r)), ['Commands that left Codex: not looked for on this system (it has no /proc)'],
        'and Show Status says that commands that left Codex are not looked for here');
    } finally { part.dispose(); }
  });
};
