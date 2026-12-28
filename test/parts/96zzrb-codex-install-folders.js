// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The codex the engine starts for a channel that names none, where neither Codex's extension nor PATH has one: the one
 * OpenAI's install script put in CODEX_INSTALL_DIR, else ~/.local/bin (on Windows CODEX_INSTALL_DIR, else
 * %LOCALAPPDATA%\Programs\OpenAI\Codex\bin), then npm's global folder, Homebrew's and /usr/local/bin. Only a file that
 * can be started counts, and each call looks again, so one installed after a look that found none is found. With none,
 * the engine's error is notFound, marked notInstalled for Codex, and says how to install it.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const codex = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const check = require(path.join(root, 'src', 'engines', 'codex', 'program-check.js'));
  const registry = require(path.join(root, 'src', 'engines', 'registry.js'));
  const exe = process.platform === 'win32' ? 'codex.exe' : 'codex';
  const put = (f, mode = 0o755) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, ''); fs.chmodSync(f, mode); return f; };
  const env = { PATH: '' };

  /* The folders it looks in, for each system, in order. */
  const posix = codex.installedPrograms({ env: { CODEX_INSTALL_DIR: '' }, platform: 'linux', home: '/h', read: () => { throw new Error('none'); } });
  eq(posix, ['/h/.local/bin/codex', '/h/.npm-global/bin/codex', '/opt/homebrew/bin/codex', '/usr/local/bin/codex'],
    "on macOS and Linux: the install script's ~/.local/bin, npm's ~/.npm-global, Homebrew's and /usr/local/bin");
  eq(codex.installedPrograms({ env: { CODEX_INSTALL_DIR: '/opt/codex', npm_config_prefix: '/n' }, platform: 'darwin', home: '/h' }).slice(0, 2),
    ['/opt/codex/codex', '/n/bin/codex'], 'CODEX_INSTALL_DIR in place of ~/.local/bin, and the npm prefix the user set');
  eq(codex.installedPrograms({ env: { LOCALAPPDATA: 'C:\\Users\\u\\AppData\\Local', APPDATA: 'C:\\Users\\u\\AppData\\Roaming' }, platform: 'win32', home: 'C:\\Users\\u', read: () => { throw new Error('none'); } }),
    ['C:\\Users\\u\\AppData\\Local\\Programs\\OpenAI\\Codex\\bin\\codex.exe', 'C:\\Users\\u\\AppData\\Roaming\\npm\\codex.cmd'],
    "on Windows: the install script's %LOCALAPPDATA%\\Programs\\OpenAI\\Codex\\bin and npm's %APPDATA%\\npm");
  eq(codex.installedPrograms({ env: { CODEX_INSTALL_DIR: 'D:\\tools\\codex' }, platform: 'win32', home: 'C:\\Users\\u', read: () => { throw new Error('none'); } })[0],
    'D:\\tools\\codex\\codex.exe', 'CODEX_INSTALL_DIR on Windows too');
  eq(codex.installedPrograms({ env: {}, platform: 'win32', home: 'C:\\Users\\u', read: () => { throw new Error('none'); } })[0],
    'C:\\Users\\u\\AppData\\Local\\Programs\\OpenAI\\Codex\\bin\\codex.exe', 'without LOCALAPPDATA, under the home folder');

  /* Found on this machine: the install script's folder, and CODEX_INSTALL_DIR. */
  const home = tmp('codex-install-folders-home');
  eq(codex.defaultProgram({ env, home }), '', 'none yet');
  const local = process.platform === 'win32'
    ? path.join(home, 'AppData', 'Local', 'Programs', 'OpenAI', 'Codex', 'bin', exe) : path.join(home, '.local', 'bin', exe);
  if (process.platform !== 'win32') {
    put(local, 0o644);
    eq(codex.defaultProgram({ env, home }), '', 'a file that cannot be started does not count');
    fs.chmodSync(local, 0o755);
  } else put(local);
  eq(codex.defaultProgram({ env, home }), local, 'the codex the install script put there, found by the next look');
  const elsewhere = put(path.join(tmp('codex-install-folders-dir'), exe));
  eq(codex.defaultProgram({ env: { ...env, CODEX_INSTALL_DIR: path.dirname(elsewhere) }, home }), elsewhere, 'CODEX_INSTALL_DIR first');
  const onPathDir = path.dirname(put(path.join(tmp('codex-install-folders-path'), exe)));
  eq(codex.defaultProgram({ env: { PATH: onPathDir }, home }), path.join(onPathDir, exe), 'one on PATH comes before');

  /* Not installed: the error that offers to install it. */
  for (const platform of ['linux', 'win32']) {
    const e = check.notInstalled(platform);
    const cmd = registry.byId('codex').install[platform === 'win32' ? 'win32' : 'posix'];
    eq([e.name, e.code, e.notInstalled, e.engine, e.message.includes(cmd), /OpenAI's Codex extension/.test(e.message)], ['EngineError', 'notFound', true, 'codex', true, true],
      `on ${platform}: notFound, notInstalled for Codex, naming OpenAI's install script and its extension`);
  }
  const named = check.notStarted({ name: 'Mine', program: '/nowhere/codex' }, '/nowhere/codex', 'does not exist', { platform: 'linux' });
  eq([named.code, named.notInstalled === true], ['notFound', false], "a channel's own program that is not there is not marked notInstalled");
};
