// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The other copies of the work plan plugin in Codex (plugin.js otherCopies) that no installed extension keeps. An
 * extension that installed its own copy and was uninstalled can leave it registered in config.toml (its uninstall
 * removes it only with a codex program to remove it with, and only once no editor on the machine holds the
 * extension), and then that copy's hooks do nothing, while Codex still loading it keeps this extension's copy from
 * being loaded (plugin.js install). Such a copy's registration is taken out, so that this extension's copy is loaded.
 *
 * A copy is kept by an extension when the folder of its marketplace (config.toml [marketplaces.<name>] source) is in
 * that extension's global storage and that extension is installed (`installed(id)`), and, in no extension's folder,
 * while the folder is there. A copy whose marketplace config.toml does not name counts as kept: nothing tells it apart.
 *
 *   strays(config, installed)   the ids of the loaded other copies no installed extension keeps, in order
 *   dropStrays({ server, installed })
 *                    takes each one's registration out of config.toml with Codex's config/batchWrite: its
 *                    [plugins."<id>"] entry, and its marketplace's [marketplaces.<name>] entry when no other plugin
 *                    config.toml lists comes from that marketplace. That is what makes Codex stop loading it. The
 *                    trust given to its hooks and its files in Codex's cache are left: with no registration Codex
 *                    loads neither, and its plans in its data folder are left too. config.toml is read back; resolves
 *                    to { dropped: [id], left: [{ id, said }] }, `left` being the ones still registered.
 *   installedHere(id, home)     whether an editor on this machine holds a copy of extension `id` it has not marked for
 *                    deletion (chat/src/shared/installed-copies.js)
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const copies = require('../../../chat/src/shared/installed-copies');

const marketOf = (id) => String(id).slice(String(id).indexOf('@') + 1);
const msgOf = (e) => String((e && e.message) || e || '');

/** The id of the extension whose global storage `dir` is in, lower case, or '' when it is in none. */
function ownerOf(dir) {
  const parts = path.resolve(String(dir || '')).split(/[\\/]+/);
  const i = parts.map((p) => p.toLowerCase()).lastIndexOf('globalstorage');
  const id = i >= 0 ? parts[i + 1] || '' : '';
  return /^[\w-]+\.[\w.-]+$/.test(id) ? id.toLowerCase() : '';
}

const installedHere = (id, home = os.homedir()) => copies.roots(undefined, home).some((d) => copies.liveCopies(d, id).length > 0);

function kept(config, id, installed) {
  const m = config.marketplaces[marketOf(id)];
  const source = m && typeof m === 'object' && typeof m.source === 'string' ? m.source : '';
  if (!source) return true;
  const owner = ownerOf(source);
  if (owner) { try { return !!installed(owner); } catch (_) { return true; } }
  return fs.existsSync(source);
}

/* `loaded`: plugin.js otherCopies(config), the other copies Codex loads. */
function strays(config, loaded, installed = installedHere) {
  return loaded.filter((id) => !kept(config, id, installed));
}

/* `readConfig` and `otherCopies` are plugin.js's. */
async function dropStrays({ server, installed = installedHere, readConfig, otherCopies }) {
  const before = await readConfig(server);
  const ids = strays(before, otherCopies(before), installed);
  if (!ids.length) return { dropped: [], left: [] };
  const gone = new Set(ids);
  const markets = [...new Set(ids.map(marketOf))].filter((m) => before.marketplaces[m] !== undefined
    && !Object.keys(before.plugins).some((p) => !gone.has(p) && marketOf(p) === m));
  const edits = [...ids.map((id) => `plugins.${JSON.stringify(id)}`), ...markets.map((m) => `marketplaces.${JSON.stringify(m)}`)]
    .map((keyPath) => ({ keyPath, value: null, mergeStrategy: 'replace' }));
  let said = '';
  try { await server.request('config/batchWrite', { edits, filePath: null, expectedVersion: null, reloadUserConfig: true }); } catch (e) { said = msgOf(e); }
  const after = await readConfig(server);
  const still = ids.filter((id) => after.plugins[id] !== undefined && after.plugins[id] !== null);
  return { dropped: ids.filter((id) => !still.includes(id)), left: still.map((id) => ({ id, said: said || 'config.toml still registers it after the write' })) };
}

module.exports = { strays, dropStrays, ownerOf, installedHere };
