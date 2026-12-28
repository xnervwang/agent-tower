// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a new conversation's model, effort and first message depend on, for the stand-in app-server
 * (test/fake-codex-app-server.js, FAKE_CODEX_EXTRA), for test/parts/96zp-cxmodelfix-engine.js and the window step
 * cx-modelstart. Each method's answer comes from the JSON in FAKE_CXMF_STATE, { config, account, requirements,
 * models, readiness }:
 *
 *   model/list                 `models`, else MODELS, whose default is gpt-astra at effort low
 *   config/read                { config }: `config`, config.toml's keys as Codex gives them (model, model_provider,
 *                              model_reasoning_effort)
 *   account/read               `account` 'chatgpt' (a ChatGPT sign-in), 'apikey' or none; an OpenAI
 *                              sign-in required only on the openai provider (config.toml's model_provider openai or
 *                              not set), since Codex asks no sign-in for a provider of its own
 *   configRequirements/read    { requirements }: `requirements`, null by default
 *   permissionProfile/list     Codex's three built-in profiles, all allowed
 *   windowsSandbox/readiness   { status: `readiness` }, where the state names one (for an engine made for win32)
 *   thread/start               the model asked for, else config.toml's, else gpt-astra; the effort config.toml (or
 *                              the request's config) gives, else null; and the approval settings asked for, as Codex
 *                              reports a thread it starts
 *   config/batchWrite          sets each edit's dotted key path in `config` (a null value takes the key out), so that
 *                              the next config/read gives it
 *   turn/start                 answered by the stand-in itself; for a model missing from model/list, it first sends
 *                              Codex's warning that the model has no metadata in its catalog
 *
 * While the file named by FAKE_CXMF_HOLD lists a method (one a line, or comma-separated), the answers to that method
 * are kept back, and go out in order as soon as the file stops listing it, as test/vscode/chat/helper/cx-model-relay.js
 * does for a real codex.
 *
 * With FAKE_CXMF_CONFIG_FILE set, `config` is the JSON in that file, which config/read reads and config/batchWrite
 * writes, so that two stand-ins that name the same file share it as two app-servers share one config.toml. As a real
 * app-server does, a stand-in reads the file as it starts and again for a config/batchWrite with reloadUserConfig, and
 * config/read gives what it read last.
 */
const fs = require('fs');

const MODELS = [
  { id: 'gpt-astra', model: 'gpt-astra', displayName: 'GPT-Astra', isDefault: true, hidden: false, inputModalities: ['text'], defaultReasoningEffort: 'low',
    supportedReasoningEfforts: [{ reasoningEffort: 'low', description: '' }, { reasoningEffort: 'medium', description: '' }, { reasoningEffort: 'high', description: '' }] },
  { id: 'gpt-5.5', model: 'gpt-5.5', displayName: 'GPT-5.5', isDefault: false, hidden: false, inputModalities: ['text'], defaultReasoningEffort: 'medium',
    supportedReasoningEfforts: [{ reasoningEffort: 'low', description: '' }, { reasoningEffort: 'medium', description: '' }, { reasoningEffort: 'high', description: '' }] },
];
const state = process.env.FAKE_CXMF_STATE ? JSON.parse(process.env.FAKE_CXMF_STATE) : {};
const configFile = process.env.FAKE_CXMF_CONFIG_FILE || '';
/* config.toml as this stand-in last read it, from FAKE_CXMF_CONFIG_FILE. */
function readConfigFile() {
  if (!configFile) return;
  try { state.config = JSON.parse(fs.readFileSync(configFile, 'utf8')); } catch (_) { state.config = {}; }
}
readConfigFile();
const holdFile = process.env.FAKE_CXMF_HOLD || '';
const HELD = new Set(['config/read', 'configRequirements/read', 'permissionProfile/list']);
const heldNow = () => {
  if (!holdFile) return new Set();
  try { return new Set(fs.readFileSync(holdFile, 'utf8').split(/[\s,]+/).filter(Boolean)); } catch (_) { return new Set(); }
};
const kept = [];
setInterval(() => {
  if (!kept.length) return;
  const held = heldNow();
  for (let i = 0; i < kept.length;) {
    if (held.has(kept[i].method)) { i++; continue; }
    const k = kept.splice(i, 1)[0];
    k.go();
  }
}, 20).unref();

const METADATA = (model) => `Model metadata for \`${model}\` not found. Defaulting to fallback metadata; this can degrade performance and cause issues.`;
const threadModels = new Map();

function setPath(obj, keyPath, value) {
  const parts = String(keyPath).split('.').map((k) => (/^".*"$/.test(k) ? JSON.parse(k) : k));
  let at = obj;
  for (const k of parts.slice(0, -1)) {
    if (!at[k] || typeof at[k] !== 'object') at[k] = {};
    at = at[k];
  }
  if (value === null) delete at[parts[parts.length - 1]];
  else at[parts[parts.length - 1]] = value;
}

function answer(method) {
  if (method === 'config/read') return { config: JSON.parse(JSON.stringify(state.config || {})) };
  if (method === 'configRequirements/read') return { supportsIndependentSpeedModes: null, requirements: state.requirements || null };
  return { data: [':read-only', ':workspace', ':danger-full-access'].map((id) => ({ id, description: null, allowed: true })), nextCursor: null };
}

function handle(method, params, fake) {
  if (method === 'model/list') { fake.reply({ data: state.models || MODELS, nextCursor: null }); return true; }
  if (method === 'account/read') {
    const a = state.account === 'chatgpt' ? { type: 'chatgpt', email: 'someone@example.com', planType: 'plus' } : state.account === 'apikey' ? { type: 'apiKey' } : null;
    const provider = (state.config || {}).model_provider;
    fake.reply({ account: a, requiresOpenaiAuth: provider == null || provider === 'openai' });
    return true;
  }
  if (method === 'windowsSandbox/readiness' && state.readiness) { fake.reply({ status: state.readiness }); return true; }
  if (method === 'config/batchWrite') {
    if (params && params.reloadUserConfig === true) readConfigFile();
    state.config = state.config || {};
    for (const e of (params && params.edits) || []) setPath(state.config, e.keyPath, e.value === undefined ? null : e.value);
    if (configFile && ((params && params.edits) || []).length) fs.writeFileSync(configFile, JSON.stringify(state.config));
    fake.reply({ status: 'ok', version: 'v', filePath: '/nowhere/config.toml', overriddenMetadata: null });
    return true;
  }
  if (method === 'turn/start') {
    const model = (params && params.model) || threadModels.get(params && params.threadId) || '';
    if (model && !(state.models || MODELS).some((m) => m.model === model || m.id === model)) {
      fake.send({ method: 'warning', params: { threadId: params.threadId, message: METADATA(model) } });
    }
    return false;
  }
  if (method === 'thread/start') {
    const c = state.config || {};
    const t = { ...fake.thread(fake.uuid(), params.cwd || '/w'), model: params.model || c.model || 'gpt-astra' };
    fake.threads.set(t.id, t);
    threadModels.set(t.id, t.model);
    fake.reply({ thread: t, model: t.model, modelProvider: c.model_provider || 'openai',
      reasoningEffort: (params.config && params.config.model_reasoning_effort) || c.model_reasoning_effort || null,
      approvalPolicy: params.approvalPolicy || 'on-request', approvalsReviewer: params.approvalsReviewer || 'user',
      sandbox: { type: 'workspaceWrite', writableRoots: [t.cwd], networkAccess: false, excludeTmpdirEnvVar: false, excludeSlashTmp: false },
      ...(params.permissions ? { activePermissionProfile: { id: params.permissions, extends: null } } : {}) });
    return true;
  }
  if (!HELD.has(method)) return false;
  const go = () => fake.reply(answer(method));
  if (heldNow().has(method)) kept.push({ method, go });
  else go();
  return true;
}

module.exports = { handle, MODELS, METADATA };
