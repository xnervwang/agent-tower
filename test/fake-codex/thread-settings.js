// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's settings of a conversation, loaded through FAKE_CODEX_EXTRA before test/fake-codex/conv.js,
 * in whose record of each thread (the JSON file FAKE_CONV_STATE) it keeps them, as Codex 0.179 keeps them with the
 * thread: another stand-in process that opens the thread, as after the conversation host closed it, reports what was set
 * last.
 *
 *   thread/settings/update   the settings given (model, effort, serviceTier, collaborationMode, approvalPolicy,
 *                            approvalsReviewer, sandboxPolicy, permissions) kept in the thread's record, answered {} and
 *                            told with thread/settings/updated; with FAKE_CODEX_SETTINGS=unsupported refused as an
 *                            app-server without the method refuses it
 *   turn/start               the same settings it carries kept in the record, as Codex keeps a turn's settings for the
 *                            turns after it; conv.js runs the turn
 *   thread/resume            conv.js's answer, which gives the record's model and effort, with the record's serviceTier,
 *                            collaborationMode and approval settings
 *   collaborationMode/list   Codex's two presets, Plan and Default
 *   config/batchWrite        answered as written, so that a speed picked is written to config.toml (FAKE_CODEX_LOG
 *                            has the edits)
 */
const fs = require('fs');
const conv = require('./conv.js');

const stateFile = process.env.FAKE_CONV_STATE || '';
const read = () => { try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch (_) { return {}; } };
const write = (s) => { if (stateFile) fs.writeFileSync(stateFile, JSON.stringify(s)); };
const FIELDS = ['serviceTier', 'collaborationMode', 'approvalPolicy', 'approvalsReviewer', 'sandboxPolicy', 'permissions'];
/* The sandbox of each built-in permission profile, as thread/resume reports it. */
const PROFILE_SANDBOX = {
  ':read-only': { type: 'readOnly', networkAccess: false },
  ':workspace': { type: 'workspaceWrite', writableRoots: [], networkAccess: false, excludeTmpdirEnvVar: false, excludeSlashTmp: false },
  ':danger-full-access': { type: 'dangerFullAccess' },
};
const UNSUPPORTED = 'Invalid request: unknown variant `thread/settings/update`, expected one of `initialize`, `thread/start`, `thread/resume`';

/* Keeps the settings `p` gives in the record of thread `id`, conv.js's model and effort among them: a collaboration
   mode's, which take precedence, else the ones given beside it. */
function keep(id, p) {
  const s = read();
  if (!s[id]) return null;
  const t = s[id];
  const mode = p.collaborationMode && typeof p.collaborationMode === 'object' && p.collaborationMode.settings ? p.collaborationMode.settings : {};
  const model = mode.model || p.model;
  const effort = mode.reasoning_effort || p.effort;
  if (typeof model === 'string' && model) t.model = model;
  if (typeof effort === 'string' && effort) t.effort = effort;
  t.settings = t.settings || {};
  for (const k of FIELDS) if (p[k] !== undefined) t.settings[k] = p[k];
  if (p.permissions !== undefined) delete t.settings.sandboxPolicy;
  if (p.sandboxPolicy !== undefined) delete t.settings.permissions;
  write(s);
  return t;
}

/* What thread/settings/updated and thread/resume report of the record `t`. */
function reported(t) {
  const k = t.settings || {};
  const sandbox = k.sandboxPolicy || PROFILE_SANDBOX[k.permissions] || null;
  return {
    ...('serviceTier' in k ? { serviceTier: k.serviceTier } : {}),
    ...(k.collaborationMode ? { collaborationMode: k.collaborationMode } : {}),
    ...(k.approvalPolicy ? { approvalPolicy: k.approvalPolicy, approvalsReviewer: k.approvalsReviewer || 'user', sandbox,
      ...(k.permissions ? { activePermissionProfile: { id: k.permissions, extends: null } } : {}) } : {}),
  };
}

function handle(method, params, fake) {
  const id = String((params && params.threadId) || '');
  if (method === 'thread/settings/update') {
    if (process.env.FAKE_CODEX_SETTINGS === 'unsupported') { fake.fail(UNSUPPORTED); return true; }
    const t = keep(id, params);
    if (!t) { fake.fail(`thread not found: ${id}`); return true; }
    fake.reply({});
    const r = reported(t);
    const { sandbox, ...rest } = r;
    fake.send({ method: 'thread/settings/updated', params: { threadId: id, threadSettings: { cwd: t.cwd || '/w', model: t.model, modelProvider: 'test', effort: t.effort,
      ...rest, ...(sandbox ? { sandboxPolicy: sandbox } : {}) } } });
    return true;
  }
  if (method === 'turn/start') { keep(id, params); return false; }
  if (method === 'collaborationMode/list') {
    fake.reply({ data: [{ name: 'Plan', mode: 'plan', model: null, reasoning_effort: 'medium' }, { name: 'Default', mode: 'default', model: null, reasoning_effort: null }] });
    return true;
  }
  if (method === 'config/batchWrite') { fake.reply({ status: 'ok', version: '1', filePath: '/nowhere/config.toml', overriddenMetadata: null }); return true; }
  if (method === 'thread/resume') {
    return conv.handle(method, params, { ...fake, reply: (res) => { const t = read()[id]; fake.reply(t ? { ...res, ...reported(t) } : res); } });
  }
  return false;
}

module.exports = { handle };
