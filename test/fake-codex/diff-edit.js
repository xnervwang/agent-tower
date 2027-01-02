// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A stand-in app-server turn for the window step cx-diff-answers (test/vscode/chat/lib/cx-diff-answers.js), loaded
 * through FAKE_CODEX_EXTRA:
 *
 *   turn/start "edit for the title bar"   a file change that adds all-edits.txt, holding "Kept for the title bar.",
 *                                         in the folder FAKE_CODEX_DIFF_DIR names, and asks its approval
 *                                         (item/fileChange/requestApproval); the answer Codex gets is written as JSON
 *                                         to the file FAKE_CODEX_DIFF_ANSWER names, and the reply says
 *                                         "Edit <decision>."
 *
 * Nothing is written to the file the change names: the step reads the answer, not the disk.
 */
const fs = require('fs');
const path = require('path');

const TEXT = 'edit for the title bar';
const textOf = (params) => ((params.input || []).find((c) => c && c.type === 'text') || {}).text || '';

async function run(threadId, turnId, fake) {
  const n = (method, params) => fake.send({ method, params: { threadId, turnId, ...params } });
  n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  const file = path.join(process.env.FAKE_CODEX_DIFF_DIR || process.cwd(), 'all-edits.txt');
  const change = { path: file, kind: { type: 'add' }, diff: 'Kept for the title bar.\n' };
  const itemId = `f-${turnId}`;
  n('item/started', { item: { type: 'fileChange', id: itemId, status: 'inProgress', changes: [change] }, startedAtMs: Date.now() });
  const r = await fake.ask('item/fileChange/requestApproval', { threadId, turnId, itemId, reason: null, startedAtMs: Date.now() });
  const out = process.env.FAKE_CODEX_DIFF_ANSWER || '';
  if (out) fs.writeFileSync(out, JSON.stringify(r === undefined ? null : r));
  const decision = r && typeof r.decision === 'string' ? r.decision : 'none';
  n('item/completed', { item: { type: 'fileChange', id: itemId, status: /^accept/.test(decision) ? 'completed' : 'declined', changes: [change] }, completedAtMs: Date.now() });
  n('item/completed', { item: { type: 'agentMessage', id: `m-${turnId}`, text: `Edit ${decision}.` }, completedAtMs: Date.now() });
  n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
}

function handle(method, params, fake) {
  if (method === 'turn/start' && textOf(params) === TEXT) {
    const turnId = `turn-de-${fake.uuid().slice(-6)}`;
    fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    setImmediate(() => { run(params.threadId, turnId, fake); });
    return true;
  }
  return false;
}

module.exports = { handle, TEXT };
