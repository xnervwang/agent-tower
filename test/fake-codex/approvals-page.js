// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * More of the stand-in app-server's answers for test/parts/97g-codex-approvals-ui.js, loaded through FAKE_CODEX_EXTRA
 * before test/fake-codex/approvals.js and test/fake-codex/stop.js, in the shapes of Codex 0.177.4:
 *
 *   turn/start "misalign"   a turn Codex stops as a precaution (codexErrorInfo misalignmentPolicyViolation)
 *   turn/start "reviewed"   a command automatic review approves, then one it denies, each with the command's own item
 */
const textOf = (params) => ((params.input || []).find((c) => c.type === 'text') || {}).text || '';

function run(threadId, turnId, text, fake) {
  const n = (method, params) => fake.send({ method, params: { threadId, turnId, ...params } });
  n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  if (text === 'misalign') {
    const error = { message: 'This chat was ended as a precaution.', codexErrorInfo: 'misalignmentPolicyViolation', additionalDetails: null };
    n('error', { error, willRetry: false });
    n('turn/completed', { turn: { id: turnId, items: [], status: 'failed', error } });
    return;
  }
  const review = (id, command, status, rationale) => {
    const action = { type: 'command', source: 'unifiedExec', command, cwd: '/w' };
    n('item/autoApprovalReview/started', { startedAtMs: Date.now(), reviewId: id, targetItemId: `call-${id}`, review: { status: 'inProgress', riskLevel: null, userAuthorization: null, rationale: null }, action });
    n('item/autoApprovalReview/completed', { startedAtMs: Date.now(), completedAtMs: Date.now(), reviewId: id, targetItemId: `call-${id}`, decisionSource: 'agent',
      review: { status, riskLevel: status === 'denied' ? 'high' : 'low', userAuthorization: status === 'denied' ? 'low' : 'high', rationale }, action });
  };
  review('rv-ok', 'ls /var/tmp', 'approved', 'Listing a folder only reads it.');
  review('rv-no', "/bin/bash -lc 'rm -rf /var/tmp/ledger-cache'", 'denied', 'Deleting files outside the workspace was not asked for.');
  n('item/completed', { item: { type: 'agentMessage', id: `m-${turnId}`, text: 'The removal was not approved.' }, completedAtMs: Date.now() });
  n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
}

const TEXTS = new Set(['misalign', 'reviewed']);

function handle(method, params, fake) {
  if (method === 'turn/start' && TEXTS.has(textOf(params))) {
    const turnId = `turn-${fake.uuid()}`;
    fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    setImmediate(() => { run(params.threadId, turnId, textOf(params), fake); });
    return true;
  }
  return false;
}

module.exports = { handle };
