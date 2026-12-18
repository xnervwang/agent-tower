// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Before the work plan in Codex installs its plugin (src/host/codex-work-plan.js), the copies no installed extension
 * keeps any more have their registration taken out of config.toml (the engine's dropStrayPlugins,
 * src/engines/codex/plugin-strays.js): an extension uninstalled from every editor on this machine can leave its copy
 * registered, with hooks that do nothing but that a conversation would run beside those of this extension's copy. An
 * extension counts as installed when this editor has it (vscode.extensions) or another editor on this machine holds a
 * copy of it; the extensions Agent Tower replaces count as keeping no copy, installed or not (plugin-strays.js kept()),
 * so the copy an earlier release of one registered is taken out at once.
 *
 *   settle(engine, status, { vscode, python, say, failed })   Promise of the plugin status to go on with: `status` when
 *                                                     nothing was taken out, else the status read again. failed() is
 *                                                     called for each step that failed or left a copy registered.
 */
const strays = require('../../../src/engines/codex/plugin-strays');

const msgOf = (e) => String((e && e.message) || e || 'no reason was given');

async function settle(engine, status, { vscode, python, say = () => {}, failed = () => {} } = {}) {
  if (!engine || typeof engine.dropStrayPlugins !== 'function') return status;
  const installed = (id) => {
    try { if (vscode && vscode.extensions && vscode.extensions.getExtension(id)) return true; } catch (_) { /* asked of the machine below */ }
    return strays.installedHere(id);
  };
  let r;
  try { r = await engine.dropStrayPlugins({ installed }); } catch (e) { failed(); say(`taking out the copies of the plugin no installed extension keeps failed: ${msgOf(e)}`); return status; }
  for (const l of (r && r.left) || []) { failed(); say(`${l.id} is still registered in config.toml: ${l.said}`); }
  if (!r || !r.dropped.length) return status;
  say(`took out of config.toml ${r.dropped.join(', ')}, the same plugin from the marketplace of an extension no editor here has installed`);
  try { return await engine.pluginStatus({ python }); } catch (e) { failed(); say(`reading the plugin's status again failed: ${msgOf(e)}`); return status; }
}

module.exports = { settle };
