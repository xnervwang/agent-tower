// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The environment of the user's login shell (src/agent-host/login-env.js), read for a host that no window has
 * configured. The checks run stand-in shells: each takes the arguments a login shell gets (-i -l -c <command>) and runs
 * the command with /bin/sh, around whatever its startup files would do.
 *
 * The shell comes from the account (userInfo().shell, else /etc/passwd), never from $SHELL, and runs the host's own Node
 * to print the environment as JSON between two marks; it is told that the environment is being read
 * (AGENT_TOWER_RESOLVING_ENVIRONMENT, VSCODE_RESOLVING_ENVIRONMENT). A banner before and after the environment is left
 * out and counted; a value with quotes and a line break in it comes through whole; the shell's own variables,
 * XDG_RUNTIME_DIR and the ones the read gave the shell are left out, and SHELL is the login shell. What is between the
 * marks and not an environment in JSON fails (bad-output). A shell that hangs is killed at the time limit (timeout), one
 * that ends with another code fails (exit) even with the environment printed whole, one that prints no marks fails
 * (no-markers), one that prints too much fails (too-big), one that cannot be run or is not set fails (no-shell), and a
 * program left running in the background holding the output open does not keep the read waiting. On Windows the
 * process's own environment comes back.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, ok, bad, note, tmp, root }) => {
  const L = require(path.join(root, 'src', 'agent-host', 'login-env.js'));
  if (process.platform === 'win32') { note('login-env: the stand-in shells are POSIX scripts'); return; }
  const dir = tmp('login-env');
  const shell = (name, body) => {
    const f = path.join(dir, name);
    fs.writeFileSync(f, `#!/bin/sh\n${body}\n`, { mode: 0o755 });
    return f;
  };
  const as = (sh) => ({ userInfo: () => ({ uid: 4242, username: 'someone', shell: sh }) });
  const RUN = '/bin/sh -c "$4"';

  eq([L.argsOf('/bin/zsh', 'x'), L.argsOf('/usr/bin/tcsh', 'x'), L.argsOf('/bin/csh', 'x')], [['-i', '-l', '-c', 'x'], ['-i', '-c', 'x'], ['-i', '-c', 'x']],
    'a login shell runs the command with -i -l; csh and tcsh, which take -l only alone, with -i');

  {
    const seen = path.join(dir, 'good-saw');
    const good = shell('good', `echo "Welcome to the machine"\nprintf '%s|%s|%s' "$AGENT_TOWER_RESOLVING_ENVIRONMENT" "$VSCODE_RESOLVING_ENVIRONMENT" "$4" > ${seen}\n`
      + `export FROM_RC=yes\nexport MULTI='first "quoted"\nsecond'\nexport XDG_RUNTIME_DIR=/run/user/4242\n${RUN}\necho "have a nice day"`);
    const r = await L.read({ ...as(good), env: { PATH: process.env.PATH, SHELL: '/bin/false', HOME: process.env.HOME } });
    eq([r.ok, r.shell, r.env && r.env.FROM_RC, r.env && r.env.MULTI], [true, good, 'yes', 'first "quoted"\nsecond'],
      'the login shell from the account runs, not $SHELL, and what its startup files set comes back, a value with quotes and a line break whole');
    const saw = fs.readFileSync(seen, 'utf8').split('|');
    eq([saw[0], saw[1], saw.slice(2).join('|').startsWith(L.quote(process.execPath)), /env -0/.test(saw.slice(2).join('|'))], ['1', '1', true, false],
      'the shell is told the environment is being read, and runs the host\'s own Node to print it');
    eq(['XDG_RUNTIME_DIR', ...Object.keys(L.RESOLVING)].filter((k) => r.env && Object.prototype.hasOwnProperty.call(r.env, k)), [],
      'XDG_RUNTIME_DIR and what the read gave the shell are left out');
    eq([r.env && r.env.SHELL, r.noise > 0], [good, true], 'SHELL is the login shell, and the banners around the environment are counted as noise');
    eq(L.SHELL_OWN.filter((k) => r.env && Object.prototype.hasOwnProperty.call(r.env, k)), [], 'the variables of the shell process itself are left out');
  }

  {
    const passwdShell = shell('from-passwd', RUN);
    const r = await L.read({ userInfo: () => ({ uid: 4242, username: 'someone', shell: null }),
      readFile: () => `root:x:0:0:root:/root:/bin/bash\nsomeone:x:4242:4242:Some One:/home/someone:${passwdShell}\n`, env: { PATH: process.env.PATH } });
    eq([r.ok, r.shell], [true, passwdShell], 'with no shell in the account record, the user\'s line of /etc/passwd names it');
    eq(L.passwdShell('a:x:1:1::/h:/bin/a\nb:x:2:2::/h:/bin/b\n', { uid: 2 }), '/bin/b', 'the line is found by the user id');
  }

  {
    const began = Date.now();
    const hang = shell('hang', 'sleep 30');
    const r = await L.read({ ...as(hang), timeoutMs: 300, env: { PATH: process.env.PATH } });
    eq([r.ok, r.reason], [false, 'timeout'], 'a shell whose startup hangs fails as timeout');
    eq(Date.now() - began < 5000, true, 'and the read ends at the time limit');
  }

  {
    const r = await L.read({ ...as(shell('exits', `${RUN}\nexit 3`)), env: { PATH: process.env.PATH } });
    eq([r.ok, r.reason, /code 3/.test(r.detail || '')], [false, 'exit', true], 'a shell that ends with code 3 fails as exit, though it printed the environment whole');
  }

  {
    const r = await L.read({ ...as(shell('silent', 'echo hello')), env: { PATH: process.env.PATH } });
    eq([r.ok, r.reason], [false, 'no-markers'], 'a shell that ends with 0 without running the command fails as no-markers');
    eq(L.parse(`x${L.marks().end}y`, L.marks()), null, 'output without both marks of this read gives nothing');
    const m = L.marks();
    eq([L.parse(`${m.start}[1,2]${m.end}`, m), L.parse(`${m.start}{"A":"1","B":2}${m.end}`, m).env], [{ bad: true }, { A: '1' }],
      'between the marks, what is not an object in JSON is no environment, and a value that is not a string is left out');
  }

  {
    const r = await L.read({ ...as(shell('loud', `head -c ${L.MAX_BYTES + 1000} /dev/zero | tr '\\0' a\n${RUN}`)), env: { PATH: process.env.PATH } });
    eq([r.ok, r.reason], [false, 'too-big'], 'a shell that prints more than the limit fails as too-big');
  }

  {
    /* The program is still running when the read ends: the read did not wait for it. */
    const pidFile = path.join(dir, 'daemon.pid');
    const r = await L.read({ ...as(shell('daemon', `sleep 60 &\necho $! > '${pidFile}'\n${RUN}`)), env: { PATH: process.env.PATH } });
    const pid = Number((() => { try { return fs.readFileSync(pidFile, 'utf8').trim(); } catch (_) { return ''; } })()) || 0;
    const running = pid > 0 && (() => { try { process.kill(pid, 0); return true; } catch (_) { return false; } })();
    if (pid > 0) { try { process.kill(pid, 'SIGKILL'); } catch (_) { /* gone */ } }
    eq([r.ok, running], [true, true], 'a program a startup file left running with the output open does not keep the read waiting');
  }

  {
    const plain = path.join(dir, 'not-a-program');
    fs.writeFileSync(plain, 'echo nope\n', { mode: 0o644 });
    const r1 = await L.read({ ...as(plain) });
    const r2 = await L.read({ userInfo: () => ({ uid: 4242, username: 'someone', shell: '' }), readFile: () => 'root:x:0:0::/root:/bin/sh\n' });
    const r3 = await L.read({ ...as('zsh') });
    eq([r1.reason, r2.reason, r3.reason], ['no-shell', 'no-shell', 'no-shell'], 'a shell that cannot be run, none set, or one not named by its path fails as no-shell');
    if (r1.ok || r2.ok || r3.ok) bad('none of them gives an environment'); else ok('none of them gives an environment, empty or not');
  }

  {
    const r = await L.read({ platform: 'win32', env: { Path: 'C:\\x', USERPROFILE: 'C:\\Users\\someone' } });
    eq([r.ok, r.env], [true, { Path: 'C:\\x', USERPROFILE: 'C:\\Users\\someone' }], 'on Windows the process\'s own environment comes back');
  }
};
