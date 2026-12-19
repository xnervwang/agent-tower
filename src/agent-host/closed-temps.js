// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether a conversation of the conversation host is a temporary one whose tab closed and that counts down to its
 * deletion: the windows' session lists keep that in each project's record under the shared folder
 * (src/session-store.js tempsIn), and the host, which has no session list, reads those records.
 */
const path = require('path');
const sessionStore = require('../session-store');
const { sharedHome } = require('../files');
const { sourceIdOf } = require('./alive');

/* For engine `engine`'s conversation `id`; `shared` is the shared folder, sharedHome() when not given. */
function closedTemporary(engine, id, shared = '') {
  const sourceId = sourceIdOf(String(engine || ''));
  if (!sourceId || !id) return false;
  let t = null;
  try { t = sessionStore.tempsIn(path.join(shared || sharedHome(), sessionStore.STORE_DIR)).get(sessionStore.storeKey(sourceId, String(id))); } catch (_) { t = null; }
  return !!t && t.temp.closedAt > 0;
}

module.exports = { closedTemporary };
