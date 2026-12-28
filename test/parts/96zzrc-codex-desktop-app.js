// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The codex OpenAI's ChatGPT desktop app ships, which the engine starts for a channel that names none when neither
 * Codex's extension, PATH nor the folders of Codex's installers have one. On macOS it is
 * Contents/Resources/codex-cli/bin/codex in ChatGPT.app or Codex.app, in /Applications or ~/Applications. On Windows the
 * app runs the copy it makes in %LOCALAPPDATA%\OpenAI\Codex\bin\<16 hex digits>\codex.exe, and the newest such folder
 * that holds codex.exe is taken, looked for again at each start. Elsewhere there is none. With no codex anywhere, the
 * error says where it was looked for, the desktop app among them only where the engine looks in it.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const codex = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const check = require(path.join(root, 'src', 'engines', 'codex', 'program-check.js'));
  const put = (f, mode = 0o755) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, ''); fs.chmodSync(f, mode); return f; };
  const inApp = (dir, app) => path.join(dir, app, 'Contents', 'Resources', 'codex-cli', 'bin', 'codex');
  const env = { PATH: '' };
  /* Each check below fails on its own where the engine has no such list. */
  const desktopPrograms = (o) => (typeof codex.desktopPrograms === 'function' ? codex.desktopPrograms(o) : null);

  /* The places on macOS, in order; none on Linux. */
  eq(desktopPrograms({ env, platform: 'darwin', home: '/h' }), [
    '/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex',
    '/h/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex',
    '/Applications/Codex.app/Contents/Resources/codex-cli/bin/codex',
    '/h/Applications/Codex.app/Contents/Resources/codex-cli/bin/codex',
  ], 'on macOS: ChatGPT.app, then its earlier name Codex.app, each in /Applications then ~/Applications');
  eq(desktopPrograms({ env, platform: 'linux', home: '/h' }), [], 'on Linux: no desktop app is looked in');

  /* Each of the four places on macOS is found by defaultProgram when it is the only codex there is. */
  for (const [label, where] of [['/Applications/ChatGPT.app', (a) => inApp(a, 'ChatGPT.app')], ['~/Applications/ChatGPT.app', (a, h) => inApp(path.join(h, 'Applications'), 'ChatGPT.app')],
    ['/Applications/Codex.app', (a) => inApp(a, 'Codex.app')], ['~/Applications/Codex.app', (a, h) => inApp(path.join(h, 'Applications'), 'Codex.app')]]) {
    const applications = tmp('codex-desktop-apps');
    const home = tmp('codex-desktop-home');
    eq(codex.defaultProgram({ env, platform: 'darwin', home, applications }), '', `${label}: none before it is there`);
    const f = put(where(applications, home));
    eq(codex.defaultProgram({ env, platform: 'darwin', home, applications }), f, `${label}: its codex-cli/bin/codex is found`);
  }
  const plainApps = tmp('codex-desktop-apps');
  put(inApp(plainApps, 'ChatGPT.app'), 0o644);
  eq(codex.defaultProgram({ env, platform: 'darwin', home: tmp('codex-desktop-home'), applications: plainApps }), '', 'a file that cannot be started does not count');

  /* After PATH and the installers' folders. */
  const applications = tmp('codex-desktop-apps');
  const home = tmp('codex-desktop-home');
  const app = put(inApp(applications, 'ChatGPT.app'));
  const installed = put(path.join(home, '.local', 'bin', 'codex'));
  const onPathDir = path.dirname(put(path.join(tmp('codex-desktop-path'), 'codex')));
  eq(codex.defaultProgram({ env: { PATH: onPathDir }, platform: 'darwin', home, applications }), path.join(onPathDir, 'codex'), 'one on PATH comes first');
  eq(codex.defaultProgram({ env, platform: 'darwin', home, applications }), installed, 'one where the install script puts it comes before the desktop app');
  fs.unlinkSync(installed);
  eq(codex.defaultProgram({ env, platform: 'darwin', home, applications }), app, 'the desktop app once nothing comes before it');

  /* Windows: the newest of the app's copies, as a folder of 16 hex digits that holds codex.exe. */
  const local = 'C:\\Users\\u\\AppData\\Local';
  const bin = `${local}\\OpenAI\\Codex\\bin`;
  const tree = new Map();
  const dir = (name, mtimeMs, files) => {
    tree.set(`${bin}\\${name}`, { dir: true, mtimeMs });
    for (const f of files) tree.set(`${bin}\\${name}\\${f}`, { dir: false, mtimeMs });
  };
  const fsx = {
    readdirSync: (d) => {
      if (d !== bin) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
      return [...tree.keys()].filter((k) => k.startsWith(`${bin}\\`) && !k.slice(bin.length + 1).includes('\\')).map((k) => k.slice(bin.length + 1));
    },
    statSync: (p) => {
      const e = tree.get(p);
      if (!e) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
      return { isDirectory: () => e.dir, isFile: () => !e.dir, mtimeMs: e.mtimeMs };
    },
  };
  const winEnv = { PATH: '', LOCALAPPDATA: local };
  eq(codex.defaultProgram({ env: winEnv, platform: 'win32', home: 'C:\\Users\\u', fsx }), '', 'on Windows: none before the app has made a copy');
  dir('0123456789abcdef', 100, ['codex.exe', 'codex-command-runner.exe']);
  dir('fedcba9876543210', 200, ['codex.exe', 'codex-command-runner.exe']);
  dir('aaaaaaaaaaaaaaaa', 300, ['rg.exe']);
  dir('.staging-bbbbbbbbbbbbbbbb-x1', 400, ['codex.exe']);
  dir('ABCDEF0123456789', 450, ['codex.exe']);
  tree.set(`${bin}\\cccccccccccccccc`, { dir: false, mtimeMs: 500 });
  eq(desktopPrograms({ env: winEnv, platform: 'win32', home: 'C:\\Users\\u', fsx }), [`${bin}\\fedcba9876543210\\codex.exe`],
    "on Windows: the newest folder of 16 lowercase hex digits that holds codex.exe, not ripgrep's, a staging folder or a file");
  eq(codex.defaultProgram({ env: winEnv, platform: 'win32', home: 'C:\\Users\\u', fsx }), `${bin}\\fedcba9876543210\\codex.exe`, 'defaultProgram starts that copy');
  eq(desktopPrograms({ env: { PATH: '' }, platform: 'win32', home: 'C:\\Users\\u', fsx }), [`${bin}\\fedcba9876543210\\codex.exe`], 'without LOCALAPPDATA, under the home folder');

  /* The app makes a new copy and removes the old one: the next start finds the new one. */
  for (const k of [...tree.keys()]) if (k.startsWith(`${bin}\\fedcba9876543210`)) tree.delete(k);
  dir('1111222233334444', 600, ['codex.exe']);
  eq(codex.defaultProgram({ env: winEnv, platform: 'win32', home: 'C:\\Users\\u', fsx }), `${bin}\\1111222233334444\\codex.exe`, 'a copy that replaced the old one is found at the next start');

  /* Show Status says where the program it found is. */
  {
    const userHome = tmp('codex-desktop-status-home');
    const found = put(inApp(path.join(userHome, 'Applications'), 'ChatGPT.app'));
    const engine = codex.createEngine({ channels: () => [{ name: 'One', program: '', args: [], env: { CODEX_HOME: tmp('codex-desktop-status-codex') } }],
      env: { PATH: '' }, home: userHome, platform: 'darwin' });
    try {
      eq((await engine.statusRows())[0], `Codex program: ${found} (in the ChatGPT desktop app)`, 'Show Status names the ChatGPT desktop app as where the program is');
    } finally { await engine.dispose(); }
  }

  /* Not installed: where it was looked for. */
  for (const [platform, desktop] of [['darwin', true], ['win32', true], ['linux', false]]) {
    const e = check.notInstalled(platform);
    eq([e.code, e.notInstalled, /ChatGPT desktop app/.test(e.message)], ['notFound', true, desktop],
      `on ${platform}: the not-installed error ${desktop ? 'names' : 'does not name'} the ChatGPT desktop app among the places looked in`);
  }
};
