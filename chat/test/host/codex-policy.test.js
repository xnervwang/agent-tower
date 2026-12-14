// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The approval policy and sandbox a Codex conversation's next turn runs with (src/host/codex-policy.js): as the info box
 * lists them and as the mode's tooltip gets them, from the conversation's policy(); nothing for an engine without it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { policyWords, policyOf, policyRows, NOT_REPORTED } = require('../../src/host/codex-policy');

const ROOT = path.join(__dirname, '..', '..');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');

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

test('the info box gets Approval and Sandbox rows for a conversation with policy(), and none for another engine', () => {
  const conv = (p) => ({ policy: () => p });
  assert.deepEqual(policyRows(conv({ approvalPolicy: 'on-request', sandbox: { type: 'workspaceWrite' } })),
    [{ label: 'Approval', value: 'on-request (the model asks when it needs to)' }, { label: 'Sandbox', value: 'workspace write, network off' }]);
  assert.deepEqual(policyRows(conv({ approvalPolicy: 'later-policy', sandbox: null })), [{ label: 'Approval', value: 'later-policy' }, { label: 'Sandbox', value: NOT_REPORTED }]);
  assert.deepEqual(policyRows(conv(null)), [{ label: 'Approval', value: NOT_REPORTED }, { label: 'Sandbox', value: NOT_REPORTED }], 'Codex reported nothing yet');
  assert.deepEqual(policyRows({ policy: () => { throw new Error('gone'); } }), [{ label: 'Approval', value: NOT_REPORTED }, { label: 'Sandbox', value: NOT_REPORTED }]);
  assert.deepEqual(policyRows({}), []);
  assert.deepEqual(policyRows(null), []);
  assert.equal(policyOf({}), undefined, 'without policy() the mode gets no tooltip words');
  assert.equal(policyOf({ policy: () => null }), null);
  assert.match(INDEX, /\{ label: engineLabel\(id\), value: program \|\| 'not found' \},\n[^\n]*\n {8}\/\* The approval policy and sandbox Codex runs the next turn with \(src\/host\/codex-policy\.js\)\. \*\/\n {8}\.\.\.policyRows\(e && e\.conversation\),\n {8}\{ label: 'Token mode'/,
    "after the engine's own rows, for the engines other than OpenCode");
});
