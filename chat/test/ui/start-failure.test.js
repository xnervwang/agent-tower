// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for how a turn that failed because its agent's program could not be started reads on the page: an error of
 * kind 'notStarted' (src/contracts.js) shows its message alone, which says what happened and what to change, where an
 * error of the model keeps its label; how one whose program is not installed (kind 'notInstalled') reads the same, its
 * row carrying the marks that say so (notInstalled, engine) for the page; and how one whose program quit while it ran
 * is told of.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('../../src/ui/view-model');
const { ERROR_KINDS } = require('../../src/contracts');
const engine = require('../../../src/engines/contract');
const P = require('../../media/chat.js');

const NOT_FOUND = 'Claude Code was not found at /opt/claude/bin/claude. Install it, or set agentTower.chat.claude.channels to where it is.';

function ended(error, engine = 'claude') {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine }, 1);
  s = vm.reduce(s, { type: 'turnStart', turnId: 't1', at: 1 }, 1);
  s = vm.reduce(s, { type: 'userMessage', text: 'hello', at: 1 }, 1);
  return vm.reduce(s, { type: 'turnEnd', turnId: 't1', reason: 'error', error, at: 2 }, 2);
}
function failed(error, engine) {
  return ended(error, engine).items.filter((it) => it.kind === 'notice' || it.error).map((it) => it.text || vm.errorText(it.error)).filter(Boolean);
}

test('a program that could not be started is said without a label; an error of the model keeps its own', () => {
  assert.equal(vm.errorText({ kind: 'notStarted', message: NOT_FOUND }), NOT_FOUND);
  assert.equal(vm.errorText({ kind: 'unavailable', message: 'Overloaded' }), 'Model unavailable: Overloaded');
  assert.ok(failed({ kind: 'notStarted', message: NOT_FOUND }).some((t) => t === NOT_FOUND || t.endsWith(NOT_FOUND) && !/Model unavailable/.test(t)));
  assert.ok(!failed({ kind: 'notStarted', message: NOT_FOUND }).some((t) => /Model unavailable/.test(t)));
});

test('a program that quit while a turn ran is said without a label too', () => {
  const EXITED = 'Claude Code exited with code 1.';
  assert.equal(vm.errorText({ kind: 'exited', message: EXITED }), EXITED);
  assert.ok(failed({ kind: 'exited', message: EXITED }, 'codex').includes(EXITED), 'a Codex conversation says it in the log');
  assert.ok(!failed({ kind: 'exited', message: EXITED }, 'codex').some((t) => /Model unavailable/.test(t)));
});

test('a Claude Code or OpenCode program that quit while a turn ran is told of over the log until the next message, and in the log only by a grey line', () => {
  const s = ended({ kind: 'exited', message: 'Claude Code exited on SIGKILL.' });
  assert.deepEqual(failed({ kind: 'exited', message: 'Claude Code exited on SIGKILL.' }), ['Claude Code stopped unexpectedly before it replied.'],
    'no error in the log, only the grey line that ends the turn');
  assert.deepEqual(vm.head(s).exited, { at: 2, turn: 't1', by: 'SIGKILL', details: 'Error: Claude Code process terminated by signal SIGKILL.' },
    "Details opens to the Claude Code panel's sentence for that end");
  assert.equal(vm.head(ended({ kind: 'exited', message: 'Claude Code exited with code 1.' })).exited.by, 'exit code 1');
  assert.equal(vm.head(ended({ kind: 'exited', message: 'Error: out of memory' })).exited.by, '', 'what it printed names no signal');
  assert.equal(vm.head(ended({ kind: 'exited', message: 'gone', signal: 'SIGSEGV' })).exited.by, 'SIGSEGV', 'a signal the engine gives');
  assert.equal(vm.head(ended({ kind: 'exited', message: 'gone', exitCode: 2 })).exited.by, 'exit code 2', 'an exit code the engine gives');
  /* OpenCode's engine says its program quit in words of its own, as an error of no particular kind. */
  const oc = ended({ kind: 'unavailable', message: 'OpenCode exited (SIGKILL)' }, 'opencode');
  assert.equal(vm.head(oc).exited.by, 'SIGKILL');
  assert.equal(vm.head(ended({ kind: 'unavailable', message: 'OpenCode exited (code 3)' }, 'opencode')).exited.by, 'exit code 3');
  assert.equal(vm.head(ended({ kind: 'unavailable', message: 'OpenCode stopped' }, 'opencode')).exited.by, '');
  assert.equal(vm.head(ended({ kind: 'unavailable', message: 'Overloaded' }, 'opencode')).exited, null, 'a model error is not an exit');
  assert.equal(vm.head(ended({ kind: 'exited', message: 'x' }, 'codex')).exited, null, "a Codex conversation's exit stays a notice");
  const figures = s.items.find((it) => it.kind === 'figures');
  assert.equal(figures.reason, 'error', 'the turn still ends, as one that failed');
  /* The next message, the page's own or the agent's, or a turn starting takes the box away; a line the program gave the
     model does not. */
  assert.equal(vm.head(vm.reduce(s, { type: 'userMessage', text: 'go on', synthetic: true, at: 3 }, 3)).exited !== null, true);
  for (const ev of [{ type: 'userMessage', text: 'go on', at: 3 }, { type: 'turnStart', turnId: 't2', at: 3 }]) {
    assert.equal(vm.head(vm.reduce(s, ev, 3)).exited, null, ev.type);
  }
  assert.equal(vm.head(vm.reduce(s, { type: 'ui.sending', text: 'go on', at: 3 }, 3)).exited, null, 'a message the page sends');
});

test('the kinds are in both contracts', () => {
  for (const kind of ['notStarted', 'notInstalled', 'exited']) {
    assert.ok(ERROR_KINDS.includes(kind), kind);
    assert.ok(engine.ERROR_KINDS.includes(kind), kind);
  }
});

test('a program that is not installed reads as one that could not start, and its row carries both marks, whatever the engine', () => {
  const WORDS = 'The program was not found. Install it, or set where it is in the settings.';
  const rowOf = (error, eng) => ended(error, eng).items.find((it) => it.turnError);
  for (const eng of ['claude', 'opencode']) {
    const row = rowOf({ kind: 'notInstalled', notInstalled: true, engine: eng, message: WORDS }, eng);
    assert.deepEqual({ text: row.text, level: row.level, cause: row.cause, notInstalled: row.notInstalled, engine: row.engine },
      { text: WORDS, level: 'error', cause: 'notInstalled', notInstalled: true, engine: eng }, eng);
    const was = rowOf({ kind: 'notStarted', message: WORDS }, eng);
    assert.equal(row.text, was.text, `${eng}: the same words as a start that failed, with no label`);
    assert.deepEqual(P.errorWays(row), P.errorWays(was), `${eng}: and the same ways on under it`);
    assert.deepEqual(P.errorWays(row), ['logs'], `${eng}: Show logs`);
  }
  /* A Codex turn's row has no cause; the marks go with it all the same. */
  const cx = rowOf({ kind: 'notStarted', notInstalled: true, engine: 'codex', message: 'Codex is not installed.' }, 'codex');
  assert.deepEqual([cx.notInstalled, cx.engine, cx.cause], [true, 'codex', undefined]);
  assert.equal(rowOf({ kind: 'notInstalled', message: WORDS }, 'antigravity').notInstalled, true, 'an error of kind notInstalled marks its row even where the engine left the mark out');
  const plain = rowOf({ kind: 'notStarted', message: WORDS }, 'opencode');
  assert.deepEqual(['notInstalled' in plain, 'engine' in plain], [false, false], 'a start that failed for another reason has neither');
  assert.deepEqual(['notInstalled' in rowOf({ kind: 'notStarted', notInstalled: 'yes', engine: 7, message: WORDS }, 'opencode'), 'engine' in rowOf({ kind: 'notStarted', engine: 7, message: WORDS }, 'opencode')],
    [false, false], 'marks of the wrong type are left out');
});
