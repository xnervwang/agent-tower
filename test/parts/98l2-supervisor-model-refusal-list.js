// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A supervisor's model change refused for a model the conversation's agent does not offer names the first 40 models
 * it can switch to and how many more there are, as OpenCode Agent Plus's refusal does, whole on its way to the
 * supervisor: the chat page's setModel (chat/src/host/set-model.js), the answer the chat sources give Agent Tower
 * (sourceAnswer), the core's result (src/set-model.js resultOf) and the conversation host's own change of a
 * conversation no window shows (src/agent-host/module-api.js). A listing too long for the reason stops at a whole
 * model and counts the rest.
 */
const path = require('path');

const OC = 'ses_5f2cFake00Q';

module.exports = async ({ eq, root }) => {
  const { createSetModel, sourceAnswer, MAX_REASON } = require(path.join(root, 'chat', 'src', 'host', 'set-model.js'));
  const core = require(path.join(root, 'src', 'set-model.js'));
  const { createModuleApi } = require(path.join(root, 'src', 'agent-host', 'module-api.js'));

  /* 120 models with names and ids as long as Amazon Bedrock's in OpenCode's list. */
  const models = Array.from({ length: 120 }, (_, i) => ({ providerId: 'amazon-bedrock', id: `au.anthropic.claude-model-${String(i).padStart(3, '0')}-v1`,
    name: `AU Anthropic Claude Model ${i}` }));
  const named = (m) => `${m.name} (${m.providerId}/${m.id})`;
  const want = `OpenCode does not offer nonexistent/model-k20; it can switch to: ${models.slice(0, 40).map(named).join(', ')}, and 80 more`;

  const s = createSetModel({ manager: { get: () => null }, models: async () => models, files: {}, keep: async () => true, log: () => {} });
  const r = await s.setModel(OC, { model: 'nonexistent/model-k20', by: { key: 'opencode:ses_lead', title: 'Opal' } });
  eq([r.outcome, r.reason], ['refused', want], 'the refusal names the first 40 models it can switch to and says how many more there are, not cut in the middle of an id');
  eq(sourceAnswer(r).reason, want, 'the answer the chat source gives Agent Tower keeps the whole reason');
  eq(core.resultOf(sourceAnswer(r)).reason, want, 'and so does the core\'s result, which the supervisor\'s script prints after Not done:');

  /* Names too long for 40 to fit: the listing ends at a whole model and counts the rest. */
  const wide = models.map((m, i) => ({ ...m, name: `AU Anthropic Claude Model ${i} ${'x'.repeat(150)}` }));
  const s2 = createSetModel({ manager: { get: () => null }, models: async () => wide, files: {}, keep: async () => true, log: () => {} });
  const r2 = await s2.setModel(OC, { model: 'nonexistent/model-k20', by: { key: 'opencode:ses_lead', title: 'Opal' } });
  const shown = (r2.reason.match(/ \(amazon-bedrock\/[^)]+\)/g) || []).length;
  eq([r2.reason.length <= MAX_REASON, shown > 0 && shown < 40, r2.reason.endsWith(`, and ${120 - shown} more`), core.resultOf(sourceAnswer(r2)).reason === r2.reason],
    [true, true, true, true], 'names too long for 40 to fit within the reason end at a whole model, and the rest are counted');

  /* The conversation host's change of a conversation no window shows. */
  const conv = { getModel: () => models[0].providerId + '/' + models[0].id };
  const records = new Map([[`opencode:${OC}`, { engine: 'opencode', conv }]]);
  const backend = { listModels: async () => models.map((m) => ({ ...m, id: `${m.providerId}/${m.id}` })) };
  const { api } = createModuleApi({ records, backend: () => backend, stateOf: () => 'stopped', log: () => {} });
  const h = await api.setModel(`opencode:${OC}`, { model: 'nonexistent/model-k20' });
  eq([h.outcome, h.reason], ['refused', want], 'the conversation host refuses it with the same list');
};
