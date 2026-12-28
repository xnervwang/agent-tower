// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A supervisor's model change to an Antigravity conversation the conversation host runs with no window showing it
 * (src/agent-host/module-api.js setModel): agy takes the model, and the conversation's model file beside its plan, in
 * Antigravity's plugin data folder, records the change as it does for a Claude Code or Codex conversation
 * (host-model-change.js): the model as agy names it, without Antigravity's prefix in the picker, the supervisor, and
 * not told yet, for the window that next shows it.
 */
const fs = require('fs');
const path = require('path');

const AGID = 'a7b8c9d0-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const LEAD = '6b000000-0000-4000-8000-0000000000c4';
const PRO = { id: 'antigravity/gemini-pro', name: 'Gemini Pro', providerId: 'antigravity' };
const FLASH = { id: 'antigravity/gemini-flash', name: 'Gemini Flash', providerId: 'antigravity' };

module.exports = async ({ eq, root }) => {
  const { createModuleApi, planOf } = require(path.join(root, 'src', 'agent-host', 'module-api.js'));
  const set = [];
  const running = { modelName: PRO.id, getModel() { return this.modelName; }, options: () => [], async setModel(m) { set.push(m.id); this.modelName = m.id; } };
  const records = new Map([[`antigravity:${AGID}`, { conv: running, engine: 'antigravity', id: AGID }]]);
  const backend = { engine: () => null, listModels: async () => [PRO, FLASH] };
  const { api } = createModuleApi({ records, backend: () => backend, stateOf: () => 'idle', log: () => {} });
  const r = await api.setModel(`antigravity:${AGID}`, { model: 'gemini-flash', effort: '', by: { key: LEAD, title: 'Lead' } });
  const plan = planOf('antigravity', AGID);
  const file = path.join(path.dirname(plan), `${AGID}.model.json`);
  const kept = (() => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return { error: e.code }; } })();
  const change = kept.change || {};
  eq([r.outcome, set, path.basename(path.dirname(plan)), kept.agent, kept.model, change.from && change.from.model, change.by, change.byTitle, change.told],
    ['set', [FLASH.id], 'agent-work-plan-agent-tower', 'antigravity', 'gemini-flash', 'gemini-pro', LEAD, 'Lead', false],
    'the host sets the model and the model file records it and the supervisor\'s change, not told yet, for the window that next shows it');
};
