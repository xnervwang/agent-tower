// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The codex program the window's work plan pass installs the plugin with (src/host/codex-work-plan.js codexProgram) is
 * the one the Codex engine starts for a channel that names none (src/engines/codex/index.js program()): the one Codex's
 * VS Code extension ships, else the first codex on PATH, and on Windows the codex.exe behind a codex.cmd on PATH. A
 * channel that names a program has the opener start that one. Stand-in programs only; nothing is run.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { codexProgram, localOpener } = require('../../src/host/codex-work-plan');
const { createEngine } = require('../../../src/engines/codex/index');

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'na-host-codex-program-')));
const file = (f, text = '') => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); fs.chmodSync(f, 0o755); return f; };

/* The program the engine picks for a channel that names none, with the same home, PATH, platform and arch. */
async function enginePick(home, env, platform = process.platform) {
  const engine = createEngine({ home, env, platform, arch: process.arch, storageDir: tmp(), channels: () => [{ name: 'Test', program: '', args: [], env: {} }] });
  try { return await engine.program(); } finally { await engine.dispose(); }
}

test('the work plan pass picks the codex the engine runs: Codex\'s extension\'s first, the one on PATH only when there is none', async (t) => {
  if (process.platform === 'win32') { t.skip('the stand-in programs here are found as on Linux and macOS'); return; }
  const plat = { linux: 'linux', darwin: 'macos' }[process.platform] || process.platform;
  const arch = { x64: 'x86_64', arm64: 'aarch64' }[process.arch] || process.arch;
  const withExt = tmp();
  const shipped = file(path.join(withExt, '.vscode-server', 'extensions', 'openai.chatgpt-26.1209.41427-linux-x64', 'bin', `${plat}-${arch}`, 'codex'));
  const noExt = tmp();
  const onPath = file(path.join(tmp(), 'bin', 'codex'));
  const env = { PATH: path.dirname(onPath) };
  const empty = { PATH: tmp() };
  const cases = [['both', withExt, env, shipped], ['only the extension\'s', withExt, empty, shipped], ['only one on PATH', noExt, env, onPath], ['neither', noExt, empty, '']];
  for (const [what, home, e, want] of cases) {
    assert.deepEqual([codexProgram(e, process.platform, { home }), await enginePick(home, e)], [want, want], `${what}: the pass and the engine pick the same codex`);
  }
});

test('on Windows the work plan pass, as the engine, runs the codex.exe behind a codex.cmd on PATH, which cannot be started without a shell', async (t) => {
  const triple = { x64: 'x86_64-pc-windows-msvc', arm64: 'aarch64-pc-windows-msvc' }[process.arch];
  if (!triple) { t.skip(`no codex.exe of npm's @openai/codex is built for ${process.arch}`); return; }
  const dir = tmp();
  const cmd = file(path.join(dir, 'codex.cmd'), '@ECHO off\r\n"%dp0%\\node_modules\\@openai\\codex\\bin\\codex.js" %*\r\n');
  file(path.join(dir, 'node_modules', '@openai', 'codex', 'bin', 'codex.js'));
  const exe = file(path.join(dir, 'node_modules', '@openai', 'codex', 'vendor', triple, 'bin', 'codex.exe'));
  const env = { PATH: dir };
  const home = tmp();
  assert.deepEqual([codexProgram(env, 'win32', { home }), await enginePick(home, env, 'win32')], [exe, exe],
    `the codex.exe behind ${path.basename(cmd)}, for the pass as for the engine`);
});

test('the opener starts the program a channel names, and for one that names none the codex the pass picks', async () => {
  const named = file(path.join(tmp(), 'named', 'codex'));
  /* On Windows a codex on PATH is found only as codex.exe or a codex.cmd (src/engines/codex/index.js onPath). */
  const onPath = file(path.join(tmp(), 'bin', process.platform === 'win32' ? 'codex.exe' : 'codex'));
  const env = { ...process.env, PATH: path.dirname(onPath) };
  const started = [];
  const run = async (program) => {
    const open = localOpener({ channels: () => [{ name: 'Test', program, args: [], env: {} }], env, home: tmp(),
      start: async (launch) => { started.push([launch.program, launch.args]); return { info: { codexHome: tmp() }, request: async () => { throw new Error('a stand-in'); }, stop: async () => {} }; } });
    await open(async (e) => { await e.pluginStatus({ python: null }).catch(() => null); });
    return started.pop();
  };
  assert.deepEqual([await run(named), await run('')], [[named, ['app-server']], [codexProgram(env), ['app-server']]],
    'a channel\'s own program, else the pass\'s pick');
});
