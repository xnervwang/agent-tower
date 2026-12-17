// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether the session list says OpenCode is missing when it is, in a window where no OpenCode conversation was started
 * or opened yet, as Codex's codexWanted does for Codex (src/host/codex-cmds.js): once OpenCode is the agent of new
 * conversations (agentTower.chat.engine), the model setting names one of its models, OpenCode has kept conversations
 * on this machine (its session database or storage folder in its data folder, $XDG_DATA_HOME/opencode or
 * ~/.local/share/opencode), or an OpenCode conversation was started or opened in a window of this machine before
 * (WANTED_KEY in the extension's global state, which a reload and the next window still have). Many who use these pages
 * never use OpenCode: for them the list says nothing of it.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { engineOfModel } = require('../../../src/engines/index');

const WANTED_KEY = 'agentTower.chat.openCodeWanted';

/* deps: config (the agentTower.chat settings, get(name)), memo (globalState), home, env. */
function openCodeWanted({ config, memo, home = os.homedir(), env = process.env } = {}) {
  try { if (memo && memo.get(WANTED_KEY) === true) return true; } catch (_) { /* not kept */ }
  let engine = '', model = '';
  try { engine = String((config && config.get('engine')) || ''); model = String((config && config.get('model')) || '').trim(); } catch (_) { engine = ''; model = ''; }
  if (engine === 'opencode') return true;
  if (model && engineOfModel(model) === 'opencode') return true;
  const data = path.join(env.XDG_DATA_HOME || path.join(home, '.local', 'share'), 'opencode');
  try { if (fs.statSync(path.join(data, 'opencode.db')).isFile()) return true; } catch (_) { /* none */ }
  try { if (fs.statSync(path.join(data, 'storage')).isDirectory()) return true; } catch (_) { /* none */ }
  return false;
}

/* Keeps that an OpenCode conversation was started or opened here. */
function noteOpenCodeWanted(memo) {
  try { return Promise.resolve(memo && memo.get(WANTED_KEY) === true ? undefined : memo.update(WANTED_KEY, true)).catch(() => {}); } catch (_) { return Promise.resolve(); }
}

module.exports = { openCodeWanted, noteOpenCodeWanted, WANTED_KEY };
