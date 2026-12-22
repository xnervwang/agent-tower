// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * src/node-launcher.js: the launcher the work plan plugin's scripts run through, and this machine's record of the Node
 * it runs them with. The sh launcher is run here as the hooks run it, with a home of the check's own; the cmd.exe one
 * only on Windows, so elsewhere its text is checked.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root, note }) => {
  const L = require(path.join(root, 'src', 'node-launcher.js'));
  const pythons = require(path.join(root, 'chat', 'src', 'claude-workplan', 'pythons.js'));
  const say = typeof note === 'function' ? note : () => {};
  const home = tmp('launcher-home');
  const script = path.join(tmp('launcher-script'), 'who.js');
  fs.writeFileSync(script, "process.stdout.write(JSON.stringify({ prog: process.execPath, electron: process.env.ELECTRON_RUN_AS_NODE || '', args: process.argv.slice(2) }));\n");

  eq(L.machineName({ platform: 'win32', env: { COMPUTERNAME: 'Build-PC7' } }), 'win32-build-pc7', 'on Windows the record is named win32-<COMPUTERNAME> in lower case, which the .cmd finds as Windows ignores case');
  if (process.platform !== 'win32') eq(L.machineName(), pythons.machineName(), 'elsewhere the record is named as the Python records are, the name run-python.sh computes');
  eq(L.commandWords('/p/hooks/plan-row.js', ['a b'], { home: '/h', platform: 'linux' }), ['/h/.agent-tower/bin/run-node', '/p/hooks/plan-row.js', 'a b'], 'a script is run as the launcher, the script, its arguments');
  eq(L.launcherPath({ home: 'C:\\Users\\u', platform: 'win32' }), 'C:\\Users\\u\\.agent-tower\\bin\\run-node.cmd',
    'on Windows the launcher is run-node.cmd, its path written with \\ wherever the path is made');

  /* Off Linux the sh launcher names the machine in one pipeline; run that line with a stand-in uname and compare. */
  {
    const line = (L.SH.split('\n').find((l) => /name=\$\(uname -sn/.test(l)) || '').trim();
    const bin = tmp('launcher-uname');
    fs.writeFileSync(path.join(bin, 'uname'), '#!/bin/sh\nprintf \'%s\\n\' "$UNAME_SN"\n', { mode: 0o755 });
    const named = (sn) => cp.spawnSync('/bin/sh', ['-c', `${line}\nprintf '%s' "$name"`], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, UNAME_SN: sn } }).stdout;
    const hosts = ['Darwin MacBook-Pro.local', 'FreeBSD Box:1', 'Darwin build_7'];
    if (process.platform === 'win32') say('the sh launcher is not run on Windows');
    else eq(hosts.map(named), hosts.map((h) => L.nameOf(`${h.split(' ')[0].toLowerCase()}:${h.split(' ')[1].toLowerCase()}`)),
      'off Linux the sh launcher names the machine as machineName() does, from the platform and the host name in one pipeline');
  }

  const cmd = L.CMD;
  eq([cmd.includes('\r\n'), cmd.split('\r\n').filter((l) => l.includes('(') && !/^(rem|for \/f) /.test(l)).length],
    [true, 0], 'the .cmd has CRLF line ends and no ( ) block, which a path with a parenthesis would end where it is expanded (a for /f set quotes what it reads)');

  const launcher = L.write({ home, execPath: process.execPath, electron: false });
  const record = path.join(home, '.agent-tower', 'bin', 'nodes', L.machineName());
  eq(fs.readFileSync(record, 'utf8'), `${process.execPath}\nnode\n`, 'the record holds the program, then whether it is VS Code\'s program run as Node');
  const before = fs.statSync(launcher).mtimeMs;
  L.write({ home, execPath: process.execPath, electron: false });
  eq(fs.statSync(launcher).mtimeMs, before, 'writing the same launcher again leaves the file as it was');

  if (process.platform === 'win32') { say('the sh launcher is not run on Windows'); return; }
  eq((fs.statSync(launcher).mode & 0o111) !== 0, true, 'the sh launcher can be run');
  const run = (env, args = ['a', 'b c']) => {
    const r = cp.spawnSync(launcher, [script, ...args], { encoding: 'utf8', env });
    let out = null;
    try { out = JSON.parse(r.stdout); } catch (_) { out = null; }
    return { status: r.status, out, err: r.stderr };
  };
  const base = { PATH: process.env.PATH, HOME: home };
  const own = run(base);
  eq([own.status, own.out && own.out.prog, own.out && own.out.electron, own.out && own.out.args], [0, process.execPath, '', ['a', 'b c']],
    'the launcher runs the script with the recorded Node and its arguments as given');
  L.write({ home, execPath: process.execPath, electron: true });
  const el = run(base);
  eq([el.status, el.out && el.out.electron], [0, '1'], 'a recorded VS Code program is run with ELECTRON_RUN_AS_NODE=1');

  const empty = tmp('launcher-empty-home');
  const onPath = tmp('launcher-path');
  fs.symlinkSync(process.execPath, path.join(onPath, 'node'));
  const sys = '/usr/bin:/bin';
  L.write({ home, execPath: path.join(empty, 'gone', 'node'), electron: false });
  const fallback = run({ HOME: home, PATH: `${onPath}:${sys}` });
  eq([fallback.status, fallback.out && fallback.out.electron], [0, ''], 'with the recorded program gone and no VS Code here, node on PATH runs the script');
  const given = run({ HOME: home, PATH: sys, AGENT_TOWER_NODE: process.execPath });
  eq([given.status, given.out && given.out.prog], [0, process.execPath], 'AGENT_TOWER_NODE, when set, is the Node that runs');
  const has = cp.spawnSync('/bin/sh', ['-c', 'command -v node'], { encoding: 'utf8', env: { PATH: sys } });
  if (has.status === 0) say('node is in /usr/bin or /bin here, so a machine with no Node is not played');
  else {
    const none = run({ HOME: empty, PATH: sys });
    eq([none.status, none.err.trim()], [127, L.NOT_FOUND], 'with no Node anywhere the launcher says so and exits 127');
  }
};
