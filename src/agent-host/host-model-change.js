// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model file (chat/src/host/model-file.js) of a Codex conversation whose model or effort the conversation host
 * changed for a supervisor while no VS Code window showed it (module-api.js setModel()). The file gets the change as a
 * window writes one it makes, with `told: false`, so that the window that next shows the conversation tells the user, as
 * it tells of a choice kept for a conversation no window showed (chat/src/host/set-model.js keepFor). Codex's own
 * extension records such a change at once and tells the user once a window shows the conversation.
 *
 * noteChange({ dir, sourceId, prefix, id, models, to, from, by, now, log }) writes it: `dir` is the conversation's plans
 * folder, `sourceId` its agent's source id and `prefix` the engine's prefix of the model ids in `models` (the models the
 * engines list, ModelInfo[]); `to` and `from` are { model, effort }, their models named with the prefix or without it,
 * and with no `from` the file's model and effort before are taken; `by` is { key, title } of the supervisor. Returns
 * whether the file was written.
 *
 * No editor API here.
 */
const { createModelFiles } = require('../../chat/src/host/model-file');

function noteChange({ dir, sourceId, prefix, id, models = [], to, from = null, by = {}, now = Date.now, log = () => {} }) {
  if (!dir || !sourceId || !prefix || !to) return false;
  const named = (m) => { const s = String(m || ''); return s && !s.startsWith(prefix) ? prefix + s : s; };
  const files = createModelFiles({ dir: () => dir, models: () => (Array.isArray(models) ? models : []), as: () => ({ agent: sourceId, prefix }), now, log });
  const was = from || files.read(id) || {};
  const change = { by: String(by.key || ''), byTitle: String(by.title || ''), at: now(), from: { model: named(was.model), effort: String(was.effort || '') }, told: false };
  /* An effort alone keeps the model it had. */
  return files.writeKept(id, { model: named(to.model || was.model), effort: String(to.effort || was.effort || '') }, change);
}

module.exports = { noteChange };
