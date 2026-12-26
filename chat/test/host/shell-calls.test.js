// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * src/host/shell-calls.js: the requests a Claude Code conversation's Bash command writes with message.py send and
 * steward-relay.py, read back as those scripts read their arguments and standard input. Then the two checks
 * (src/host/messages.js, src/host/supervise.js) confirming a Claude Code conversation's requests from its commands, and
 * a Codex conversation's from the work plan server's tools.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { lineWords, messageSends, relayRequest, relayRequests } = require('../../src/host/shell-calls');
const { createMessageChecks } = require('../../src/host/messages');
const { createSuperviseChecks } = require('../../src/host/supervise');

const RELAY = 'python3 "$HOME/.claude/plugins/marketplaces/agent-tower/agent-work-plan/hooks/steward-relay.py"';
const MESSAGE = 'python3 ~/.claude/plugins/marketplaces/agent-tower/agent-work-plan/hooks/message.py';
const CX = 'codex:0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a61';
const OC = 'opencode:ses_0000000000TARGET00000001';
const CC = '3f2b6c1e-0000-4000-8000-0000000000cc';
/* OC as steward_table.managed_id() gives it: with OpenCode's id in use. */
const OC_KEY = `${require('../../../src/source-ids').canonical('opencode')}:ses_0000000000TARGET00000001`;

test('shell words: quotes, backslashes, operators and here-document delimiters', () => {
  assert.deepEqual(lineWords(`a 'b c' "d \\"e\\"" f\\ g`).segments, [['a', 'b c', 'd "e"', 'f g']]);
  assert.deepEqual(lineWords("cd /x && run one | two; three 2>&1 >/dev/null").segments, [['cd', '/x'], ['run', 'one'], ['two'], ['three']]);
  const h = lineWords("cat <<'EOF' | run --model ''");
  assert.deepEqual(h.segments, [['cat'], ['run', '--model', '']]);
  assert.deepEqual(h.heredocs, [{ delimiter: 'EOF', quoted: true, strip: false }]);
  assert.equal(lineWords("echo 'open"), null, 'an unclosed quote is not read');
});

test('message.py send: the recipient and the text the script reads, here-document or pipe', () => {
  assert.deepEqual(messageSends(`${MESSAGE} send --to ${CX} <<'EOF'\nRun the tests.\n\nThen report.\nEOF`),
    [{ to: CX, text: 'Run the tests.\n\nThen report.' }]);
  assert.deepEqual(messageSends(`${MESSAGE} send --to "${OC}" <<EOF\nplain words\nEOF`), [{ to: OC, text: 'plain words' }]);
  assert.deepEqual(messageSends(`printf 'hi' | ${MESSAGE} send --to ${CX}`), [{ to: CX, text: null }], 'from a pipe the text is unknown');
  assert.deepEqual(messageSends(`${MESSAGE} send --to ${CX} <<EOF\ncost $5\nEOF`), [], 'a body the shell would expand');
  assert.deepEqual(messageSends(`${MESSAGE} list`), []);
  assert.deepEqual(messageSends(`${MESSAGE} send --to ${CX} extra <<'EOF'\nx\nEOF`), [], 'wrongly used');
  assert.deepEqual(messageSends(`echo message.py send --to ${CX}`), [], 'the script is not run');
});

test('steward-relay.py: the request each form writes through supervising.py', () => {
  const r = (cmd) => relayRequests(cmd);
  assert.deepEqual(r(`${RELAY} ${CX} <<'EOF'\n  Run the tests.\nEOF`), [{ kind: 'relay', text: 'Run the tests.', fields: { to: CX, action: 'send', asked: false } }]);
  assert.deepEqual(r(`${RELAY} --rename ${CX} <<'EOF'\nRelease checks\nEOF`), [{ kind: 'relay', text: 'Release checks', fields: { to: CX, action: 'rename', asked: false } }]);
  assert.deepEqual(r(`${RELAY} --rename ${CX} --said-at "2026-01-15 09:30:00 UTC" <<'EOF'\nRelease checks\nEOF`),
    [{ kind: 'relay', text: 'Release checks', fields: { to: CX, action: 'rename', asked: true } }]);
  assert.deepEqual(r(`${RELAY} --take ${OC}`), [{ kind: 'manage', text: '', fields: { op: 'take', key: OC, value: '' } }]);
  assert.deepEqual(r(`${RELAY} --drop <<'EOF'\n  Docs   pass \nEOF`), [{ kind: 'manage', text: '', fields: { op: 'drop', key: 'Docs pass', value: '' } }]);
  assert.deepEqual(r(`${RELAY} --all on`), [{ kind: 'manage', text: '', fields: { op: 'all', key: '', value: 'on' } }]);
  assert.deepEqual(r(`${RELAY} --new off /data/dir`), [{ kind: 'manage', text: '', fields: { op: 'new', key: '', value: 'off' } }]);
  assert.deepEqual(r(`${RELAY} --take-lead ${CX} --ask`), [{ kind: 'take-lead', text: '', fields: { key: CX, ask: true } }]);
  assert.deepEqual(r(`${RELAY} --take-lead ${CX}`), [{ kind: 'take-lead', text: '', fields: { key: CX, ask: false } }]);
  assert.deepEqual(r(`${RELAY} --hand-over ${CX} <<'EOF'\nOver to the release supervisor.\nEOF`), [{ kind: 'hand-over', text: 'Over to the release supervisor.', fields: { key: CX } }]);
  assert.deepEqual(r(`${RELAY} --model ${CX} '' --effort high --said-at "2026-01-15 09:30:00 UTC"`), [{ kind: 'model', text: '', fields: { key: CX, model: '', effort: 'high' } }]);
  assert.deepEqual(r(`${RELAY} --model ${CC} sonnet --said-at 1760000000000 /data/dir`), [{ kind: 'model', text: '', fields: { key: CC, model: 'sonnet', effort: '' } }]);
  assert.deepEqual(r(`${RELAY} --model ${CX} --effort high --said-at "2026-01-15 09:30:00 UTC" /data/dir`), [{ kind: 'model', text: '', fields: { key: CX, model: '', effort: 'high' } }],
    'with no model, --effort alone changes the effort only, as an empty model does');
});

test('steward-relay.py: close, open, resume and handoff, which the script writes itself', () => {
  const r = (cmd) => relayRequests(cmd);
  assert.deepEqual(r(`${RELAY} --close ${CX}`), [{ kind: 'close', text: '', fields: { to: CX, confirmed: false } }]);
  assert.deepEqual(r(`${RELAY} --close --confirmed ${CC} /data/dir`), [{ kind: 'close', text: '', fields: { to: CC, confirmed: true } }]);
  assert.deepEqual(r(`${RELAY} --open /work/app --temp <<'EOF'\nLook at the logs.\nEOF`), [{ kind: 'open', text: 'Look at the logs.', fields: { folder: '/work/app', temp: true } }]);
  assert.deepEqual(r(`${RELAY} --resume ${CX}`), [{ kind: 'resume', text: '', fields: { to: CX } }], 'a resume without a message');
  assert.deepEqual(r(`${RELAY} --resume ${CX} <<'EOF'\nCarry on.\nEOF`), [{ kind: 'resume', text: 'Carry on.', fields: { to: CX } }]);
  assert.deepEqual(r(`${RELAY} --handoff <<'EOF'\nThis belongs to the docs.\nEOF`), [{ kind: 'handoff', text: 'This belongs to the docs.', fields: {} }]);
  assert.deepEqual(r(`${RELAY} --open relative <<'EOF'\nx\nEOF`), [], 'a folder that is not absolute');
  assert.deepEqual(r(`${RELAY} --confirmed ${CX} <<'EOF'\nx\nEOF`), [], '--confirmed without --close');
});

test('steward-relay.py: draft and archive, with the conversations named as the script reads their keys', () => {
  const r = (cmd) => relayRequests(cmd);
  const up = CC.toUpperCase();
  assert.deepEqual(r(`${RELAY} --draft ${CX} 2.1 <<'EOF'\n  Use option B.\nEOF`), [{ kind: 'draft', text: 'Use option B.', fields: { to: CX, row: '2.1' } }]);
  assert.deepEqual(r(`${RELAY} --draft ${up} 3 /data/dir <<'EOF'\nYes.\nEOF`), [{ kind: 'draft', text: 'Yes.', fields: { to: CC, row: '3' } }],
    'an id in upper case, and the data directory');
  assert.deepEqual(r(`${RELAY} --archive ${CX} ${up} opencode-plus:ses_0000000000TARGET00000001 ${CX}`),
    [{ kind: 'archive', text: '', fields: { ids: `${CX} ${CC} ${OC_KEY}` } }], 'keys in their form in use, each once');
  assert.deepEqual(r(`${RELAY} --archive ${CC} /data/dir`), [{ kind: 'archive', text: '', fields: { ids: CC } }]);
  assert.deepEqual(r(`${RELAY} --archive <<'EOF'\n${CC}\n${CX}\nEOF`), [{ kind: 'archive', text: '', fields: { ids: `${CC} ${CX}` } }], 'named on standard input');
  for (const args of [['--draft', CX], ['--draft', CX, 'two'], ['--draft', 'Docs pass', '2'], ['--draft', CX, '2', '/a', '/b'], ['--archive'],
    ['--archive', 'Docs pass'], ['--archive', CX, '--close'], ['--archive', CX, '--confirmed']]) {
    assert.equal(relayRequest(args, 'text\n'), null, args.join(' '));
  }
  assert.equal(relayRequest(['--archive'], null), null, 'nothing named, and standard input from elsewhere');
});

test('steward-relay.py --transfer: the conversation they move to, the ones it names, and with --auto the reason', () => {
  const ID = 'abc12345-0000-4000-8000-000000000001';
  assert.deepEqual(relayRequest(['--transfer', CC, CX, ID, '--said-at', '1700000000000'], 'text\n'),
    { kind: 'transfer', text: '', fields: { to: CC, ids: `${CX} ${ID}`, auto: false } }, 'the user asked for it');
  assert.deepEqual(relayRequest(['--transfer', CC, '--auto', CX], 'Too many to lead\n'),
    { kind: 'transfer', text: 'Too many to lead', fields: { to: CC, ids: CX, auto: true } }, 'on its own, with its reason');
});

test('steward-relay.py: forms that write no such request, or that the script refuses', () => {
  for (const args of [
    ['--handoff', CX],
    ['--windows'], ['--suggest-title', CX], ['--transfer', CC], ['--transfer', '--auto', CX],
    ['--model', CX, 'sonnet'], ['--model', CX, '--said-at', '1'], ['--model', CX, '--effort', 'high'],
    ['--rename', '--take', CX], ['--all', 'maybe'], ['--ask', CX], [CX, '--said-at', 'x'],
    [CX, '/a', '/b'],
  ]) assert.equal(relayRequest(args, 'text\n'), null, args.join(' '));
  assert.equal(relayRequest([CX], undefined), null, 'a here-document the shell would expand');
  assert.deepEqual(relayRequest([CX], null), { kind: 'relay', text: null, fields: { to: CX, action: 'send', asked: false } }, 'text from a pipe');
});

test('steward-relay.py behind timeout or nice with their options, but not through a variable', () => {
  const r = (cmd) => relayRequests(cmd);
  const close = [{ kind: 'close', text: '', fields: { to: CX, confirmed: false } }];
  for (const wrap of ['timeout 60', 'timeout 1.5m', 'timeout -k 5 30s', 'timeout -k5 --signal=KILL 30', 'timeout --signal TERM --preserve-status 10',
    'nice', 'nice -n 10', 'nice -n10', 'nice -n -5', 'nice --adjustment=5', 'nice -10', 'nice -n 19 timeout 60', 'timeout 60 nice -n 5',
    'env A=1 nice -n 10']) {
    assert.deepEqual(r(`${wrap} ${RELAY} --close ${CX}`), close, wrap);
  }
  assert.deepEqual(r(`timeout 60 /opt/plugin/hooks/steward-relay.py --close ${CX}`), close, 'the script run without python');
  for (const wrap of ['timeout', 'timeout -k 5', 'timeout soon', 'nice -n', 'nice -n ten', 'nice -x', 'nohup']) {
    assert.deepEqual(r(`${wrap} ${RELAY} --close ${CX}`), [], `${wrap}: a wrapper it does not know, or one that would refuse`);
  }
  assert.deepEqual(r(`R="$HOME/.claude/plugins/marketplaces/agent-tower/agent-work-plan/hooks/steward-relay.py"\npython3 "$R" --close ${CX}`), [],
    'the script path in a variable');
  assert.deepEqual(r(`R=/opt/plugin/hooks/steward-relay.py; timeout 60 python3 $R --close ${CX}`), [], 'the same behind timeout');
});

/* A conversation that reports tool calls as the engines do. */
function conversation() {
  const listeners = new Set();
  let n = 0;
  return {
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    emit(ev) { for (const fn of [...listeners]) fn(ev); },
    call(name, input) { this.emit({ type: 'toolCall', id: `c${++n}`, name, input }); },
  };
}

function setup(make, engine, id) {
  const clock = { at: 10 * 60 * 1000 };
  const checks = make({ now: () => clock.at, confirmMs: 0, pollMs: 5, isOpen: () => true, engineOf: () => engine });
  const conv = conversation();
  checks.track(id, conv);
  return { clock, checks, conv };
}

test('a Claude Code conversation sends with message.py send from its Bash tool, not with a tool or a subagent', async () => {
  const t = setup(createMessageChecks, 'claude', CC);
  const at = () => t.clock.at;
  t.conv.call('Bash', { command: `${MESSAGE} send --to ${CX} <<'EOF'\nRun the tests.\nEOF` });
  assert.equal(await t.checks.madeRequest(CC, 'send', 'Run the tests.', { to: CX, at: at(), via: 'tool' }), false, 'not with a tool');
  assert.equal(await t.checks.madeRequest(CC, 'send', 'Run the tests!', { to: CX, at: at(), via: 'command' }), false, 'other text');
  assert.equal(await t.checks.madeRequest(CC, 'send', 'Run the tests.', { to: OC, at: at(), via: 'command' }), false, 'other recipient');
  assert.equal(await t.checks.madeRequest(CC, 'send', 'Run the tests.', { to: CX, at: at(), via: 'command' }), true);
  assert.equal(await t.checks.madeRequest(CC, 'send', 'Run the tests.', { to: CX, at: at(), via: 'command' }), false, 'each call confirms one request');
  /* The call waited four minutes at its permission prompt before the script wrote the request. */
  t.conv.call('Bash', { command: `${MESSAGE} send --to ${CX} <<'EOF'\nAgain.\nEOF` });
  t.clock.at += 4 * 60 * 1000;
  assert.equal(await t.checks.madeRequest(CC, 'send', 'Again.', { to: CX, at: at(), via: 'command' }), true);
  t.conv.call('message_conversation', { to: CX, text: 'By tool.' });
  assert.equal(await t.checks.madeRequest(CC, 'send', 'By tool.', { to: CX, at: at(), via: 'tool' }), false, 'a tool of that name');
  t.conv.emit({ type: 'subagent', childId: 'a1', event: { type: 'toolCall', id: 's1', name: 'Bash', input: { command: `${MESSAGE} send --to ${CX} <<'EOF'\nFrom a subagent.\nEOF` } } });
  assert.equal(await t.checks.madeRequest(CC, 'send', 'From a subagent.', { to: CX, at: at(), via: 'command' }), false, 'a subagent\'s call');
  t.conv.call('Bash', { command: `printf 'Piped words.' | ${MESSAGE} send --to ${CX}` });
  assert.equal(await t.checks.madeRequest(CC, 'send', 'Piped words.', { to: CX, at: at(), via: 'command' }), true, 'piped text the command contains');
});

test('a Codex conversation sends with the work plan server\'s tool, not with a shell command or another server\'s tool', async () => {
  const t = setup(createMessageChecks, 'codex', 'th-1');
  const at = () => t.clock.at;
  t.conv.call('other_message_conversation', { to: CC, text: 'x' });
  assert.equal(await t.checks.madeRequest('th-1', 'send', 'x', { to: CC, at: at(), via: 'tool' }), false);
  t.conv.call('shell', { command: `${MESSAGE} send --to ${CC} <<'EOF'\ny\nEOF` });
  assert.equal(await t.checks.madeRequest('th-1', 'send', 'y', { to: CC, at: at(), via: 'command' }), false);
  t.conv.call('work_plan_message_conversation', { to: ` ${CC} `, text: 'z' });
  assert.equal(await t.checks.madeRequest('th-1', 'send', 'z', { to: CC, at: at(), via: 'tool' }), true);
});

test('a Claude Code supervisor\'s steward-relay.py commands confirm the requests supervising.py writes for them', async () => {
  const t = setup(createSuperviseChecks, 'claude', CC);
  const ask = (kind, text, details) => t.checks.madeRequest(CC, kind, text, { ...details, at: t.clock.at, via: 'command' });
  t.conv.call('Bash', { command: `cd /w && ${RELAY} ${CX} <<'EOF'\nRun the tests.\nEOF\n${RELAY} --take-lead ${OC} --ask` });
  assert.equal(await ask('relay', 'Run the tests.', { to: CX, action: 'rename', asked: false }), false, 'another action');
  assert.equal(await ask('relay', 'Run the tests.', { to: CX, action: 'send', asked: false }), true);
  assert.equal(await ask('take-lead', '', { key: OC, ask: false }), false, 'without --ask');
  assert.equal(await ask('take-lead', '', { key: OC, ask: true }), true, 'the second command of the call');
  assert.equal(await t.checks.madeRequest(CC, 'take-lead', '', { key: OC, ask: true, at: t.clock.at, via: 'tool' }), false, 'not with a tool');
  t.conv.call('Bash', { command: `${RELAY} --model ${CX} gpt-5 --effort high --said-at 1760000000000` });
  assert.equal(await ask('model', '', { key: CX, model: 'gpt-5', effort: 'medium' }), false);
  assert.equal(await ask('model', '', { key: CX, model: 'gpt-5', effort: 'high' }), true);
  t.conv.call('Bash', { command: `${RELAY} --model ${CX} --effort low --said-at 1760000000000` });
  assert.equal(await ask('model', '', { key: CX, model: '', effort: 'low' }), true, 'the effort only, with no model given');
  t.conv.call('Bash', { command: `${RELAY} --close ${CX}` });
  assert.equal(await ask('relay', '', { to: CX, action: 'send', asked: false }), false, '--close is not a relay');
  assert.equal(await ask('close', '', { to: CX, confirmed: true }), false, 'a close without --confirmed is not a confirmed one');
  assert.equal(await ask('close', '', { to: CX, confirmed: false }), true, 'a close');
  t.conv.call('Bash', { command: `${RELAY} --handoff <<'EOF'\nThis belongs to the docs.\nEOF\n${RELAY} --open /work/app <<'EOF'\nLook at the logs.\nEOF` });
  assert.equal(await ask('handoff', 'This belongs to the docs.', {}), true, 'a handoff');
  assert.equal(await ask('open', 'Look at the logs.', { folder: '/work/app', temp: false }), true, 'an open');
  assert.equal(await t.checks.madeRequest(CC, 'resume', '', { to: CX, at: t.clock.at, via: 'tool' }), false, 'a resume is never a tool\'s');
  t.conv.call('Bash', { command: `${RELAY} --draft ${CX} 2 <<'EOF'\nUse option B.\nEOF\n${RELAY} --archive ${OC} ${CX}` });
  assert.equal(await ask('draft', 'Use option B.', { to: CX, row: '3' }), false, 'a draft for another row');
  assert.equal(await ask('draft', 'Use option B.', { to: CX, row: '2' }), true, 'a draft');
  assert.equal(await ask('archive', '', { ids: `${CX} ${OC_KEY}` }), false, 'the conversations in another order');
  assert.equal(await ask('archive', '', { ids: `${OC_KEY} ${CX}` }), true, 'an archive');
});

test('a command that waited at its permission prompt counts from the moment it was allowed; a denied one counts for nothing', async () => {
  for (const [make, kind, command, text, details] of [
    [createMessageChecks, 'send', `${MESSAGE} send --to ${CX} <<'EOF'\nRun the tests.\nEOF`, 'Run the tests.', { to: CX }],
    [createSuperviseChecks, 'relay', `${RELAY} ${CX} <<'EOF'\nRun the tests.\nEOF`, 'Run the tests.', { to: CX, action: 'send', asked: false }],
  ]) {
    const t = setup(make, 'claude', CC);
    const ask = () => t.checks.madeRequest(CC, kind, text, { ...details, at: t.clock.at, via: 'command' });
    const late = (id, decision) => {
      t.conv.emit({ type: 'toolCall', id, name: 'Bash', input: { command } });
      t.conv.emit({ type: 'permission', requestId: `r-${id}`, toolId: id, request: {} });
      t.clock.at += 20 * 60 * 1000;
      /* Another command meanwhile, which drops what is too old to count. */
      t.conv.call('Bash', { command: `${MESSAGE} list` });
      t.conv.emit({ type: 'permissionSettled', requestId: `r-${id}`, decision });
    };
    late('b1', 'allowOnce');
    assert.equal(await ask(), true, `${kind}: allowed twenty minutes after the call, the request it writes then is confirmed`);
    late('b2', 'deny');
    assert.equal(await ask(), false, `${kind}: denied, the call writes nothing and confirms nothing`);
    t.conv.call('Bash', { command });
    t.conv.emit({ type: 'permission', requestId: 'r-sub', toolId: 'c-none', request: {}, subagent: { childId: 'a1', title: 'Helper' } });
    t.clock.at += 6 * 60 * 1000;
    assert.equal(await ask(), false, `${kind}: a call no permission named still counts from when it was seen`);
  }
});

test('a Codex supervisor\'s requests come from the work plan server\'s supervise tools', async () => {
  const t = setup(createSuperviseChecks, 'codex', 'th-2');
  t.conv.call('mcp_supervise_relay', { to: CC, text: 'x' });
  t.conv.call('work_plan_supervise_relay', { to: OC, text: 'Go on.' });
  assert.equal(await t.checks.madeRequest('th-2', 'relay', 'x', { to: CC, action: 'send', asked: false, at: t.clock.at, via: 'tool' }), false);
  assert.equal(await t.checks.madeRequest('th-2', 'relay', 'Go on.', { to: OC, action: 'send', asked: false, at: t.clock.at, via: 'tool' }), true);
  t.conv.call('work_plan_supervise_model', { key: CC, model: 'opus' });
  assert.equal(await t.checks.madeRequest('th-2', 'model', '', { key: CC, model: 'opus', effort: '', at: t.clock.at, via: 'tool' }), true);
});
