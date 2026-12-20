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
    eq([r2.state, r2.reason], ['failed', 'readback: the table holds none of the lines after it was written'], 'a write that does not read back is a failure');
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
    eq(fs.existsSync(L.dirsFileOf(d)), false, 'and the list goes with the launcher');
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

    for (const platform of ['darwin', 'win32']) {
      const none = A.backendFor({ d, env: {}, platform });
      const off = await A.reconcile({ wanted: false, backend: none, d });
      const on2 = await A.reconcile({ wanted: true, backend: none, d });
      eq([off.state, on2.state, on2.reason.split(':')[0], fs.existsSync(L.pathOf(d))], ['absent', 'failed', 'unsupported', false],
        `on ${platform} there is no entry yet: not wanted it is absent, wanted it fails as unsupported, and no launcher is written`);
    }

    const calls = [];
    const linux = A.backendFor({ d, env: process.env, platform: 'linux', run: async (...a) => { calls.push(a); return { code: 0, stdout: '', stderr: '' }; } });
    const r = await A.reconcile({ wanted: true, backend: linux, d });
    eq([linux.kind, r.state, r.reason.split(':')[0], calls.length], ['crontab', 'failed', 'guarded', 0],
      'on Linux it is the user\'s crontab, which this suite\'s own environment is refused before crontab runs');
    const unspied = await A.reconcile({ wanted: false, d: folder('reconcile-default') });
    eq([unspied.state, unspied.reason && unspied.reason.split(':')[0]], process.platform === 'linux' ? ['failed', 'guarded'] : ['absent', null],
      'with nothing given, reconcile goes to the backend of this system and this process\'s environment, refused here as well');
  }
};
