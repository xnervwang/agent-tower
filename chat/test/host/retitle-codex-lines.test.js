// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * src/host/retitle.js confirming the rename of a Codex conversation shown here from its events. Codex reports each
 * command it runs as one line: the words it started the command's shell with, quoted for a POSIX shell
 * (test/fake-codex/command-line.js). The script that ran retitle.py is the last of those words: after `-lc` in
 * `/bin/bash -lc "<script>"` on Linux and macOS, after -Command in the PowerShell program's words on Windows. It is
 * taken out of the line (shell-calls.js lineScript()) and read as that shell reads it, on every platform; a line that
 * starts no such shell is read as before.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createRetitles } = require('../../src/host/retitle');
const { createTitleRecords } = require('../../src/host/title-record');
const { posixWords, listScript, lineScript } = require('../../src/host/shell-calls');
const { shlexJoin, quote } = require('../../../test/fake-codex/command-line');

const T = '019a2b3c-0000-7000-8000-0000000c0de2';
const KEY = '19c3f0a1b2c3abcdef78';
const NOW = Date.UTC(2026, 11, 1, 9, 0);
const UNIX_RT = '/home/dev/.codex/plugins/cache/agent-tower/agent-work-plan/1.0.0/hooks/retitle.py';
const WIN_RT = 'C:\\Users\\dev\\.codex\\plugins\\cache\\agent-tower\\agent-work-plan\\1.0.0\\hooks\\retitle.py';
const POWERSHELL = 'C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
const PWSH = 'C:\\Program Files\\PowerShell\\7\\pwsh.exe';
const bashScript = (t) => `python3 ${UNIX_RT} <<'EOF'\n${t}\nEOF`;
const psScript = (t) => `$OutputEncoding = [Text.UTF8Encoding]::new($false)\n@'\n${t}\n'@ | python3 "${WIN_RT}"`;

test('the lines the stand-ins write are joined as shlex 1.3.0 joins words (cases from its test_quote)', () => {
  const cases = [
    ['', "''"], ['foobar', 'foobar'], ['foo bar', "'foo bar'"], ['"foo bar\'"', '"\\"foo bar\'\\""'], ["'foo bar'", `"'foo bar'"`],
    ['hello!world', "'hello!world'"], ["'hello!world", `"'hello"'!world'`], ['hello^', "hello'^'"], ["'$", `"'"'$'`], ['\n', "'\n'"],
  ];
  for (const [word, want] of cases) assert.equal(quote(word), want, JSON.stringify(word));
  assert.equal(shlexJoin(['foo bar', 'baz']), "'foo bar' baz");
});

test('posixWords: the words a POSIX shell splits a line into, or null when it would read more than words', () => {
  assert.deepEqual(posixWords(`a 'b c' "d\\"e" f\\ g`), ['a', 'b c', 'd"e', 'f g']);
  assert.deepEqual(posixWords(`'$x'"'y\\\\"`), ["$x'y\\"], 'chunks quoted apart make one word');
  assert.deepEqual(posixWords("a 'x\ny'\n  b"), ['a', 'x\ny', 'b'], 'a quoted line break is part of its word');
  assert.deepEqual(posixWords('  '), []);
  for (const line of ['a | b', 'a; b', 'a $x', 'a "$x"', 'a `b`', "a 'open", 'a "open', 'a *.js', 'a <<EOF', '~/x', '# note']) {
    assert.equal(posixWords(line), null, line);
  }
});

test('lineScript gives the script of each line Codex reports for the words it starts a shell with, as listScript reads those words', () => {
  const lists = [
    ['/bin/bash', '-lc', bashScript('Shown title')],
    ['/bin/zsh', '-c', bashScript('Shown title')],
    ['/bin/sh', '-lc', bashScript('Shown title')],
    [POWERSHELL, '-Command', psScript('Shown title')],
    [PWSH, '-NoProfile', '-Command', psScript('Shown title')],
    ['pwsh', '-NoLogo', '-NoProfile', '-c', `'Shown title' | py ${WIN_RT}`],
  ];
  for (const words of lists) assert.deepEqual(lineScript(shlexJoin(words)), listScript(words), shlexJoin(words));
  assert.deepEqual(lineScript(shlexJoin(lists[0])), { text: bashScript('Shown title'), dialect: 'posix' });
  assert.deepEqual(lineScript(shlexJoin(lists[3])), { text: psScript('Shown title'), dialect: 'powershell' });

  /* Two lines as Codex writes them, the second in chunks: a backslash goes only in double quotes, a $ only in
     single ones. */
  const bash = `/bin/bash -lc "python3 ${UNIX_RT} <<'EOF'\nShown title\nEOF"`;
  const ps = String.raw`"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command '$OutputEncoding = [Text.UTF8Encoding]::new($false)
@'"'
Shown title
'@ | python3 \"C:\\Users\\dev\\retitle.py\""`;
  assert.equal(shlexJoin(lists[0]), bash);
  assert.equal(shlexJoin([POWERSHELL, '-Command', psScript('Shown title').replace(WIN_RT, 'C:\\Users\\dev\\retitle.py')]), ps);
  assert.deepEqual(lineScript(ps), { text: psScript('Shown title').replace(WIN_RT, 'C:\\Users\\dev\\retitle.py'), dialect: 'powershell' });

  /* A line that starts no shell with a script alone after -c, -lc or -Command is read as it is, in a POSIX shell; one
     that starts PowerShell in another way runs nothing read here. */
  const bare = bashScript('Shown title');
  assert.deepEqual(lineScript(bare), { text: bare, dialect: 'posix' });
  for (const line of [shlexJoin(['/bin/bash', '-lc', 'echo a', 'extra']), shlexJoin(['/bin/bash', 'run.sh']), shlexJoin(['C:\\WINDOWS\\system32\\cmd.exe', '/c', 'echo a'])]) {
    assert.deepEqual(lineScript(line), { text: line, dialect: 'posix' }, line);
  }
  assert.equal(lineScript(shlexJoin([POWERSHELL, '-ExecutionPolicy', 'Bypass', '-Command', psScript('Shown title')])), null);
  assert.equal(lineScript(shlexJoin([POWERSHELL, '-File', 'retitle.ps1'])), null);
});

/* A Codex conversation shown here, on `platform`, with nothing renamed in it yet. */
function shown(platform) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'retitle-codex-lines-'));
  const plans = path.join(root, 'plans');
  fs.mkdirSync(path.join(plans, 'retitle'), { recursive: true });
  const clock = { at: NOW };
  const renamed = [];
  const r = createRetitles({
    engine: 'codex', platform, dir: () => plans, ids: () => [T], records: createTitleRecords({ dir: () => plans, now: () => clock.at }),
    confirmMs: 50, pollMs: 60000, now: () => clock.at, ranRetries: [], rename: async (id, t) => { renamed.push([id, t]); },
  });
  const listeners = [];
  r.track(T, { on: (fn) => { listeners.push(fn); return () => {}; } }, []);
  return {
    renamed,
    async rename(command, title) {
      for (const fn of listeners) fn({ type: 'toolCall', id: 'c1', name: 'shell', input: { command }, at: clock.at });
      fs.writeFileSync(path.join(plans, 'retitle', `${KEY}.json`),
        JSON.stringify({ format: 1, key: KEY, agent: 'Codex', sessionId: T, title, at: clock.at, via: 'command' }));
      await r.take(`${KEY}.json`);
      return JSON.parse(fs.readFileSync(path.join(plans, 'retitle', `${KEY}.result.json`), 'utf8')).outcome;
    },
    done: () => { r.dispose(); fs.rmSync(root, { recursive: true, force: true }); },
  };
}

test('a Codex conversation shown here is renamed from the line of its shell call, on Linux, macOS and Windows alike', async () => {
  const lines = [
    shlexJoin(['/bin/bash', '-lc', bashScript('Shown title')]),
    shlexJoin(['/bin/zsh', '-lc', bashScript('Shown title')]),
    shlexJoin([POWERSHELL, '-Command', psScript('Shown title')]),
    shlexJoin([PWSH, '-NoProfile', '-Command', psScript('Shown title')]),
    bashScript('Shown title'),
  ];
  for (const platform of ['linux', 'darwin', 'win32']) {
    for (const line of lines) {
      const h = shown(platform);
      try {
        assert.deepEqual([await h.rename(line, 'Shown title'), h.renamed], ['done', [[T, 'Shown title']]], `${platform}: ${line}`);
      } finally { h.done(); }
    }
  }
});

test('the script in a line is read only as the shell it names reads it', async () => {
  const refused = [
    /* bash reads no here-string, PowerShell no here-document. */
    shlexJoin(['/bin/bash', '-lc', psScript('Shown title')]),
    shlexJoin([POWERSHELL, '-Command', bashScript('Shown title')]),
    shlexJoin([POWERSHELL, '-ExecutionPolicy', 'Bypass', '-Command', psScript('Shown title')]),
    shlexJoin(['C:\\WINDOWS\\system32\\cmd.exe', '/c', psScript('Shown title')]),
  ];
  for (const line of refused) {
    const h = shown('win32');
    try {
      assert.deepEqual([await h.rename(line, 'Shown title'), h.renamed], ['refused', []], line);
    } finally { h.done(); }
  }
});
