// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Opening a conversation from a window that does not show it (src/window-open.js): this window first, then the window
 * that shows it takes the request, brings it to the front and itself; a request nobody takes is withdrawn. A tell
 * request (a tab a supervisor opened behind) is taken only by a window with the system's focus, and withdrawn after
 * tellMs when none has it; an answer request carries a supervisor's `open` and `by` to the window that opens it.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const wo = require(path.join(root, 'src', 'window-open.js'));
  const dir = path.join(tmp('shared'), 'open');
  const make = (name, shows) => {
    const w = { revealed: [], fronted: 0 };
    w.o = wo.createWindowOpen({ dir, windowId: `${name}-00000000`, waitMs: 400, every: 20,
      here: (s, id) => shows.includes(id),
      reveal: async (s, id) => { if (!shows.includes(id)) return false; w.revealed.push(id); return true; },
      front: () => { w.fronted++; } });
    return w;
  };
  const a = make('a', ['mine']), b = make('b', ['theirs']);

  eq([await a.o.open({ sourceId: 'codex', sessionId: 'mine' }), a.revealed], ['here', ['mine']], 'a conversation this window shows opens here');

  const asking = a.o.open({ sourceId: 'codex', sessionId: 'theirs', title: 'T' });
  await new Promise((r) => setTimeout(r, 60));
  eq(await b.o.take(), 1, 'the window that shows it takes the request');
  eq([await asking, b.revealed, b.fronted], ['there', ['theirs'], 1], 'brings the conversation to the front, and itself');

  a.revealed.length = 0;
  eq([await a.o.open({ sourceId: 'codex', sessionId: 'mine' }, { elsewhere: true }), a.revealed], ['nowhere', []],
    'for a conversation known to be shown in another window, only the other windows are asked, and this window does not try to show it first');
  eq(await b.o.take(), 0, 'and the window that does not show it leaves the request');
  eq(await a.o.open({ sourceId: 'codex', sessionId: 'nobody' }), 'nowhere', 'one no window shows is nowhere');
  eq([await b.o.take(), fs.readdirSync(dir).filter((n) => n.endsWith('.json'))], [0, []],
    'and its request is withdrawn, so no window takes it afterwards');

  /* ── Telling the user in the window they are in ── */
  {
    const tdir = path.join(tmp('shared-tell'), 'open');
    const told = { c: [], d: [] };
    let focusC = false, focusD = false;
    const one = (name, focused, list) => wo.createWindowOpen({ dir: tdir, windowId: `${name}-00000000`, waitMs: 400, every: 20, tellMs: 300, pid: name === 'w' ? 101 : 202,
      here: () => false, reveal: async () => false, focused, tell: (r) => list.push(r) });
    const w = one('w', () => false, []), c = one('c', () => focusC, told.c), d = one('d', () => focusD, told.d);
    const target = { sourceId: 'opencode', sessionId: 'ses_bg', title: 'Logs', by: 'Lead', where: 'project-w' };
    focusD = true;
    const asked = w.tellElsewhere(target);
    await new Promise((r) => setTimeout(r, 40));
    eq([await c.take(), await d.take()], [0, 1], 'a tell request is taken by the window with the focus, not by one without it');
    eq([await asked, told.c.length, told.d.map((r) => [r.sessionId, r.title, r.by, r.where, r.pid])], [{ taken: true }, 0, [['ses_bg', 'Logs', 'Lead', 'project-w', 101]]],
      'which tells the user which conversation the supervisor opened, in which window, and which window to ask to show it');
    focusD = false;
    const none = await w.tellElsewhere(target);
    eq([none, await c.take(), await d.take(), fs.readdirSync(tdir).filter((n) => n.endsWith('.json'))], [{ taken: false }, 0, 0, []],
      'with no window focused it is withdrawn after tellMs, for the window that opened the tab to tell the user itself');
    /* An answer request of a supervisor's resume carries where to open it. */
    const prepared = [];
    const e = wo.createWindowOpen({ dir: tdir, windowId: 'e-00000000', waitMs: 400, every: 20, readyMs: 400, here: () => false, reveal: async () => false,
      canPrepare: () => true, prepare: async (s, id, row, how) => { prepared.push([id, how]); return { ready: true, opened: true }; } });
    const ready = w.prepareElsewhere({ sourceId: 'opencode', sessionId: 'ses_rs', title: 'R', cwd: '/r', open: 'tab', by: 'Lead' });
    await new Promise((r) => setTimeout(r, 40));
    await e.take();
    eq([(await ready).ready, prepared], [true, [['ses_rs', { open: 'tab', by: 'Lead' }]]], 'an answer request for a supervisor\'s resume hands its `open` and `by` to the window that opens it');
  }

  /* Where the command line sits relative to appRoot in each kind of install, as found in the desktop builds of VS Code
     1.147 and in the remote server. */
  const cp = require('child_process');
  const name = process.platform === 'win32' ? 'code.cmd' : 'code';
  const layout = (label, appRoot, cli) => {
    const base = tmp(label);
    fs.mkdirSync(path.join(base, appRoot), { recursive: true });
    fs.mkdirSync(path.dirname(path.join(base, cli)), { recursive: true });
    fs.writeFileSync(path.join(base, cli), '');
    return { appRoot: path.join(base, appRoot), cli: path.join(base, cli) };
  };
  const runs = [];
  const real = cp.execFile;
  cp.execFile = (file, argv) => { runs.push([file, argv]); return { on() {} }; };
  try {
    for (const [label, appRoot, cli] of [['linux-or-windows', 'resources/app', `bin/${name}`],
      ['macos', 'Visual Studio Code.app/Contents/Resources/app', `Visual Studio Code.app/Contents/Resources/app/bin/${name}`],
      ['remote', 'server', `server/bin/remote-cli/${name}`]]) {
      const at = layout(label, appRoot, cli);
      runs.length = 0;
      const said = [];
      const folder = { uri: { scheme: 'file', fsPath: path.join(at.appRoot, 'ws') } };
      const shown = wo.bringToFront({ env: { appRoot: at.appRoot }, workspace: { workspaceFolders: [folder] } }, (m) => said.push(m));
      /* On Windows each path is quoted, as the shell runs the .cmd. */
      const q = (s) => (process.platform === 'win32' ? `"${s}"` : s);
      eq([shown, runs.map((r) => [r[0], r[1]])], [true, [[q(at.cli), [q(folder.uri.fsPath)]]]],
        `for the ${label} layout, the command line in that install brings the window to the front`);
    }
    /* The Windows desktop build of VS Code 1.147, from its archive and its installer alike, keeps its app in a folder
       named for its commit, beside Code.exe and bin\code.cmd. */
    const win = layout('windows', 'Microsoft VS Code/8a14f0cc1b/resources/app', 'Microsoft VS Code/bin/code.cmd');
    runs.length = 0;
    const folder = { uri: { scheme: 'file', fsPath: path.join(win.appRoot, 'my project') } };
    /* The shell a .cmd runs through takes the command as one line, so a space in either path, as in the folder
       Microsoft VS Code is installed in, would split it. */
    eq([wo.bringToFront({ env: { appRoot: win.appRoot }, workspace: { workspaceFolders: [folder] } }, () => {}, 'win32'), runs.map((r) => [r[0], r[1]])],
      [true, [[`"${win.cli}"`, [`"${folder.uri.fsPath}"`]]]],
      'for the Windows layout, the command line beside Code.exe, above the folder named for the commit, both paths quoted');
    const linux = layout('linux-not-three-up', 'code/resources/app', 'bin/code');
    runs.length = 0;
    eq(wo.bringToFront({ env: { appRoot: linux.appRoot }, workspace: { workspaceFolders: [folder] } }, () => {}, 'linux'), false,
      'elsewhere a command line three levels up is not taken for the install\'s');
  } finally { cp.execFile = real; }
};
