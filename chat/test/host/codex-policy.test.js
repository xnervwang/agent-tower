// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The approval policy and sandbox a Codex conversation's next turn runs with (src/host/codex-policy.js), as the mode's
 * tooltip gets them, from the conversation's policy(); nothing for an engine without it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { policyWords, policyOf } = require('../../src/host/codex-policy');

test("each of Codex's policies and sandboxes in words, with Codex's own names kept", () => {
  assert.deepEqual(policyWords({ approvalPolicy: 'on-request', sandbox: { type: 'workspaceWrite', writableRoots: ['/w'], networkAccess: false } }),
    { approval: 'on-request', hint: 'the model asks when it needs to', sandbox: 'workspace write, network off' });
  assert.deepEqual(policyWords({ approvalPolicy: 'on-request', sandbox: { type: 'readOnly', networkAccess: false } }).sandbox, 'read only, network off');
  assert.deepEqual(policyWords({ approvalPolicy: 'never', sandbox: { type: 'dangerFullAccess' } }), { approval: 'never', hint: 'never asks', sandbox: 'full access, no sandbox' });
  assert.equal(policyWords({ approvalPolicy: 'untrusted', sandbox: { type: 'workspaceWrite', networkAccess: true } }).sandbox, 'workspace write, network on');
  assert.equal(policyWords({ approvalPolicy: 'untrusted', sandbox: { type: 'externalSandbox', networkAccess: 'enabled' } }).sandbox, 'external sandbox, network on');
  assert.equal(policyWords({ approvalPolicy: 'on-failure', sandbox: null }).sandbox, '', 'a policy with no sandbox reported');
  assert.deepEqual(policyWords({ approvalPolicy: { granular: { sandbox_approval: true } }, sandbox: { type: 'readOnly' } }),
    { approval: 'granular', hint: 'set for each kind of request', sandbox: 'read only, network off' });
  assert.deepEqual(policyWords({ approvalPolicy: 'later-policy', sandbox: { type: 'laterSandbox' } }), { approval: 'later-policy', hint: '', sandbox: 'laterSandbox, network off' },
    'a name this does not know is shown as Codex gives it');
  for (const none of [null, undefined, {}, { sandbox: { type: 'readOnly' } }, 'on-request']) assert.equal(policyWords(none), null);
});

test("policyOf: undefined for an engine without policy(), null when Codex reported nothing", () => {
  assert.equal(policyOf({}), undefined, 'without policy() the mode gets no tooltip words');
  assert.equal(policyOf({ policy: () => null }), null);
});
