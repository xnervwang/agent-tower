// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * agentTower.chat.preferredLocation, as the Claude Code panel's claudeCode.preferredLocation: where Open (the editor
 * title bar's button and the status bar's item) shows the chat, 'panel' (a chat tab) or 'sidebar' (the chat sidebar).
 * The commands that start a conversation in a new tab set it to 'panel' and Open the Chat Sidebar sets it to 'sidebar',
 * in the user's settings, as Claude Code's Open in New Tab and Open in Side Bar do.
 *
 *   get()       'sidebar' while the setting says so, else 'panel'
 *   set(where)  Promise: writes `where` to the user's settings, skipped while they (or, with nothing set there, the
 *               default) already hold it and no write of this window is still under way. A failed write is logged.
 */
const KEY = 'preferredLocation';

function createPreferredLocation(vscode, prefix, { log = () => {} } = {}) {
  const config = () => vscode.workspace.getConfiguration(prefix);
  let writing = 0;
  const get = () => (config().get(KEY) === 'sidebar' ? 'sidebar' : 'panel');
  async function set(where) {
    const c = config();
    const seen = typeof c.inspect === 'function' ? c.inspect(KEY) : null;
    const held = seen ? (seen.globalValue !== undefined ? seen.globalValue : seen.defaultValue) : c.get(KEY, 'panel');
    if (writing === 0 && held === where) return;
    writing++;
    try {
      await c.update(KEY, where, vscode.ConfigurationTarget.Global);
    } catch (e) {
      log(`${prefix}.${KEY} could not be set to ${where}: ${(e && e.message) || e}`);
    } finally {
      writing--;
    }
  }
  return { get, set };
}

module.exports = { createPreferredLocation, KEY };
