// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two helpers of the scheduled commands. src/agent-host/registry-env.js: what `reg query` prints is read as values;
 * the user's environment is the system's variables, the user's over them, Path the system's then the user's, each
 * REG_EXPAND_SZ expanded, the sign-in session's own variables from the host, names compared without case and each
 * once; the console code pages. src/schedules/command-files.js: the words of a command as a shell splits them; the
 * files it names, its programs through PATH; a fingerprint of them that tells a change of content.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp }) => {
  const R = require(path.join(__dirname, '..', '..', 'src', 'agent-host', 'registry-env.js'));
  const F = require(path.join(__dirname, '..', '..', 'src', 'schedules', 'command-files.js'));

  const sys = [
    '',
    'HKEY_LOCAL_MACHINE\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment',
    '    ComSpec    REG_EXPAND_SZ    %SystemRoot%\\system32\\cmd.exe',
    '    Path    REG_EXPAND_SZ    %SystemRoot%\\system32;C:\\Tools',
    '    PATHEXT    REG_SZ    .COM;.EXE;.BAT;.CMD',
    '    NUMBER_OF_PROCESSORS    REG_SZ    8',
    '    EMPTY    REG_SZ',
    '',
  ].join('\r\n');
  const usr = ['HKEY_CURRENT_USER\\Environment', '    Path    REG_EXPAND_SZ    %USERPROFILE%\\bin', '    path_extra    REG_SZ    x', '    TEMP    REG_EXPAND_SZ    %USERPROFILE%\\AppData\\Local\\Temp',
    '    number_of_processors    REG_SZ    16', ''].join('\r\n');
  eq(R.parse(sys).map((v) => [v.name, v.type, v.value]), [['ComSpec', 'REG_EXPAND_SZ', '%SystemRoot%\\system32\\cmd.exe'], ['Path', 'REG_EXPAND_SZ', '%SystemRoot%\\system32;C:\\Tools'],
    ['PATHEXT', 'REG_SZ', '.COM;.EXE;.BAT;.CMD'], ['NUMBER_OF_PROCESSORS', 'REG_SZ', '8'], ['EMPTY', 'REG_SZ', '']], 'reg query\'s lines are read as values');
  const env = R.build(R.parse(sys), R.parse(usr), { SystemRoot: 'C:\\Windows', USERPROFILE: 'C:\\Users\\pat', PATH: 'C:\\stale-window-path', VSCODE_PID: '9', TEMP: 'C:\\old' });
  eq([env.ComSpec, env.Path, env.NUMBER_OF_PROCESSORS, env.number_of_processors, env.TEMP, env.PATH, env.VSCODE_PID, env.SystemRoot, env.USERPROFILE],
    ['C:\\Windows\\system32\\cmd.exe', 'C:\\Windows\\system32;C:\\Tools;C:\\Users\\pat\\bin', '16', undefined, 'C:\\Users\\pat\\AppData\\Local\\Temp', undefined, undefined, 'C:\\Windows', 'C:\\Users\\pat'],
    'system then user, Path joined, values expanded, one name each without regard to case; the window\'s PATH and VS Code\'s own variables are not taken from the host');
  eq(Object.keys(env).filter((k) => k.toLowerCase() === 'path'), ['Path'], 'Path comes once');
  {
    const asked = [];
    const r = await R.read({ run: async (a) => { asked.push(a[1]); return a[1] === R.SYSTEM_KEY ? sys : usr; }, env: { USERPROFILE: 'C:\\Users\\pat', SystemRoot: 'C:\\Windows' } });
    eq([r.ok, asked.sort(), r.env.Path], [true, [R.SYSTEM_KEY, R.USER_KEY].sort(), 'C:\\Windows\\system32;C:\\Tools;C:\\Users\\pat\\bin'], 'it reads both keys');
    eq(await R.read({ run: async () => null }), { ok: false, detail: `reg.exe could not read ${R.SYSTEM_KEY}` }, 'a system key that cannot be read is a failure, not an empty environment');
    eq(await R.codePages({ run: async () => '    ACP    REG_SZ    1252\r\n    OEMCP    REG_SZ    437\r\n' }), { oem: 437, acp: 1252 }, 'the console code pages');
  }

  eq(F.wordsOf(`a "b c" 'd e' f\\ g; X=1 prog --opt=./h $HOME/x "$y" && ./run.sh < in.txt`), [['a', 'b c', 'd e', 'f g'], ['prog', '--opt=./h'], ['./run.sh', 'in.txt']],
    'words as a shell splits them, the assignment before a program and the words with an expansion left out');
  {
    const dir = tmp('cmd-files');
    const bin = path.join(dir, 'bin');
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, 'tool'), '#!/bin/sh\necho hi\n');
    fs.chmodSync(path.join(bin, 'tool'), 0o755);
    fs.writeFileSync(path.join(dir, 'check.sh'), 'echo check\n');
    fs.writeFileSync(path.join(dir, 'conf.ini'), 'a=1\n');
    const files = F.filesOf('tool --config=conf.ini ./check.sh missing.txt | ./check.sh', { cwd: dir, env: { PATH: bin }, platform: 'linux', home: dir });
    eq(files.map((f) => path.relative(dir, f.path)).sort(), ['bin/tool', 'check.sh', 'conf.ini'], 'the program through PATH and the files the words name, each once');
    const a = await F.fingerprintOf(files);
    eq([a.every((f) => /^[0-9a-f]{64}$/.test(f.sha256)), F.sameFingerprint(a, await F.fingerprintOf(files))], [true, true], 'each file\'s content is hashed, and the same files give the same fingerprint');
    fs.writeFileSync(path.join(dir, 'check.sh'), 'echo changed\n');
    eq(F.sameFingerprint(a, await F.fingerprintOf(files)), false, 'a change of content is told');
  }
};
