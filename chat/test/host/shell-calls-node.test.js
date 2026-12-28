// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * src/host/shell-calls.js and src/host/retitle.js reading a command that runs a shared script through a Node program:
 * Agent Tower's launcher (src/node-launcher.js), <home>/.agent-tower/bin/run-node <hooks>/<script>.js on Linux and
 * macOS and run-node.cmd on Windows, node, or on Windows the program the launcher recorded, the program being the
 * command's and the script its first argument. A script.py run by Python is read as before, for a conversation that
 * started before the scripts became JavaScript. Only those two pairs count: script.js run by Python or as the program
 * itself, and script.py run by a Node program, run nothing these checks know.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { messageSends, relayRequests, scriptRuns, lineScript } = require('../../src/host/shell-calls');
const { createMessageChecks } = require('../../src/host/messages');
const { createSuperviseChecks } = require('../../src/host/supervise');
const { commandCalls, transcriptCall, rolloutCall } = require('../../src/host/retitle');
const { shlexJoin } = require('../../../test/fake-codex/command-line');

const CX = 'codex:0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a61';
const CC = '3f2b6c1e-0000-4000-8000-0000000000cc';
const AG = '7d1c0e2a-4b5f-4c6d-9e8f-0a1b2c3d4e5f';
const PS = 'powershell';

/* Linux and macOS: the launcher in the home folder, and the plugin's hooks. */
const RUN = '/home/dev/.agent-tower/bin/run-node';
const HOOKS = '/home/dev/.claude/plugins/marketplaces/agent-tower/agent-work-plan/hooks';
/* Windows: run-node.cmd, the launcher cmd.exe runs, with backslashes. */
const WIN_RUN = 'C:\\Users\\dev\\.agent-tower\\bin\\run-node.cmd';
const WIN_HOOKS = 'C:\\Users\\dev\\.claude\\plugins\\marketplaces\\agent-tower\\agent-work-plan\\hooks';

const sent = (text, to = CX) => [{ to, text }];
const doc = (cmd, body) => `${cmd} <<'EOF'\n${body}\nEOF`;
const relay = (text, to = CX) => [{ kind: 'relay', text, fields: { to, action: 'send', asked: false } }];
const close = (to = CX) => [{ kind: 'close', text: '', fields: { to, confirmed: false } }];
const title = (t, asked = false) => [{ title: t, asked, suggest: false }];

test('bash: message.js send run by the launcher, by its path, from the home folder, quoted, or behind nice and env', () => {
  const forms = [
    [`${RUN} ${HOOKS}/message.js send --to ${CX}`, 'Linux and macOS paths'],
    [`~/.agent-tower/bin/run-node ~/.claude/plugins/marketplaces/agent-tower/agent-work-plan/hooks/message.js send --to ${CX}`, 'from the home folder'],
    [`"$HOME/.agent-tower/bin/run-node" "$HOME/.claude/plugins/marketplaces/agent-tower/agent-work-plan/hooks/message.js" send --to ${CX}`, 'double quotes, $HOME'],
    [`'${RUN}' '${HOOKS}/message.js' send --to '${CX}'`, 'single quotes'],
    [`"${WIN_RUN}" "${WIN_HOOKS}\\message.js" send --to ${CX}`, 'run-node.cmd with Windows paths, quoted as bash keeps their backslashes'],
    [`C:/Users/dev/.agent-tower/bin/run-node.cmd C:/Users/dev/.claude/plugins/marketplaces/agent-tower/agent-work-plan/hooks/message.js send --to ${CX}`,
      'run-node.cmd with forward slashes'],
    [`nice -n 10 ${RUN} ${HOOKS}/message.js send --to ${CX}`, 'behind nice'],
    [`env LANG=C.UTF-8 ${RUN} ${HOOKS}/message.js send --to ${CX}`, 'behind env and an assignment'],
    [`cd /work && ${RUN} ${HOOKS}/message.js send --to ${CX}`, 'after another command'],
  ];
  for (const [cmd, what] of forms) assert.deepEqual(messageSends(doc(cmd, 'Run the tests.')), sent('Run the tests.'), what);
  assert.deepEqual(messageSends(`printf 'hi' | ${RUN} ${HOOKS}/message.js send --to ${CX}`), sent(null), 'from a pipe the text is unknown');
});

test('bash: message.py run by Python is read as before', () => {
  assert.deepEqual(messageSends(doc(`python3 ${HOOKS}/message.py send --to ${CX}`, 'Run the tests.')), sent('Run the tests.'));
  assert.deepEqual(messageSends(doc(`python3 'C:\\Users\\dev\\hooks\\message.py' send --to ${CX}`, 'quoted path')), sent('quoted path'));
  assert.deepEqual(messageSends(doc(`${HOOKS}/message.py send --to ${CX}`, 'run as a program')), sent('run as a program'));
});

test('bash: message.js run by node, by a node program by its path, or by the program the launcher recorded on Windows is read', () => {
  const forms = [
    [`node ${HOOKS}/message.js send --to ${CX}`, 'node on PATH'],
    [`/usr/bin/node ${HOOKS}/message.js send --to ${CX}`, 'a node program by its path'],
    [`"C:\\Program Files\\nodejs\\node.exe" "${WIN_HOOKS}\\message.js" send --to ${CX}`, 'node.exe'],
    [`ELECTRON_RUN_AS_NODE=1 'C:\\Program Files\\Microsoft VS Code\\Code.exe' '${WIN_HOOKS}\\message.js' send --to ${CX}`, 'VS Code\'s program run as Node'],
  ];
  for (const [cmd, what] of forms) assert.deepEqual(messageSends(doc(cmd, 'Run the tests.')), sent('Run the tests.'), what);
});

test('bash: message.js run by anything but a Node program, and message.py run by one, are not read', () => {
  const forms = [
    [`${HOOKS}/message.js send --to ${CX}`, 'the script as the program'],
    [`"C:\\Python312\\python.exe" "${WIN_HOOKS}\\message.js" send --to ${CX}`, 'message.js run by python.exe'],
    [`python3 ${HOOKS}/message.js send --to ${CX}`, 'message.js run by Python'],
    [`${RUN} ${HOOKS}/message.py send --to ${CX}`, 'message.py run by the launcher'],
    [`"${WIN_RUN}" "${WIN_HOOKS}\\message.py" send --to ${CX}`, 'message.py run by run-node.cmd'],
    [`${RUN} --require /tmp/x.js ${HOOKS}/message.js send --to ${CX}`, 'Node options between the launcher and the script'],
    [`/home/dev/.agent-tower/bin/my-run-node ${HOOKS}/message.js send --to ${CX}`, 'a program named otherwise'],
    [`/home/dev/.agent-tower/bin/run-node.sh ${HOOKS}/message.js send --to ${CX}`, 'run-node with another extension'],
    [`"$RUN_NODE" ${HOOKS}/message.js send --to ${CX}`, 'a launcher that is a variable'],
    [`echo ${RUN} ${HOOKS}/message.js send --to ${CX}`, 'the launcher is not run'],
    [`${RUN} ${HOOKS}/message.js.bak send --to ${CX}`, 'another script'],
    [`C:\\Users\\dev\\.agent-tower\\bin\\run-node.cmd ${WIN_HOOKS}\\message.js send --to ${CX}`, 'Windows paths without quotes, which bash reads otherwise'],
  ];
  for (const [cmd, what] of forms) assert.deepEqual(messageSends(doc(cmd, 'Run the tests.')), [], what);
});

test('PowerShell: the launcher with the call operator, quoted, with $env:, or as a bare path; message.py as before', () => {
  const forms = [
    [`'Run the tests.' | & '${WIN_RUN}' '${WIN_HOOKS}\\message.js' send --to ${CX}`, 'the call operator and single quotes'],
    [`'Run the tests.' | & "${WIN_RUN}" "${WIN_HOOKS}\\message.js" send --to '${CX}'`, 'double quotes'],
    [`'Run the tests.' | & "$env:USERPROFILE\\.agent-tower\\bin\\run-node.cmd" "${WIN_HOOKS}\\message.js" send --to ${CX}`, 'the launcher from $env:USERPROFILE'],
    [`'Run the tests.' | ${WIN_RUN} ${WIN_HOOKS}\\message.js send --to ${CX}`, 'a bare path'],
    [`@'\nRun the tests.\n'@ | & '${WIN_RUN}' '${WIN_HOOKS}\\message.js' send --to ${CX}`, 'a here-string'],
    [`'Run the tests.' | & '/home/dev/.agent-tower/bin/run-node' '${HOOKS}/message.js' send --to ${CX}`, 'PowerShell on Linux runs run-node'],
    [`'Run the tests.' | py -3 ${WIN_HOOKS}\\message.py send --to ${CX}`, 'message.py run by Python, as before'],
  ];
  for (const [cmd, what] of forms) assert.deepEqual(messageSends(cmd, PS), sent('Run the tests.'), what);
  assert.deepEqual(messageSends(`& '${WIN_RUN}' '${WIN_HOOKS}\\message.js' send --to ${CX}`, PS), sent(null), 'nothing piped in: the text is unknown');
  assert.deepEqual(messageSends(`'Run the tests.' | & 'C:\\Program Files\\nodejs\\node.exe' '${WIN_HOOKS}\\message.js' send --to ${CX}`, PS), sent('Run the tests.'), 'node.exe');
  assert.deepEqual(messageSends(`'Run the tests.' | node ${WIN_HOOKS}\\message.js send --to ${CX}`, PS), sent('Run the tests.'), 'node on PATH');
  const refused = [
    [`'x' | & '${WIN_HOOKS}\\message.js' send --to ${CX}`, 'the script as the program'],
    [`'x' | py -3 ${WIN_HOOKS}\\message.js send --to ${CX}`, 'message.js run by Python'],
    [`'x' | & '${WIN_RUN}' '${WIN_HOOKS}\\message.py' send --to ${CX}`, 'message.py run by the launcher'],
    [`'x' | & $launcher '${WIN_HOOKS}\\message.js' send --to ${CX}`, 'a launcher that is a variable'],
    [`'x' | & '${WIN_RUN}' --inspect '${WIN_HOOKS}\\message.js' send --to ${CX}`, 'a Node option before the script'],
  ];
  for (const [cmd, what] of refused) assert.deepEqual(messageSends(cmd, PS), [], what);
});

test('steward-relay.js: the requests it writes, read from the launcher\'s command as from steward-relay.py\'s', () => {
  assert.deepEqual(relayRequests(doc(`${RUN} ${HOOKS}/steward-relay.js ${CX}`, 'Run the tests.')), relay('Run the tests.'));
  assert.deepEqual(relayRequests(`~/.agent-tower/bin/run-node ~/.claude/plugins/x/hooks/steward-relay.js --close ${CX}`), close());
  assert.deepEqual(relayRequests(`"${WIN_RUN}" "${WIN_HOOKS}\\steward-relay.js" --close ${CX}`), close(), 'run-node.cmd from bash');
  assert.deepEqual(relayRequests(`'Run the tests.' | & '${WIN_RUN}' '${WIN_HOOKS}\\steward-relay.js' ${CX}`, PS), relay('Run the tests.'), 'PowerShell');
  assert.deepEqual(relayRequests(`python3 "$HOME/.claude/plugins/x/hooks/steward-relay.py" --close ${CX}`), close(), 'steward-relay.py, as before');
  assert.deepEqual(relayRequests(`node ${HOOKS}/steward-relay.js --close ${CX}`), close(), 'node on PATH');
  assert.deepEqual(relayRequests(`python3 ${HOOKS}/steward-relay.js --close ${CX}`), [], 'steward-relay.js run by Python');
  assert.deepEqual(relayRequests(`${RUN} ${HOOKS}/steward-relay.py --close ${CX}`), [], 'steward-relay.py run by the launcher');
  assert.deepEqual(relayRequests(`'x' | & '${WIN_RUN}' '${WIN_HOOKS}\\steward-relay.py' ${CX}`, PS), [], 'and in PowerShell');
  assert.deepEqual(scriptRuns(`'x' | & '${WIN_RUN}' '${WIN_HOOKS}\\steward-relay.js' ${CX}`, 'steward-relay', PS), [{ args: [CX], stdin: 'x\n' }]);
  assert.deepEqual(scriptRuns(`${RUN} ${HOOKS}/steward-relay.js --close ${CX}`, 'steward-relay'), [{ args: ['--close', CX], stdin: null }]);
});

function conversation() {
  const listeners = new Set();
  let n = 0;
  const emit = (ev) => { for (const fn of [...listeners]) fn(ev); };
  return { on(fn) { listeners.add(fn); return () => listeners.delete(fn); }, call(name, input) { emit({ type: 'toolCall', id: `c${++n}`, name, input }); } };
}
function setup(create, engine, id, platform) {
  const clock = { at: 10 * 60 * 1000 };
  const checks = create({ now: () => clock.at, confirmMs: 0, pollMs: 5, engineOf: () => engine, platform });
  const conv = conversation();
  checks.track(id, conv);
  return { checks, conv, at: () => clock.at };
}

test('a send and a supervisor\'s request are confirmed from the launcher\'s commands and from node\'s', async () => {
  const m = setup(createMessageChecks, 'claude', CC, 'linux');
  m.conv.call('Bash', { command: doc(`${RUN} ${HOOKS}/message.js send --to ${CX}`, 'Run the tests.') });
  assert.equal(await m.checks.madeRequest(CC, 'send', 'Run the tests.', { to: CX, at: m.at(), via: 'command' }), true, 'Claude Code\'s Bash tool');
  m.conv.call('Bash', { command: doc(`node ${HOOKS}/message.js send --to ${CX}`, 'Again.') });
  assert.equal(await m.checks.madeRequest(CC, 'send', 'Again.', { to: CX, at: m.at(), via: 'command' }), true, 'node on PATH');
  m.conv.call('PowerShell', { command: `'Ping' | & '${WIN_RUN}' '${WIN_HOOKS}\\message.js' send --to ${CX}` });
  assert.equal(await m.checks.madeRequest(CC, 'send', 'Ping', { to: CX, at: m.at(), via: 'command' }), true, 'Claude Code\'s PowerShell tool');
  const s = setup(createSuperviseChecks, 'antigravity', AG, 'win32');
  s.conv.call('run_command', { CommandLine: `@'\nRun the tests.\n'@ | & '${WIN_RUN}' '${WIN_HOOKS}\\steward-relay.js' ${CX}` });
  assert.equal(await s.checks.madeRequest(AG, 'relay', 'Run the tests.', { to: CX, action: 'send', asked: false, at: s.at(), via: 'command' }), true,
    'agy\'s run_command on Windows');
  s.conv.call('run_command', { CommandLine: `& '${WIN_RUN}' '${WIN_HOOKS}\\steward-relay.js' --close ${CX}` });
  assert.equal(await s.checks.madeRequest(AG, 'close', '', { to: CX, confirmed: false, at: s.at(), via: 'command' }), true, 'a close');
  s.conv.call('run_command', { CommandLine: `& node '${WIN_HOOKS}\\steward-relay.js' --close ${CX}` });
  assert.equal(await s.checks.madeRequest(AG, 'close', '', { to: CX, confirmed: false, at: s.at(), via: 'command' }), true, 'from node too');
});

test('retitle.js: a rename read from the launcher\'s command in bash, PowerShell and a Codex line, and retitle.py as before', () => {
  assert.deepEqual(commandCalls(doc(`${RUN} ${HOOKS}/retitle.js`, 'Parser rewrite')), title('Parser rewrite'));
  assert.deepEqual(commandCalls(doc(`${RUN} ${HOOKS}/retitle.js --asked`, 'Parser rewrite')), title('Parser rewrite', true));
  assert.deepEqual(commandCalls(doc(`"${WIN_RUN}" "${WIN_HOOKS}\\retitle.js"`, 'Parser rewrite')), title('Parser rewrite'), 'run-node.cmd from bash');
  assert.deepEqual(commandCalls(`'Parser rewrite' | & '${WIN_RUN}' '${WIN_HOOKS}\\retitle.js'`, PS), title('Parser rewrite'), 'PowerShell');
  assert.deepEqual(commandCalls(doc(`python3 ${HOOKS}/retitle.py`, 'Parser rewrite')), title('Parser rewrite'), 'retitle.py, as before');
  assert.deepEqual(commandCalls(`'Parser rewrite' | py -3 ${WIN_HOOKS}\\retitle.py`, PS), title('Parser rewrite'), 'and in PowerShell');
  const run = lineScript(shlexJoin(['/bin/bash', '-lc', doc(`${RUN} /home/dev/.codex/plugins/cache/agent-tower/agent-work-plan/1.0.0/hooks/retitle.js`, 'Parser rewrite')]));
  assert.deepEqual(commandCalls(run.text, run.dialect), title('Parser rewrite'), 'the line Codex reports, the script after bash -lc');
  assert.deepEqual(commandCalls(doc(`node ${HOOKS}/retitle.js`, 'Parser rewrite')), title('Parser rewrite'), 'node on PATH');
  assert.deepEqual(commandCalls(doc(`python3 ${HOOKS}/retitle.js`, 'Parser rewrite')), [], 'retitle.js run by Python');
  assert.deepEqual(commandCalls(doc(`${RUN} ${HOOKS}/retitle.py`, 'Parser rewrite')), [], 'retitle.py run by the launcher');
  assert.deepEqual(commandCalls(`'Parser rewrite' | & '${WIN_RUN}' '${WIN_HOOKS}\\retitle.py'`, PS), [], 'and in PowerShell');
});

test('retitle.js: a Claude Code transcript and a Codex rollout confirm a rename the launcher ran', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'retitle-node-'));
  const now = Date.UTC(2026, 11, 20, 8, 0);
  const at = new Date(now - 1000).toISOString();
  const want = { title: 'Parser rewrite', asked: false, suggest: false };
  try {
    const transcript = path.join(dir, `${CC}.jsonl`);
    const tool = (id, command) => fs.appendFileSync(transcript, `${JSON.stringify({ type: 'assistant', sessionId: CC, timestamp: at,
      message: { role: 'assistant', content: [{ type: 'tool_use', id, name: 'Bash', input: { command } }] } })}\n`);
    tool('toolu_py', doc(`python3 ${HOOKS}/retitle.js`, 'Parser rewrite'));
    assert.equal(transcriptCall(transcript, want, { now }), null, 'retitle.js run by Python');
    tool('toolu_run', doc(`${RUN} ${HOOKS}/retitle.js`, 'Parser rewrite'));
    assert.deepEqual(transcriptCall(transcript, want, { now }), { id: 'toolu_run', at: now - 1000, typedAt: 0 });
    const rollout = path.join(dir, 'rollout-2026-12-20T08-00-00-019a2b3c-0000-7000-8000-00000000a1b2.jsonl');
    const call = (id, args) => fs.appendFileSync(rollout, `${JSON.stringify({ timestamp: at, type: 'response_item',
      payload: { type: 'function_call', name: 'exec_command', arguments: JSON.stringify(args), call_id: id } })}\n`);
    call('call_py', { cmd: `'Parser rewrite' | python3 '${WIN_HOOKS}\\retitle.js'` });
    assert.equal(rolloutCall(rollout, want, { now, platform: 'win32' }), null, 'retitle.js run by Python');
    call('call_run', { cmd: `'Parser rewrite' | & '${WIN_RUN}' '${WIN_HOOKS}\\retitle.js'` });
    assert.deepEqual(rolloutCall(rollout, want, { now, platform: 'win32' }), { id: 'call_run', at: now - 1000, typedAt: 0 }, 'exec_command on Windows, in PowerShell');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
