// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex page names a command without the shell it was handed to (media/codex-timeline.js unwrapShell()) as the
 * conversation host reads the script out of the same line (src/host/shell-calls.js lineScript()): the page cannot load
 * the host's file, so it keeps a copy of that reading, and the two are held here to the same script for each line of the
 * host's own checks (chat/test/host/retitle-codex-lines.test.js), the lines the window steps' Codex stand-in reports
 * (test/fake-codex/retitle-lines.js) and those of the page's earlier checks. Codex reports a command as one line, the
 * words it started the command's shell with joined by shlex (test/fake-codex/command-line.js): on Windows the
 * PowerShell program, -Command and the script, in quoted chunks; on Linux and macOS /bin/bash -lc and the script.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const CT = require('../../media/codex-timeline.js');
const { lineScript } = require('../../src/host/shell-calls');
const { shlexJoin } = require('../../../test/fake-codex/command-line');
const standIn = require('../../../test/fake-codex/retitle-lines');

const UNIX_RT = '/home/dev/.codex/plugins/cache/agent-tower/agent-work-plan/1.0.0/hooks/retitle.py';
const WIN_RT = 'C:\\Users\\dev\\.codex\\plugins\\cache\\agent-tower\\agent-work-plan\\1.0.0\\hooks\\retitle.py';
const POWERSHELL = 'C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
const PWSH = 'C:\\Program Files\\PowerShell\\7\\pwsh.exe';
const bashScript = (t) => `python3 ${UNIX_RT} <<'EOF'\n${t}\nEOF`;
const psScript = (t) => `$OutputEncoding = [Text.UTF8Encoding]::new($false)\n@'\n${t}\n'@ | python3 "${WIN_RT}"`;

/* The lists of words a command's shell is started with, each reported as shlexJoin() of it. */
const LISTS = [
  ['/bin/bash', '-lc', bashScript('Shown title')],
  ['/bin/zsh', '-c', bashScript('Shown title')],
  ['/bin/sh', '-lc', bashScript('Shown title')],
  [POWERSHELL, '-Command', psScript('Shown title')],
  [PWSH, '-NoProfile', '-Command', psScript('Shown title')],
  ['pwsh', '-NoLogo', '-NoProfile', '-c', `'Shown title' | py ${WIN_RT}`],
  ['/bin/bash', '-lc', 'echo a', 'extra'],
  ['/bin/bash', 'run.sh'],
  ['C:\\WINDOWS\\system32\\cmd.exe', '/c', 'echo a'],
  [POWERSHELL, '-ExecutionPolicy', 'Bypass', '-Command', psScript('Shown title')],
  [POWERSHELL, '-File', 'retitle.ps1'],
  ['/bin/bash', '-lc', psScript('Shown title')],
  [POWERSHELL, '-Command', bashScript('Shown title')],
  ['C:\\WINDOWS\\system32\\cmd.exe', '/c', psScript('Shown title')],
  ['/bin/bash', '-lc', 'ls -la'],
  ['/bin/bash', '-lc', "echo 'x' && grep -n \"a b\" f.txt"],
  [POWERSHELL, '-Command', 'Get-ChildItem -Force'],
  ['pwsh.exe', '-NoProfile', '-c', "Write-Output 'a b'; $x = \"y\""],
  ['powershell', '-Command', 'git status'],
  ['PowerShell.EXE', '-nologo', '-COMMAND', 'git diff'],
];
/* Lines as they are written. */
const LINES = [
  `/bin/bash -lc "python3 ${UNIX_RT} <<'EOF'\nShown title\nEOF"`,
  String.raw`"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command '$OutputEncoding = [Text.UTF8Encoding]::new($false)
@'"'
Shown title
'@ | python3 \"C:\\Users\\dev\\retitle.py\""`,
  bashScript('Shown title'),
  "/bin/bash -lc 'ls -la'",
  'bash -c "echo \\"hi\\""',
  "/bin/zsh -lc 'echo '\\''x'\\'''",
  'python3 x.py',
  "/bin/bash -lc 'sleep 30; echo imported'",
  'a | b', 'a; b', 'a $x', 'a "$x"', 'a `b`', "a 'open", 'a "open', 'a *.js', 'a <<EOF', '~/x', '# note',
  standIn.line('powershell', 'codex powershell title'),
  standIn.line('bash', 'codex bash title'),
];
const ALL = [...LISTS.map(shlexJoin), ...LINES];

/* What the host reads as the script of `line`, shown as the page shows it: the script, else the whole line. */
const hostShown = (line) => { const r = lineScript(line); return r && r.text !== String(line) ? r.text : String(line).trim(); };

test('the page shows the script the host reads out of each line, and the whole line where the host reads none', () => {
  for (const line of ALL) assert.equal(CT.unwrapShell(line), hostShown(line), line);
});

test('a line Codex reports on Windows shows only the script PowerShell runs', () => {
  assert.equal(CT.unwrapShell(shlexJoin([POWERSHELL, '-Command', psScript('Shown title')])), psScript('Shown title'));
  assert.equal(CT.unwrapShell(shlexJoin([PWSH, '-NoProfile', '-Command', 'git status'])), 'git status');
  assert.equal(CT.shellCommand({ command: shlexJoin([POWERSHELL, '-Command', 'Get-ChildItem -Force']) }), 'Get-ChildItem -Force');
  assert.equal(CT.shellCommand({ command: standIn.line('powershell', 't') }), lineScript(standIn.line('powershell', 't')).text);
  assert.equal(CT.unwrapShell(shlexJoin(['/bin/bash', '-lc', "echo 'x'"])), "echo 'x'", 'a POSIX line in quoted chunks');
  /* PowerShell started in another way, and cmd: the whole line, read no further. */
  for (const words of [[POWERSHELL, '-ExecutionPolicy', 'Bypass', '-Command', 'x'], [POWERSHELL, '-File', 'a.ps1'], ['cmd.exe', '/c', 'echo a']]) {
    assert.equal(CT.unwrapShell(shlexJoin(words)), shlexJoin(words));
  }
});

test('a command given as its words shows the script the line of those words would, else the words joined', () => {
  for (const words of LISTS) {
    const line = shlexJoin(words);
    const shown = CT.unwrapShell(line);
    assert.equal(CT.shellCommand({ command: words }), shown !== line ? shown : words.join(' '), line);
  }
  assert.equal(CT.shellCommand({ command: ['bash', '-lc', 'ls -la'] }), 'ls -la');
  assert.equal(CT.shellCommand({ command: ['python3', '-c', 'print(1)'] }), 'python3 -c print(1)', 'no shell: the words as they are, joined');
});

test('a list of words is read more narrowly than the host\'s listScript() reads it, on purpose', () => {
  /* The host's listScript() takes the third word of any list whose second is -c or -lc, whatever its program and however
     many words follow, as it only looks into what a list runs for the scripts it acts on (retitle.py). The page shows the
     command that ran, which is not to lose its program or its later words: it shows the script only of a POSIX shell with
     -c or -lc and the script as its only other word, or of PowerShell as listScript() reads it, and the whole list
     joined otherwise. The two differ here, and are meant to. */
  const { listScript } = require('../../src/host/shell-calls');
  const cases = [
    [['python3', '-c', 'print(1)'], 'python3 -c print(1)', 'print(1)'],
    [['bash', '-lc', 'x', 'y'], 'bash -lc x y', 'x'],
    [['bash', '-lc', 'x'], 'x', 'x'],
    [[POWERSHELL, '-NoProfile', '-Command', 'Get-ChildItem -Force'], 'Get-ChildItem -Force', 'Get-ChildItem -Force'],
  ];
  for (const [words, page, host] of cases) {
    assert.equal(CT.shellCommand({ command: words }), page, `the page: ${JSON.stringify(words)}`);
    assert.equal(listScript(words).text, host, `listScript(): ${JSON.stringify(words)}`);
  }
});

test('the page reads a command in the dialect the host reads its script in, and names none for a line that names no shell', () => {
  for (const line of ALL) {
    const r = lineScript(line);
    assert.equal(CT.commandDialect({ command: line }), r && r.text !== String(line) ? r.dialect : '', line);
  }
  for (const words of LISTS) {
    const r = lineScript(shlexJoin(words));
    assert.equal(CT.commandDialect({ command: words }), r && r.text !== shlexJoin(words) ? r.dialect : '', shlexJoin(words));
  }
});

test('the other pages read a call of each agent in the dialect the host\'s shellDialect gives it on each system', () => {
  const P = require('../../media/chat.js');
  const { shellDialect } = require('../../src/host/shell-calls');
  for (const [engine, agent] of [['claude', 'Claude Code'], ['codex', 'Codex'], ['antigravity', 'Antigravity'], ['opencode', 'OpenCode']]) {
    for (const name of ['Bash', 'PowerShell', 'run_command', 'bash', 'exec_command', 'shell_command', 'shell']) {
      for (const os of ['win32', 'linux', 'darwin']) assert.equal(P.callDialect(agent, name, os), shellDialect(engine, name, os), `${agent} ${name} ${os}`);
    }
  }
  assert.equal(P.callDialect('Codex', 'shell_command', 'win32'), 'powershell', 'Codex runs shell_command\'s command string in the user\'s default shell, PowerShell on Windows');
  assert.equal(P.callDialect('Codex', 'shell_command', 'linux'), 'posix');
});

test('a shell call\'s programs are marked only where its command is read as a POSIX shell reads it', () => {
  const chatText = require('./page-text');
  const fs = require('fs');
  const path = require('path');
  const PAGE = chatText.script();
  const TL = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'codex-timeline.js'), 'utf8');
  assert.ok(!/item\.name !== 'PowerShell'/.test(PAGE), 'chat.js no longer tells PowerShell by the tool\'s name alone');
  assert.match(PAGE, /SW\.paint\(entry\.inPre, [^;]*posixCall\(item\)\)/, 'chat.js marks programs by the call\'s dialect');
  assert.match(PAGE, /CFD\.paint\([^;]*bash: posixCall\(item\)/, 'and folds here-documents by it');
  assert.match(TL, /words\.paint\(entry\.inPre, line, [^;]*commandDialect\(/, 'the Codex page marks programs by the line\'s dialect');
});
