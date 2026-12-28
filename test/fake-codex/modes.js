// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's answers for test/parts/96t-codex-modes.js, loaded through FAKE_CODEX_EXTRA. As Codex 0.177
 * does, a thread is loaded with the approval policy, sandbox and reviewer the request gives, else config.toml's
 * (on-request, read only, the user); settings given with a permission profile (`permissions`), on thread/start or
 * thread/settings/update, are kept with the thread and a later resume reports them, a legacy `sandbox` is not; and
 * with the window of the model_context_window its config gives, else the
 * model's own of DEFAULT_WINDOW, capped at MAX_WINDOW, of which it reports 95%. What a thread last ran with is kept in
 * the JSON file FAKE_MODES_STATE, so that another stand-in process loading it sees it.
 *
 *   thread/start, thread/resume   answered so; a resume sends the token count Codex reads back from the rollout, whose
 *                                 window is the one of the thread's last turn (LAST_WINDOW when it ran none here), ahead
 *                                 of its answer: Codex sends it right after, and both are often read at once
 *   thread/fork                   a new thread with the turns up to lastTurnId, or before beforeTurnId
 *   thread/revert                 drops beforeTurnId and every later turn, and sends thread/reverted
 *   thread/turns/list             the turns the stand-in keeps for a thread, oldest first, each with its user message
 *                                 (id u-<turn id>)
 *   thread/name/set               keeps the name, which thread/list gives
 *   thread/settings/update        keeps the approval settings and the collaboration mode, and sends thread/settings/updated
 *                                 ahead of its answer, as it may be read
 *                                 (with FAKE_MODES_NO_SETTINGS set it is an unknown method, as in an older Codex)
 *   turn/settings/update          answered
 *   config/read                   with FAKE_MODES_CONFIG, that JSON is config.toml's
 *   collaborationMode/list        Codex's two presets, Plan and Default
 *   turn/start                    keeps the collaboration mode (which holds for later turns too), then "count" runs a
 *                                 turn with one model call whose count has the thread's window; any other text is the
 *                                 stand-in's own turn
 */
const fs = require('fs');
/* The model provider the stand-in reports for a conversation (thread-provider.js). */
const PROVIDER = require('./thread-provider');

const DEFAULT_WINDOW = 500000;
const MAX_WINDOW = 872000;
const LAST_WINDOW = 400000;
const SANDBOXES = Object.freeze({
  'read-only': { type: 'readOnly', networkAccess: false },
  'workspace-write': { type: 'workspaceWrite', writableRoots: [], networkAccess: false, excludeTmpdirEnvVar: false, excludeSlashTmp: false },
  'danger-full-access': { type: 'dangerFullAccess' },
});
const DEFAULT_MODE = Object.freeze({ mode: 'default', settings: { model: 'gpt-test', reasoning_effort: null, developer_instructions: null } });

const stateFile = process.env.FAKE_MODES_STATE || '';
const read = () => { try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch (_) { return {}; } };
/* Written whole through a file beside it: a reader, a test or another stand-in, finds the old content or the new. */
const write = (s) => { if (stateFile) { const tmp = `${stateFile}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(s)); fs.renameSync(tmp, stateFile); } };
/* What the stand-in keeps of each thread: { last, turns: [{ id, items }], collaborationMode, name }. */
const of = (s, id) => (s[id] = s[id] || { last: 0, turns: [], collaborationMode: null });
/* The window each thread is loaded with in this process. */
const loaded = new Map();
const windowOf = (config) => Math.floor(Math.min(Number(config && config.model_context_window) || DEFAULT_WINDOW, MAX_WINDOW) * 0.95);

const PROFILES = Object.freeze({ ':read-only': 'read-only', ':workspace': 'workspace-write', ':danger-full-access': 'danger-full-access' });
/* The settings a request gives, as Codex reports them; `kept` says whether Codex keeps them with the thread. */
const policyOf = (params) => {
  const profile = PROFILES[params.permissions] ? params.permissions : null;
  return { approvalPolicy: params.approvalPolicy || 'on-request', sandbox: SANDBOXES[profile ? PROFILES[profile] : params.sandbox] || SANDBOXES['read-only'],
    approvalsReviewer: params.approvalsReviewer || 'user', activePermissionProfile: profile ? { id: profile, extends: null } : { id: ':read-only', extends: null } };
};
const keptOf = (params) => (PROFILES[params.permissions] ? policyOf(params) : null);
const textOf = (params) => ((params.input || []).find((c) => c.type === 'text') || {}).text || '';
const usage = (input, window) => ({ total: { totalTokens: input + 10, inputTokens: input, cachedInputTokens: 0, cacheWriteInputTokens: 0, outputTokens: 10, reasoningOutputTokens: 0 },
  last: { totalTokens: input + 10, inputTokens: input, cachedInputTokens: 0, cacheWriteInputTokens: 0, outputTokens: 10, reasoningOutputTokens: 0 }, modelContextWindow: window });

const userItem = (turnId, text) => ({ type: 'userMessage', id: `u-${turnId}`, content: [{ type: 'text', text, text_elements: [] }] });

function handle(method, params, fake) {
  if (method === 'thread/start') {
    const t = fake.thread(fake.uuid(), params.cwd || '/w');
    fake.threads.set(t.id, t);
    loaded.set(t.id, windowOf(params.config));
    const s = read();
    of(s, t.id).settings = keptOf(params);
    write(s);
    fake.reply({ thread: t, model: params.model || 'gpt-test', modelProvider: PROVIDER, reasoningEffort: 'medium', ...policyOf(params) });
    return true;
  }
  if (method === 'config/read' && process.env.FAKE_MODES_CONFIG) { fake.reply({ config: JSON.parse(process.env.FAKE_MODES_CONFIG) }); return true; }
  if (method === 'thread/settings/update' && process.env.FAKE_MODES_NO_SETTINGS) { fake.fail(`unknown variant \`${method}\``); return true; }
  if (method === 'thread/settings/update') {
    const s = read();
    const kept = of(s, params.threadId);
    if (params.permissions || params.approvalPolicy) kept.settings = policyOf({ ...(kept.settings ? { permissions: kept.settings.activePermissionProfile.id } : {}), ...params });
    if (params.collaborationMode) kept.collaborationMode = params.collaborationMode;
    write(s);
    const k = kept.settings || policyOf({});
    fake.send({ method: 'thread/settings/updated', params: { threadId: params.threadId, threadSettings: { approvalPolicy: k.approvalPolicy, approvalsReviewer: k.approvalsReviewer,
      sandboxPolicy: k.sandbox, activePermissionProfile: k.activePermissionProfile, collaborationMode: kept.collaborationMode || DEFAULT_MODE, model: 'gpt-test', effort: 'medium' } } });
    fake.reply({});
    return true;
  }
  if (method === 'turn/settings/update') { fake.reply({ status: 'updated' }); return true; }
  if (method === 'thread/resume') {
    const s = read();
    const kept = of(s, params.threadId);
    const t = { ...fake.thread(params.threadId, params.cwd || '/w'), turns: [] };
    fake.threads.set(t.id, t);
    loaded.set(t.id, windowOf(params.config));
    const given = params.permissions || params.sandbox || params.approvalPolicy;
    fake.send({ method: 'thread/tokenUsage/updated', params: { threadId: t.id, turnId: (kept.turns[kept.turns.length - 1] || {}).id || 't0', tokenUsage: usage(250, kept.last || LAST_WINDOW) } });
    fake.reply({ thread: t, model: 'gpt-test', modelProvider: PROVIDER, reasoningEffort: 'high', ...(given || !kept.settings ? policyOf(params) : kept.settings),
      collaborationMode: kept.collaborationMode || DEFAULT_MODE });
    return true;
  }
  if (method === 'thread/fork') {
    const s = read();
    const from = of(s, params.threadId).turns;
    const ids = from.map((x) => x.id);
    const cut = params.lastTurnId ? ids.indexOf(params.lastTurnId) + 1 : params.beforeTurnId ? ids.indexOf(params.beforeTurnId) : from.length;
    if (cut < 0 || (params.lastTurnId && cut === 0)) { fake.fail(`turn not found: ${params.lastTurnId || params.beforeTurnId}`); return true; }
    const t = fake.thread(fake.uuid(), params.cwd || '/w');
    fake.threads.set(t.id, t);
    of(s, t.id).turns = from.slice(0, cut);
    of(s, t.id).settings = keptOf(params);
    write(s);
    fake.reply({ thread: { ...t, turns: [] }, model: 'gpt-test', modelProvider: PROVIDER, reasoningEffort: 'medium', ...policyOf(params) });
    return true;
  }
  if (method === 'thread/revert') {
    const s = read();
    const kept = of(s, params.threadId);
    const at = kept.turns.map((x) => x.id).indexOf(params.beforeTurnId);
    if (at < 0) { fake.fail(`turn not found: ${params.beforeTurnId}`); return true; }
    kept.turns = kept.turns.slice(0, at);
    write(s);
    fake.reply({ thread: { ...fake.thread(params.threadId, '/w'), turns: [] }, turnsBackwardsCursor: null, itemsBackwardsCursor: null });
    fake.send({ method: 'thread/reverted', params: { threadId: params.threadId } });
    return true;
  }
  if (method === 'thread/turns/list') {
    const turns = of(read(), params.threadId).turns;
    fake.reply({ data: turns.map((x) => ({ id: x.id, status: 'completed', items: x.items, startedAt: 1797000000, completedAt: 1797000001, error: null })), nextCursor: null });
    return true;
  }
  if (method === 'thread/name/set') {
    const s = read();
    of(s, params.threadId).name = params.name;
    write(s);
    fake.reply({});
    return true;
  }
  if (method === 'thread/list' && !params.ancestorThreadId) {
    const s = read();
    fake.reply({ data: Object.entries(s).filter(([, v]) => v.name).map(([id, v]) => ({ ...fake.thread(id, '/w'), name: v.name })), nextCursor: null });
    return true;
  }
  if (method === 'collaborationMode/list') {
    fake.reply({ data: [{ name: 'Plan', mode: 'plan', model: null, reasoning_effort: 'medium' }, { name: 'Default', mode: 'default', model: null, reasoning_effort: null }] });
    return true;
  }
  if (method === 'turn/start') {
    const s = read();
    const kept = of(s, params.threadId);
    if (params.collaborationMode) kept.collaborationMode = params.collaborationMode;
    write(s);
    const text = textOf(params);
    if (text !== 'count') return false;
    const turnId = `turn-${fake.uuid()}`;
    fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    setImmediate(() => {
      const n = (m, p) => fake.send({ method: m, params: { threadId: params.threadId, turnId, ...p } });
      const window = loaded.get(params.threadId) || windowOf(null);
      n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
      n('item/completed', { item: { type: 'agentMessage', id: `m-${turnId}`, text: 'Counted.' }, completedAtMs: Date.now() });
      n('thread/tokenUsage/updated', { tokenUsage: usage(1200, window) });
      const after = read();
      const k = of(after, params.threadId);
      k.last = window;
      k.turns.push({ id: turnId, items: [userItem(turnId, text)] });
      write(after);
      n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
    });
    return true;
  }
  return false;
}

module.exports = { handle, DEFAULT_WINDOW, MAX_WINDOW, LAST_WINDOW };
