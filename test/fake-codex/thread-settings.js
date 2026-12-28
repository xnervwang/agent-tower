// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's per-conversation settings, loaded through FAKE_CODEX_EXTRA before test/fake-codex/conv.js.
 * It keeps them in conv.js's record of each thread (the JSON file FAKE_CONV_STATE), as Codex 0.179 keeps them with the
 * thread, so another stand-in process that opens the thread, for example after the conversation host closed it,
 * reports the last settings.
 *
 *   thread/settings/update   keeps the settings given (model, effort, serviceTier, collaborationMode, approvalPolicy,
 *                            approvalsReviewer, sandboxPolicy, permissions) in the thread's record, answers {} and
 *                            sends thread/settings/updated; with FAKE_CODEX_SETTINGS=unsupported it fails the request
 *                            the way an app-server without the method does, and with FAKE_CODEX_SETTINGS_LATE=1 as well
 *                            it holds those answers back until fake/settings/answer
 *   fake/settings/answer     gives the answers held back, in the order asked, and answers the later ones at once
 *   turn/start               keeps the same settings from the request in the record, as Codex keeps a turn's settings
 *                            for the turns after it; conv.js runs the turn
 *   thread/resume            conv.js's answer, which gives the record's model and effort, plus the record's
 *                            serviceTier, collaborationMode and approval settings
 *   collaborationMode/list   Codex's two presets, Plan and Default
 *   config/batchWrite        answers as if the edits were written, so a chosen speed counts as written to config.toml
 *                            (FAKE_CODEX_LOG has the edits)
 */
const fs = require('fs');
const conv = require('./conv.js');
/* The model provider the stand-in reports for a conversation (thread-provider.js). */
const PROVIDER = require('./thread-provider');

const stateFile = process.env.FAKE_CONV_STATE || '';
const read = () => { try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch (_) { return {}; } };
/* Written whole through a file beside it: a reader, a test or another stand-in, finds the old content or the new. */
const write = (s) => { if (stateFile) { const tmp = `${stateFile}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(s)); fs.renameSync(tmp, stateFile); } };
const FIELDS = ['serviceTier', 'collaborationMode', 'approvalPolicy', 'approvalsReviewer', 'sandboxPolicy', 'permissions'];
/* The sandbox of each built-in permission profile, as thread/resume reports it. */
const PROFILE_SANDBOX = {
  ':read-only': { type: 'readOnly', networkAccess: false },
  ':workspace': { type: 'workspaceWrite', writableRoots: [], networkAccess: false, excludeTmpdirEnvVar: false, excludeSlashTmp: false },
  ':danger-full-access': { type: 'dangerFullAccess' },
};
const UNSUPPORTED = 'Invalid request: unknown variant `thread/settings/update`, expected one of `initialize`, `thread/start`, `thread/resume`';
/* The answers held back (FAKE_CODEX_SETTINGS_LATE) until fake/settings/answer. */
let late = process.env.FAKE_CODEX_SETTINGS_LATE === '1';
const lateAnswers = [];

/* Stores the settings in request params `p` in thread `id`'s record, including conv.js's model and effort; a
   collaboration mode's model and effort take precedence over the top-level ones. */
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

/* The fields that thread/settings/updated and thread/resume report for record `t`. */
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
    if (process.env.FAKE_CODEX_SETTINGS === 'unsupported') {
      if (late) lateAnswers.push(() => fake.fail(UNSUPPORTED)); else fake.fail(UNSUPPORTED);
      return true;
    }
    const t = keep(id, params);
    if (!t) { fake.fail(`thread not found: ${id}`); return true; }
    fake.reply({});
    const r = reported(t);
    const { sandbox, ...rest } = r;
    fake.send({ method: 'thread/settings/updated', params: { threadId: id, threadSettings: { cwd: t.cwd || '/w', model: t.model, modelProvider: PROVIDER, effort: t.effort,
      ...rest, ...(sandbox ? { sandboxPolicy: sandbox } : {}) } } });
    return true;
  }
  if (method === 'fake/settings/answer') {
    late = false;
    const n = lateAnswers.length;
    for (const answer of lateAnswers.splice(0)) answer();
    fake.reply({ answered: n });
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
