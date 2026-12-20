// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A supervisor's --open and --resume with --tab or --show (src/host/supervise.js). steward-relay.py writes `tab: true`
 * or `show: true` into the request only when the command gave the flag, and Agent Tower passes those fields on in
 * `details`. The request is confirmed only by a command of the conversation's own that gave exactly the same flags:
 * a flag the command did not give, or one it gave that the request leaves out, refuses it, and so does any value but
 * true.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSuperviseChecks } = require('../../src/host/supervise');

const CC = '3f2b6c1e-0000-4000-8000-0000000000cc';
const M = '3f2b6c1e-0000-4000-8000-0000000000dd';
const RELAY = 'python3 /home/user/.agent-tower/marketplace/claude/agent-work-plan/hooks/steward-relay.py';
const FOLDER = '/home/user/projects/site';

function setup() {
  const clock = { at: 10 * 60 * 1000 };
  const checks = createSuperviseChecks({ now: () => clock.at, confirmMs: 0, pollMs: 5, engineOf: () => 'claude' });
  const listeners = new Set();
  let n = 0;
  checks.track(CC, { on(fn) { listeners.add(fn); return () => listeners.delete(fn); } });
  const bash = (command) => { for (const fn of [...listeners]) fn({ type: 'toolCall', id: `c${++n}`, name: 'Bash', input: { command } }); };
  return { clock, checks, bash };
}

const heredoc = (line, text) => `${line} <<'EOF'\n${text}\nEOF`;
const open = (t, details, text = 'Start here.') =>
  t.checks.madeRequest(CC, 'open', text, { folder: FOLDER, temp: false, ...details, at: t.clock.at, via: 'command' });
const resume = (t, details, text = 'Go on.') =>
  t.checks.madeRequest(CC, 'resume', text, { to: M, ...details, at: t.clock.at, via: 'command' });

test('an --open with --show or --tab is confirmed by the command that gave the flag, wherever the flag stands', async () => {
  for (const [args, flags] of [
    ['--open --show', { show: true }],
    ['--open --tab', { tab: true }],
    [`--open ${FOLDER} --show`, { show: true }],
    ['--open --tab --show', { tab: true, show: true }],
    ['--open', {}],
  ]) {
    const t = setup();
    const line = args.includes(FOLDER) ? `${RELAY} ${args}` : `${RELAY} ${args} ${FOLDER}`;
    t.bash(heredoc(line, 'Start here.'));
    assert.equal(await open(t, flags), true, args);
  }
});

test('a --resume with --show or --tab is confirmed the same way, with a message or without one', async () => {
  for (const [command, flags, text] of [
    [heredoc(`${RELAY} --resume --show ${M}`, 'Go on.'), { show: true }, 'Go on.'],
    [heredoc(`${RELAY} --resume ${M} --tab`, 'Go on.'), { tab: true }, 'Go on.'],
    [`${RELAY} --resume --show ${M} 2>&1 | tail -3`, { show: true }, ''],
    [`${RELAY} --resume ${M}`, {}, ''],
  ]) {
    const t = setup();
    t.bash(command);
    assert.equal(await resume(t, flags, text), true, command);
  }
});

test('the flags have to be the ones the command gave: none added, none left out, none swapped, and each only true', async () => {
  for (const [why, command, ask] of [
    ['--show the command did not give', heredoc(`${RELAY} --open ${FOLDER}`, 'Start here.'), (t) => open(t, { show: true })],
    ['--tab the command did not give', heredoc(`${RELAY} --open ${FOLDER}`, 'Start here.'), (t) => open(t, { tab: true })],
    ['--show the request leaves out', heredoc(`${RELAY} --open --show ${FOLDER}`, 'Start here.'), (t) => open(t, {})],
    ['--tab where the command gave --show', heredoc(`${RELAY} --open --show ${FOLDER}`, 'Start here.'), (t) => open(t, { tab: true })],
    ['one of the two the command gave', heredoc(`${RELAY} --open --tab --show ${FOLDER}`, 'Start here.'), (t) => open(t, { show: true })],
    ['show: false, a value the script never writes', heredoc(`${RELAY} --open ${FOLDER}`, 'Start here.'), (t) => open(t, { show: false })],
    ['show as the string "true"', heredoc(`${RELAY} --open --show ${FOLDER}`, 'Start here.'), (t) => open(t, { show: 'true' })],
    ['a field no request has', heredoc(`${RELAY} --open --show ${FOLDER}`, 'Start here.'), (t) => open(t, { show: true, front: true })],
    ['a resume with --show the command did not give', heredoc(`${RELAY} --resume ${M}`, 'Go on.'), (t) => resume(t, { show: true })],
    ['a resume with --tab the request leaves out', heredoc(`${RELAY} --resume --tab ${M}`, 'Go on.'), (t) => resume(t, {})],
    ['a resume of another conversation', heredoc(`${RELAY} --resume --show ${CC}`, 'Go on.'), (t) => resume(t, { show: true })],
    ['an open of another folder', heredoc(`${RELAY} --open --show /home/user/projects/other`, 'Start here.'), (t) => open(t, { show: true })],
    ['an open with another first message', heredoc(`${RELAY} --open --show ${FOLDER}`, 'Start there.'), (t) => open(t, { show: true })],
  ]) {
    const t = setup();
    t.bash(command);
    assert.equal(await ask(t), false, why);
  }
});

test('--tab and --show count for no other kind: a close with show is refused even after a close command', async () => {
  const t = setup();
  t.bash(`${RELAY} --close ${M}`);
  const details = { to: M, confirmed: false, at: t.clock.at, via: 'command' };
  assert.equal(await t.checks.madeRequest(CC, 'close', '', { ...details, show: true }), false, 'a close carrying show');
  assert.equal(await t.checks.madeRequest(CC, 'close', '', details), true, 'the close itself');
});
