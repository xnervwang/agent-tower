// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Making the autostart entry be there or not (src/agent-host/autostart.js reconcile): the launcher and the lines go in
 * and out together, each change is read back, a table that refuses or does not read back is a failure with its reason
 * and never a throw, a launcher a later build wrote is left alone, and where the entry goes (backendFor): the file a
 * test or an isolated run names, the crontab on Linux (refused in this suite's own environment), nothing yet on macOS
 * and Windows. Everything here runs on the stand-in tables; nothing runs the real crontab program.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const A = require(path.join(root, 'src', 'agent-host', 'autostart.js'));
  const L = require(path.join(root, 'src', 'agent-host', 'launcher.js'));
  const C = require(path.join(root, 'src', 'agent-host', 'crontab.js'));
  const dirsOf = require(path.join(root, 'src', 'agent-host', 'dirs.js'));
  const folder = (name) => dirsOf.dirs(path.join(tmp(name), 'home', '.agent-tower'));
  const linesOf = (d) => C.linesFor({ launcher: L.pathOf(d), id: A.idOf(d) });

  {
    const d = folder('reconcile-on-off');
    const b = A.fake({ d, text: '0 3 * * * /usr/bin/backup\n' });
    const logged = [];
    const on = await A.reconcile({ wanted: true, backend: b, d, log: (l) => logged.push(l) });
    const text = b.table.text;
    const launcher = fs.readFileSync(L.pathOf(d), 'utf8');
    const mode = fs.statSync(L.pathOf(d)).mode & 0o777;
    eq([on, text, launcher === L.script(), mode, A.idOf(d), logged], [{ state: 'installed', reason: null, changed: true },
      `0 3 * * * /usr/bin/backup\n${linesOf(d)[0]}\n${linesOf(d)[1]}\n`, true, 0o700, dirsOf.hashOf(d.base), ['the autostart entry is in place (memory)']],
    'wanted: the launcher is written to <base>/bin/start-host, readable by its owner only, and the two lines naming it and the folder\'s id go in');
    const again = await A.reconcile({ wanted: true, backend: b, d });
    eq([again, b.table.writes.length], [{ state: 'installed', reason: null, changed: false }, 1], 'wanted again: nothing is written');
    const off = await A.reconcile({ wanted: false, backend: b, d });
    eq([off, b.table.text, fs.existsSync(L.pathOf(d)), fs.existsSync(path.dirname(L.pathOf(d)))], [{ state: 'absent', reason: null, changed: true }, '0 3 * * * /usr/bin/backup\n', false, false],
      'not wanted: the lines go, the table is as it was, then the launcher and its folder go');
    eq([await A.reconcile({ wanted: false, backend: b, d }), b.table.writes.length], [{ state: 'absent', reason: null, changed: false }, 2], 'not wanted again: nothing is written');
    eq((await A.reconcile({ backend: b, d })).state, 'absent', 'wanted is true or nothing: left out, the entry is not wanted');
  }

  {
    const d = folder('reconcile-launcher-left');
    const b = A.fake({ d });
    L.install(d);
    eq([await A.reconcile({ wanted: false, backend: b, d }), fs.existsSync(L.pathOf(d))], [{ state: 'absent', reason: null, changed: true }, false],
      'a launcher with no lines that run it goes when the entry is not wanted');
  }

  {
    const d = folder('reconcile-fails');
    const denied = A.fake({ d, fail: { write: 'denied: You (someone) are not allowed to use this program (crontab)' } });
    const logged = [];
    const r = await A.reconcile({ wanted: true, backend: denied, d, log: (l) => logged.push(l) });
    eq([r, logged], [{ state: 'failed', reason: 'denied: You (someone) are not allowed to use this program (crontab)', changed: false },
      ['the autostart entry: denied: You (someone) are not allowed to use this program (crontab)']], 'a table that refuses the lines is a failure with its reason, logged');
    const unread = A.fake({ d, fail: { read: 'crontab-missing: there is no crontab program on PATH' } });
    eq([await A.reconcile({ wanted: false, backend: unread, d }), fs.existsSync(L.pathOf(d))], [{ state: 'failed', reason: 'crontab-missing: there is no crontab program on PATH', changed: false }, true],
      'a table that cannot be read is a failure, and the launcher stays for the lines it may still run for');
    const lost = A.fake({ d, lost: true });
    const r2 = await A.reconcile({ wanted: true, backend: lost, d });
    eq([r2.state, r2.reason], ['failed', 'readback: the system holds none of the entry after it was written'], 'a write that does not read back is a failure');
    const throwing = { kind: 'broken', state: async () => { throw new Error('it broke'); }, install: async () => ({ ok: true }), remove: async () => ({ ok: true }) };
    eq(await A.reconcile({ wanted: true, backend: throwing, d }), { state: 'failed', reason: 'crontab-failed: it broke', changed: false }, 'a backend that throws is a failure, not a throw');
    const blocked = folder('reconcile-no-launcher');
    fs.mkdirSync(blocked.base, { recursive: true });
    fs.writeFileSync(path.join(blocked.base, 'bin'), 'a file where the folder goes');
    const r3 = await A.reconcile({ wanted: true, backend: A.fake({ d: blocked }), d: blocked });
    eq([r3.state, r3.reason.split(':')[0]], ['failed', 'launcher'], 'a launcher that cannot be written is a failure, and no line goes in to run it');
  }

  {
    const d = folder('reconcile-formats');
    const b = A.fake({ d });
    fs.mkdirSync(path.dirname(L.pathOf(d)), { recursive: true });
    const later = '#!/bin/sh\n# agent-tower launcher format=99\nexit 0\n';
    fs.writeFileSync(L.pathOf(d), later);
    const left = await A.reconcile({ wanted: true, backend: b, d });
    eq([left.state, left.reason.split(':')[0], fs.readFileSync(L.pathOf(d), 'utf8'), b.table.writes.length], ['absent', 'newer', later, 0],
      'a launcher of a later format is a newer build\'s: this build writes neither it nor the lines');
    b.table.text = `${linesOf(d)[0]}\n${linesOf(d)[1]}\n`;
    const kept = await A.reconcile({ wanted: false, backend: b, d });
    eq([kept.state, b.table.writes.length, fs.existsSync(L.pathOf(d))], ['installed', 0, true], 'nor does it remove the entry that build made');
    const forced = await A.reconcile({ wanted: false, backend: b, d, force: true });
    eq([forced.state, b.table.text, fs.existsSync(L.pathOf(d))], ['absent', null, false], 'forced, as by the uninstall hook, the entry goes all the same');

    fs.mkdirSync(path.dirname(L.pathOf(d)), { recursive: true });
    fs.writeFileSync(L.pathOf(d), '#!/bin/sh\n# agent-tower launcher format=0\n');
    const replaced = await A.reconcile({ wanted: true, backend: b, d });
    eq([replaced.state, fs.readFileSync(L.pathOf(d), 'utf8') === L.script(), L.formatOf(L.script()), L.FORMAT], ['installed', true, 1, 1],
      'an earlier launcher is replaced with this build\'s, whose second line says its format');
  }

  {
    const d = folder('reconcile-extension-dirs');
    const b = A.fake({ d });
    await A.reconcile({ wanted: true, backend: b, d, extensionDirs: ['/x/.vscode-server/extensions', 'relative/dir', '/y/ext\nz'] });
    const first = fs.readFileSync(L.dirsFileOf(d), 'utf8');
    const r = await A.reconcile({ wanted: true, backend: b, d, extensionDirs: ['/x/.vscode-server/extensions', '/w/.cursor-server/extensions'] });
    eq([first, fs.readFileSync(L.dirsFileOf(d), 'utf8'), r.changed], ['/x/.vscode-server/extensions\n', '/x/.vscode-server/extensions\n/w/.cursor-server/extensions\n', true],
      'the extensions folders the windows ran from are listed for the launcher, each once, absolute paths only');
    await A.reconcile({ wanted: false, backend: b, d });
    eq([fs.existsSync(L.pathOf(d)), fs.readFileSync(L.dirsFileOf(d), 'utf8')], [false, '/x/.vscode-server/extensions\n/w/.cursor-server/extensions\n'],
      'not wanted, the launcher goes and the list stays: the host that makes the entry again does not know where the windows run from, and a launcher without the list would take a copy in such a folder for uninstalled');
    await A.reconcile({ wanted: false, force: true, backend: b, d });
    eq(fs.existsSync(L.dirsFileOf(d)), false, 'forced (the uninstall hook), the list goes too');
  }

  {
    const d = folder('reconcile-where');
    const file = path.join(path.dirname(d.base), 'crontab.txt');
    const b = A.backendFor({ d, env: { [A.TABLE_FILE]: file } });
    const on = await A.reconcile({ wanted: true, backend: b, d });
    eq([b.kind, on.state, fs.readFileSync(file, 'latin1')], ['file', 'installed', `${linesOf(d)[0]}\n${linesOf(d)[1]}\n`],
      `with ${A.TABLE_FILE} set the table is that file, as crontab -l would print it`);
    eq([(await A.reconcile({ wanted: false, d, env: { [A.TABLE_FILE]: file } })).state, fs.existsSync(file)], ['absent', false],
      'reconcile picks it from the environment it is given');

    for (const [platform, kind] of [['darwin', 'launchd'], ['win32', 'schtasks']]) {
      const spied = [];
      const real = A.backendFor({ d, env: process.env, platform, run: async (...a) => { spied.push(a); return { code: 0, stdout: '', stderr: '' }; } });
      const r = await A.reconcile({ wanted: true, backend: real, d, platform, node: null });
      eq([real.kind, r.state, r.reason.split(':')[0], spied.length], [kind, 'failed', 'guarded', 0],
        `on ${platform} it is the user's ${kind === 'launchd' ? 'LaunchAgent' : 'scheduled task'}, which this suite's own environment is refused before ${kind === 'launchd' ? 'launchctl' : 'schtasks'} runs`);
    }

    const calls = [];
    const linux = A.backendFor({ d, env: process.env, platform: 'linux', run: async (...a) => { calls.push(a); return { code: 0, stdout: '', stderr: '' }; } });
    const r = await A.reconcile({ wanted: true, backend: linux, d });
    eq([linux.kind, r.state, r.reason.split(':')[0], calls.length], ['crontab', 'failed', 'guarded', 0],
      'on Linux it is the user\'s crontab, which this suite\'s own environment is refused before crontab runs');
    const unspied = await A.reconcile({ wanted: false, d: folder('reconcile-default') });
    eq([unspied.state, unspied.reason && unspied.reason.split(':')[0]], ['failed', 'guarded'],
      'with nothing given, reconcile goes to the backend of this system and this process\'s environment, refused here as well');
  }

  {
    /* The whole of it on macOS, launchctl a stand-in: the launcher and the LaunchAgent go in and out together. */
    const LD = require(path.join(root, 'src', 'agent-host', 'launchd.js'));
    const home = path.join(tmp('reconcile-mac'), 'home');
    const d = dirsOf.dirs(path.join(home, '.agent-tower'));
    const loaded = new Set();
    const calls = [];
    const run = async (command, args) => {
      calls.push(args[0]);
      if (args[0] === 'print') return args[1].split('/').length > 2 ? { code: loaded.has(args[1].split('/').pop()) ? 0 : 113, stdout: '', stderr: '' } : { code: 0, stdout: '', stderr: '' };
      if (args[0] === 'print-disabled') return { code: 0, stdout: '', stderr: '' };
      if (args[0] === 'bootstrap') { loaded.add(LD.labelOf(A.idOf(d))); return { code: 0, stdout: '', stderr: '' }; }
      if (args[0] === 'bootout') { loaded.delete(args[1].split('/').pop()); return { code: 0, stdout: '', stderr: '' }; }
      return { code: 64, stdout: '', stderr: '' };
    };
    const b = A.backendFor({ d, env: { HOME: home, [C.TEST_MACHINE]: '1' }, platform: 'darwin', run, home, uid: 501 });
    const node = { command: '/Applications/Visual Studio Code.app/Contents/MacOS/Electron', env: { ELECTRON_RUN_AS_NODE: '1' } };
    const on = await A.reconcile({ wanted: true, backend: b, d, platform: 'darwin', node });
    const plist = path.join(home, 'Library', 'LaunchAgents', `${LD.labelOf(A.idOf(d))}.plist`);
    eq([on, b.kind, fs.readFileSync(L.pathOf(d, 'darwin'), 'utf8') === L.script(), fs.readFileSync(plist, 'utf8') === b.plist(), [...loaded], fs.readFileSync(L.nodeFileOf(d), 'utf8')],
      [{ state: 'installed', reason: null, changed: true }, 'launchd', true, true, [LD.labelOf(A.idOf(d))], L.nodeText(node)],
      'on macOS, wanted: the sh launcher, the Node to start the host with, and the LaunchAgent that runs it, loaded and read back');
    const again = await A.reconcile({ wanted: true, backend: b, d, platform: 'darwin', node });
    eq([again.changed, calls.filter((c) => c === 'bootstrap').length], [false, 1], 'wanted again: nothing is loaded twice');
    const off = await A.reconcile({ wanted: false, backend: b, d, platform: 'darwin' });
    eq([off, fs.existsSync(plist), loaded.size, fs.existsSync(L.pathOf(d, 'darwin')), fs.existsSync(L.nodeFileOf(d))], [{ state: 'absent', reason: null, changed: true }, false, 0, false, true],
      'not wanted: the agent is unloaded and its file goes, then the launcher; the noted Node stays for the entry made again');
    eq(fs.existsSync(path.dirname(L.pathOf(d, 'darwin'))), false, 'and bin/ with them: nothing the entry wrote there is left');
    await A.reconcile({ wanted: true, backend: b, d, platform: 'darwin', node: null });
    eq(fs.readFileSync(L.nodeFileOf(d), 'utf8'), L.nodeText(node), 'made again by one with no Node to note (a host in a plain Node), the launcher still has the window\'s');
    await A.reconcile({ wanted: false, force: true, backend: b, d, platform: 'darwin' });
    eq([fs.existsSync(plist), fs.existsSync(L.nodeFileOf(d)), fs.existsSync(path.dirname(L.pathOf(d, 'darwin')))], [false, false, false],
      'forced (the uninstall hook): the noted Node goes as well');

    /* Turned off in Login Items & Extensions, which only unloads it. */
    const b2 = A.backendFor({ d, env: { HOME: home, [C.TEST_MACHINE]: '1' }, platform: 'darwin', run, home, uid: 501, machine: 'platform-uuid:0123456789abcdef0123456789abcdef' });
    const put = await A.reconcile({ wanted: true, backend: b2, d, platform: 'darwin', node });
    loaded.clear();
    const before = calls.filter((c) => c === 'bootstrap').length;
    const kept = await A.reconcile({ wanted: true, backend: b2, d, platform: 'darwin', node });
    eq([put.state, kept.state, String(kept.reason).split(':')[0], calls.filter((c) => c === 'bootstrap').length - before, fs.existsSync(plist), loaded.size],
      ['installed', 'failed', 'disabled', 0, true, 0],
      'wanted, once the user turned it off after it was loaded: the reason is disabled, and it is neither loaded again nor its file removed');
    const gone = await A.reconcile({ wanted: false, backend: b2, d, platform: 'darwin' });
    eq([gone.state, fs.existsSync(plist), fs.existsSync(LD.loadedFileOf(d)), fs.existsSync(path.dirname(L.pathOf(d, 'darwin')))], ['absent', false, false, false],
      'not wanted then: its file, the note that it was loaded here and the launcher go, and bin/ with them');
  }

  {
    /* The whole of it on Windows, schtasks, whoami and Windows PowerShell stand-ins. */
    const LW = require(path.join(root, 'src', 'agent-host', 'launcher-win.js'));
    const home = path.join(tmp('reconcile-win'), 'Someone');
    const d = dirsOf.dirs(path.join(home, '.agent-tower'));
    const tasks = new Map();
    const run = async (command, args) => {
      const exe = path.win32.basename(command);
      if (exe === 'whoami.exe') return { code: 0, stdout: '"d\\someone","S-1-5-21-9-1001"\r\n', stderr: '' };
      if (exe === 'powershell.exe') return { code: 0, stdout: fs.existsSync(args[args.indexOf('-File') + 1]) && fs.existsSync(L.configFileOf(d)) ? 'ok\r\n' : 'missing\r\n', stderr: '' };
      const name = args[2];
      if (args[0] === '/query') return tasks.has(name) ? { code: 0, stdout: tasks.get(name), stderr: '' } : { code: 1, stdout: '', stderr: 'ERROR: The system cannot find the file specified.\r\n' };
      if (args[0] === '/create') { tasks.set(name, fs.readFileSync(args[4]).subarray(2).toString('utf16le')); return { code: 0, stdout: '', stderr: '' }; }
      if (args[0] === '/delete') { tasks.delete(name); return { code: 0, stdout: '', stderr: '' }; }
      return { code: 1, stdout: '', stderr: '' };
    };
    const b = A.backendFor({ d, env: { USERPROFILE: home, SystemRoot: 'C:\\Windows', [C.TEST_MACHINE]: '1' }, platform: 'win32', run, home });
    const on = await A.reconcile({ wanted: true, backend: b, d, platform: 'win32', node: null });
    const config = JSON.parse(fs.readFileSync(L.configFileOf(d), 'utf8'));
    eq([on, b.kind, fs.readFileSync(L.pathOf(d, 'win32'), 'utf8') === LW.script(), path.basename(L.pathOf(d, 'win32')), config.task, [...tasks.keys()], fs.existsSync(L.pathOf(d, 'linux'))],
      [{ state: 'installed', reason: null, changed: true }, 'schtasks', true, 'start-host.ps1', `AgentTower-autostart-${A.idOf(d)}`, [`AgentTower-autostart-${A.idOf(d)}`], false],
      'on Windows, wanted: the PowerShell launcher and start-host.json beside it, then the scheduled task that runs it, read back; no sh launcher');
    eq((await A.reconcile({ wanted: true, backend: b, d, platform: 'win32', node: null })).changed, false, 'wanted again: nothing changes');
    const off = await A.reconcile({ wanted: false, backend: b, d, platform: 'win32' });
    eq([off, tasks.size, fs.existsSync(L.pathOf(d, 'win32')), fs.existsSync(L.configFileOf(d))], [{ state: 'absent', reason: null, changed: true }, 0, false, false],
      'not wanted: the task goes, then the launcher and start-host.json');
    tasks.set(`AgentTower-autostart-${A.idOf(d)}`, b.xml('S-1-5-21-9-1001').replace('<Enabled>true</Enabled>\n    <Hidden>', '<Enabled>false</Enabled>\n    <Hidden>'));
    const turnedOff = await A.reconcile({ wanted: true, backend: b, d, platform: 'win32', node: null });
    eq([turnedOff.state, turnedOff.reason.split(':')[0]], ['failed', 'disabled'], 'a task the user turned off fails the entry as disabled, and stays off');
  }

  {
    const picks = [];
    const pick = (o) => { picks.push(o); return { command: '/usr/local/bin/node', env: {} }; };
    eq([A.hostNode({ versions: { node: '22.0.0' }, pick }), picks.length], [null, 0], 'in a plain Node no Node is noted: its copy is under runtime/');
    eq([A.ownNode({ execPath: '/opt/node/bin/node', versions: { node: '22.0.0' } }), A.ownNode({ execPath: '/Applications/Code.app/Contents/MacOS/Electron', versions: { node: '22.0.0', electron: '39.0.0' } }),
      A.ownNode({ execPath: 'node', versions: { node: '22.0.0' } })],
    [{ command: '/opt/node/bin/node', env: {} }, { command: '/Applications/Code.app/Contents/MacOS/Electron', env: { ELECTRON_RUN_AS_NODE: '1' } }, null],
    'the Node this process runs on, to note where none is: process.execPath, as Node when it is VS Code\'s program; none for a path that is not absolute');
    const d = folder('reconcile-spare');
    const b = A.fake({ d });
    const spare = { command: '/opt/node/bin/node', env: {} };
    await A.reconcile({ wanted: true, backend: b, d, node: null, spareNode: spare });
    eq(fs.readFileSync(L.nodeFileOf(d), 'utf8'), L.nodeText(spare), 'wanted, with no Node noted and none to note: the spare one is noted, so that the launcher finds a Node');
  }
};
