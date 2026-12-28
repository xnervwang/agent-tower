// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * src/host/retitle.js on Windows. A Claude Code conversation runs retitle.py from its PowerShell tool as well as its
 * Bash tool, and its command is read the way that tool's shell reads it (shell-calls.js shellDialect()): in its
 * transcript, and in the events of one shown here. A Codex conversation's shell call in its rollout runs a script in
 * the shell the call names (a command list such as ['powershell.exe', '-Command', script], or exec_command's `shell`),
 * or else in the user's default shell, which Codex makes PowerShell on Windows. The forms a POSIX shell runs give the
 * results they gave before PowerShell was known, which are pinned below.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createRetitles, commandCalls, transcriptCall, rolloutCall, OTHERS_WAIT_MS } = require('../../src/host/retitle');
const { createTitleRecords } = require('../../src/host/title-record');

const C = 'c1a0d000-2222-4333-8444-555566667777';
const T = '019a2b3c-0000-7000-8000-00000000a1b2';
const KEY = '19c3f0a1b2c3abcdef55';
const HOOKS = 'C:\\Users\\dev\\.claude\\plugins\\marketplaces\\agent-tower\\agent-work-plan\\hooks';
const RT = `${HOOKS}\\retitle.py`;
const P = 'python3 ~/.claude/plugins/marketplaces/agent-tower/agent-work-plan/hooks/retitle.py';
const PS = 'powershell';
const title = (t, asked = false) => [{ title: t, asked, suggest: false }];
const WANT = { title: 'Parser rewrite', asked: false, suggest: false };
const NOW = Date.UTC(2026, 10, 30, 8, 0);

test('PowerShell: retitle.py with its title piped in from a here-string or a string', () => {
  assert.deepEqual(commandCalls(`@'\nParser rewrite\n'@ | py -3 ${RT}`, PS), title('Parser rewrite'));
  assert.deepEqual(commandCalls(`@'\r\nParser rewrite\r\n'@ | py ${RT}`, PS), title('Parser rewrite'), 'lines that end in CRLF');
  assert.deepEqual(commandCalls(`'Parser rewrite' | py ${RT}`, PS), title('Parser rewrite'));
  assert.deepEqual(commandCalls(`"Parser rewrite" | python.exe ${RT} --asked`, PS), title('Parser rewrite', true));
  assert.deepEqual(commandCalls(`'it''s the parser' | py ${RT}`, PS), title("it's the parser"), 'a doubled single quote');
  assert.deepEqual(commandCalls(`'Parser rewrite' | py C:/Users/dev/.claude/plugins/marketplaces/agent-tower/agent-work-plan/hooks/retitle.py`, PS),
    title('Parser rewrite'), 'forward slashes too');
  assert.deepEqual(commandCalls(`'Parser rewrite' | & "C:\\Program Files\\Python312\\python.exe" "${RT}"`, PS), title('Parser rewrite'),
    'the call operator and a quoted interpreter path');
  assert.deepEqual(commandCalls(`& "C:\\Program Files\\Python312\\python.exe" "${RT}"`, PS), [], 'nothing piped in');
  assert.deepEqual(commandCalls(`"Parser $x" | py ${RT}`, PS), [], 'a string PowerShell would expand');
  assert.deepEqual(commandCalls(`@'\nParser rewrite\nbecause\n'@ | py ${RT} --suggest`, PS), [], '--suggest asks no window');
  assert.deepEqual(commandCalls(`@'\nParser rewrite\n'@ | py -3 ${RT}`), [], 'bash reads no here-string');
});

test('a POSIX shell reads the same retitle.py commands as before', () => {
  /* What each form gave before PowerShell was known. */
  const forms = [
    [`${P} <<'EOF'\nParser rewrite\nEOF`, title('Parser rewrite')],
    [`${P} --asked <<'EOF'\nParser rewrite\nEOF`, title('Parser rewrite', true)],
    [`${P} --suggest <<'EOF'\nParser rewrite\nbecause\nEOF`, []],
    [`${P} <<EOF\nParser $x\nEOF`, []],
    [`echo 'Parser rewrite' | ${P}`, []],
    [`@'\nParser rewrite\n'@ | py -3 ${RT}`, []],
    [`'Parser rewrite' | py ${RT}`, []],
    [`"Parser rewrite" | python.exe ${RT} --asked`, []],
    [`& "C:\\Program Files\\Python312\\python.exe" "${RT}"`, []],
    [`python3 'C:\\Users\\dev\\hooks\\retitle.py' <<'EOF'\nquoted path\nEOF`, title('quoted path')],
    [`py ${RT} <<'EOF'\nBackslash path\nEOF`, []],
  ];
  for (const [cmd, want] of forms) {
    assert.deepEqual(commandCalls(cmd), want, cmd);
    assert.deepEqual(commandCalls(cmd, 'posix'), want, cmd);
  }
});

/* A folder with a transcript and a rollout to append records to. */
function files() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'retitle-windows-'));
  const transcript = path.join(dir, `${C}.jsonl`);
  const rollout = path.join(dir, `rollout-2026-11-30T08-00-00-${T}.jsonl`);
  fs.writeFileSync(transcript, '');
  fs.writeFileSync(rollout, '');
  const stamp = (ago) => new Date(NOW - ago).toISOString();
  return {
    dir, transcript, rollout,
    tool: (name, command, ago = 1000, id = 'toolu_w1') => fs.appendFileSync(transcript, `${JSON.stringify({ type: 'assistant', sessionId: C, timestamp: stamp(ago),
      message: { role: 'assistant', content: [{ type: 'tool_use', id, name, input: { command } }] } })}\n`),
    call: (name, args, ago = 1000, id = `call_${ago}`) => fs.appendFileSync(rollout, `${JSON.stringify({ timestamp: stamp(ago), type: 'response_item',
      payload: { type: 'function_call', name, arguments: JSON.stringify(args), call_id: id } })}\n`),
    done: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}

test('transcriptCall: a Claude Code PowerShell call that ran retitle.py, read as PowerShell; a Bash call, as bash', () => {
  const f = files();
  try {
    f.tool('Bash', `@'\nParser rewrite\n'@ | py -3 ${RT}`, 2000, 'toolu_bash');
    assert.equal(transcriptCall(f.transcript, WANT, { now: NOW }), null, 'bash reads no here-string');
    f.tool('PowerShell', `@'\nParser rewrite\n'@ | py -3 ${RT}`, 1000, 'toolu_ps');
    assert.deepEqual(transcriptCall(f.transcript, WANT, { now: NOW }), { id: 'toolu_ps', at: NOW - 1000, typedAt: 0 });
    assert.equal(transcriptCall(f.transcript, WANT, { now: NOW, used: new Set(['toolu_ps']) }), null);
    f.tool('PowerShell', `"Parser rewrite" | python.exe ${RT} --asked`, 500, 'toolu_asked');
    assert.deepEqual(transcriptCall(f.transcript, { ...WANT, asked: true }, { now: NOW }), { id: 'toolu_asked', at: NOW - 500, typedAt: 0 });
    f.tool('Read', `'Other title' | py ${RT}`, 400, 'toolu_read');
    assert.equal(transcriptCall(f.transcript, { ...WANT, title: 'Other title' }, { now: NOW }), null, 'a tool that runs no command');
  } finally { f.done(); }
});

function claudeRetitles(f, open = []) {
  const plans = path.join(f.dir, 'plans');
  fs.mkdirSync(path.join(plans, 'retitle'), { recursive: true });
  const clock = { at: NOW };
  const renamed = [];
  const records = createTitleRecords({ dir: () => plans, now: () => clock.at });
  const r = createRetitles({
    engine: 'claude', dir: () => plans, ids: () => open, records, confirmMs: 50, pollMs: 60000, now: () => clock.at, ranRetries: [],
    rename: async (id, t) => { renamed.push([id, t]); }, transcriptOf: (id) => (id === C ? f.transcript : ''),
  });
  const ask = (t) => fs.writeFileSync(path.join(plans, 'retitle', `${KEY}.json`),
    JSON.stringify({ format: 1, key: KEY, agent: 'Claude Code', sessionId: C, title: t, at: clock.at, via: 'command' }));
  const answer = () => { try { return JSON.parse(fs.readFileSync(path.join(plans, 'retitle', `${KEY}.result.json`), 'utf8')); } catch (_) { return null; } };
  return { r, clock, renamed, ask, answer };
}

test('a Claude Code conversation no window shows is renamed from a PowerShell call in its transcript', async () => {
  const f = files();
  const t = claudeRetitles(f);
  try {
    f.tool('PowerShell', `@'\nParser rewrite\n'@ | py -3 ${RT}`);
    t.ask('Parser rewrite');
    await t.r.take(`${KEY}.json`);
    t.clock.at += OTHERS_WAIT_MS;
    await t.r.take(`${KEY}.json`);
    assert.deepEqual([t.answer() && t.answer().outcome, t.renamed], ['done', [[C, 'Parser rewrite']]]);
  } finally { t.r.dispose(); f.done(); }
});

test('a Claude Code conversation shown here is renamed from a PowerShell call among its events, and not from the same command in Bash', async () => {
  const f = files();
  const t = claudeRetitles(f, [C]);
  try {
    const listeners = [];
    t.r.track(C, { on: (fn) => { listeners.push(fn); return () => {}; } }, []);
    const emit = (ev) => { for (const fn of listeners) fn(ev); };
    emit({ type: 'toolCall', id: 'b1', name: 'Bash', input: { command: `'Bash title' | py ${RT}` }, at: t.clock.at });
    t.ask('Bash title');
    await t.r.take(`${KEY}.json`);
    assert.deepEqual([t.answer() && t.answer().outcome, t.renamed], ['refused', []], 'bash reads the pipe as a command whose text is unknown');
    fs.rmSync(path.join(f.dir, 'plans', 'retitle', `${KEY}.result.json`));
    emit({ type: 'toolCall', id: 'p1', name: 'PowerShell', input: { command: `'Shown title' | py ${RT}` }, at: t.clock.at });
    t.ask('Shown title');
    await t.r.take(`${KEY}.json`);
    assert.deepEqual([t.answer() && t.answer().outcome, t.renamed], ['done', [[C, 'Shown title']]]);
  } finally { t.r.dispose(); f.done(); }
});

test('rolloutCall on Windows: exec_command runs its command in PowerShell unless it names another shell', () => {
  const f = files();
  try {
    const at = (platform) => rolloutCall(f.rollout, WANT, { now: NOW, platform });
    f.call('exec_command', { cmd: `@'\nParser rewrite\n'@ | py -3 ${RT}`, max_output_tokens: 10000 }, 3000, 'call_ps');
    assert.deepEqual(at('win32'), { id: 'call_ps', at: NOW - 3000, typedAt: 0 }, 'the user\'s default shell on Windows is PowerShell');
    assert.equal(at('linux'), null, 'elsewhere it is a POSIX shell, which reads no here-string');
    assert.equal(at('darwin'), null);
    const used = new Set(['call_ps']);
    f.call('exec_command', { cmd: `${P} <<'EOF'\nParser rewrite\nEOF`, shell: 'bash' }, 2000, 'call_bash');
    assert.deepEqual(rolloutCall(f.rollout, WANT, { now: NOW, platform: 'win32', used }), { id: 'call_bash', at: NOW - 2000, typedAt: 0 }, 'a shell it names: bash');
    used.add('call_bash');
    f.call('exec_command', { cmd: `'Parser rewrite' | py ${RT}`, shell: 'cmd' }, 1500, 'call_cmd');
    assert.equal(rolloutCall(f.rollout, WANT, { now: NOW, platform: 'win32', used }), null, 'cmd reads it as neither');
    f.call('exec_command', { cmd: `'Parser rewrite' | py ${RT}`, shell: 'C:\\Program Files\\PowerShell\\7\\pwsh.exe', login: false }, 1000, 'call_pwsh');
    assert.deepEqual(rolloutCall(f.rollout, WANT, { now: NOW, platform: 'linux', used }), { id: 'call_pwsh', at: NOW - 1000, typedAt: 0 },
      'PowerShell named by its path, on any platform');
  } finally { f.done(); }
});

test('rolloutCall: Codex\'s shell_command runs its command string in the user\'s default shell, PowerShell on Windows and a POSIX shell elsewhere', () => {
  const f = files();
  try {
    const at = (platform) => rolloutCall(f.rollout, WANT, { now: NOW, platform });
    f.call('shell_command', { command: `${P} <<'EOF'\nParser rewrite\nEOF`, workdir: '/work' }, 2000, 'call_sh');
    assert.deepEqual(at('linux'), { id: 'call_sh', at: NOW - 2000, typedAt: 0 }, 'a heredoc in a POSIX shell');
    assert.deepEqual(at('darwin'), { id: 'call_sh', at: NOW - 2000, typedAt: 0 });
    fs.writeFileSync(f.rollout, '');
    f.call('shell_command', { command: `$OutputEncoding = [Text.UTF8Encoding]::new($false)\n@'\nParser rewrite\n'@ | py -3 "${RT}"`, workdir: 'C:\\work' }, 1000, 'call_ps');
    assert.deepEqual(at('win32'), { id: 'call_ps', at: NOW - 1000, typedAt: 0 }, 'a here-string piped into retitle.py in PowerShell');
    assert.equal(at('linux'), null, 'a POSIX shell reads no here-string');
  } finally { f.done(); }
});

test('rolloutCall: a command list that starts PowerShell with -Command gives its script, read as PowerShell', () => {
  const f = files();
  try {
    const script = `@'\nParser rewrite\n'@ | py ${RT}`;
    const lists = [
      ['powershell.exe', '-Command', script],
      ['pwsh', '-NoProfile', '-Command', script],
      ['C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', '-NoLogo', '-NoProfile', '-command', script],
      ['PowerShell.exe', '-c', `'Parser rewrite' | py ${RT}`],
    ];
    lists.forEach((command, i) => {
      f.call('shell', { command, workdir: 'C:\\work' }, 1000 + i, `call_list${i}`);
      assert.deepEqual(rolloutCall(f.rollout, WANT, { now: NOW, platform: 'linux' }), { id: `call_list${i}`, at: NOW - 1000 - i, typedAt: 0 }, JSON.stringify(command));
      fs.writeFileSync(f.rollout, '');
    });
    f.call('exec_command', { cmd: ['powershell.exe', '-Command', script] }, 900, 'call_cmdlist');
    assert.deepEqual(rolloutCall(f.rollout, WANT, { now: NOW, platform: 'win32' }), { id: 'call_cmdlist', at: NOW - 900, typedAt: 0 }, 'exec_command with a list');
    fs.writeFileSync(f.rollout, '');
    const refused = [
      ['powershell.exe', '-ExecutionPolicy', 'Bypass', '-Command', script],
      ['powershell.exe', '-Command', script, 'extra'],
      ['powershell.exe', '-File', 'retitle.ps1'],
      ['cmd.exe', '/c', script],
    ];
    refused.forEach((command, i) => f.call('shell', { command }, 800 - i, `call_no${i}`));
    assert.equal(rolloutCall(f.rollout, WANT, { now: NOW, platform: 'win32' }), null, 'an option Codex does not take, words after the script, no -Command, another shell');
  } finally { f.done(); }
});

test('a Codex conversation no window shows on Windows is renamed from an exec_command call in PowerShell', async () => {
  const f = files();
  const plans = path.join(f.dir, 'plans');
  fs.mkdirSync(path.join(plans, 'retitle'), { recursive: true });
  const clock = { at: NOW };
  const renamed = [];
  const r = createRetitles({
    engine: 'codex', platform: 'win32', dir: () => plans, ids: () => [], records: createTitleRecords({ dir: () => plans, now: () => clock.at }),
    confirmMs: 50, pollMs: 60000, now: () => clock.at, ranRetries: [], rename: async (id, t) => { renamed.push([id, t]); }, rolloutOf: () => f.rollout,
  });
  try {
    f.call('exec_command', { cmd: `@'\nShell title\n'@ | py -3 C:\\Users\\dev\\.codex\\plugins\\cache\\agent-tower\\agent-work-plan\\1.0.0\\hooks\\retitle.py` }, 2000);
    fs.writeFileSync(path.join(plans, 'retitle', `${KEY}.json`),
      JSON.stringify({ format: 1, key: KEY, agent: 'Codex', sessionId: T, title: 'Shell title', at: clock.at, via: 'command' }));
    await r.take(`${KEY}.json`);
    clock.at += OTHERS_WAIT_MS;
    await r.take(`${KEY}.json`);
    const answer = JSON.parse(fs.readFileSync(path.join(plans, 'retitle', `${KEY}.result.json`), 'utf8'));
    assert.deepEqual([answer.outcome, renamed], ['done', [[T, 'Shell title']]]);
  } finally { r.dispose(); f.done(); }
});

test('rolloutCall on a POSIX system gives the results it gave before PowerShell was known', () => {
  /* What each call gave before, on Linux: matched (true) or not. */
  const forms = [
    ['exec_command', { cmd: ['bash', '-lc', `${P} <<'EOF'\nParser rewrite\nEOF`] }, true],
    ['exec_command', { cmd: `${P} <<'EOF'\nParser rewrite\nEOF` }, true],
    ['exec_command', { cmd: `${P} <<'EOF'\nParser rewrite\nEOF`, shell: 'bash', login: true }, true],
    ['shell', { command: ['bash', '-lc', `${P} <<'EOF'\nParser rewrite\nEOF`] }, true],
    ['shell', { command: ['/bin/zsh', '-c', `${P} <<'EOF'\nParser rewrite\nEOF`] }, true],
    ['exec_command', { cmd: `@'\nParser rewrite\n'@ | py ${RT}` }, false],
  ];
  for (const [name, args, matched] of forms) {
    const f = files();
    try {
      f.call(name, args, 1000, 'call_posix');
      const got = rolloutCall(f.rollout, WANT, { now: NOW, platform: 'linux' });
      assert.deepEqual(got, matched ? { id: 'call_posix', at: NOW - 1000, typedAt: 0 } : null, `${name} ${JSON.stringify(args)}`);
    } finally { f.done(); }
  }
});

test('the PowerShell form the Claude Code plugin\'s rename skill teaches is one the window reads, its placeholder filled in', () => {
  const skill = fs.readFileSync(path.join(__dirname, '..', '..', 'claude-plugin', 'agent-work-plan', 'skills', 'retitle', 'SKILL.md'), 'utf8');
  const plugin = 'C:\\Users\\dev\\.claude\\plugins\\cache\\agent-tower\\agent-work-plan\\1.0.0';
  const blocks = [...skill.matchAll(/^```powershell\n([\s\S]*?)^```$/gm)].map((m) => m[1].replace(/<plugin folder>/g, plugin));
  assert.equal(blocks.length, 1);
  assert.deepEqual(commandCalls(blocks[0], PS), title('New title'));
  assert.deepEqual(commandCalls(blocks[0].replace('retitle.js"', 'retitle.js" --asked'), PS), title('New title', true), '--asked after the script path');
});
