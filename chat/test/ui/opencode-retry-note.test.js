// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The working line while OpenCode retries a model call: the engine names why, as the Claude Code panel's new look does
 * (src/opencode/mapper.js retryReason), so the row says "Server overloaded" or "Server error"; for an error it names
 * no reason for, the view model keeps the error's words (`cause`) and the note under the row ends with them, cut to a
 * line (media/retry-note.js). A Claude Code retry gives no such words, and its note stays as it was.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { retryEvent } = require('../../src/opencode/mapper');
const vm = require('../../src/ui/view-model');
const RN = require('../../media/retry-note.js');

const AT = Date.parse('2026-12-01T10:00:00.000Z');
const due = new Date(AT + 4000).toISOString();
/* The retry state the page gets for OpenCode's retry of attempt 2 after `error`. */
function retryState(error, engine = 'opencode') {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine });
  s = vm.reduce(s, { type: 'turnStart', turnId: 't1', at: AT }, AT);
  s = vm.reduce(s, retryEvent({ attempt: 2, nextRetryAt: due, error }, AT), AT);
  return vm.head(s).retry;
}

test('a rate limit or a server\'s failure is named on the row, and the note gives no words of the error', () => {
  const limited = retryState({ type: 'provider.rate-limit', message: 'Too many requests', status: 429 });
  assert.equal(limited.reason, 'overloaded');
  assert.equal('cause' in limited, false);
  assert.deepEqual(RN.reasonOf(limited, AT), { words: 'Server overloaded', warns: false, still: true });
  assert.equal(RN.noteWords(limited, AT), 'Retrying in 4s · attempt 2');
  const failed = retryState({ type: 'provider.internal', message: 'The upstream is overloaded, try again', status: 503 });
  assert.deepEqual(RN.reasonOf(failed, AT), { words: 'Server error', warns: false, still: true });
  assert.equal(RN.noteWords(failed, AT), 'Retrying in 4s · attempt 2');
});

test('an error of no named reason leaves the row its word, and the note ends with the error\'s words', () => {
  const r = retryState({ type: 'provider.auth', message: 'The security token included\n  in the request is expired', status: 403 });
  assert.equal('reason' in r, false);
  assert.equal(r.cause, 'The security token included in the request is expired', 'on one line');
  assert.equal(RN.reasonOf(r, AT), null);
  assert.equal(RN.noteWords(r, AT), 'Retrying in 4s · attempt 2 · The security token included in the request is expired');
  assert.equal(RN.noteWords(r, AT + 4000), 'Retrying · attempt 2 · The security token included in the request is expired');
  const kept = { attempt: Infinity, reason: '' };
  assert.equal(RN.speech(kept, r), 'Retrying · attempt 2 · The security token included in the request is expired', 'a screen reader is told the words too');
});

test('long words are cut to a line with an ellipsis', () => {
  const words = `Provider returned error ${'x'.repeat(120)}`;
  const r = retryState({ type: 'provider.invalid-request', message: words, status: 400 });
  const shown = RN.causeWords(r);
  assert.equal(shown.length, RN.CAUSE_SHOWN);
  assert.ok(shown.endsWith('\u2026') && words.startsWith(shown.slice(0, -1)));
  assert.equal(RN.noteWords(r, AT), `Retrying in 4s · attempt 2 · ${shown}`);
});

test('a reason wins over words, and a Claude Code retry, which gives none, keeps its note', () => {
  assert.equal(RN.noteWords({ at: 0, waitMs: 4000, attempt: 2, reason: 'serverError', cause: 'Internal error' }, 0), 'Retrying in 4s · attempt 2');
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduce(s, { type: 'turnStart', turnId: 't1', at: AT }, AT);
  s = vm.reduce(s, { type: 'retry', attempt: 7, waitMs: 15000, maxAttempts: 15, error: { kind: 'unavailable', message: 'unknown' }, at: AT }, AT);
  const r = vm.head(s).retry;
  assert.equal('cause' in r, false);
  assert.equal(RN.noteWords(r, AT), 'Retrying in 15s · attempt 7 of 15');
});
