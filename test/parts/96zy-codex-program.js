// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which codex program the Codex engine starts for a channel that names none (src/engines/codex/index.js program()):
 * the one Codex's VS Code extension ships, which its panel runs and never one on PATH, else the first codex on PATH;
 * a channel that names a program runs that one. Each place has a launcher of the stand-in app-server that reports a
 * build of its own (test/fake-codex/program.js), and the log says a build other than the checked one only for the
 * program that runs. With only one of the two places, with both, and with a channel naming the one on PATH.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, note, tmp, root }) => {
  if (process.platform === 'win32') {
    note('the launchers here are shell scripts; how codex.exe and codex.cmd are found on Windows is checked by 96s-codex-compat');
    return;
  }
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createEngine, bundledCodex, codexExtension } = require(path.join(dir, 'index.js'));
  const { CHECKED_BUILD } = require(path.join(dir, 'protocol-check.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'program.js');
  const OLD = '0.174.0';
  const quote = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;
  /* A codex in `folder` that starts the stand-in reporting `version`. */
  const launcher = (folder, version) => {
    fs.mkdirSync(folder, { recursive: true });
    const file = path.join(folder, 'codex');
    fs.writeFileSync(file, `#!/bin/sh\nFAKE_CODEX_USER_AGENT=${quote(`codex_vscode/${version} (test)`)} FAKE_CODEX_EXTRA=${quote(extra)} exec ${quote(process.execPath)} ${quote(fake)} "$@"\n`);
    fs.chmodSync(file, 0o755);
    return file;
  };
  const plat = { linux: 'linux', darwin: 'macos' }[process.platform] || process.platform;
  const arch = { x64: 'x86_64', arm64: 'aarch64' }[process.arch] || process.arch;
  /* A home with Codex's VS Code extension installed for VS Code's server, and one without. */
  const withExt = tmp('codex-program-home');
  const ext = path.join(withExt, '.vscode-server', 'extensions', 'openai.chatgpt-26.1209.41427-linux-x64');
  const shipped = launcher(path.join(ext, 'bin', `${plat}-${arch}`), CHECKED_BUILD);
  const noExt = tmp('codex-program-bare-home');
  const onPath = launcher(path.join(tmp('codex-program-path'), 'bin'), OLD);
  const emptyPath = tmp('codex-program-empty-path');
  eq([codexExtension(withExt), bundledCodex(ext), codexExtension(noExt)], [ext, shipped, ''], 'the stand-in extension is the one found, with its codex');
  /* Codex's darwin-arm64 package ships its codex in bin/macos-aarch64/, whatever system runs this check. */
  const mac = path.join(tmp('codex-program-mac'), 'openai.chatgpt-26.1209.41427-darwin-arm64');
  const macArm = launcher(path.join(mac, 'bin', 'macos-aarch64'), CHECKED_BUILD);
  eq([bundledCodex(mac, { platform: 'darwin', arch: 'arm64' }), bundledCodex(mac, { platform: 'linux', arch: 'arm64' })], [macArm, ''],
    'on an Apple silicon Mac the codex in bin/macos-aarch64 of Codex\'s extension is the one found, and on Linux it is not');

  /* The program each engine runs, and the log's lines about the build. */
  const run = async (home, PATH, program = '') => {
    const lines = [];
    const engine = createEngine({ log: (l) => lines.push(l), home, env: { ...process.env, PATH }, storageDir: tmp('codex-program-storage'),
      channels: () => [{ name: 'Test', program, args: [], env: {} }] });
    try {
      const picked = await engine.program();
      const conv = await engine.createSession('/w');
      const ran = engine.protocolCheck().channels.map((c) => c.version);
      conv.dispose();
      return { picked, ran, said: lines.filter((l) => /is not the build this engine's protocol was checked against/.test(l)).length };
    } finally {
      await engine.dispose();
    }
  };
  const pathOnly = await run(noExt, path.dirname(onPath));
  const extOnly = await run(withExt, emptyPath);
  const both = await run(withExt, path.dirname(onPath));
  const named = await run(withExt, path.dirname(onPath), onPath);
  eq([pathOnly, extOnly], [{ picked: onPath, ran: [OLD], said: 1 }, { picked: shipped, ran: [CHECKED_BUILD], said: 0 }],
    'with codex only on PATH that one runs, and its other build is said in the log; with it only in Codex\'s extension that one runs, and nothing is said');
  eq(both, { picked: shipped, ran: [CHECKED_BUILD], said: 0 },
    'with both, the codex Codex\'s extension ships runs, as Codex\'s panel runs it, and the older one on PATH is not used, so no other build is said');
  eq(named, { picked: shipped, ran: [OLD], said: 1 },
    'a channel that names the codex on PATH runs it, and the log says its build since it is the one running');
};
