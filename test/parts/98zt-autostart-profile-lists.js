// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A copy of Agent Tower uninstalled with `code --uninstall-extension` while VS Code was closed: its folder stays and
 * nothing is marked in .obsolete; the lists of what each profile has installed leave it out
 * (src/agent-host/profile-lists.js). Where each editor keeps those lists (userDataOf), how a list names a copy
 * (names), and that launcher.js kept() and uninstalled.js gone(), which the host goes by, count such a copy as
 * uninstalled, while a list they cannot read, or an extensions folder whose editor's lists are not known, keeps the
 * copy counted as installed. The launchers' scripts read the lists in the same way (98zt-autostart-launcher.js runs the
 * sh one; 98zt-autostart-schtasks.js checks the PowerShell one's text).
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const PL = require(path.join(root, 'src', 'agent-host', 'profile-lists.js'));
  const L = require(path.join(root, 'src', 'agent-host', 'launcher.js'));
  const U = require(path.join(root, 'src', 'agent-host', 'uninstalled.js'));
  const dirsOf = require(path.join(root, 'src', 'agent-host', 'dirs.js'));
  const ID = 'xnervwang.agent-tower';

  /* ---------- where each editor keeps its lists ---------- */
  {
    const h = '/home/someone';
    eq([PL.userDataOf(`${h}/.vscode/extensions`, { home: h, env: {}, platform: 'linux' }),
      PL.userDataOf(`${h}/.vscode/extensions/`, { home: h, env: { XDG_CONFIG_HOME: '/cfg' }, platform: 'linux' }),
      PL.userDataOf(`${h}/.vscode/extensions`, { home: h, env: { XDG_CONFIG_HOME: 'relative' }, platform: 'linux' }),
      PL.userDataOf(`${h}/.vscode-insiders/extensions`, { home: h, env: {}, platform: 'linux' }),
      PL.userDataOf(`${h}/.cursor/extensions`, { home: h, env: {}, platform: 'linux' }),
      PL.userDataOf(`${h}/.vscode-server/extensions`, { home: h, env: {}, platform: 'linux' }),
      PL.userDataOf(`${h}/.vscode-server-insiders/extensions`, { home: h, env: {}, platform: 'linux' })],
    [`${h}/.config/Code`, '/cfg/Code', `${h}/.config/Code`, `${h}/.config/Code - Insiders`, `${h}/.config/Cursor`, `${h}/.vscode-server/data`, `${h}/.vscode-server-insiders/data`],
    'Linux: the desktop editors keep their user data under $XDG_CONFIG_HOME (absolute) or ~/.config, the servers beside their extensions');
    eq(PL.userDataOf('/Users/someone/.vscode/extensions', { home: '/Users/someone', env: {}, platform: 'darwin' }), '/Users/someone/Library/Application Support/Code',
      'macOS: under ~/Library/Application Support');
    eq([PL.userDataOf('C:\\Users\\Someone\\.vscode\\extensions', { home: 'C:\\Users\\Someone', env: { APPDATA: 'D:\\Roaming' }, platform: 'win32' }),
      PL.userDataOf('c:\\users\\someone\\.VSCODE\\extensions', { home: 'C:\\Users\\Someone', env: {}, platform: 'win32' })],
    ['D:\\Roaming\\Code', 'C:\\Users\\Someone\\AppData\\Roaming\\Code'], 'Windows: under %APPDATA%, else the profile\'s AppData\\Roaming, the folder named in any case');
    eq(PL.userDataOf(`${h}/.vscode/extensions`, { home: h, env: { VSCODE_APPDATA: '/apps' }, platform: 'linux' }), '/apps/Code', 'VSCODE_APPDATA comes first, as in VS Code');
    eq([PL.userDataOf('/opt/VSCode-linux-x64/data/extensions', { home: h, env: {}, platform: 'linux' }), PL.userDataOf(`${h}/elsewhere/extensions`, { home: h, env: {}, platform: 'linux' })],
      ['', ''], 'any other extensions folder (a portable install, --extensions-dir) has no user data folder that is known');
  }

  /* ---------- how a list names a copy ---------- */
  {
    const want = { folder: `${ID}-2.0.0`, id: ID, version: '2.0.0' };
    const e = (o) => ({ identifier: { id: 'someone.other' }, version: '1.0.0', ...o });
    eq([PL.names('[]', want), PL.names(JSON.stringify([e({ relativeLocation: `${ID}-2.0.0` })]), want),
      PL.names(JSON.stringify([e({ relativeLocation: `Xnervwang.Agent-Tower-2.0.0` })]), want),
      PL.names(JSON.stringify([e({ location: { $mid: 1, path: `/c:/Users/Someone/.vscode/extensions/${ID}-2.0.0`, scheme: 'file' } })]), want),
      PL.names(JSON.stringify([e({ location: `file:///home/someone/.vscode/extensions/${ID}-2.0.0/` })]), want),
      PL.names(JSON.stringify([e({ identifier: { id: 'XnervWang.agent-tower' }, version: '2.0.0' })]), want),
      PL.names(JSON.stringify([e({ identifier: { id: ID }, version: '2.0.1' }), e({ relativeLocation: `${ID}-2.0.0-linux-x64` })]), want)],
    [false, true, true, true, true, true, false],
    'a list names the copy by its folder (relativeLocation, or the end of location\'s path or URI, in any case), or by its extension and version; another version or a platform build of it is not this copy');
    eq([PL.names('', want), PL.names('[{"identifier":', want), PL.names('{"identifier":{}}', want), PL.names('[{"name":"x"}]', want), PL.names('[null]', want), PL.names('[{"identifier":{"id":3}}]', want)],
      [null, null, null, null, null, null], 'anything but the JSON array of entries VS Code writes is not read as a list');
    eq([PL.versionOf(`${ID}-2.0.0`, ID), PL.versionOf(`${ID}-2.1.3-win32-x64`, ID), PL.versionOf('someone.other-1.0.0', ID)], ['2.0.0', '2.1.3', ''], 'the version in a copy\'s folder name');
  }

  /* ---------- a home with VS Code's server, as the launcher and the host find it ---------- */
  const world = (name, { list = '[]', userData = true, profiles = {}, copy = true } = {}) => {
    const home = path.join(tmp(name), 'home');
    const exts = path.join(home, '.vscode-server', 'extensions');
    const dir = path.join(exts, `${ID}-2.0.0`);
    fs.mkdirSync(exts, { recursive: true });
    if (copy) {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ publisher: 'xnervwang', name: 'agent-tower', version: '2.0.0' }));
    }
    if (list !== null) fs.writeFileSync(path.join(exts, 'extensions.json'), typeof list === 'string' ? list : JSON.stringify(list));
    if (userData) fs.mkdirSync(path.join(home, '.vscode-server', 'data', 'User'), { recursive: true });
    for (const [p, l] of Object.entries(profiles)) {
      const f = path.join(home, '.vscode-server', 'data', 'User', 'profiles', p, 'extensions.json');
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, typeof l === 'string' ? l : JSON.stringify(l));
    }
    const d = dirsOf.dirs(path.join(home, '.agent-tower'));
    fs.mkdirSync(path.join(d.base, 'bin'), { recursive: true });
    return { home, exts, dir, d, opts: { home, env: {}, platform: 'linux' } };
  };
  const mine = { identifier: { id: ID }, version: '2.0.0', location: { $mid: 1, path: '/x', scheme: 'file' }, relativeLocation: `${ID}-2.0.0` };
  const theirs = { identifier: { id: 'someone.other' }, version: '1.0.0', relativeLocation: 'someone.other-1.0.0' };
  const judged = (w) => {
    const unsure = [];
    const kept = L.kept(w.d, { id: ID, ...w.opts, editors: ['.vscode-server'], onUnsure: (why) => unsure.push(why) });
    const gone = U.gone(U.installedCopy(w.dir), { ...w.opts, onUnsure: (why) => unsure.push(why) });
    return { state: PL.listing(w.dir, { id: ID, ...w.opts }).state, kept, gone, unsure };
  };

  eq(judged(world('lists-cli', { list: [theirs] })), { state: 'unlisted', kept: false, gone: true, unsure: [] },
    'code --uninstall-extension with VS Code closed: the folder is there, no profile lists it: kept() says no editor keeps a copy, and gone() that the host\'s copy is gone');
  eq(judged(world('lists-own', { list: [theirs, mine] })), { state: 'listed', kept: true, gone: false, unsure: [] }, 'the default profile\'s list names it: installed');
  eq(judged(world('lists-profile', { list: [theirs], profiles: { '-1a2b3c': [mine], '9f8e': [] } })), { state: 'listed', kept: true, gone: false, unsure: [] },
    'another profile\'s list names it, the default one\'s leaving it out: installed, the profiles sharing one extensions folder');
  {
    const w = world('lists-cut', { list: '[{"identifier":{"id":"someone.other"},"ver' });
    const j = judged(w);
    eq([j.state, j.kept, j.gone, j.unsure], ['unknown', true, false, [`${path.join(w.exts, 'extensions.json')} is not a list of extensions as VS Code writes one`,
      `${path.join(w.exts, 'extensions.json')} is not a list of extensions as VS Code writes one`]], 'a list that cannot be read (one cut short) counts the copy as installed, and says why');
  }
  {
    const w = world('lists-none', { list: null });
    const j = judged(w);
    eq([j.state, j.kept, j.gone, j.unsure.length, /extensions\.json cannot be read \(ENOENT\)$/.test(j.unsure[0] || '')], ['unknown', true, false, 2, true], 'as does a default profile\'s list that is not there');
  }
  {
    const w = world('lists-bad-profile', { list: [theirs], profiles: { a: [theirs], b: 'not json' } });
    eq(judged(w).kept, true, 'and another profile\'s list that cannot be read');
  }
  eq(judged(world('lists-no-user-data', { userData: false })), { state: 'unknown', kept: true, gone: false, unsure: [] },
    'no user data folder where the editor keeps it: the lists are not read, and the folder counts, as before');
  eq(judged(world('lists-obsolete', { list: [theirs, mine] })).kept, true, 'listed and not marked: installed');
  {
    const w = world('lists-marked', { list: [theirs, mine] });
    fs.writeFileSync(path.join(w.exts, '.obsolete'), JSON.stringify({ [`${ID}-2.0.0`]: true }));
    eq([judged(w).kept, judged(w).gone], [false, true], 'marked in .obsolete, a listed copy is gone all the same: VS Code is deleting it');
  }
  {
    const w = world('lists-custom-dir', { copy: false });
    const custom = path.join(path.dirname(w.home), 'custom-extensions');
    fs.mkdirSync(path.join(custom, `${ID}-2.0.0`), { recursive: true });
    fs.writeFileSync(path.join(custom, `${ID}-2.0.0`, 'package.json'), JSON.stringify({ publisher: 'xnervwang', name: 'agent-tower', version: '2.0.0' }));
    fs.writeFileSync(path.join(custom, 'extensions.json'), '[]');
    fs.writeFileSync(L.dirsFileOf(w.d), `${custom}\n`);
    eq([L.kept(w.d, { id: ID, ...w.opts, editors: ['.vscode-server'] }), U.gone(U.installedCopy(path.join(custom, `${ID}-2.0.0`)), w.opts)], [true, false],
      'an extensions folder of no editor under the home (bin/extension-dirs, a window\'s) is judged by its folder and .obsolete alone');
  }
  {
    const w = world('lists-linked', { list: [theirs] });
    const link = path.join(path.dirname(w.home), 'linked-home');
    fs.symlinkSync(w.home, link);
    fs.writeFileSync(L.dirsFileOf(w.d), `${path.join(link, '.vscode-server', 'extensions')}\n`);
    eq(L.kept(w.d, { id: ID, ...w.opts, editors: ['.vscode-server'] }), false, 'the same folder named through a link to the home is the same editor\'s');
  }
};
