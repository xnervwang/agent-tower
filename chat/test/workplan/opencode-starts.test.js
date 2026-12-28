// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The start times of the user's opencode programs (src/workplan/opencode-starts.js), read in each system's way from
 * what that system gives: /proc, ps and PowerShell's answer, here written by the test.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const S = require('../../src/workplan/opencode-starts');

test('on Linux, each process whose command name is opencode, from its stat file and the boot time; none when /proc cannot be read', async () => {
  const proc = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-starts-proc-'));
  fs.writeFileSync(path.join(proc, 'stat'), 'cpu 1 2 3\nbtime 1700000000\n');
  const stat = (pid, comm, ticks) => {
    fs.mkdirSync(path.join(proc, String(pid)));
    fs.writeFileSync(path.join(proc, String(pid), 'stat'), `${pid} (${comm}) S 1 1 1 0 -1 0 0 0 0 0 0 0 0 0 20 0 1 0 ${ticks} 0 0`);
  };
  stat(10, 'opencode', 500);
  /* npm's launcher of that name runs as node and loads no plugin; a name with a space and a parenthesis is read whole. */
  stat(11, 'node', 600);
  stat(12, 'opencode', 1000);
  stat(13, 'opencode (x)', 1100);
  stat(14, 'codex', 1200);
  assert.deepEqual(await S.openCodeStarts({ platform: 'linux', proc, uid: -1 }), [1700000005000, 1700000010000]);
  assert.equal(await S.openCodeStarts({ platform: 'linux', proc: path.join(proc, 'none'), uid: -1 }), null);
});

test('with ps, the opencode programs of this user, including those whose path has spaces', () => {
  const text = ' 501 Thu Dec 17 23:50:01 2026 /Users/me/.opencode/bin/opencode\n 501 Thu Dec 17 23:50:02 2026 node\n'
    + ' 501 Thu Dec 17 23:50:04 2026 /Applications/Some App.app/bin/opencode\n 502 Thu Dec 17 23:50:03 2026 opencode\n';
  assert.deepEqual(S.psStarts(text, 501), [Date.UTC(2026, 11, 17, 23, 50, 1), Date.UTC(2026, 11, 17, 23, 50, 4)]);
  assert.equal(S.psStarts(' 501 Thu Dec 99 23:50:01 2026 opencode\n', 501), null, 'a start that cannot be read');
});

test('on Windows, from the creation times PowerShell gives for opencode.exe; none when it fails, a time is missing or it does not answer', async () => {
  assert.match(S.WINDOWS_SCRIPT, /Name='opencode\.exe'/);
  assert.deepEqual([S.windowsStarts('{"ok":true,"list":["134104878010000000"]}'), S.windowsStarts('{"ok":true,"list":"134104878010000000"}'),
    S.windowsStarts('{"ok":true,"list":[]}'), S.windowsStarts('{"ok":false}'), S.windowsStarts('{"ok":true,"list":[""]}')],
  [[1766014201000], [1766014201000], [], null, null]);
  assert.equal(await S.openCodeStarts({ platform: 'win32', powershell: async () => { throw new Error('no'); } }), null);
});
