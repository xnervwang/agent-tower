// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Showing a conversation in the window it belongs in (src/window-open.js showElsewhere, leaveShow): the window named in
 * the request takes it when it can open the conversation, and no other window does unless it shows it. A request left
 * for a window that is still starting can be taken until laterMs. Bringing a window to the front passes the user data
 * folder the window was started with to the desktop command line, as Claude Code Plus 1.34.1 did, on Windows with the
 * drive letter in the case VS Code was given it.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, wait, root }) => {
  const wo = require(path.join(root, 'src', 'window-open.js'));
  const dir = path.join(tmp('shared'), 'open');
  const make = (name, pid, { shows = [], can = [], laterMs = 1000 } = {}) => {
    const w = { revealed: [], opened: [], fronted: 0 };
    w.o = wo.createWindowOpen({ dir, windowId: `${name}-00000000`, pid, waitMs: 300, every: 20, showMs: 500, laterMs,
      here: (s, id) => shows.includes(id),
      reveal: async (s, id) => { if (!shows.includes(id)) return false; w.revealed.push(id); return true; },
      canShow: (s, id) => can.includes(id),
      show: async (s, id, row) => { w.opened.push([id, row.title, row.cwd]); return true; },
      front: () => { w.fronted++; } });
    return w;
  };
  const a = make('a', 101), b = make('b', 202, { can: ['x'] }), c = make('c', 303, { can: ['x'] });

  let asking = a.o.showElsewhere({ sourceId: 'claude-code', sessionId: 'x', title: 'X', cwd: '/p', to: 303 });
  await wait(40);
  eq([await b.o.take(), await c.o.take()], [0, 1], 'the named window takes the request');
  eq([await asking, c.opened, c.fronted, b.opened], [{ taken: true, shown: true, reason: '' }, [['x', 'X', '/p']], 1, []],
    'that window opens the conversation, comes to the front and says so');

  const d = make('d', 404, { shows: ['x'] });
  asking = a.o.showElsewhere({ sourceId: 'claude-code', sessionId: 'x', title: 'X', cwd: '/p', to: 303 });
  await wait(40);
  eq([await d.o.take(), (await asking).shown, d.revealed, d.fronted], [1, true, ['x'], 1],
    'a window already showing the conversation takes a request addressed to another window and comes to the front');

  eq(await a.o.showElsewhere({ sourceId: 'claude-code', sessionId: 'nobody', to: 202 }), { taken: false }, 'a request for a conversation no window can open is not taken');
  eq([await b.o.take(), fs.readdirSync(dir).filter((n) => n.endsWith('.json'))], [0, []], 'its request is then withdrawn');

  const e = make('e', 505, { laterMs: 600 });
  eq(e.o.leaveShow({ sourceId: 'claude-code', sessionId: 'later', title: 'Later', cwd: '/q' }), true, 'a request is left for a window that is still starting');
  await wait(400);
  const f = make('f', 606, { can: ['later'] });
  const tookLater = await f.o.take();
  for (let i = 0; i < 50 && !f.fronted; i++) await wait(10);
  eq([tookLater, f.opened, f.fronted], [1, [['later', 'Later', '/q']], 1],
    'a window started later takes it after waitMs, opens the conversation and comes to the front');
  e.o.leaveShow({ sourceId: 'claude-code', sessionId: 'late', title: 'Late', cwd: '/q' });
  await wait(700);
  const g = make('g', 707, { can: ['late'] });
  eq([await g.o.take(), g.opened], [0, []], 'once laterMs has passed, no window takes it');
  for (const w of [a, b, c, d, e, f, g]) w.o.dispose();

  /* The folder above User, where globalStorage is, goes to the desktop command line as the user data folder. */
  const cp = require('child_process');
  const name = process.platform === 'win32' ? 'code.cmd' : 'code';
  const layout = (label, appRoot, cli) => {
    const base = tmp(label);
    fs.mkdirSync(path.join(base, appRoot), { recursive: true });
    fs.mkdirSync(path.dirname(path.join(base, cli)), { recursive: true });
    fs.writeFileSync(path.join(base, cli), '');
    return { appRoot: path.join(base, appRoot), cli: path.join(base, cli) };
  };
  const data = path.join(tmp('data'), 'my data');
  const storage = { scheme: 'file', fsPath: path.join(data, 'User', 'globalStorage', 'xnervwang.agent-tower') };
  eq([wo.userDataDirOf(storage), wo.userDataDirOf({ scheme: 'vscode-userdata', fsPath: storage.fsPath }), wo.userDataDirOf({ scheme: 'file', fsPath: path.join(data, 'elsewhere') }),
    wo.userDataDirOf({ scheme: 'vscode-remote', fsPath: storage.fsPath }), wo.userDataDirOf(null)], [data, data, '', '', ''],
    'the user data folder is the one above User; a remote storage folder, or one with no User above it, has none');
  const runs = [];
  const run = (file, argv) => { runs.push([file, argv]); return { on() {} }; };
  const desk = layout('desktop', 'resources/app', `bin/${name}`);
  const folder = { uri: { scheme: 'file', fsPath: path.join(desk.appRoot, 'ws') } };
  wo.bringToFront({ env: { appRoot: desk.appRoot }, workspace: { workspaceFolders: [folder] } }, () => {}, process.platform, storage, run);
  /* On Windows each path is quoted, as the shell runs the .cmd. */
  const q = (s) => (process.platform === 'win32' ? `"${s}"` : s);
  eq(runs, [[q(desk.cli), ['--user-data-dir', q(data), q(folder.uri.fsPath)]]], 'the desktop command line is given the user data folder before the window\'s folder');
  runs.length = 0;
  const remote = layout('remote', 'server', `server/bin/remote-cli/${name}`);
  wo.bringToFront({ env: { appRoot: remote.appRoot }, workspace: { workspaceFolders: [folder] } }, () => {}, process.platform, storage, run);
  eq(runs, [[q(remote.cli), [q(folder.uri.fsPath)]]], 'the remote command line gets no user data folder');
  runs.length = 0;
  const win = layout('windows', 'Microsoft VS Code/8a14f0cc1b/resources/app', 'Microsoft VS Code/bin/code.cmd');
  wo.bringToFront({ env: { appRoot: win.appRoot }, workspace: { workspaceFolders: [folder] } }, () => {}, 'win32', storage, run);
  eq(runs, [[`"${win.cli}"`, ['--user-data-dir', `"${data}"`, `"${folder.uri.fsPath}"`]]], 'on Windows the user data folder is quoted too, as it has a space');

  /* On Windows the user data folder goes to the command line with its drive letter as VS Code was given it, which the
     address's path keeps and Uri.fsPath gives in lower case: VS Code names its pipe after that string, letter for
     letter. */
  const at = (letter, p) => ({ scheme: 'file', fsPath: `c:\\${p.replace(/\//g, '\\')}\\User\\globalStorage\\xnervwang.agent-tower`, path: `/${letter}:/${p}/User/globalStorage/xnervwang.agent-tower` });
  eq([wo.userDataDirOf(at('C', 'Users/Ann/AppData/Roaming/Code'), 'win32'), wo.userDataDirOf(at('c', 'a/_temp/x/user'), 'win32'),
    wo.userDataDirOf(Object.assign(at('C', 'a/_temp/x/user'), { scheme: 'vscode-userdata' }), 'win32'),
    wo.userDataDirOf({ scheme: 'file', fsPath: 'c:\\data\\User\\globalStorage\\x' }, 'win32'),
    wo.userDataDirOf({ scheme: 'file', fsPath: 'c:\\data\\User\\globalStorage\\x', path: '/D:/data/User/globalStorage/x' }, 'win32'),
    wo.userDataDirOf({ scheme: 'file', fsPath: '\\\\server\\share\\data\\User\\globalStorage\\x', path: '/share/data/User/globalStorage/x', authority: 'server' }, 'win32'),
    wo.userDataDirOf({ scheme: 'file', fsPath: '/home/ann/.config/Code/User/globalStorage/x', path: '/home/ann/.config/Code/User/globalStorage/x' }, 'linux')],
  ['C:\\Users\\Ann\\AppData\\Roaming\\Code', 'c:\\a\\_temp\\x\\user', 'C:\\a\\_temp\\x\\user', 'c:\\data', 'c:\\data', '\\\\server\\share\\data', '/home/ann/.config/Code'],
  'on Windows the user data folder keeps the drive letter of the address\'s path, upper or lower, and fsPath\'s when the path gives none or another drive; a share and a Linux folder are as fsPath gives them');
  runs.length = 0;
  const upper = at('C', 'Users/Ann/AppData/Roaming/Code');
  const winFolder = { uri: { scheme: 'file', fsPath: 'c:\\work\\b' } };
  wo.bringToFront({ env: { appRoot: win.appRoot }, workspace: { workspaceFolders: [winFolder] } }, () => {}, 'win32', upper, run);
  eq(runs, [[`"${win.cli}"`, ['--user-data-dir', '"C:\\Users\\Ann\\AppData\\Roaming\\Code"', '"c:\\work\\b"']]],
    'on Windows code.cmd is given the user data folder with the drive letter VS Code was started with, C: for a C: address');
  void cp;
};
