// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex engine where Linux's ways are missing: on Windows the codex.exe behind npm's codex.cmd launcher, which can
 * be started without a shell (src/engines/codex/index.js cmdTarget, onPath, program); on a system with no lock list,
 * the other Agent Tower windows named by their host records alone (src/engines/codex/holders.js); and on a system with
 * no /proc, what the part that finds commands left running does not do (src/engines/codex/background.js). The parts
 * for a system the checks run on are checked there, against the real system, with the stand-in app-server
 * (test/fake-codex-app-server.js).
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');
const { fakePid } = require('../lib/fake-pids');
const cp = require('child_process');

/* What npm 10's cmd-shim writes as <prefix>\codex.cmd for `npm install -g @openai/codex` on Windows: the package's
   bin/codex.js, run by the node.exe beside the launcher or else the one on PATH. */
const NPM_SHIM = '@ECHO off\r\nGOTO start\r\n:find_dp0\r\nSET dp0=%~dp0\r\nEXIT /b\r\n:start\r\nSETLOCAL\r\nCALL :find_dp0\r\n\r\n'
  + 'IF EXIST "%dp0%\\node.exe" (\r\n  SET "_prog=%dp0%\\node.exe"\r\n) ELSE (\r\n  SET "_prog=node"\r\n  SET PATHEXT=%PATHEXT:;.JS;=;%\r\n)\r\n\r\n'
  + 'endLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\node_modules\\@openai\\codex\\bin\\codex.js" %*\r\n';

module.exports = async ({ eq, ok, bad, note, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createEngine, onPath, cmdTarget } = require(path.join(dir, 'index.js'));
  const H = require(path.join(dir, 'holders.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const triple = { x64: 'x86_64-pc-windows-msvc', arm64: 'aarch64-pc-windows-msvc' };
  const put = (file, text = '') => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };
  /* A folder laid out as npm's global prefix on Windows, with codex.cmd beside node_modules. `at` is where the platform's
     package goes: 'nested' under @openai/codex, as npm puts an optional dependency, 'hoisted' beside it, 'vendor' the
     package's own vendor folder, or 'none'. */
  const npmPrefix = (name, { at = 'nested', arch = 'x64', shim = NPM_SHIM } = {}) => {
    const prefix = tmp(name);
    const pkg = path.join(prefix, 'node_modules', '@openai', 'codex');
    put(path.join(pkg, 'bin', 'codex.js'), '#!/usr/bin/env node\n');
    put(path.join(prefix, 'codex.cmd'), shim);
    put(path.join(prefix, 'codex'), '#!/bin/sh\n');
    const platformPkg = { nested: path.join(pkg, 'node_modules', '@openai', `codex-win32-${arch}`),
      hoisted: path.join(prefix, 'node_modules', '@openai', `codex-win32-${arch}`), vendor: pkg }[at];
    const exe = platformPkg ? put(path.join(platformPkg, 'vendor', triple[arch], 'bin', 'codex.exe'), 'MZ') : '';
    return { prefix, cmd: path.join(prefix, 'codex.cmd'), exe };
  };
  const win = (dirs, more = {}) => onPath({ Path: dirs.join(path.delimiter) }, 'win32', { arch: 'x64', ...more });

  /* ── the codex.exe behind codex.cmd ── */
  try {
    const nested = npmPrefix('codex-npm-nested');
    const hoisted = npmPrefix('codex-npm-hoisted', { at: 'hoisted' });
    const vendored = npmPrefix('codex-npm-vendor', { at: 'vendor' });
    const arm = npmPrefix('codex-npm-arm', { arch: 'arm64' });
    eq([cmdTarget(nested.cmd, { arch: 'x64' }), cmdTarget(hoisted.cmd, { arch: 'x64' }), cmdTarget(vendored.cmd, { arch: 'x64' }), cmdTarget(arm.cmd, { arch: 'arm64' })],
      [nested.exe, hoisted.exe, vendored.exe, arm.exe],
      'npm\'s codex.cmd stands for the codex.exe its bin/codex.js runs: the platform\'s package under @openai/codex or beside it, else the package\'s own vendor folder, for each arch');
    eq([win([nested.prefix]), win([`"${nested.prefix}"`])], [nested.exe, nested.exe], 'a codex.cmd on PATH gives that codex.exe, also from a quoted PATH entry');

    const missing = npmPrefix('codex-npm-missing', { at: 'none' });
    const other = npmPrefix('codex-npm-other', { shim: '@ECHO off\r\n"%_prog%"  "%dp0%\\node_modules\\x\\cli.js" %*\r\n' });
    const odd = npmPrefix('codex-npm-odd', { shim: '@echo %~f0 %*>> "C:\\marker.txt"\r\n' });
    const skipped = [];
    eq([cmdTarget(missing.cmd, { arch: 'x64' }), cmdTarget(other.cmd, { arch: 'x64' }), cmdTarget(odd.cmd, { arch: 'x64' }), cmdTarget(nested.cmd, { arch: 'ia32' }),
      cmdTarget(path.join(nested.prefix, 'none.cmd'), { arch: 'x64' })], ['', '', '', '', ''],
    'a launcher whose codex.exe is not installed, one of another program, one that is no npm launcher, an arch npm has no Codex for, or a file that is not there gives none');
    eq([win([missing.prefix, other.prefix, odd.prefix, nested.prefix], { skipped }), skipped], [nested.exe, [missing.cmd, other.cmd, odd.cmd]],
      'such launchers on PATH are passed over, each one named, for the next that has a codex.exe behind it');

    const exeFirst = npmPrefix('codex-npm-exe-first');
    const own = put(path.join(exeFirst.prefix, 'codex.exe'), 'MZ');
    eq([win([exeFirst.prefix]), onPath({ PATH: nested.prefix }, 'linux')], [own, path.join(nested.prefix, 'codex')],
      'a codex.exe beside the launcher is taken first, and only Windows looks at codex.cmd at all');

    /* The other form npm's read-cmd-shim reads, %~dp0, with a path that climbs out of the launcher's folder. */
    const climb = npmPrefix('codex-npm-climb');
    const binDir = path.join(climb.prefix, 'bin');
    put(path.join(binDir, 'codex.cmd'), `@"%~dp0\\..\\node_modules\\@openai\\codex\\bin\\codex.js"   %*\r\n`);
    eq(cmdTarget(path.join(binDir, 'codex.cmd'), { arch: 'x64' }), climb.exe, 'the %~dp0 form of the launcher, climbing out of its folder, gives the same codex.exe');

    /* A package manager that links the package in from a store (pnpm): the platform's package is found beside the
       package's real folder, as Node resolves it from there. */
    const store = tmp('codex-npm-store');
    const realPkg = path.join(store, 'node_modules', '@openai', 'codex');
    put(path.join(realPkg, 'bin', 'codex.js'), '#!/usr/bin/env node\n');
    const stored = put(path.join(store, 'node_modules', '@openai', 'codex-win32-x64', 'vendor', triple.x64, 'bin', 'codex.exe'), 'MZ');
    const linkedPrefix = tmp('codex-npm-linked');
    fs.mkdirSync(path.join(linkedPrefix, 'node_modules', '@openai'), { recursive: true });
    let linked = true;
    try { fs.symlinkSync(realPkg, path.join(linkedPrefix, 'node_modules', '@openai', 'codex'), 'junction'); } catch (_) { linked = false; }
    put(path.join(linkedPrefix, 'codex.cmd'), NPM_SHIM);
    if (linked) eq(fs.realpathSync(cmdTarget(path.join(linkedPrefix, 'codex.cmd'), { arch: 'x64' })), fs.realpathSync(stored), 'a package linked in from a store finds the platform\'s package beside its real folder');
    else note('a package linked in from a store: this system made no link');

    /* Through the engine: program() on Windows, and a passed-over launcher said once. */
    const lines = [];
    const engine = createEngine({ env: { Path: [missing.prefix, nested.prefix].join(path.delimiter) }, platform: 'win32', arch: 'x64', home: tmp('codex-compat-home'), log: (l) => lines.push(l) });
    const found = [await engine.program(), await engine.program()];
    eq([found, lines.filter((l) => l.includes(missing.cmd)).length], [[nested.exe, nested.exe], 1],
      'the engine\'s program() on Windows is the codex.exe behind the codex.cmd on PATH, and the launcher it passes over is logged once');
    await engine.dispose();
  } catch (e) { bad(`the codex.exe behind codex.cmd: ${(e && e.stack) || e}`); }

  /* ── on Windows, started from a codex.cmd on PATH, with no shell ── */
  if (process.platform !== 'win32') {
    note('a conversation started through codex.cmd: run on Windows');
  } else {
    const npm = npmPrefix('codex-npm-real');
    /* The stand-in codex.exe is node itself, which then runs the stand-in app-server put before app-server. */
    fs.rmSync(npm.exe);
    try { fs.linkSync(process.execPath, npm.exe); } catch (_) { fs.copyFileSync(process.execPath, npm.exe); }
    let shimError = null;
    try { shimError = cp.spawnSync(npm.cmd, ['-e', 'process.stdout.write("started")'], { encoding: 'utf8' }).error || null; } catch (e) { shimError = e; }
    const direct = cp.spawnSync(npm.exe, ['-e', 'process.stdout.write("started")'], { encoding: 'utf8' });
    eq([shimError && shimError.code, direct.stdout], ['EINVAL', 'started'], 'Node starts no .cmd without a shell, and the codex.exe behind it starts');
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toUpperCase() !== 'PATH'));
    const engine = createEngine({ channels: () => [{ name: 'Test', program: '', args: [fake], env: {} }], env: { ...env, PATH: npm.prefix }, home: tmp('codex-compat-real-home') });
    try {
      const conv = await engine.createSession(tmp('codex-compat-ws'), {});
      const end = await conv.send('hello');
      eq([await engine.program(), end && end.reason], [npm.exe, 'endTurn'], 'with only codex.cmd on PATH, the engine starts the codex.exe behind it and a conversation runs a turn');
      conv.dispose();
    } catch (e) { bad(`a conversation started through codex.cmd: ${(e && e.stack) || e}`); } finally { await engine.dispose(); }
  }

  /* ── a channel's own program given as codex.cmd, on Windows ── */
  {
    const given = npmPrefix('codex-npm-channel');
    const bare = npmPrefix('codex-npm-channel-bare', { at: 'none' });
    const started = [];
    const spawn = (command) => { started.push(command); throw new Error('not started in this check'); };
    const engineOf = (program) => createEngine({ channels: () => [{ name: 'Mine', program, args: [], env: {} }], env: process.env, platform: 'win32', arch: 'x64', spawn });
    const one = engineOf(given.cmd), two = engineOf(bare.cmd);
    const refused = await two.listSessions().then(() => null, (e) => e);
    await one.listSessions().catch(() => {});
    eq([started[0], refused && refused.code, /Give the path of codex\.exe itself/.test((refused && refused.message) || ''), started.length],
      [given.exe, 'notFound', true, 1],
      'on Windows a channel whose program is npm\'s codex.cmd starts the codex.exe behind it, and one with none behind it says to give codex.exe');
    await one.dispose(); await two.dispose();
  }

  /* ── with no lock list, the host records alone ── */
  if (H.seesLocks()) {
    note('the host records alone, on a system with no lock list: this system lists held locks (96h has the records alone with a stand-in /proc)');
  } else {
    const kids = [];
    try {
      eq([H.lockHolders('01a2abcd-0000-7000-8000-0000000000f1'), H.holderOfThread('01a2abcd-0000-7000-8000-0000000000f1', { hosts: '' })], [null, null],
        'this system has no lock list, and with no host records no holder is named');
      /* Another window's extension host that runs, and one that has gone. The gone one is an id no process has
         (test/lib/fake-pids.js), which this system is asked about all the same: the id of a process that has exited
         would not do, since the system may give it to the next process it starts, such as the engine's app-server. This
         window's extension host is made up as well rather than taken from this process. */
      const live = cp.spawn(process.execPath, ['-e', 'process.stdin.resume()'], { stdio: ['pipe', 'ignore', 'ignore'] });
      kids.push(live);
      const gone = { pid: fakePid(4650) };
      const HERE = fakePid(4000);
      const store = tmp('codex-compat-store');
      const hosts = path.join(store, H.HOSTS_DIR);
      const OPEN = '01a2abcd-0000-7000-8000-0000000000f2', LEFT = '01a2abcd-0000-7000-8000-0000000000f3';
      /* Written as an engine writes them, under this machine's folder of the records. */
      H.writeHostRecord(hosts, { pid: live.pid, open: [OPEN], closed: {}, stopping: false });
      H.writeHostRecord(hosts, { pid: gone.pid, open: [LEFT], closed: {}, stopping: false });
      const kind = (id) => { const h = H.holderOfThread(id, { hosts, hostPid: HERE }); return h && [h.kind, h.leaving, h.where]; };
      eq([kind(OPEN), kind(LEFT)], [['agentTower', false, 'Agent Tower in another window'], ['agentTowerGone', true, 'Agent Tower in a window that has reloaded or closed']],
        'a record of an extension host that runs names that window, and one whose extension host has gone is letting go, told by whether the process runs');
      const log = path.join(tmp('codex-compat-fake'), 'requests.jsonl');
      const resumes = (id) => { try { return readJsonLines(log).filter((r) => r.method === 'thread/resume' && r.params.threadId === id).length; } catch (_) { return 0; } };
      const engine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: log, FAKE_CODEX_HELD: OPEN, FAKE_CODEX_RELEASING: LEFT } }],
        env: process.env, storageDir: store, hostPid: HERE, leavingWaitMs: 4000 });
      try {
        const where = await engine.runningElsewhere(OPEN);
        const refused = await engine.session(OPEN, {}).then(() => null, (e) => e);
        eq([where, refused && refused.code, refused && refused.retryable, refused && refused.where, resumes(OPEN)],
          ['Agent Tower in another window', 'elsewhere', true, 'Agent Tower in another window', 0],
          'the engine, reading this system as it is, refuses a conversation another window has open before Codex is asked, naming the window');
        const c = await engine.session(LEFT, {}).catch((e) => e);
        eq([await engine.runningElsewhere(LEFT), c && c.id, resumes(LEFT)], ['', LEFT, 2],
          'and one held by the app-server of a window that has gone is waited for, and opens once it lets go');
        if (c && c.dispose) c.dispose();
      } finally { await engine.dispose(); }
      /* The whole machine slept ten minutes, and the window whose extension host runs has not had its turn to write its
         record since. This engine reads a clock of the check's, which reaches the real time as the machine wakes. */
      const SLEPT = '01a2abcd-0000-7000-8000-0000000000f4';
      const slept = path.join(tmp('codex-compat-store-slept'), H.HOSTS_DIR);
      let t = Date.now() - 10 * 60 * 1000;
      H.writeHostRecord(slept, { pid: live.pid, open: [SLEPT], closed: {}, stopping: false }, { now: t - 20000 });
      const woke = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: log } }],
        env: process.env, storageDir: path.dirname(slept), hostPid: fakePid(4100), now: () => t });
      try {
        t += 10 * 60 * 1000;
        const first = await woke.runningElsewhere(SLEPT);
        t += H.RECORD_BEAT_MS + 1000;
        eq([first, await woke.runningElsewhere(SLEPT)], ['Agent Tower in another window', ''],
          'after the machine slept, the window reading first takes another whose extension host runs for one that runs, and a beat later judges it by its record\'s age');
      } finally { await woke.dispose(); }
    } catch (e) { bad(`the host records alone: ${(e && e.stack) || e}`); } finally {
      for (const k of kids) { try { k.kill(); } catch (_) { /* gone */ } }
    }
  }

  /* ── commands left running, where there is no /proc ── */
  if (process.platform === 'linux') {
    note('commands left running, where there is no /proc: this system has one (96l reads it)');
  } else {
    const engine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: {} }], env: process.env });
    try {
      const conv = await engine.createSession(tmp('codex-compat-bg-ws'), {});
      await conv.send('hello');
      const rows = await engine.statusRows();
      eq([await engine.scanLeftRunning(), await conv.detached(), await conv.stopDetached({ pid: process.pid, startedAt: 0 }),
        rows.filter((r) => /^Commands that left Codex/.test(r))],
      [false, { detached: [], runs: [], codexExec: [] }, { ok: false, signalled: [], killed: [], said: 'This cannot be stopped from here.' },
        ['Commands that left Codex: not looked for on this system (it has no /proc)']],
      'with no /proc, commands that left Codex are not looked for: none are listed, none is stopped, and Show Status says so');
      conv.dispose();
    } catch (e) { bad(`commands left running, where there is no /proc: ${(e && e.stack) || e}`); } finally { await engine.dispose(); }
  }
  await wait(0);
  ok('the Codex engine\'s checks for other systems ran to the end');
};
