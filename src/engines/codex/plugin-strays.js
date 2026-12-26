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
 * the global storage of an installed extension (`installed(id)`) other than those Agent Tower replaces
 * (src/old-extensions.js IDS), whose last releases keep nothing; when it is a folder of its own in the home folder,
 * <home>/.<name>/marketplace/... (where an extension stages it for every editor on the machine, as this one does in
 * .agent-tower), while an extension named <name> of any publisher is installed; and, in no extension's folder, while
 * the folder is there. Such a home folder stays after its extension is uninstalled, so going by the folder alone would
 * keep a copy nothing runs any more loaded, and this extension's copy never. A copy whose marketplace config.toml does
 * not name counts as kept: nothing tells it apart.
 *
 *   strays(config, installed)   the ids of the loaded other copies no installed extension keeps, in order
 *   dropStrays({ server, home, installed })
 *                    takes each one's registration out of config.toml with Codex's config/batchWrite: its
 *                    [plugins."<id>"] entry, and its marketplace's [marketplaces.<name>] entry when no other plugin
 *                    config.toml lists comes from that marketplace. That is what makes Codex stop loading it. The
 *                    trust given to its hooks and its files in Codex's cache are left: with no registration Codex
 *                    loads neither. config.toml is read back, and the plans of the ones taken out are taken over
 *                    (takeOverPlans); resolves to { dropped: [id], left: [{ id, said }], moved: [...] }, `left` being
 *                    the ones still registered.
 *   offStrays(config, installed)  the ids of the other copies config.toml registers with enabled = false that no
 *                    installed extension keeps, in order: Codex loads none of them, and their plans are taken over too
 *                    (plugin.js install)
 *   dropOffStrays({ server, installed, readConfig })
 *                    takes those copies' registration out of config.toml as dropStrays does, once this copy's install
 *                    has written whether Codex loads it (plugin.js install): that install reads the copy set not to be
 *                    loaded first and keeps this one from loading too, so only the setting outlives the copy. Resolves
 *                    to { dropped: [id], left: [{ id, said }] }.
 *   leftStrays(home, config, installed)  the ids of the copies the extension this one replaces installed under an
 *                    earlier name (EARLIER), whose data folder in CODEX_HOME `home` is still a folder while config.toml
 *                    does not register them and the extension that installed them is not installed: an uninstall took
 *                    out the registration and left the plans. Their plans are taken over once this copy is installed
 *                    (plugin.js takeLeftPlans). A folder of any other copy config.toml does not register is left
 *                    alone, since nothing says whose it is.
 *   takeOverPlans(home, ids)    the plans in the data folder of each copy `ids` names, moved into this copy's: each
 *                    conversation's files as plugin-plans.js mergePlans moves them, then that folder replaced by a link
 *                    to this copy's, so that a conversation an app-server still runs with that copy's hooks goes on
 *                    writing the same plans. Only copies no installed extension keeps are named: another extension's
 *                    folder also holds what its windows write there. A folder with no plan is left as it is, and so is
 *                    one with a plan that parses nowhere, with what parses copied. The time of the move is kept beside
 *                    the plans, and the link goes LINK_MS later unless config.toml registers that copy again
 *                    (dropOldLinks). Returns [{ id, copied: [thread id], linked }].
 *   dropOldCaches(home, config, { now, starts, machine })
 *                    removes Codex's cache of the plugin copies that the extensions Agent Tower replaces had installed
 *                    (REPLACED_MARKETS), <home>/plugins/cache/<marketplace> (`home` being CODEX_HOME), once no codex
 *                    program can still run their hooks. The replaced extensions' last releases take the registration
 *                    out of config.toml but leave the cache, since a conversation that a codex program started earlier
 *                    still runs that copy's hooks from there. The first call that finds config.toml naming neither the
 *                    marketplace nor a plugin of it writes a record beside this copy's plans (cacheLeftFile) holding
 *                    the time config.toml was last written (or the time of the call, when the call is earlier or the
 *                    file's time cannot be read): a codex program started after that time read a config.toml that names
 *                    nothing of the copy. With `config` null the test is whether the text of <home>/config.toml
 *                    mentions the marketplace's name at all, so that a window can look without starting Codex. A later
 *                    call, once every codex program of the user running on this machine started after the recorded
 *                    time (`starts()`, codex-starts.js), writes that down for machine `machine` (pythons.js
 *                    machineName(), cacheClearFile): none of them loaded that copy, and none started later will. When
 *                    the start times cannot be read, nothing is written. Machines that share a home folder (a home on
 *                    NFS) share CODEX_HOME, and each can read only its own processes, so the folder goes once every
 *                    machine that may run codex with it has written that down: this one and each with a Python on
 *                    record in this copy's plan folder (pythons.js, which each machine rewrites when it stages the copy)
 *                    that a machine rewrote within RECORD_TTL_MS. While config.toml names it again, the record and what
 *                    each machine wrote down go. A cache folder that is a link is left alone. Resolves to the
 *                    marketplaces whose cache went.
 *   installedHere(id, home)     whether an editor on this machine holds a copy of extension `id` it has not marked for
 *                    deletion (chat/src/shared/installed-copies.js)
 *   machinesOf(mine, machine, now)  the machines that may run codex with the CODEX_HOME of plan folder `mine`, as
 *                    dropOldCaches waits for them (plugin-python.js waits for the same)
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const copies = require('../../../chat/src/shared/installed-copies');
const names = require('./plugin-names');
const plans = require('./plugin-plans');
const { codexStarts } = require('./codex-starts');
const pythons = require('../../../chat/src/claude-workplan/pythons');
/* The extensions Agent Tower replaces; they keep no copy (kept()). */
const REPLACED = require('../../old-extensions').IDS;

/* How long the link at another copy's data folder stays after its plans moved. */
const LINK_MS = 7 * 24 * 3600 * 1000;
/* Beside the plans, one for each copy whose plans were moved in: { at }, in epoch milliseconds. */
const movedFile = (market) => `moved-from-${market}.json`;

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

/** The name of the extension whose own folder in the home folder `dir` is in (<home>/.<name>/marketplace/...), lower
    case, or ''. */
function homeOwnerOf(dir, home = os.homedir()) {
  /* The home folder is often a link (/home/<user> to /local/home/<user>), and config.toml may name either side. */
  const real = (p) => { try { return fs.realpathSync.native(p); } catch (_) { return path.resolve(p); } };
  const rel = path.relative(real(home), real(String(dir || '')));
  const parts = rel.split(/[\\/]+/);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel) || parts.length < 2 || parts[1] !== 'marketplace') return '';
  const m = /^\.([a-z0-9][\w-]*)$/i.exec(parts[0]);
  return m ? m[1].toLowerCase() : '';
}

/** The ids of the extensions named `name`, of any publisher, that an editor on this machine has a folder for. */
function idsNamed(name, home = os.homedir()) {
  const ids = new Set();
  const re = new RegExp(`^([\\w-]+)\\.${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-\\d`, 'i');
  for (const d of copies.roots(undefined, home)) {
    let names = [];
    try { names = fs.readdirSync(d); } catch (_) { continue; }
    for (const n of names) { const m = re.exec(n); if (m) ids.add(`${m[1]}.${name}`.toLowerCase()); }
  }
  return [...ids];
}

/* Whether an installed extension keeps the copy `id` (see the top). */
function kept(config, id, installed) {
  const m = config.marketplaces[marketOf(id)];
  const source = m && typeof m === 'object' && typeof m.source === 'string' ? m.source : '';
  if (!source) return true;
  const owner = ownerOf(source);
  if (owner) { if (REPLACED.includes(owner)) return false; try { return !!installed(owner); } catch (_) { return true; } }
  const named = homeOwnerOf(source);
  if (named) { try { return idsNamed(named).some((x) => !REPLACED.includes(x) && installed(x)); } catch (_) { return true; } }
  return fs.existsSync(source);
}

/* `loaded`: plugin.js otherCopies(config), the other copies Codex loads. */
function strays(config, loaded, installed = installedHere) {
  return loaded.filter((id) => !kept(config, id, installed));
}

const offStrays = (config, installed = installedHere) => strays(config, Object.keys(config.plugins).filter((id) => names.isOtherCopy(id)
  && config.plugins[id] && config.plugins[id].enabled === false).sort(), installed);

/* The data folders of the other copies in CODEX_HOME `home`: [{ id, market, dir }], in order. */
function otherDataDirs(home) {
  const root = names.dataRoot(home);
  let list = [];
  try { list = fs.readdirSync(root); } catch (_) { return []; }
  const lead = `${names.PLUGIN}-`;
  return list.filter((n) => n.startsWith(lead) && n !== names.DATA_DIR && n.length > lead.length).sort()
    .map((n) => { const market = n.slice(lead.length); return { id: `${names.PLUGIN}@${market}`, market, dir: path.join(root, n) }; })
    .filter((o) => names.isOtherCopy(o.id));
}

const registered = (config, id) => config.plugins[id] !== undefined && config.plugins[id] !== null;

/* The copies of the plugin the extension this one replaces installed under an earlier name, each with the id of the
   extension that installed it. */
const EARLIER = Object.freeze({ 'agent-work-plan@codex-extras': 'xnervwang.codex-extras' });

function leftStrays(home, config, installed = installedHere) {
  const held = (ext) => { try { return !!installed(ext); } catch (_) { return true; } };
  return otherDataDirs(home).filter((o) => Object.prototype.hasOwnProperty.call(EARLIER, o.id) && plans.kindAt(o.dir) === 'dir'
    && !registered(config, o.id) && !held(EARLIER[o.id])).map((o) => o.id);
}

/* A link at `from` to folder `to`; whether one is there. */
function linkTo(from, to, platform = process.platform) {
  try { fs.symlinkSync(to, from, platform === 'win32' ? 'junction' : 'dir'); return true; } catch (_) { return plans.kindAt(from) === 'link'; }
}

function takeOverPlans(home, ids, { now = Date.now(), platform = process.platform } = {}) {
  const out = [];
  const mine = names.planDir(home);
  const wanted = new Set(ids || []);
  for (const o of otherDataDirs(home)) {
    if (!wanted.has(o.id) || plans.kindAt(o.dir) !== 'dir' || !plans.groupsIn(o.dir).size) continue;
    const r = plans.mergePlans(mine, [o.dir], { now });
    let linked = false;
    if (!r.skipped.length) {
      fs.mkdirSync(mine, { recursive: true });
      fs.writeFileSync(path.join(mine, movedFile(o.market)), `${JSON.stringify({ at: now })}\n`);
      fs.rmSync(o.dir, { recursive: true, force: true });
      linked = linkTo(o.dir, mine, platform);
    }
    out.push({ id: o.id, copied: r.copied, linked });
  }
  return out;
}

/* Removes the link at each other copy's data folder once LINK_MS have passed since its plans moved, unless config.toml
   registers that copy again; returns the ids whose link went. */
function dropOldLinks(home, config, { now = Date.now() } = {}) {
  const gone = [];
  const mine = names.planDir(home);
  for (const o of otherDataDirs(home)) {
    if (plans.kindAt(o.dir) !== 'link' || registered(config, o.id)) continue;
    let at = 0;
    try { at = Number(JSON.parse(fs.readFileSync(path.join(mine, movedFile(o.market)), 'utf8')).at) || 0; } catch (_) { /* no record */ }
    if (at && now - at < LINK_MS) continue;
    try { fs.unlinkSync(o.dir); } catch (_) { continue; }
    try { fs.unlinkSync(path.join(mine, movedFile(o.market))); } catch (_) { /* gone */ }
    gone.push(o.id);
  }
  return gone;
}

/* The marketplaces from which the extensions Agent Tower replaces registered their copies of the plugin: Codex Plus's,
   and the one of its earlier name (EARLIER). */
const REPLACED_MARKETS = Object.freeze(['codex-plus', 'codex-extras']);
/* The record dropOldCaches keeps for one of REPLACED_MARKETS, beside this copy's plans: { at }. */
const cacheLeftFile = (market) => `cache-left-${market}.json`;
/* What machine `machine` wrote down for that record, beside it: { at }, the record's time, once none of its codex
   programs started before that time. One file per machine, so that machines writing at once lose nothing. */
const cacheClearFile = (market, machine) => `cache-clear-${market}.${machine}.json`;

/* The time in the file `file` holds as { at }, 0 when it holds none. */
const atIn = (file) => { try { return Number(JSON.parse(fs.readFileSync(file, 'utf8')).at) || 0; } catch (_) { return 0; } };

/* Removes what every machine wrote down for marketplace `market` in plan folder `mine`. */
function dropClears(mine, market) {
  let list = [];
  try { list = fs.readdirSync(mine); } catch (_) { return; }
  const lead = `cache-clear-${market}.`;
  for (const n of list) if (n.startsWith(lead) && n.endsWith('.json')) { try { fs.unlinkSync(path.join(mine, n)); } catch (_) { /* gone */ } }
}

/* The machines that may run codex with the CODEX_HOME of plan folder `mine`: `machine`, and each with a Python on
   record there that a machine rewrote within RECORD_TTL_MS. */
function machinesOf(mine, machine, now) {
  const out = new Set([machine]);
  for (const n of pythons.names(mine)) {
    try { if (now - fs.statSync(path.join(mine, pythons.DIR, n)).mtimeMs <= pythons.RECORD_TTL_MS) out.add(n); } catch (_) { /* gone */ }
  }
  return [...out];
}

/* Whether config.toml names marketplace `market` or a plugin of it: from `config` (plugin.js readConfig), or with none
   from the text of <home>/config.toml, where any mention of the name counts, and so does a file that cannot be read. */
function namedIn(config, home, market) {
  if (config) {
    return (config.marketplaces[market] !== undefined && config.marketplaces[market] !== null)
      || Object.keys(config.plugins).some((id) => registered(config, id) && marketOf(id) === market);
  }
  try { return fs.readFileSync(path.join(home, 'config.toml'), 'utf8').includes(market); } catch (e) { return !(e && e.code === 'ENOENT'); }
}

async function dropOldCaches(home, config, { now = Date.now(), starts = codexStarts, machine = pythons.machineName() } = {}) {
  const gone = [];
  const mine = names.planDir(home);
  for (const market of REPLACED_MARKETS) {
    const dir = path.join(home, 'plugins', 'cache', market);
    const record = path.join(mine, cacheLeftFile(market));
    const named = namedIn(config, home, market);
    let st = null;
    try { st = fs.lstatSync(dir); } catch (_) { st = null; }
    if (named || !st || !st.isDirectory()) {
      try { fs.unlinkSync(record); } catch (_) { /* none */ }
      dropClears(mine, market);
      continue;
    }
    const at = atIn(record);
    if (!at) {
      let written = now;
      try { written = Math.min(now, fs.statSync(path.join(home, 'config.toml')).mtimeMs); } catch (_) { written = now; }
      try { fs.mkdirSync(mine, { recursive: true }); fs.writeFileSync(record, `${JSON.stringify({ at: written })}\n`); } catch (_) { /* written next time */ }
      continue;
    }
    const cleared = (m) => atIn(path.join(mine, cacheClearFile(market, m))) === at;
    if (!cleared(machine)) {
      const list = await starts();
      if (!Array.isArray(list) || list.some((ms) => !(ms > at))) continue;
      try { fs.writeFileSync(path.join(mine, cacheClearFile(market, machine)), `${JSON.stringify({ at })}\n`); } catch (_) { continue; }
    }
    if (!machinesOf(mine, machine, now).every(cleared)) continue;
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) { continue; }
    try { fs.unlinkSync(record); } catch (_) { /* gone */ }
    dropClears(mine, market);
    gone.push(market);
  }
  return gone;
}

/* Takes the [plugins."<id>"] entry of each of `ids` out of config.toml, with the [marketplaces.<name>] entry of each
   marketplace no other plugin in `before` comes from, and reads config.toml back: { dropped, left }. */
async function takeOut(server, readConfig, before, ids) {
  const gone = new Set(ids);
  const markets = [...new Set(ids.map(marketOf))].filter((m) => before.marketplaces[m] !== undefined
    && !Object.keys(before.plugins).some((p) => !gone.has(p) && marketOf(p) === m));
  const edits = [...ids.map((id) => `plugins.${JSON.stringify(id)}`), ...markets.map((m) => `marketplaces.${JSON.stringify(m)}`)]
    .map((keyPath) => ({ keyPath, value: null, mergeStrategy: 'replace' }));
  let said = '';
  try { await server.request('config/batchWrite', { edits, filePath: null, expectedVersion: null, reloadUserConfig: true }); } catch (e) { said = msgOf(e); }
  const after = await readConfig(server);
  const still = ids.filter((id) => registered(after, id));
  return { dropped: ids.filter((id) => !still.includes(id)),
    left: still.map((id) => ({ id, said: said || 'config.toml still registers it after the write' })) };
}

/* `readConfig` and `otherCopies` are plugin.js's. `home` is the CODEX_HOME the app-server uses, for the plans. */
async function dropStrays({ server, home = '', installed = installedHere, readConfig, otherCopies }) {
  const before = await readConfig(server);
  const ids = strays(before, otherCopies(before), installed);
  if (!ids.length) return { dropped: [], left: [], moved: [] };
  const { dropped, left } = await takeOut(server, readConfig, before, ids);
  return { dropped, left, moved: home ? takeOverPlans(home, dropped) : [] };
}

async function dropOffStrays({ server, installed = installedHere, readConfig }) {
  const before = await readConfig(server);
  const ids = offStrays(before, installed);
  return ids.length ? takeOut(server, readConfig, before, ids) : { dropped: [], left: [] };
}

module.exports = { homeOwnerOf, idsNamed, strays, offStrays, leftStrays, EARLIER, dropStrays, dropOffStrays, takeOverPlans, dropOldLinks, dropOldCaches, REPLACED_MARKETS, cacheLeftFile, cacheClearFile, otherDataDirs, ownerOf, installedHere,
  LINK_MS, movedFile, machinesOf };
