// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An Antigravity conversation sends a message (message.py send) and makes a supervisor's request (steward-relay.py) from
 * a shell command, as a Claude Code one does: agy names its shell tool run_command and the command line CommandLine,
 * and a call that reaches the page through ACP may carry the kind's name, bash, and the command as `command`. The
 * checks confirm such a request only from that call and only with `via` 'command'.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createMessageChecks } = require('../../src/host/messages');
const { createSuperviseChecks } = require('../../src/host/supervise');

const AG = '7d1c0e2a-4b5f-4c6d-9e8f-0a1b2c3d4e5f';
const CX = 'codex:0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a61';
const MESSAGE = 'python3 "$HOME/.gemini/config/plugins/agent-work-plan/hooks/message.py"';
const RELAY = 'python3 "$HOME/.gemini/config/plugins/agent-work-plan/hooks/steward-relay.py"';

function conversation() {
  const listeners = new Set();
  let n = 0;
  const emit = (ev) => { for (const fn of [...listeners]) fn(ev); };
  return {
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    call(name, input, id = `c${++n}`) { emit({ type: 'toolCall', id, name, input }); },
    emit,
  };
}

function setup(create) {
  const clock = { at: 10 * 60 * 1000 };
  const checks = create({ now: () => clock.at, confirmMs: 0, pollMs: 5, engineOf: () => 'antigravity' });
  const conv = conversation();
  checks.track(AG, conv);
  return { checks, conv, clock };
}

test("a message.py send run from agy's run_command confirms the message, through `command`", async () => {
  const t = setup(createMessageChecks);
  t.conv.call('run_command', { CommandLine: `${MESSAGE} send --to ${CX} <<'EOF'\nRun the tests.\nEOF`, WaitMsBeforeAsync: 5000 });
  assert.equal(await t.checks.madeRequest(AG, 'send', 'Run the tests.', { to: CX, at: t.clock.at, via: 'tool' }), false,
    'a request saying it came from a tool');
  assert.equal(await t.checks.madeRequest(AG, 'send', 'Run the tests.', { to: CX, at: t.clock.at, via: 'command' }), true);
});

test('so does the same command reported as a bash call with `command`, the shape an ACP tool call can take', async () => {
  const t = setup(createMessageChecks);
  t.conv.call('bash', { command: `${MESSAGE} send --to ${CX} <<'EOF'\nRebase first.\nEOF` });
  assert.equal(await t.checks.madeRequest(AG, 'send', 'Rebase first.', { to: CX, at: t.clock.at, via: 'command' }), true);
});

test("a message_conversation tool call does not stand for an Antigravity conversation's message", async () => {
  const t = setup(createMessageChecks);
  t.conv.call('message_conversation', { to: CX, text: 'Run the tests.' });
  assert.equal(await t.checks.madeRequest(AG, 'send', 'Run the tests.', { to: CX, at: t.clock.at, via: 'tool' }), false);
  assert.equal(await t.checks.madeRequest(AG, 'send', 'Run the tests.', { to: CX, at: t.clock.at, via: 'command' }), false);
});

test("a steward-relay.py command from run_command confirms the supervisor's request, through `command`", async () => {
  const t = setup(createSuperviseChecks);
  t.conv.call('run_command', { CommandLine: `${RELAY} ${CX} <<'EOF'\nRun the tests.\nEOF` });
  const details = { to: CX, action: 'send', asked: false, at: t.clock.at };
  assert.equal(await t.checks.madeRequest(AG, 'relay', 'Run the tests.', { ...details, via: 'tool' }), false, 'a request saying it came from a tool');
  assert.equal(await t.checks.madeRequest(AG, 'relay', 'Run the tests.', { ...details, via: 'command' }), true);
});

test('a run_command call that waited at its permission prompt counts from when it was allowed, as its permission names it by its call id', async () => {
  for (const [create, kind, command, details] of [
    [createMessageChecks, 'send', `${MESSAGE} send --to ${CX} <<'EOF'\nRun the tests.\nEOF`, { to: CX }],
    [createSuperviseChecks, 'relay', `${RELAY} ${CX} <<'EOF'\nRun the tests.\nEOF`, { to: CX, action: 'send', asked: false }],
  ]) {
    const t = setup(create);
    t.conv.call('run_command', { CommandLine: command }, 'toolu-agy-1');
    t.conv.emit({ type: 'permission', requestId: 'p1', toolId: 'toolu-agy-1', request: {} });
    t.clock.at += 6 * 60 * 1000;
    t.conv.emit({ type: 'permissionSettled', requestId: 'p1', decision: 'allowOnce' });
    assert.equal(await t.checks.madeRequest(AG, kind, 'Run the tests.', { ...details, at: t.clock.at, via: 'command' }), true,
      `${kind}: allowed six minutes after the call, the request it writes then is confirmed`);
  }
});

test('a supervise_relay tool call does not stand for an Antigravity supervisor\'s request', async () => {
  const t = setup(createSuperviseChecks);
  t.conv.call('supervise_relay', { to: CX, text: 'Run the tests.' });
  const details = { to: CX, action: 'send', asked: false, at: t.clock.at };
  assert.equal(await t.checks.madeRequest(AG, 'relay', 'Run the tests.', { ...details, via: 'tool' }), false);
});
