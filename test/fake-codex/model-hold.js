// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * model/list answered when a check says so, for test/parts/96zzc-codex-gap10-engine.js and
 * chat/test/host/extension-codex-models-wait.test.js (loaded through FAKE_CODEX_EXTRA). The file FAKE_CODEX_MODEL_HOLD
 * names says what happens to each model/list: "hold" keeps its answer until the file says otherwise, "fail" answers
 * with the error Codex gives when it cannot load its catalog, and anything else answers with MODELS, the hidden one
 * only for a request with includeHidden, as Codex lists them. Answers held go as soon as the file stops saying "hold".
 */
const fs = require('fs');

const MODELS = [
  { id: 'gpt-test', model: 'gpt-test', displayName: 'GPT Test', isDefault: true, hidden: false, inputModalities: ['text'], defaultReasoningEffort: 'medium',
    supportedReasoningEfforts: [{ reasoningEffort: 'low', description: '' }, { reasoningEffort: 'medium', description: '' }, { reasoningEffort: 'persistent', description: '' }] },
  { id: 'gpt-other', model: 'gpt-other', displayName: 'GPT Other', isDefault: false, hidden: false, inputModalities: ['text'], defaultReasoningEffort: 'low', supportedReasoningEfforts: [] },
  { id: 'gpt-review', model: 'gpt-review', displayName: 'GPT Review', isDefault: false, hidden: true, inputModalities: ['text'], defaultReasoningEffort: 'low', supportedReasoningEfforts: [] },
];
const FAILED = 'failed to load the model catalog: connection refused';

const file = process.env.FAKE_CODEX_MODEL_HOLD || '';
const now = () => { try { return fs.readFileSync(file, 'utf8').trim(); } catch (_) { return ''; } };
const held = [];
const settle = (h, how) => (how === 'fail' ? h.fake.fail(FAILED) : h.fake.reply({ data: h.params.includeHidden ? MODELS : MODELS.filter((m) => !m.hidden), nextCursor: null }));
setInterval(() => {
  if (!held.length) return;
  const how = now();
  if (how === 'hold') return;
  for (const h of held.splice(0)) settle(h, how);
}, 20).unref();

function handle(method, params, fake) {
  if (method !== 'model/list' || !file) return false;
  const how = now();
  if (how === 'hold') held.push({ params: params || {}, fake });
  else settle({ params: params || {}, fake }, how);
  return true;
}

module.exports = { handle, MODELS, FAILED };
