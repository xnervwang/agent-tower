// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * src/host/shell-calls.js on Windows: agy's run_command runs a command in PowerShell there, and so does Claude Code's
 * PowerShell tool, while Claude Code's Bash tool runs bash on every platform. A command in PowerShell is read as
 * PowerShell reads it: a backslash is a plain character, a single-quoted string doubles its quote, a double-quoted one
 * escapes with a backtick and expands $, and the text piped into the script, from a here-string or a string, is what the
 * script reads on standard input. A command run by a POSIX shell is read as before: the forms here give the results
 * they gave before PowerShell was known, which are pinned below.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { messageSends, relayRequests, scriptRuns, shellCommand, shellDialect, programDialect } = require('../../src/host/shell-calls');
const { createMessageChecks } = require('../../src/host/messages');
const { createSuperviseChecks } = require('../../src/host/supervise');

const HOOKS = 'C:\\Users\\dev\\.gemini\\config\\plugins\\agent-work-plan\\hooks';
const MSG = `${HOOKS}\\message.py`;
const RELAY = `${HOOKS}\\steward-relay.py`;
const CX = 'codex:0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a61';
const OC = 'opencode:ses_0000000000TARGET00000001';
const AG = '7d1c0e2a-4b5f-4c6d-9e8f-0a1b2c3d4e5f';
const CC = '3f2b6c1e-0000-4000-8000-0000000000cc';
const PS = 'powershell';
const sent = (text, to = CX) => [{ to, text }];
const relay = (text, to = CX, action = 'send') => [{ kind: 'relay', text, fields: { to, action, asked: false } }];

test('which shell reads a command: PowerShell for agy on Windows and for Claude Code\'s PowerShell tool, a POSIX shell otherwise', () => {
  assert.equal(shellDialect('antigravity', 'run_command', 'win32'), PS);
  assert.equal(shellDialect('antigravity', 'bash', 'win32'), PS);
  assert.equal(shellDialect('antigravity', 'run_command', 'linux'), 'posix');
  assert.equal(shellDialect('antigravity', 'run_command', 'darwin'), 'posix');
  assert.equal(shellDialect('claude', 'PowerShell', 'win32'), PS);
  assert.equal(shellDialect('claude', 'Bash', 'win32'), 'posix', 'Claude Code\'s Bash tool runs bash on Windows too');
  assert.equal(shellDialect('codex', 'shell', 'win32'), 'posix');
  assert.equal(shellCommand('claude', 'PowerShell', { command: 'py x' }), 'py x');
  assert.equal(shellCommand('claude', 'Bash', { command: 'py x' }), 'py x');
  assert.equal(shellCommand('claude', 'Read', { command: 'py x' }), null);
});

test('Codex on Windows runs exec_command\'s and shell_command\'s command string in PowerShell, and a shell a call names is told apart by its name', () => {
  assert.equal(shellDialect('codex', 'exec_command', 'win32'), PS, 'the user\'s default shell, which Codex makes PowerShell on Windows');
  assert.equal(shellDialect('codex', 'exec_command', 'linux'), 'posix');
  assert.equal(shellDialect('codex', 'exec_command', 'darwin'), 'posix');
  assert.equal(shellDialect('codex', 'shell_command', 'win32'), PS, 'shell_command runs its command string in the user\'s default shell too');
  assert.equal(shellDialect('codex', 'shell_command', 'linux'), 'posix');
  assert.equal(shellDialect('codex', 'shell_command', 'darwin'), 'posix');
  for (const w of ['pwsh', 'powershell', 'powershell.exe', 'PowerShell.exe', 'C:\\Program Files\\PowerShell\\7\\pwsh.exe', '/usr/local/bin/pwsh']) assert.equal(programDialect(w), PS, w);
  for (const w of ['bash', 'zsh', 'sh', '/bin/bash', 'C:\\Program Files\\Git\\bin\\bash.exe']) assert.equal(programDialect(w), 'posix', w);
  for (const w of ['cmd', 'cmd.exe', 'fish', 'python3', 'pwsh-preview', '']) assert.equal(programDialect(w), '', w);
});

test('PowerShell: Windows paths, Python by any name, and the text piped from a string', () => {
  assert.deepEqual(messageSends(`'hello from B' | py -3 ${MSG} send --to ${CX}`, PS), sent('hello from B'));
  assert.deepEqual(messageSends(`'hello from B' | py -3 C:/Users/dev/.gemini/config/plugins/agent-work-plan/hooks/message.py send --to ${CX}`, PS),
    sent('hello from B'), 'forward slashes too');
  assert.deepEqual(messageSends(`"hello from B" | python.exe ${MSG} send --to ${CX}`, PS), sent('hello from B'));
  assert.deepEqual(messageSends(`'it''s done' | py ${MSG} send --to ${CX}`, PS), sent("it's done"), 'a doubled single quote');
  assert.deepEqual(messageSends(`"say ""hi"" and \`"bye\`" for \`$5" | py ${MSG} send --to ${CX}`, PS), sent('say "hi" and "bye" for $5'),
    'a doubled double quote and backtick escapes');
  assert.deepEqual(messageSends(`"cost $total" | py ${MSG} send --to ${CX}`, PS), [], 'a string PowerShell would expand');
  assert.deepEqual(messageSends(`\u2018typed quotes\u2019 | py ${MSG} send --to ${CX}`, PS), sent('typed quotes'), 'PowerShell takes typographic quotes too');
  assert.deepEqual(messageSends(`& "C:\\Program Files\\Python312\\python.exe" "${MSG}" send --to ${CX}`, PS), sent(null),
    'the call operator and a quoted interpreter path; nothing piped');
  assert.deepEqual(messageSends(`& 'C:\\Program Files\\Python312\\python.exe' '${MSG}' send --to '${CX}'`, PS), sent(null));
  assert.deepEqual(messageSends(`"Ping" | py "$HOME\\.gemini\\config\\plugins\\agent-work-plan\\hooks\\message.py" send --to ${CX}`, PS), sent('Ping'),
    'a script path that starts with a variable still names the script');
  assert.deepEqual(messageSends(`$msg | py ${MSG} send --to ${CX}`, PS), sent(null), 'piped from a variable, the text is unknown');
  assert.deepEqual(messageSends(`Get-Content -Raw note.txt | py ${MSG} send --to ${CX}`, PS), sent(null), 'piped from a command, the text is unknown');
});

test('PowerShell: here-strings, the one form of a multi-line message', () => {
  assert.deepEqual(messageSends(`@'\nRun the tests.\n\nThen report $x.\n'@ | py -3 ${MSG} send --to ${CX}`, PS), sent('Run the tests.\n\nThen report $x.'));
  assert.deepEqual(messageSends(`@"\nplain words\n"@ | python ${MSG} send --to ${CX}`, PS), sent('plain words'));
  assert.deepEqual(messageSends(`@"\nhi $name\n"@ | python ${MSG} send --to ${CX}`, PS), [], 'an expanding here-string with a variable');
  assert.deepEqual(messageSends(`@'\r\nline one\r\nline two\r\n'@ | py ${MSG} send --to ${CX}`, PS), sent('line one\r\nline two'),
    'the lines of a here-string end as the command\'s do');
  assert.deepEqual(messageSends(`$OutputEncoding = [Text.UTF8Encoding]::new($false)\n@'\n\u4f60\u597d\n'@ | py ${MSG} send --to ${CX}`, PS), sent('\u4f60\u597d'),
    'after a statement that sets the encoding of the pipe');
  assert.deepEqual(messageSends(`@'\nnot closed\n '@ | py ${MSG} send --to ${CX}`, PS), [], 'a here-string ends only at a line that starts with its quote');
});

test('PowerShell: statements, pipes over lines, continuations, comments and redirections', () => {
  assert.deepEqual(messageSends(`Set-Location C:\\work; 'x' | py ${MSG} send --to ${CX}`, PS), sent('x'));
  assert.deepEqual(messageSends(`cd C:\\work && 'x' | py ${MSG} send --to ${CX} || echo failed`, PS), sent('x'), 'PowerShell 7\'s chains');
  assert.deepEqual(messageSends(`'x' | py ${MSG} send \`\n  --to ${CX}`, PS), sent('x'), 'a backtick at the end of a line continues it');
  assert.deepEqual(messageSends(`'x' |\n  py ${MSG} send --to ${CX}`, PS), sent('x'), 'a pipe at the end of a line continues the pipeline');
  assert.deepEqual(messageSends(`'x' | py ${MSG} send --to ${CX} # tell it`, PS), sent('x'));
  assert.deepEqual(messageSends(`# 'x' | py ${MSG} send --to ${CX}`, PS), [], 'a comment');
  assert.deepEqual(messageSends(`<# 'x' | py ${MSG} send --to ${CX} #>`, PS), [], 'a block comment');
  assert.deepEqual(messageSends(`'x' | py ${MSG} send --to ${CX} 2>&1 > out.txt`, PS), sent('x'), 'redirections and their targets');
  assert.deepEqual(messageSends(`'a' | py ${MSG} send --to ${CX}\n'b' | py ${MSG} send --to ${OC}`, PS), [...sent('a'), ...sent('b', OC)]);
  assert.deepEqual(messageSends(`echo ${MSG} send --to ${CX}`, PS), [], 'the script is not run');
  assert.deepEqual(messageSends(`'x' | py ${MSG}.bak send --to ${CX}`, PS), [], 'another script');
  assert.deepEqual(messageSends(`'x' | py ${MSG} send --to ${CX} extra`, PS), [], 'wrongly used');
  assert.deepEqual(messageSends(`'x | py ${MSG} send --to ${CX}`, PS), [], 'an unclosed quote');
});

test('PowerShell: steward-relay.py with its text piped in', () => {
  assert.deepEqual(relayRequests(`'Run the tests.' | py -3 ${RELAY} ${CX}`, PS), relay('Run the tests.'));
  assert.deepEqual(relayRequests(`@'\nRelease checks\n'@ | py ${RELAY} --rename ${CX}`, PS), relay('Release checks', CX, 'rename'));
  assert.deepEqual(relayRequests(`@'\nStart with the tests.\n'@ | py ${RELAY} --open C:\\work\\proj`, PS),
    [{ kind: 'open', text: 'Start with the tests.', fields: { folder: 'C:\\work\\proj', temp: false } }]);
  assert.deepEqual(relayRequests(`py ${RELAY} --take ${OC}`, PS), [{ kind: 'manage', text: '', fields: { op: 'take', key: OC, value: '' } }]);
  assert.deepEqual(relayRequests(`py ${RELAY} --new off C:\\Users\\dev\\data`, PS), [{ kind: 'manage', text: '', fields: { op: 'new', key: '', value: 'off' } }]);
  assert.deepEqual(scriptRuns(`'x' | py ${RELAY} ${CX}`, 'steward-relay', PS), [{ args: [CX], stdin: 'x\n' }]);
});

test('PowerShell: steward-relay.js --model with the effort only, with an empty model or with none', () => {
  /* Windows PowerShell 5.1 drops the empty argument on its way to the script, which then reads no model; the command
     read back keeps it. Either way the call changes the effort only. --effort alone, with no model, gives the same. */
  const node = `& 'C:\\Users\\dev\\.agent-tower\\bin\\run-node.cmd' '${HOOKS}\\steward-relay.js'`;
  const effort = [{ kind: 'model', text: '', fields: { key: CX, model: '', effort: 'high' } }];
  assert.deepEqual(relayRequests(`${node} --model ${CX} '' --effort high --said-at '2026-01-15 09:30:00 UTC'`, PS), effort);
  assert.deepEqual(relayRequests(`${node} --model ${CX} --effort high --said-at '2026-01-15 09:30:00 UTC'`, PS), effort);
  assert.deepEqual(relayRequests(`${node} --model ${CX} --said-at '2026-01-15 09:30:00 UTC'`, PS), [], 'neither a model nor --effort');
});

test('a POSIX shell reads the same forms as before', () => {
  /* What each form gave before PowerShell was known. */
  const forms = [
    [`'hello from B' | py -3 ${MSG} send --to ${CX}`, [], []],
    [`'hello from B' | py -3 C:/Users/dev/.gemini/config/plugins/agent-work-plan/hooks/message.py send --to ${CX}`, sent(null), []],
    [`@'\nRun the tests.\n'@ | python ${MSG} send --to ${CX}`, [], []],
    [`& "C:\\Program Files\\Python312\\python.exe" "${MSG}" send --to ${CX}`, sent(null), []],
    [`'it''s done' | py ${MSG} send --to ${CX}`, [], []],
    [`'Run the tests.' | py -3 ${RELAY} ${CX}`, [], []],
    [`@'\nRelease checks\n'@ | py ${RELAY} --rename ${CX}`, [], []],
    [`py ${RELAY} --take ${CX}`, [], []],
    [`python3 'C:\\Users\\dev\\hooks\\message.py' send --to ${CX} <<'EOF'\nquoted path\nEOF`, sent('quoted path'), []],
  ];
  for (const [cmd, sends, requests] of forms) {
    assert.deepEqual(messageSends(cmd), sends, cmd);
    assert.deepEqual(messageSends(cmd, 'posix'), sends, cmd);
    assert.deepEqual(relayRequests(cmd), requests, cmd);
  }
});

function conversation() {
  const listeners = new Set();
  let n = 0;
  const emit = (ev) => { for (const fn of [...listeners]) fn(ev); };
  return { on(fn) { listeners.add(fn); return () => listeners.delete(fn); }, call(name, input) { emit({ type: 'toolCall', id: `c${++n}`, name, input }); } };
}
function setup(create, engine, id, platform, more = {}) {
  const clock = { at: 10 * 60 * 1000 };
  const checks = create({ now: () => clock.at, confirmMs: 0, pollMs: 5, engineOf: () => engine, platform, ...more });
  const conv = conversation();
  checks.track(id, conv);
  return { checks, conv, at: () => clock.at };
}

test('an Antigravity conversation on Windows sends with a PowerShell command, which the same check on Linux does not read', async () => {
  const command = `'hello from B' | py -3 ${MSG} send --to ${CX}`;
  const win = setup(createMessageChecks, 'antigravity', AG, 'win32');
  win.conv.call('run_command', { CommandLine: command });
  assert.equal(await win.checks.madeRequest(AG, 'send', 'hello from B', { to: CX, at: win.at(), via: 'command' }), true);
  const linux = setup(createMessageChecks, 'antigravity', AG, 'linux');
  linux.conv.call('run_command', { CommandLine: command });
  assert.equal(await linux.checks.madeRequest(AG, 'send', 'hello from B', { to: CX, at: linux.at(), via: 'command' }), false);
});

test('a Claude Code conversation sends with its PowerShell tool, read as PowerShell, and its Bash tool, read as bash', async () => {
  const t = setup(createMessageChecks, 'claude', CC, 'win32');
  t.conv.call('PowerShell', { command: `@'\nRun the tests.\n'@ | python ${MSG} send --to ${CX}` });
  assert.equal(await t.checks.madeRequest(CC, 'send', 'Run the tests.', { to: CX, at: t.at(), via: 'command' }), true);
  t.conv.call('Bash', { command: `@'\nAgain.\n'@ | python ${MSG} send --to ${CX}` });
  assert.equal(await t.checks.madeRequest(CC, 'send', 'Again.', { to: CX, at: t.at(), via: 'command' }), false, 'bash reads no here-string');
});

test('a Claude Code conversation no window shows is confirmed from a PowerShell call in its transcript', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps-transcript-'));
  const file = path.join(dir, `${CC}.jsonl`);
  const at = Date.parse('2026-03-01T10:00:00Z');
  fs.writeFileSync(file, JSON.stringify({ type: 'assistant', timestamp: new Date(at - 1000).toISOString(), message: { content: [
    { type: 'tool_use', id: 'toolu_ps1', name: 'PowerShell', input: { command: `'Rebase first.' | py ${MSG} send --to ${CX}` } }] } }) + '\n');
  const checks = createMessageChecks({ now: () => at, confirmMs: 0, pollMs: 5, recordPollMs: 5, isOpen: () => false, transcriptOf: () => file });
  assert.equal(await checks.madeRequest(CC, 'send', 'Rebase first.', { to: CX, at, via: 'command' }, { engine: 'claude' }), true);
  assert.equal(await checks.madeRequest(CC, 'send', 'Rebase first.', { to: CX, at, via: 'command' }, { engine: 'claude' }), false, 'once');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('an Antigravity supervisor on Windows makes its requests with steward-relay.py in PowerShell', async () => {
  const t = setup(createSuperviseChecks, 'antigravity', AG, 'win32');
  t.conv.call('run_command', { CommandLine: `@'\nRun the tests.\n'@ | py -3 ${RELAY} ${CX}` });
  assert.equal(await t.checks.madeRequest(AG, 'relay', 'Run the tests.', { to: CX, action: 'send', asked: false, at: t.at(), via: 'command' }), true);
  const linux = setup(createSuperviseChecks, 'antigravity', AG, 'linux');
  linux.conv.call('run_command', { CommandLine: `@'\nRun the tests.\n'@ | py -3 ${RELAY} ${CX}` });
  assert.equal(await linux.checks.madeRequest(AG, 'relay', 'Run the tests.', { to: CX, action: 'send', asked: false, at: linux.at(), via: 'command' }), false);
  /* A change of the effort only: the script read no model from either command (PowerShell 5.1 drops ''), and the call
     it wrote names an empty one. */
  const effort = { key: CX, model: '', effort: 'high', at: t.at(), via: 'command' };
  t.conv.call('run_command', { CommandLine: `py -3 ${RELAY} --model ${CX} '' --effort high --said-at '2026-01-15 09:30:00 UTC'` });
  assert.equal(await t.checks.madeRequest(AG, 'model', '', effort), true, 'with an empty model');
  t.conv.call('run_command', { CommandLine: `py -3 ${RELAY} --model ${CX} --effort high --said-at '2026-01-15 09:30:00 UTC'` });
  assert.equal(await t.checks.madeRequest(AG, 'model', '', effort), true, 'with none');
});

test('the PowerShell form the Antigravity skills teach is one these checks read', () => {
  /* A skill's SKILL.md with the files of its references/ folder, which the Antigravity copy moves sections into. */
  const skill = (name) => {
    const dir = path.join(__dirname, '..', '..', 'antigravity-plugin', 'agent-work-plan', 'skills', name);
    const refs = path.join(dir, 'references');
    const more = fs.existsSync(refs) ? fs.readdirSync(refs).filter((f) => f.endsWith('.md')).sort().map((f) => fs.readFileSync(path.join(refs, f), 'utf8')) : [];
    return [fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8'), ...more].join('\n');
  };
  /* Each ```powershell block, without the indent of the list item it sits in, its placeholders filled in. */
  const blocks = (text) => [...text.matchAll(/^( *)```powershell\n([\s\S]*?)^\1```$/gm)]
    .map((m) => m[2].split('\n').map((l) => l.slice(m[1].length)).join('\n')
      .replace('<the message>', 'Run the tests.').replace('<key>', CX).replace('<session id or key>', CX)
      .replace('<the Node program>', 'C:\\Program Files\\Microsoft VS Code\\Code.exe'));
  const message = blocks(skill('messages'));
  const supervisor = blocks(skill('supervisor'));
  assert.equal(message.length, 1);
  assert.equal(supervisor.length, 1);
  assert.deepEqual(messageSends(message[0], PS), sent('Run the tests.'));
  assert.deepEqual(relayRequests(supervisor[0], PS), relay('Run the tests.'));
});
