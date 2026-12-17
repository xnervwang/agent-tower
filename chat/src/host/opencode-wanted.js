// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether the session list says OpenCode is missing when it is, in a window where no OpenCode conversation was started
 * or opened yet, as Codex's codexWanted does for Codex (src/host/codex-cmds.js): once OpenCode is the agent of new
 * conversations (agentTower.chat.engine), the model setting names one of its models, or an OpenCode conversation was
 * started or opened in a window of this machine before (WANTED_KEY in the extension's global state, which a reload and
 * the next window still have). Many who use these pages never use OpenCode: for them the list says nothing of it.
 */
const { engineOfModel } = require('../../../src/engines/index');

const WANTED_KEY = 'agentTower.chat.openCodeWanted';

/* deps: config (the agentTower.chat settings, get(name)), memo (globalState). */
function openCodeWanted({ config, memo } = {}) {
  try { if (memo && memo.get(WANTED_KEY) === true) return true; } catch (_) { /* not kept */ }
  let engine = '', model = '';
  try { engine = String((config && config.get('engine')) || ''); model = String((config && config.get('model')) || '').trim(); } catch (_) { engine = ''; model = ''; }
  if (engine === 'opencode') return true;
  return !!model && engineOfModel(model) === 'opencode';
}

/* Keeps that an OpenCode conversation was started or opened here. */
function noteOpenCodeWanted(memo) {
  try { return Promise.resolve(memo && memo.get(WANTED_KEY) === true ? undefined : memo.update(WANTED_KEY, true)).catch(() => {}); } catch (_) { return Promise.resolve(); }
}

module.exports = { openCodeWanted, noteOpenCodeWanted, WANTED_KEY };
