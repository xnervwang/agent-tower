// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The codex the engine starts for a channel that names none, where VS Code keeps its extensions outside the home folder
 * (--extensions-dir): the folder of Codex's extension the window reports (ctx.codexSettings().extensionPath) is taken
 * before the home folder's extension folders and PATH.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const codex = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const arch = { x64: 'x86_64', arm64: 'aarch64' }[process.arch] || process.arch;
  const plat = { linux: 'linux', darwin: 'macos', win32: 'windows' }[process.platform] || process.platform;
  const exe = process.platform === 'win32' ? 'codex.exe' : 'codex';
  const ext = path.join(tmp('codex-extension-folder'), 'exts', 'openai.chatgpt-26.1209.41427');
  const bin = path.join(ext, 'bin', `${plat}-${arch}`, exe);
  fs.mkdirSync(path.dirname(bin), { recursive: true });
  fs.writeFileSync(bin, '');
  fs.chmodSync(bin, 0o755);
  const home = tmp('codex-extension-folder-home');
  const env = { PATH: '' };
  eq(codex.defaultProgram({ env, home, extension: ext }), bin, 'the codex in the folder VS Code reports, though the home folder has none');
  eq(codex.defaultProgram({ env, home }), '', 'without it, none in the home folder and none on PATH');
  eq([codex.reportedExtension({ codexSettings: () => ({ extensionPath: ext }) }), codex.reportedExtension({ codexSettings: () => { throw new Error('gone'); } }),
    codex.reportedExtension({})], [ext, '', ''], 'the folder as the settings give it, and none when they do not');
};
