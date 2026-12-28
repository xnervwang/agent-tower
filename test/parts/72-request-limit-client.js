// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * VS Code's webview request limit as seen from a remote: the client is not the machine the extension host runs on, so
 * its platform is read from where VS Code is installed, and several clients can connect to the one machine whose
 * shared folder records who has been asked.
 */
const path = require('path');
const fake = require('../fake-vscode');
const { client } = require('../limit-fs');

module.exports = async ({ eq, root, tmp }) => {
  const wl = require(path.join(root, 'src', 'webview-limit.js'));
  const KEY = 'agentTower.webviewRequestLimit';
  const text = (n) => `a();${wl.NAME}=${n},b();`;
  const fast = { wait: async () => {} };

  /* A Linux client of a macOS or Windows remote: the installation paths are Linux ones whatever this machine is. */
  const linuxRoots = ['/usr/share/code/resources/app', '/usr/share/code-insiders/resources/app', '/opt/visual-studio-code/resources/app',
    '/snap/code/current/usr/share/code/resources/app'];
  eq(linuxRoots.map((r) => [wl.platformOf(r, 'darwin'), wl.platformOf(r, 'win32')]), linuxRoots.map(() => ['linux', 'linux']),
    'an installation under /usr, /opt or /snap is on a Linux client, whatever the extension host runs on');
  eq([wl.platformOf('/Applications/Visual Studio Code.app/Contents/Resources/app', 'linux'), wl.platformOf('/home/me/VSCode/resources/app', 'darwin')],
    ['darwin', 'darwin'], 'a macOS application is macOS, and a path of nobody\'s package goes by the extension host');
  eq(wl.byHand({ root: '/usr/share/code/resources/app' }, 'darwin').startsWith("sudo sed -i 's/"), true,
    'the command to run by hand on that Linux client is GNU sed\'s, not the macOS form');

  /* Several clients connected to one machine: the marker that one window of a client asks is in that machine's shared
     folder, and it must not stop another client, or another installation on the same client, from being asked. */
  const { vscode, control } = fake.create();
  const undo = fake.install(vscode);
  fake.fresh(root);
  const limit = require(path.join(root, 'src', 'request-limit.js'));
  vscode.workspace.fs = {};
  const home = tmp('client-home');
  const asks = async (machineId, app = '/opt/code/resources/app', memento = fake.memento()) => {
    vscode.env.machineId = machineId;
    vscode.env.appRoot = app;
    control.state.said.length = 0;
    delete control.state.config[KEY];
    const c = client({ [`${app}/product.json`]: '{"commit":"same"}', [`${app}/${wl.SW}`]: text(32) });
    const h = { vscode, context: { globalState: memento }, say: () => {}, trusted: () => true };
    const l = limit.create(h, { where: () => ({ fs: c.fs, at: c.at, local: true, appRoot: app, commit: 'same' }), timing: fast, delayMs: 0, home });
    await l.check();
    l.dispose();
    return control.state.said.filter((s) => /Raise the limit/.test(s.message)).length;
  };
  eq([await asks('client-a'), await asks('client-a'), await asks('client-b'), await asks('client-b', '/usr/share/code/resources/app')], [1, 0, 1, 1],
    'one window of each client is asked, and a second client, or a second installation of the same build, is asked too');
  const old = fake.memento();
  await old.update(limit.ASKED_KEY, 'same');
  eq(await asks('client-c', '/opt/code/resources/app', old), 0, 'a client an earlier version recorded as asked about this build is not asked again');

  /* An installation the reader's account cannot write, as an installer running as root, or another account, leaves it.
     `local` is whether the window is on the client itself: in a remote window the file is reached through the
     vscode-local scheme, and VS Code saves with a password only files of the file scheme. */
  const MAC = '/Applications/Visual Studio Code.app/Contents/Resources/app';
  const unwritable = async (pick, { uiKind = vscode.UIKind.Desktop, app = MAC, local = true, refuse = 'EACCES', mode = 'raise' } = {}) => {
    const file = `${app}/${wl.SW}`;
    vscode.env.appRoot = app;
    vscode.env.uiKind = uiKind;
    control.state.said.length = 0;
    control.state.shown.length = 0;
    control.state.answers.length = 0;
    control.state.config[KEY] = mode;
    const c = client({ [`${app}/product.json`]: '{"commit":"root-owned"}', [file]: text(32) }, { refuse });
    control.state.documents[file] = c.files[file];
    if (pick) control.answer('Could not change VS Code\'s request limit', pick);
    /* On Linux the limit is raised only when the reader says so, whatever the setting. */
    control.answer('Raise the limit', 'Raise it this time');
    const logged = [];
    const h = { vscode, context: { globalState: fake.memento() }, say: (s) => logged.push(s), trusted: () => true };
    const l = limit.create(h, { where: () => ({ fs: c.fs, at: c.at, local, appRoot: app, commit: 'root-owned' }), timing: fast, delayMs: 0, home });
    await l.check();
    l.dispose();
    const warning = control.state.said.find((s) => /Could not change/.test(s.message));
    const retry = control.state.said.find((s) => /Retry as/.test(s.message));
    return { buttons: warning && warning.buttons, message: warning && warning.message, onDisk: c.files[file], inEditor: control.state.documents[file],
      shown: control.state.shown.map((e) => [e.document.uri.path === file, !!(e.options && e.options.preview === false), e.revealed.length]),
      told: control.state.said.filter((s) => /Retry as/.test(s.message)).length, retry: retry && retry.message, clipboard: control.state.clipboard,
      asked: control.state.said.filter((s) => /Raise the limit/.test(s.message)).length, logged };
  };
  const EDIT = 'Change It in an Editor', COPY = 'Copy the command';
  const edited = await unwritable(EDIT);
  eq([edited.buttons, edited.onDisk, edited.inEditor, edited.shown, edited.told], [[EDIT, COPY], text(32), text(1000000), [[true, true, 1]], 1],
    'a file the reader cannot write: the notice offers an editor first, which opens it with the limit changed and unsaved, says to save it '
      + 'and retry with the password, and leaves the file on disk to that save');
  eq([/Retry as Sudo/.test(edited.retry), /Retry as (Admin|Root)/.test(edited.retry)], [true, false],
    'on macOS the editor notice names the button VS Code shows there, Retry as Sudo');
  const copied = await unwritable(COPY);
  eq([copied.inEditor, copied.shown.length, /^sudo sed -i '' /.test(copied.clipboard)], [text(32), 0, true],
    'Copy the command still copies the command and opens nothing');
  eq([/System Settings > Privacy & Security > App Management/.test(copied.message), /turn on Terminal/.test(copied.message),
    copied.message.indexOf('App Management') < copied.message.indexOf('sudo sed')], [true, true, true],
    'on macOS the notice says to turn on Terminal under App Management before it gives the command: without it macOS stops even sudo '
      + 'from changing a file inside another app');
  const web = await unwritable(undefined, { uiKind: vscode.UIKind.Web });
  eq(web.buttons, [COPY], 'in the browser, where VS Code has no save with a password, only the command is offered');
  const remote = await unwritable(undefined, { local: false });
  eq([remote.buttons, /App Management/.test(remote.message)], [[COPY], true],
    'in a remote window, whose copy of the file VS Code cannot save with a password, only the command is offered');

  /* Linux: the packages install as root, and a snap is mounted read-only. */
  const deb = await unwritable(EDIT, { app: '/usr/share/code/resources/app' });
  eq([deb.buttons, /^sudo sed -i 's\//.test(wl.byHand({ root: '/usr/share/code/resources/app' }, 'linux')), /run this in a terminal/i.test(deb.message),
    /App Management|administrator/.test(deb.message), /Retry as Sudo/.test(deb.retry)], [[EDIT, COPY], true, true, false, true],
    'a .deb or .rpm installation: the command is run in a terminal, and the editor notice names Retry as Sudo');
  const SNAP = '/snap/code/current/usr/share/code/resources/app';
  const snapAsk = await unwritable(undefined, { app: SNAP, mode: 'ask', refuse: 'EROFS' });
  const snapRaise = await unwritable(undefined, { app: SNAP, mode: 'raise', refuse: 'EROFS' });
  eq([snapAsk.asked, snapAsk.message, snapRaise.message, snapRaise.onDisk, snapAsk.logged.some((s) => /read-only/.test(s)), wl.readOnly(SNAP),
    wl.readOnly('/snap/code/123/usr/share/code/resources/app'), wl.readOnly('/usr/share/code/resources/app')],
    [0, undefined, undefined, text(32), true, true, true, false],
    'a snap installation is read-only even to root: it is not asked about or changed, no command that cannot work is offered, and the '
      + 'log says why');

  /* Windows: an installation under Program Files is changed by PowerShell run as administrator, and VS Code's button is Retry as Admin. */
  const WIN = '/c:/Program Files/Microsoft VS Code/resources/app';
  const win = await unwritable(EDIT, { app: WIN, refuse: 'EPERM' });
  eq([win.buttons, /^\$f = 'C:\\Program Files\\/.test(wl.byHand({ root: WIN }, 'win32')), /PowerShell opened with Run as administrator/.test(win.message),
    /Retry as Admin/.test(win.retry), /Retry as (Sudo|Root)/.test(win.retry)], [[EDIT, COPY], true, true, true, false],
    'a Windows installation: the command is run in PowerShell opened as administrator, and the editor notice names Retry as Admin');
  vscode.env.uiKind = undefined;
  vscode.env.machineId = undefined;
  undo();
};
