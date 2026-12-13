// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's answers for plugins (FAKE_CODEX_EXTRA, test/fake-codex-app-server.js), as Codex 0.177 gives
 * them, kept in the config.toml and the cache of the CODEX_HOME it runs with:
 *
 *   marketplace/add      registers <source>/.agents/plugins/marketplace.json under the name it gives; the same name from
 *                        another source is refused, as Codex refuses it
 *   marketplace/remove   refused for a marketplace that is not registered
 *   plugin/install       copies the plugin into plugins/cache/<marketplace>/<plugin>/<version>/ and lists it as loaded
 *                        when config.toml does not list it yet
 *   plugin/uninstall     removes it from the cache and from config.toml, and is no error for one that is not there
 *   hooks/list           the hooks of each loaded plugin, keyed as Codex keys them, with a hash of the command and the
 *                        hooks folder's files, trusted when config.toml holds that hash
 *   config/read          config.toml as tables
 *   config/batchWrite    upsert of a value, and replace with null of a key or a whole table
 *
 * config.toml is kept in a small subset of TOML: tables with bare or quoted names, and values that are JSON.
 * FAKE_CODEX_WRITES_IGNORED makes config/batchWrite answer as if it wrote and change nothing; FAKE_CODEX_OVERRIDDEN
 * makes it answer okOverridden.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const home = () => process.env.CODEX_HOME || '';
const configFile = () => path.join(home(), 'config.toml');
const BARE = /^[A-Za-z0-9_-]+$/;

/* `a."b.c".d` -> ['a', 'b.c', 'd']. */
function segmentsOf(text) {
  const out = [];
  const re = /\s*(?:"((?:[^"\\]|\\.)*)"|([A-Za-z0-9_-]+))\s*(\.|$)/y;
  let m;
  while (re.lastIndex < text.length && (m = re.exec(text))) {
    out.push(m[1] !== undefined ? JSON.parse(`"${m[1]}"`) : m[2]);
    if (!m[3]) break;
  }
  return out;
}
const nameOf = (segs) => segs.map((s) => (BARE.test(s) ? s : JSON.stringify(s))).join('.');
const same = (a, b) => a.length === b.length && a.every((s, i) => s === b[i]);
const under = (a, prefix) => a.length >= prefix.length && prefix.every((s, i) => s === a[i]);

function load() {
  const doc = { top: [], tables: [] };
  let text = '';
  try { text = fs.readFileSync(configFile(), 'utf8'); } catch (_) { return doc; }
  let cur = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const h = /^\[(.+)\]$/.exec(line);
    if (h) { cur = { segs: segmentsOf(h[1]), entries: [] }; doc.tables.push(cur); continue; }
    const m = /^([A-Za-z0-9_-]+)\s*=\s*(.+)$/.exec(line);
    if (m) (cur ? cur.entries : doc.top).push([m[1], JSON.parse(m[2])]);
  }
  return doc;
}

function save(doc) {
  const lines = doc.top.map(([k, v]) => `${k} = ${JSON.stringify(v)}`);
  for (const t of doc.tables) {
    if (lines.length) lines.push('');
    lines.push(`[${nameOf(t.segs)}]`, ...t.entries.map(([k, v]) => `${k} = ${JSON.stringify(v)}`));
  }
  fs.mkdirSync(home(), { recursive: true });
  fs.writeFileSync(configFile(), lines.join('\n') + '\n');
}

const table = (doc, segs) => doc.tables.find((t) => same(t.segs, segs)) || null;
function setValue(doc, segs, value) {
  if (segs.length === 1) {
    const e = doc.top.find(([k]) => k === segs[0]);
    if (e) e[1] = value; else doc.top.push([segs[0], value]);
    return;
  }
  const at = segs.slice(0, -1);
  let t = table(doc, at);
  if (!t) { t = { segs: at, entries: [] }; doc.tables.push(t); }
  const e = t.entries.find(([k]) => k === segs[segs.length - 1]);
  if (e) e[1] = value; else t.entries.push([segs[segs.length - 1], value]);
}
function removeKey(doc, segs) {
  const before = doc.tables.length;
  doc.tables = doc.tables.filter((t) => !under(t.segs, segs));
  if (doc.tables.length !== before) return;
  if (segs.length === 1) { doc.top = doc.top.filter(([k]) => k !== segs[0]); return; }
  const t = table(doc, segs.slice(0, -1));
  if (t) t.entries = t.entries.filter(([k]) => k !== segs[segs.length - 1]);
}

/* config.toml as nested tables. */
function tables(doc) {
  const root = {};
  const at = (segs) => { let o = root; for (const s of segs) { o[s] = o[s] && typeof o[s] === 'object' ? o[s] : {}; o = o[s]; } return o; };
  for (const [k, v] of doc.top) root[k] = v;
  for (const t of doc.tables) { const o = at(t.segs); for (const [k, v] of t.entries) o[k] = v; }
  return root;
}

const cacheOf = (marketplace, plugin) => path.join(home(), 'plugins', 'cache', marketplace, plugin);
const snake = (e) => e.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase();
const camel = (e) => e.charAt(0).toLowerCase() + e.slice(1);

function folderHash(dir) {
  const hash = crypto.createHash('sha256');
  const walk = (d) => {
    let list = [];
    try { list = fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)); } catch (_) { return; }
    for (const e of list) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p); else if (e.isFile()) hash.update(e.name).update(fs.readFileSync(p));
    }
  };
  walk(dir);
  return hash.digest('hex');
}

function hooksOf(doc) {
  const conf = tables(doc);
  const out = [];
  for (const [id, entry] of Object.entries(conf.plugins || {})) {
    if (entry && entry.enabled === false) continue;
    const [plugin, marketplace] = id.split('@');
    let versions = [];
    try { versions = fs.readdirSync(cacheOf(marketplace, plugin)); } catch (_) { continue; }
    if (!versions.length) continue;
    const root = path.join(cacheOf(marketplace, plugin), versions[0]);
    let hooks = {};
    try { hooks = JSON.parse(fs.readFileSync(path.join(root, 'hooks', 'hooks.json'), 'utf8')).hooks || {}; } catch (_) { continue; }
    const files = folderHash(path.join(root, 'hooks'));
    const state = (conf.hooks && conf.hooks.state) || {};
    for (const [event, groups] of Object.entries(hooks)) {
      (groups || []).forEach((g, gi) => (g.hooks || []).forEach((h, hi) => {
        const key = `${id}:hooks/hooks.json:${snake(event)}:${gi}:${hi}`;
        const command = String(h.command || '').split('${PLUGIN_ROOT}').join(root);
        const currentHash = `sha256:${crypto.createHash('sha256').update(`${key}\0${command}\0${files}`).digest('hex')}`;
        const trusted = state[key] && state[key].trusted_hash;
        out.push({ key, eventName: camel(event), handlerType: 'command', command, pluginId: id, source: 'plugin', enabled: true,
          isManaged: false, displayOrder: out.length, timeoutSec: h.timeout || 600, sourcePath: path.join(root, 'hooks', 'hooks.json'),
          currentHash, trustStatus: !trusted ? 'untrusted' : trusted === currentHash ? 'trusted' : 'modified' });
      }));
    }
  }
  return out;
}

function handle(method, params, fake) {
  const { reply, fail } = fake;
  switch (method) {
    case 'config/read': {
      const conf = tables(load());
      conf.skills = { ...(conf.skills || {}), config: JSON.parse(process.env.FAKE_CODEX_SKILLS || '[]') };
      reply({ config: conf });
      return true;
    }
    case 'config/batchWrite': {
      if (process.env.FAKE_CODEX_OVERRIDDEN) { reply({ status: 'okOverridden', version: 'v', filePath: configFile(), overriddenMetadata: {} }); return true; }
      if (!process.env.FAKE_CODEX_WRITES_IGNORED) {
        const doc = load();
        for (const e of params.edits || []) {
          const segs = segmentsOf(e.keyPath);
          if (e.value === null && e.mergeStrategy === 'replace') removeKey(doc, segs); else setValue(doc, segs, e.value);
        }
        save(doc);
      }
      reply({ status: 'ok', version: 'v', filePath: configFile(), overriddenMetadata: null });
      return true;
    }
    case 'marketplace/add': {
      let name;
      try { name = JSON.parse(fs.readFileSync(path.join(params.source, '.agents', 'plugins', 'marketplace.json'), 'utf8')).name; } catch (e) { fail(`no marketplace at ${params.source}: ${e.message}`); return true; }
      const doc = load();
      const t = table(doc, ['marketplaces', name]);
      const source = t && (t.entries.find(([k]) => k === 'source') || [])[1];
      if (t && source !== params.source) { fail(`marketplace '${name}' is already added from a different source; remove it before adding this source`); return true; }
      if (!t) { doc.tables.push({ segs: ['marketplaces', name], entries: [['source_type', 'local'], ['source', params.source]] }); save(doc); }
      reply({ marketplaceName: name, installedRoot: params.source, alreadyAdded: !!t });
      return true;
    }
    case 'marketplace/remove': {
      const doc = load();
      if (!table(doc, ['marketplaces', params.marketplaceName])) { fail(`marketplace \`${params.marketplaceName}\` is not configured or installed`); return true; }
      removeKey(doc, ['marketplaces', params.marketplaceName]);
      save(doc);
      reply({ marketplaceName: params.marketplaceName, installedRoot: null });
      return true;
    }
    case 'plugin/install': {
      const stage = path.dirname(path.dirname(path.dirname(params.marketplacePath)));
      const manifest = JSON.parse(fs.readFileSync(params.marketplacePath, 'utf8'));
      const entry = (manifest.plugins || []).find((p) => p.name === params.pluginName);
      if (!entry) { fail(`plugin ${params.pluginName} is not in ${params.marketplacePath}`); return true; }
      const from = path.resolve(stage, entry.source);
      const version = JSON.parse(fs.readFileSync(path.join(from, '.codex-plugin', 'plugin.json'), 'utf8')).version;
      const into = cacheOf(manifest.name, params.pluginName);
      fs.rmSync(into, { recursive: true, force: true });
      fs.mkdirSync(into, { recursive: true });
      fs.cpSync(from, path.join(into, version), { recursive: true });
      const doc = load();
      const id = `${params.pluginName}@${manifest.name}`;
      if (!table(doc, ['plugins', id])) { doc.tables.push({ segs: ['plugins', id], entries: [['enabled', true]] }); save(doc); }
      reply({ authPolicy: 'ON_INSTALL', appsNeedingAuth: [] });
      return true;
    }
    case 'plugin/uninstall': {
      const [plugin, marketplace] = String(params.pluginId || '').split('@');
      if (plugin && marketplace) fs.rmSync(cacheOf(marketplace, plugin), { recursive: true, force: true });
      const doc = load();
      removeKey(doc, ['plugins', params.pluginId]);
      save(doc);
      reply({});
      return true;
    }
    case 'hooks/list': {
      const hooks = hooksOf(load());
      const cwds = Array.isArray(params.cwds) && params.cwds.length ? params.cwds : [process.cwd()];
      reply({ data: cwds.map((cwd) => ({ cwd, hooks, warnings: [], errors: [] })) });
      return true;
    }
    default: return false;
  }
}

module.exports = { handle };
