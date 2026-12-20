// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What Codex's own settings page and composer show of Codex itself, read from the app-server, and the few changes that
 * page makes itself, sent as Codex's page sends them (the official extension, openai.chatgpt 26.1209):
 *
 *   skillList(o)             the skills for `$` in the message box: skills/list for the folder, the ones Codex has on,
 *                            each with where it comes from as Codex's list says it; the same answer skill-list.js reads
 *                            for the list beside the plans. With `all` the ones Codex has off too, for the settings
 *                            page's Skills; setSkillEnabled switches one with skills/config/write
 *   mcpServers(o)            MCP servers: config.toml's mcp_servers with mcpServerStatus/list (toolsAndAuthOnly, as Codex's
 *                            page asks), with the conversation's thread when one is named so that the state is the one
 *                            it runs with; setMcpServerEnabled writes mcp_servers.<name>.enabled with config/value/write,
 *                            writeMcpServer adds, changes or removes a server's entry with config/batchWrite as the form
 *                            of Codex's page does, and loginMcpServer starts a server's OAuth sign-in
 *                            (mcpServer/oauth/login), whose end comes as mcpServer/oauthLogin/completed;
 *                            reloadMcpServers is the settings page's Restart extension (config/mcpServer/reload)
 *   hookList(o)              hooks/list for the folder; setHookState writes hooks.state."<key>".enabled and .trusted_hash
 *                            with config/batchWrite, reloading the user's config
 *   pluginList(o)            plugin/list of the local marketplaces for the folder, with the marketplaces as Codex's
 *                            Marketplace tab lists them and whether Codex's plugins feature is on; setPluginEnabled writes
 *                            plugins.<id>.enabled; installCodexPlugin and uninstallCodexPlugin are plugin/install and
 *                            plugin/uninstall, addMarketplace, removeMarketplace and upgradeMarketplace the three
 *                            marketplace/ requests. An installed plugin that loads has the `mention` the message box sends
 *                            for it (the "+" menu's Plugins group), and a plugin with an icon of its own its `icon`
 *   personalization(o)       <CODEX_HOME>/AGENTS.md and whether AGENTS.override.md overrides it, and Codex's memories:
 *                            the memories feature (experimentalFeature/list, with no thread as Codex's page lists it) and
 *                            config.toml's memories table, read with Codex's page's defaults; saveInstructions writes
 *                            AGENTS.md (through it, when it is a symbolic link), setMemories writes the two
 *                            switches as that page does, resetMemories sends memory/reset
 *   configFile(o)            <CODEX_HOME>/config.toml, which { create: true } makes empty when it is not there, as
 *                            Codex's "Open config.toml" does before it opens the file, with the configWarning
 *                            notifications the channel's app-server sent, one for each summary and file, the last
 *                            WARNINGS_KEPT of them
 *   signOut(o)               account/logout; the account part (account.js) hears account/updated and reads again
 *   serviceTiers(o)          the speeds Codex offers the conversation's model, or o.model's (model/list's serviceTiers, read with the
 *                            hidden models as Codex's page reads them) and the one in use: config.toml's service_tier (the
 *                            profile's when one is in use), "default" being standard speed, else the model's
 *                            defaultServiceTier. Codex's page offers speeds only for a ChatGPT, personal access token or
 *                            Amazon Bedrock sign-in, and none that the account's requirements turn off
 *                            (configRequirements/read's featureRequirements fast_mode and ultrafast_mode).
 *                            For a named conversation the speed in use is its own, which a reload of config.toml does
 *                            not change: what Codex reported when it opened the conversation (tierOpened) or when its
 *                            settings changed (thread/settings/updated), else what config.toml gave the first time its
 *                            speeds were asked for. setServiceTier gives the conversation named the speed with
 *                            thread/settings/update, for its next turns (an app-server without that method gets the
 *                            speed with the conversation's next turn/start instead; conversation.js updateSettings
 *                            holds the pick, beyond the conversation object too, until Codex takes it), and writes
 *                            service_tier with config/batchWrite
 *                            as that page does ("default" for standard) when it is not the one saved there, for the
 *                            conversations started after it; the other open conversations keep theirs
 *   feedbackKinds(),         the kinds Codex's Share feedback dialog offers, and feedback/upload with the conversation's
 *   sendFeedback(o)          thread and the extension's version as the app_version tag, which sends the report (and with
 *                            includeLogs Codex's logs) to OpenAI, so a page asks
 *                            the user first; saveFeedback(o) is feedback/save, the same report kept in a ZIP file on this
 *                            machine
 *   onDidChangeCodexSettings(fn)   fn({ what, channel, ... }) when Codex says its skills changed ('skills'), an MCP server
 *                            started or failed ('mcpServers', with name, status, error, threadId), a conversation's speed
 *                            changed ('serviceTier', with threadId and tier, from thread/settings/updated), after one
 *                            of the writes above ('mcpServers', 'hooks', 'plugins', 'memories', 'instructions', 'account',
 *                            'serviceTier' with tier), or once a channel's app-server has read config.toml again
 *                            (config-reload.js, which calls this part's configReloaded(channel)): 'hooks', since the trust
 *                            in them may have been written by another app-server, such as the work plan's
 *
 * `o` is { sessionId, channel, cwd }: a conversation open in this window, whose app-server, folder and thread are used,
 * or else the channel (the default one when not named) and the folder given. A channel's app-server is started for it.
 *
 * Each write answers with what Codex wrote and throws when another layer of Codex's configuration overrides it, as
 * Codex's page says.
 */
const fs = require('fs');
const path = require('path');
const names = require('./plugin-names');
const replaceFile = require('./replace-file');
const { catalog } = require('./model-catalog');

/* The kinds Codex's Share feedback dialog offers in VS Code, in its order, with its words. */
const FEEDBACK_KINDS = Object.freeze([
  { id: 'bug', label: 'Bug' }, { id: 'bad-result', label: 'Bad result' }, { id: 'good-result', label: 'Good result' },
  { id: 'safety_check', label: 'Safety check' }, { id: 'research-failure', label: 'Research failure' }, { id: 'other', label: 'Other' },
].map((k) => Object.freeze(k)));
/* Codex's page waits this long for feedback/upload. */
const FEEDBACK_WAIT_MS = 120000;
/* Pages of mcpServerStatus/list and experimentalFeature/list read at most. */
const MAX_PAGES = 20;
/* Codex's page's defaults for config.toml's memories table. */
const MEMORY_DEFAULTS = Object.freeze({ generate: true, use: true, disableOnExternalContext: false });
const MEMORY_FEATURE = 'memories';
/* The sign-ins Codex's page offers speeds for, and the value config.toml's service_tier takes for standard speed. */
const TIER_ACCOUNTS = new Set(['chatgpt', 'personalAccessToken', 'amazonBedrock']);
const STANDARD_TIER = 'default';
/* The words Codex's page gives the two speeds it knows, whatever Codex's model list calls them. */
const FAST_WORDS = Object.freeze({ name: 'Fast', description: '1.5x speed, increased usage' });
const ULTRAFAST_WORDS = Object.freeze({ name: 'Ultrafast', description: 'The fastest available responses for latency-sensitive work' });
/* The configWarning notifications kept for each channel. */
const WARNINGS_KEPT = 20;
/* The marketplaces Codex's Marketplace tab marks as built in, which it does not let the user upgrade or remove, by
   the name it compares (lower case, each run of anything but a letter or a digit a "-"). */
const BUILT_IN_MARKETPLACES = new Set(['codex-official', 'openai-bundled', 'openai-curated', 'openai-curated-remote', 'openai-primary-runtime']);
const marketplaceKey = (name) => String(name || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
/* The plugins feature of Codex's page, on when experimentalFeature/list does not list it. */
const PLUGINS_FEATURE = 'plugins';

/* The fields of an MCP server's entry the form of Codex's page writes key by key. */
const MAP_FIELDS = new Set(['env', 'http_headers', 'env_http_headers']);

const table = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const str = (v) => (typeof v === 'string' ? v : '');
const bool = (v) => (typeof v === 'boolean' ? v : undefined);
/* A part of a config key path: bare when Codex reads it so, quoted otherwise. */
const keyPart = (k) => (/^[A-Za-z0-9_-]+$/.test(k) ? k : JSON.stringify(k));

/* A plugin named as Codex's page names a skill's plugin: its id before the "@", each word capitalised. */
function pluginWords(id) {
  let n = String(id || '').split('@')[0];
  try { n = decodeURIComponent(n); } catch (_) { /* as it is */ }
  return n.replace(/[-_]+/g, ' ').replace(/\b\p{L}/gu, (c) => c.toLocaleUpperCase()).trim();
}

/* Where a skill comes from, as Codex's `$` list says it. */
function sourceOf(skill) {
  if (skill.scope === 'system') return { kind: 'builtIn', label: 'Built-in' };
  if (skill.pluginId) return { kind: 'plugin', label: `From ${pluginWords(skill.pluginId)}` };
  if (skill.scope === 'repo') return { kind: 'project', label: 'Project' };
  if (skill.scope === 'admin') return { kind: 'admin', label: 'Admin installed' };
  return { kind: 'local', label: 'Local file' };
}

/* A key path part as the MCP form of Codex's page quotes it. */
const quoted = (k) => `"${String(k).replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`;
const plainTable = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const same = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);

/*
 * The config/batchWrite edits of the MCP form of Codex's page for server `name`: the whole entry replaced when there was
 * none before or there is none now (null removes it), else one edit for each field in `changed`, and for env,
 * http_headers and env_http_headers one for each key of them that changed, unless the server changed between a
 * command and a URL.
 */
function mcpEdits(name, value, previous, changed) {
  if (previous === null || previous === undefined || value === null || value === undefined) return [{ keyPath: `mcp_servers.${name}`, value: value === undefined ? null : value, mergeStrategy: 'replace' }];
  const before = plainTable(previous);
  const after = plainTable(value);
  const kindChanged = ('command' in before) !== ('command' in after);
  const fields = Array.isArray(changed) ? changed : [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((k) => !same(before[k], after[k]));
  const edits = [];
  for (const f of fields) {
    const at = `mcp_servers.${quoted(name)}.${quoted(f)}`;
    if (kindChanged || !MAP_FIELDS.has(f)) { edits.push({ keyPath: at, value: after[f] === undefined ? null : after[f], mergeStrategy: 'replace' }); continue; }
    const was = plainTable(before[f]);
    const now = plainTable(after[f]);
    for (const k of new Set([...Object.keys(was), ...Object.keys(now)])) {
      if (k.length && !same(was[k], now[k])) edits.push({ keyPath: `${at}.${quoted(k)}`, value: now[k] === undefined ? null : now[k], mergeStrategy: 'replace' });
    }
  }
  return edits;
}

/* The speed kind Codex's page knows a tier as: "fast" (also "priority"), "ultrafast", or null for another. */
function tierKind(id, name = '') {
  const n = String(name || '').trim().toLowerCase();
  if (id === 'priority' || id === 'fast' || n === 'fast') return 'fast';
  if (id === 'ultrafast' || n === 'ultrafast') return 'ultrafast';
  return null;
}

/* Which of the two speeds the account's requirements leave on (configRequirements/read), as Codex's page reads them. */
function speedsAllowed(answer) {
  const req = answer && answer.requirements && typeof answer.requirements === 'object' ? answer.requirements : {};
  const f = req.featureRequirements && typeof req.featureRequirements === 'object' ? req.featureRequirements : {};
  const fast = f.fast_mode !== false;
  const ultrafast = answer && answer.supportsIndependentSpeedModes === true ? f.ultrafast_mode !== false : fast && f.ultrafast_mode !== false;
  return { fast, ultrafast };
}
const tierAllowed = (id, allowed) => id === STANDARD_TIER || id === 'flex' || allowed[tierKind(id) || 'fast'] !== false;

const errorsOf = (list, at = 'path') => (Array.isArray(list) ? list : []).filter((e) => e && typeof e.message === 'string')
  .map((e) => ({ path: str(e[at]), message: e.message }));

/*
 * The skills of a skills/list entry the `$` list offers: those Codex has on, as Codex's page filters them. `description`
 * is the one line the list shows (the short description when the skill has one), `longDescription` all of it, and
 * `mention` what the message box sends with the message, { kind: 'skill', name, path }.
 */
function skillsOf(entry, { all = false } = {}) {
  const out = [];
  const seen = new Set();
  for (const s of (entry && Array.isArray(entry.skills) ? entry.skills : [])) {
    if (!s || (s.enabled === false && !all) || !str(s.name) || !str(s.path)) continue;
    const key = `${s.name}\0${s.path}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const face = table(s.interface);
    const short = str(s.shortDescription) || str(s.short_description) || str(face.shortDescription);
    out.push({ name: s.name, displayName: str(face.displayName) || s.name, description: short || str(s.description), longDescription: str(s.description),
      path: s.path, scope: str(s.scope) || 'user', pluginId: str(s.pluginId) || null, source: sourceOf(s), mention: { kind: 'skill', name: s.name, path: s.path },
      enabled: s.enabled !== false });
  }
  return out;
}

/* One MCP server from config.toml's entry `conf` and Codex's status `st`, either of them missing. */
function serverOf(name, conf, st, startup) {
  const c = conf ? table(conf) : null;
  const s = st ? table(st) : {};
  const enabled = c ? c.enabled !== false : true;
  const url = str(c && c.url) || str(s.httpUrl);
  const tools = Object.values(table(s.tools)).filter((t) => t && str(t.name))
    .map((t) => ({ name: t.name, title: str(t.title), description: str(t.description) }));
  const info = s.serverInfo && typeof s.serverInfo === 'object' ? { name: str(s.serverInfo.name), title: str(s.serverInfo.title), version: str(s.serverInfo.version) } : null;
  return {
    name,
    enabled,
    configured: !!c,
    /* Whether mcpServerStatus/list lists it: a server only the project's own config.toml names is not listed for the
       window's folder outside a conversation. */
    listed: !!st,
    pluginId: str(s.pluginId) || null,
    transport: url ? 'http' : str(c && c.command) ? 'stdio' : '',
    command: str(c && c.command),
    args: c && Array.isArray(c.args) ? c.args.filter((a) => typeof a === 'string') : [],
    url,
    authStatus: str(s.authStatus) || 'unknown',
    status: str(s.runtimeStatus) || (enabled ? null : 'disabled'),
    startup: startup || null,
    tools,
    toolsError: str(s.toolsError) || null,
    serverInfo: info,
  };
}

/* One hook of a hooks/list entry. */
function hookOf(h) {
  return {
    key: str(h.key), eventName: str(h.eventName), handlerType: str(h.handlerType), command: str(h.command), server: str(h.server), tool: str(h.tool),
    matcher: str(h.matcher) || null, source: str(h.source), sourcePath: str(h.sourcePath), pluginId: str(h.pluginId) || null,
    enabled: h.enabled !== false, trustStatus: str(h.trustStatus) || 'untrusted', currentHash: str(h.currentHash), isManaged: h.isManaged === true,
    timeoutSec: Number.isFinite(h.timeoutSec) ? h.timeoutSec : null, statusMessage: str(h.statusMessage) || null,
  };
}

/* The plugins of plugin/list's marketplaces. */
function pluginsOf(marketplaces) {
  const out = [];
  for (const m of Array.isArray(marketplaces) ? marketplaces : []) {
    for (const p of (m && Array.isArray(m.plugins) ? m.plugins : [])) {
      if (!p || !str(p.id)) continue;
      const face = table(p.interface);
      const displayName = str(face.displayName) || str(p.name) || p.id;
      const loads = p.installed === true && p.enabled !== false;
      const iconPath = str(face.composerIcon) || str(face.logo);
      const iconUrl = str(face.composerIconUrl) || str(face.logoUrl);
      out.push({
        id: p.id, name: str(p.name), displayName, description: str(face.shortDescription) || str(face.longDescription),
        marketplace: str(m.name), marketplacePath: str(m.path) || null, installed: p.installed === true, enabled: p.enabled !== false,
        version: str(p.localVersion) || null, source: str(p.source && p.source.type), ours: p.id === names.PLUGIN_ID,
        mention: loads ? { kind: 'plugin', name: displayName, path: `plugin://${p.id}` } : null,
        icon: iconPath || iconUrl ? { path: iconPath || null, url: iconUrl || null } : null,
      });
    }
  }
  return out;
}

/*
 * The marketplaces of plugin/list's answer as Codex's Marketplace tab lists them: once each by name and file, by
 * display name, each with its plugins' count, whether config.toml names it (`configured`, which it may remove),
 * whether config.toml has it from Git (`git`, which it may upgrade), and whether it is one of Codex's own (`builtIn`).
 */
function marketplacesOf(list, config) {
  const conf = table(table(config).marketplaces);
  const byKey = new Map();
  for (const m of Array.isArray(list) ? list : []) {
    if (!m || !str(m.name)) continue;
    const key = `${m.name}\0${str(m.path)}`;
    if (byKey.has(key)) continue;
    const own = conf[m.name] && typeof conf[m.name] === 'object' ? conf[m.name] : null;
    byKey.set(key, { name: m.name, displayName: str(table(m.interface).displayName) || null, path: str(m.path) || null,
      pluginCount: Array.isArray(m.plugins) ? m.plugins.length : 0, configured: !!own, git: !!own && str(own.source_type).toLowerCase() === 'git',
      builtIn: BUILT_IN_MARKETPLACES.has(marketplaceKey(m.name)) });
  }
  return [...byKey.values()].sort((a, b) => ((a.displayName || '').trim() || a.name).localeCompare((b.displayName || '').trim() || b.name));
}

/* config.toml's memories table as Codex's page reads it. */
function memoryConfigOf(config) {
  const m = table(config && config.memories);
  const off = bool(m.disable_on_external_context);
  return {
    generate: bool(m.generate_memories) ?? MEMORY_DEFAULTS.generate,
    use: bool(m.use_memories) ?? MEMORY_DEFAULTS.use,
    disableOnExternalContext: off ?? bool(m.no_memories_if_mcp_or_web_search) ?? MEMORY_DEFAULTS.disableOnExternalContext,
  };
}

const readOr = (file, fallback) => { try { return fs.readFileSync(file, 'utf8'); } catch (e) { if (e && e.code === 'ENOENT') return fallback; throw e; } };

/* The file a write to `file` lands in: `file` itself, or, when it is a symbolic link, the file its links lead to, which
   need not be there yet. A file renamed onto the link would take the link's place, and the file it pointed to (often
   one the user keeps in a repository) would no longer be the one Codex reads. */
const MAX_LINKS = 40;
function writeTarget(file) {
  let at = file;
  for (let hops = 0; hops <= MAX_LINKS; hops++) {
    let st;
    try { st = fs.lstatSync(at); } catch (e) { if (e && e.code === 'ENOENT') return at; throw e; }
    if (!st.isSymbolicLink()) return at;
    at = path.resolve(path.dirname(at), fs.readlinkSync(at));
  }
  throw new Error(`${file} leads through more than ${MAX_LINKS} symbolic links`);
}

/* Written beside the file `file` leads to (writeTarget) and put in its place, keeping that file's permissions, with
   Windows' brief refusals of the rename tried again; a copy that could not be put in place is removed. */
function writeAtomic(file, text) {
  const into = writeTarget(file);
  fs.mkdirSync(path.dirname(into), { recursive: true });
  let mode = null;
  try { mode = fs.statSync(into).mode & 0o777; } catch (_) { mode = null; }
  const tmp = `${into}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmp, text);
    if (mode !== null) fs.chmodSync(tmp, mode);
    replaceFile.renameSync(tmp, into);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (_) { /* not there */ }
    throw e;
  }
}

function overridden(r) {
  if (r && r.status === 'okOverridden') throw new Error('Another layer of Codex\'s configuration overrides this setting, so writing it to config.toml changes nothing');
  return { filePath: str(r && r.filePath), status: str(r && r.status) };
}

/* The speeds a model entry of model/list offers: its serviceTiers, or the ids of the older additionalSpeedTiers, named
   as Codex's page names them: its own words for the fast and the ultrafast kinds, Codex's for any other. `kind` is
   the kind ('fast', 'ultrafast' or null), whose icon Codex's page draws. */
function tiersOf(m) {
  const list = m && Array.isArray(m.serviceTiers) && m.serviceTiers.length ? m.serviceTiers
    : (m && Array.isArray(m.additionalSpeedTiers) ? m.additionalSpeedTiers : []).map((id) => ({ id, name: id, description: '' }));
  return list.filter((t) => t && str(t.id)).map((t) => {
    const kind = tierKind(t.id, str(t.name));
    if (kind === 'fast') return { id: t.id, name: FAST_WORDS.name, description: FAST_WORDS.description, kind };
    if (kind === 'ultrafast') return { id: t.id, name: ULTRAFAST_WORDS.name, description: str(t.description) || ULTRAFAST_WORDS.description, kind };
    return { id: t.id, name: str(t.name) || t.id, description: str(t.description), kind };
  });
}

/* config.toml's speed as Codex resolves it: the profile's when one is in use. */
function savedTierOf(config) {
  const c = table(config);
  const profile = str(c.profile);
  const own = profile ? table(table(c.profiles)[profile]) : {};
  return { profile: profile || null, saved: str(own.service_tier) || str(c.service_tier) || null };
}

function create(api) {
  const ctx = api.ctx || {};
  /* The extension's version, which Codex's page sends with feedback as its app version. */
  const version = String(ctx.version || (() => { try { return require('../../../package.json').version; } catch (_) { return '0'; } })());
  const listeners = new Set();
  /* `${channel}\0${name}` -> the last startup state Codex reported for that MCP server. */
  const startups = new Map();
  /* channel -> Map of `${summary}\0${path}` -> the configWarning its app-server sent last with them. */
  const warnings = new Map();
  /* The speed each thread last reported in thread/settings/updated. */
  const threadTiers = new Map();
  /* Notes that conversation `id` runs at speed `tier` (a tier id; STANDARD_TIER for standard), moving it to the end of
     the map, whose oldest entries go once it holds more than 500. */
  const noteTier = (id, tier) => {
    threadTiers.delete(id);
    threadTiers.set(id, tier);
    while (threadTiers.size > 500) threadTiers.delete(threadTiers.keys().next().value);
  };
  const fire = (ev) => { for (const fn of [...listeners]) { try { fn(ev); } catch (e) { api.log(`settings listener: ${e.message}`); } } };
  /* Whether open conversation `id` holds a picked speed that Codex has not taken yet (conversation.js held); a speed
     Codex reports meanwhile does not replace it. */
  const heldSpeed = (id) => {
    const conv = api.open && typeof api.open.get === 'function' ? api.open.get(String(id)) : null;
    const h = conv && typeof conv._held === 'function' ? conv._held() : null;
    return !!h && 'serviceTier' in h;
  };

  /* The app-server, folder and thread for `o`. */
  async function where(o = {}) {
    const conv = o && o.sessionId ? api.open.get(String(o.sessionId)) : null;
    const cwd = o && typeof o.cwd === 'string' && o.cwd ? o.cwd : '';
    if (conv) return { s: conv._server, cwd: cwd || String(conv.cwd || ''), threadId: conv.id, channel: conv._channel };
    const ch = api.pick(o && o.channel);
    return { s: await api.server(ch.name), cwd, threadId: '', channel: ch.name };
  }
  const homeOf = (s) => {
    const h = api.codexHomeOf(s);
    if (!h) throw new Error('the app-server did not say which CODEX_HOME it uses');
    return h;
  };
  const cwdsOf = (cwd) => (cwd && path.isAbsolute(cwd) ? { cwds: [cwd] } : {});
  async function batch(s, edits, { reload = true } = {}) {
    return overridden(await s.request('config/batchWrite', { edits, filePath: null, expectedVersion: null, ...(reload ? { reloadUserConfig: true } : {}) }));
  }

  /* With no thread, as Codex's page lists them: the memories switch writes the user's config.toml, which config/read
     below reads too, and a conversation the app-server has not loaded (one started with no folder has no thread)
     reads the same as any other. */
  async function features(s) {
    const out = [];
    let cursor = null;
    for (let i = 0; i < MAX_PAGES; i++) {
      const r = await s.request('experimentalFeature/list', { cursor });
      out.push(...((r && Array.isArray(r.data)) ? r.data : []));
      cursor = (r && r.nextCursor) || null;
      if (!cursor) break;
    }
    return out;
  }

  async function memoriesOf(s) {
    const [list, cfg, st] = await Promise.all([features(s).catch(() => null), s.request('config/read', { includeLayers: false }),
      s.request('memory/status', {}).catch(() => null)]);
    const feature = Array.isArray(list) ? list.find((f) => f && f.name === MEMORY_FEATURE) : null;
    if (!feature) return { available: false };
    const c = memoryConfigOf(cfg && cfg.config);
    return {
      available: true,
      enabled: feature.enabled === true && c.generate && c.use,
      featureEnabled: feature.enabled === true,
      generate: c.generate,
      use: c.use,
      fromToolAssisted: !c.disableOnExternalContext,
      consolidatedThreads: st && Number.isFinite(st.v2ConsolidatedThreads) ? st.v2ConsolidatedThreads : null,
      ready: st && typeof st.v2Ready === 'boolean' ? st.v2Ready : null,
    };
  }

  const engine = {
    async skillList(o = {}) {
      const { s, cwd } = await where(o);
      const r = await s.request('skills/list', { ...cwdsOf(cwd), ...(o && o.forceReload ? { forceReload: true } : {}) });
      const data = (r && Array.isArray(r.data)) ? r.data : [];
      const entry = data.find((e) => e && e.cwd === cwd) || data[0] || {};
      return { skills: skillsOf(entry, { all: !!(o && o.all === true) }), errors: errorsOf(entry.errors) };
    },
    /* Turns the skill at `path` on or off for the user, as Codex's Skills settings do: { effectiveEnabled }. */
    async setSkillEnabled(o = {}) {
      const file = str(o && o.path);
      if (!file || !path.isAbsolute(file)) throw new Error('setSkillEnabled needs the absolute path of a skill');
      const { s, channel } = await where(o);
      const r = await s.request('skills/config/write', { path: file, enabled: o.enabled === true });
      fire({ what: 'skills', channel });
      return { effectiveEnabled: !!(r && r.effectiveEnabled) };
    },

    async mcpServers(o = {}) {
      const { s, cwd, threadId, channel } = await where(o);
      const status = [];
      const list = async (tid) => {
        status.length = 0;
        let cursor = null;
        for (let i = 0; i < MAX_PAGES; i++) {
          const r = await s.request('mcpServerStatus/list', { detail: 'toolsAndAuthOnly', ...(tid ? { threadId: tid } : {}), ...(cursor ? { cursor } : {}) });
          status.push(...((r && Array.isArray(r.data)) ? r.data : []));
          cursor = (r && r.nextCursor) || null;
          if (!cursor) break;
        }
      };
      /* A thread the app-server has not loaded, as a conversation started with no folder has none, runs no server
         there: the window's are listed instead (unstarted.js). */
      await list(threadId).catch((e) => (threadId && /\bthread not found\b/i.test(String((e && e.message) || '')) ? list('') : Promise.reject(e)));
      const cfg = await s.request('config/read', { includeLayers: false, ...(cwd ? { cwd } : {}) });
      const c = table(cfg && cfg.config);
      const configured = table(c.mcp_servers || c.mcpServers);
      const byName = new Map(status.filter((x) => x && str(x.name)).map((x) => [x.name, x]));
      /* Each configured server with its entry as config.toml has it, which the form of Codex's page edits. */
      const servers = Object.keys(configured).map((n) => ({ ...serverOf(n, configured[n], byName.get(n), startups.get(`${channel}\0${n}`)), config: table(configured[n]) }));
      for (const [n, st] of byName) if (!(n in configured)) servers.push({ ...serverOf(n, null, st, startups.get(`${channel}\0${n}`)), config: null });
      return { servers };
    },
    /*
     * `value` is the server's config.toml entry as the form leaves it, null to remove the server; `previous` the entry
     * before (mcpServers()'s `config`), null or missing for a new server; `changedFields` the fields the form changed,
     * found by comparing the two when missing. Written as Codex's page writes it, with no reload asked.
     */
    async writeMcpServer(o = {}) {
      const name = str(o && o.name);
      if (!name) throw new Error('writeMcpServer needs the name of an MCP server');
      if (o.value !== null && (typeof o.value !== 'object' || Array.isArray(o.value))) throw new Error('writeMcpServer needs the server\'s entry, or null to remove it');
      const edits = mcpEdits(name, o.value, o.previous === undefined ? null : o.previous, Array.isArray(o.changedFields) ? o.changedFields.filter((f) => typeof f === 'string') : null);
      const { s, channel } = await where(o);
      if (!edits.length) return { filePath: '', status: 'unchanged' };
      const r = overridden(await s.request('config/batchWrite', { edits, filePath: str(o.filePath) || null, expectedVersion: null }));
      fire({ what: 'mcpServers', channel, name });
      return r;
    },
    /* Starts the OAuth sign-in of MCP server `name`: { authorizationUrl, loginId }, the address the user opens in the
       browser; Codex reports the end as mcpServer/oauthLogin/completed. */
    /* The settings page's Restart extension: Codex reads its MCP servers' configuration again. */
    async reloadMcpServers(o = {}) {
      const { s, channel } = await where(o);
      await s.request('config/mcpServer/reload', undefined);
      fire({ what: 'mcpServers', channel });
      return {};
    },
    async loginMcpServer(o = {}) {
      const name = str(o && o.name);
      if (!name) throw new Error('loginMcpServer needs the name of an MCP server');
      const { s } = await where(o);
      const reg = o && o.clientRegistration && o.clientRegistration !== 'auto' ? o.clientRegistration : null;
      const r = await s.request('mcpServer/oauth/login', { name, ...(reg ? { clientRegistration: reg } : {}) });
      const url = str(r && r.authorizationUrl).trim();
      /* Codex's page refuses an address it cannot open in the browser, as an empty one. */
      if (!/^https?:\/\//i.test(url)) throw new Error(url ? 'Codex answered the MCP sign-in with an address that is not a web page' : 'Codex answered the MCP sign-in with no address to open');
      return { authorizationUrl: url, loginId: str(r && r.loginId) || null };
    },
    async setMcpServerEnabled(o = {}) {
      const name = str(o && o.name);
      if (!name) throw new Error('setMcpServerEnabled needs the name of an MCP server');
      const { s, channel } = await where(o);
      const r = overridden(await s.request('config/value/write', { keyPath: `mcp_servers.${keyPart(name)}.enabled`, value: !!o.enabled, mergeStrategy: 'upsert',
        filePath: null, expectedVersion: null }));
      fire({ what: 'mcpServers', channel, name });
      return r;
    },

    async hookList(o = {}) {
      const { s, cwd } = await where(o);
      const r = await s.request('hooks/list', { cwds: cwd && path.isAbsolute(cwd) ? [cwd] : [] });
      const data = (r && Array.isArray(r.data)) ? r.data : [];
      const entry = data.find((e) => e && e.cwd === cwd) || data[0] || {};
      return { hooks: (Array.isArray(entry.hooks) ? entry.hooks : []).filter((h) => h && str(h.key)).map(hookOf), errors: errorsOf(entry.errors),
        warnings: (Array.isArray(entry.warnings) ? entry.warnings : []).filter((w) => typeof w === 'string') };
    },
    /* `hooks` is [{ key, enabled?, trustedHash? }]: trustedHash the currentHash hookList gave for the hook the user
       trusted. */
    async setHookState(o = {}) {
      const edits = [];
      for (const h of (o && Array.isArray(o.hooks) ? o.hooks : [])) {
        if (!h || !str(h.key)) continue;
        const at = `hooks.state.${JSON.stringify(h.key)}`;
        if (typeof h.enabled === 'boolean') edits.push({ keyPath: `${at}.enabled`, value: h.enabled, mergeStrategy: 'upsert' });
        if (str(h.trustedHash)) edits.push({ keyPath: `${at}.trusted_hash`, value: h.trustedHash, mergeStrategy: 'upsert' });
      }
      if (!edits.length) throw new Error('setHookState needs at least one hook with enabled or trustedHash');
      const { s, channel } = await where(o);
      const r = await batch(s, edits);
      fire({ what: 'hooks', channel });
      return r;
    },

    async pluginList(o = {}) {
      const { s, cwd } = await where(o);
      const [r, cfg, list] = await Promise.all([s.request('plugin/list', { ...cwdsOf(cwd), marketplaceKinds: ['local'] }),
        s.request('config/read', { includeLayers: false, ...(cwd ? { cwd } : {}) }).catch(() => null), features(s).catch(() => null)]);
      const feature = Array.isArray(list) ? list.find((f) => f && f.name === PLUGINS_FEATURE) : null;
      return { plugins: pluginsOf(r && r.marketplaces), errors: errorsOf(r && r.marketplaceLoadErrors, 'marketplacePath'),
        featureEnabled: feature ? feature.enabled === true : true, marketplaces: marketplacesOf(r && r.marketplaces, cfg && cfg.config) };
    },
    async setPluginEnabled(o = {}) {
      const id = str(o && o.id);
      if (!id) throw new Error('setPluginEnabled needs the id of a plugin');
      const { s, channel } = await where(o);
      const r = await batch(s, [{ keyPath: `plugins.${keyPart(id)}.enabled`, value: !!o.enabled, mergeStrategy: 'upsert' }]);
      fire({ what: 'plugins', channel, id });
      return r;
    },
    /* plugin/install of plugin `pluginName` from the marketplace at `marketplacePath` (or the remote one named):
       { appsNeedingAuth, authPolicy }, the apps the plugin needs signed in to. */
    async installCodexPlugin(o = {}) {
      const pluginName = str(o && o.pluginName);
      if (!pluginName) throw new Error('installCodexPlugin needs the name of a plugin');
      const { s, channel } = await where(o);
      const params = { pluginName };
      if (str(o.marketplacePath)) params.marketplacePath = o.marketplacePath;
      if (str(o.remoteMarketplaceName)) params.remoteMarketplaceName = o.remoteMarketplaceName;
      if (str(o.installAttemptId)) params.installAttemptId = o.installAttemptId;
      const r = await s.request('plugin/install', params);
      fire({ what: 'plugins', channel, id: pluginName });
      return { appsNeedingAuth: r && Array.isArray(r.appsNeedingAuth) ? r.appsNeedingAuth : [], authPolicy: (r && r.authPolicy) || null };
    },
    async uninstallCodexPlugin(o = {}) {
      const id = str(o && o.id);
      if (!id) throw new Error('uninstallCodexPlugin needs the id of a plugin');
      const { s, channel } = await where(o);
      await s.request('plugin/uninstall', { pluginId: id });
      fire({ what: 'plugins', channel, id });
      return {};
    },
    /* marketplace/add of `source` (a git address or a local path), at `refName` and with only `sparsePaths` when given. */
    async addMarketplace(o = {}) {
      const source = str(o && o.source).trim();
      if (!source) throw new Error('addMarketplace needs where the marketplace comes from');
      const { s, channel } = await where(o);
      const params = { source };
      if (str(o.refName)) params.refName = o.refName;
      if (Array.isArray(o.sparsePaths) && o.sparsePaths.length) params.sparsePaths = o.sparsePaths.filter((x) => typeof x === 'string');
      const r = await s.request('marketplace/add', params);
      fire({ what: 'plugins', channel });
      return r || {};
    },
    async removeMarketplace(o = {}) {
      const name = str(o && o.name);
      if (!name) throw new Error('removeMarketplace needs the name of a marketplace');
      const { s, channel } = await where(o);
      const r = await s.request('marketplace/remove', { marketplaceName: name });
      fire({ what: 'plugins', channel });
      return r || {};
    },
    /* marketplace/upgrade of marketplace `name`, or of every one without it: { selectedMarketplaces, upgradedRoots, errors }. */
    async upgradeMarketplace(o = {}) {
      const { s, channel } = await where(o);
      const r = await s.request('marketplace/upgrade', { marketplaceName: str(o && o.name) || null });
      fire({ what: 'plugins', channel });
      return { selectedMarketplaces: r && Array.isArray(r.selectedMarketplaces) ? r.selectedMarketplaces : [], upgradedRoots: r && Array.isArray(r.upgradedRoots) ? r.upgradedRoots : [],
        errors: r && Array.isArray(r.errors) ? r.errors : [] };
    },

    async personalization(o = {}) {
      const { s } = await where(o);
      const home = homeOf(s);
      const file = path.join(home, 'AGENTS.md');
      const over = path.join(home, 'AGENTS.override.md');
      const contents = readOr(file, null);
      return {
        instructions: { path: file, exists: contents !== null, contents: contents || '', hasOverride: !!String(readOr(over, '')).trim(), overridePath: over },
        memories: await memoriesOf(s),
      };
    },
    async saveInstructions(o = {}) {
      if (!o || typeof o.contents !== 'string') throw new Error('saveInstructions needs the contents of AGENTS.md');
      const { s, channel } = await where(o);
      const file = path.join(homeOf(s), 'AGENTS.md');
      writeAtomic(file, o.contents);
      fire({ what: 'instructions', channel });
      return { path: file };
    },
    /* { enabled?, fromToolAssisted? }: the two switches of Codex's memory settings, each written only when given. */
    async setMemories(o = {}) {
      const { s, channel } = await where(o);
      if (typeof o.enabled === 'boolean') {
        await batch(s, [{ keyPath: `features.${MEMORY_FEATURE}`, value: o.enabled, mergeStrategy: 'upsert' }], { reload: false });
        await batch(s, [{ keyPath: 'memories.generate_memories', value: o.enabled, mergeStrategy: 'upsert' }, { keyPath: 'memories.use_memories', value: o.enabled, mergeStrategy: 'upsert' }]);
      }
      if (typeof o.fromToolAssisted === 'boolean') {
        await batch(s, [{ keyPath: 'memories.disable_on_external_context', value: !o.fromToolAssisted, mergeStrategy: 'upsert' },
          { keyPath: 'memories.no_memories_if_mcp_or_web_search', value: null, mergeStrategy: 'upsert' }]);
      }
      fire({ what: 'memories', channel });
      return memoriesOf(s);
    },
    /* Deletes the memories Codex keeps for the CODEX_HOME: for a caller holding the user's yes. */
    async resetMemories(o = {}) {
      const { s, channel } = await where(o);
      await s.request('memory/reset', undefined);
      fire({ what: 'memories', channel });
      return {};
    },

    async configFile(o = {}) {
      const { s, channel } = await where(o);
      const file = path.join(homeOf(s), 'config.toml');
      let exists = fs.existsSync(file);
      let created = false;
      if (!exists && o && o.create === true) {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        try { fs.writeFileSync(file, '', { flag: 'wx' }); created = true; } catch (e) { if (!e || e.code !== 'EEXIST') throw e; }
        exists = true;
      }
      return { path: file, exists, created, warnings: [...(warnings.get(channel) || new Map()).values()] };
    },

    /* Signs the channel's Codex out of its account: for a caller holding the user's yes. */
    async signOut(o = {}) {
      const { s, channel } = await where(o);
      await s.request('account/logout', undefined);
      fire({ what: 'account', channel });
      return {};
    },

    /* { available, model, tiers: [{ id, name, description }], selected, saved, defaultTier, profile }: selected the tier
       in use, null for standard speed. */
    async serviceTiers(o = {}) {
      const { s, threadId, channel } = await where(o);
      const none = { available: false, model: null, tiers: [], selected: null, saved: null, defaultTier: null, profile: null };
      const acct = await s.request('account/read', {}).catch(() => null);
      const type = acct && acct.account ? str(acct.account.type) : '';
      /* A personal access token is named by account/updated's auth mode, which the account part keeps. */
      const part = (Array.isArray(api.features) ? api.features : []).find((f) => f && f.engine && typeof f.engine._authModeOf === 'function');
      const mode = part ? part.engine._authModeOf(channel) : null;
      if (!TIER_ACCOUNTS.has(type) && mode !== 'personalAccessToken') return none;
      const allowed = speedsAllowed(await s.request('configRequirements/read', {}).catch(() => null));
      const cfg = await s.request('config/read', { includeLayers: false, cwd: null });
      const config = table(cfg && cfg.config);
      const { profile, saved } = savedTierOf(config);
      /* With the hidden models, as Codex's page reads them for a conversation that runs one (model-catalog.js). */
      const list = await catalog(s);
      const conv = threadId ? api.open.get(threadId) : null;
      const want = str(o.model).replace(/^codex\//, '') || (conv && String(conv.getModel() || '').replace(/^codex\//, '')) || str(config.model);
      const m = (want ? list.find((x) => x && (x.model === want || x.id === want)) : null) || (want ? null : list.find((x) => x && x.isDefault)) || null;
      const defaultTier = m ? str(m.defaultServiceTier) || null : null;
      const fromConfig = saved || defaultTier || STANDARD_TIER;
      /* A conversation's own speed, which a later change of config.toml does not reach. */
      if (threadId && !threadTiers.has(threadId)) noteTier(threadId, fromConfig);
      const own = threadId ? threadTiers.get(threadId) : fromConfig;
      const selected = !own || own === STANDARD_TIER ? null : own;
      return { available: true, model: m ? str(m.model) || str(m.id) : want || null, tiers: tiersOf(m).filter((t) => tierAllowed(t.id, allowed)), selected, saved, defaultTier, profile };
    },
    /* `tier` is a tier id, or null for standard speed. */
    async setServiceTier(o = {}) {
      const tier = o && typeof o.tier === 'string' && o.tier ? o.tier : null;
      if (o && o.tier !== null && o.tier !== undefined && typeof o.tier !== 'string') throw new Error('setServiceTier needs a tier id, or null for standard speed');
      const { s, channel, threadId } = await where(o);
      const cfg = await s.request('config/read', { includeLayers: false, cwd: null });
      const { profile, saved } = savedTierOf(cfg && cfg.config);
      const value = tier || STANDARD_TIER;
      /* config.toml is written only when the speed differs from the one saved there, as Codex's page does. */
      const r = (saved || STANDARD_TIER) === value ? {}
        : await batch(s, [{ keyPath: profile ? `profiles.${keyPart(profile)}.service_tier` : 'service_tier', value, mergeStrategy: 'upsert' }]);
      const threads = [];
      const conv = threadId ? api.open.get(threadId) : null;
      if (conv && conv._server) {
        /* The thread/settings/updated this brings is not told again. */
        noteTier(conv.id, value);
        try {
          if (typeof conv._pickSpeed === 'function') await conv._pickSpeed(value);
          else await conv._server.request('thread/settings/update', { threadId: conv.id, serviceTier: value });
          threads.push(conv.id);
        } catch (e) { api.log(`thread/settings/update of the speed for ${conv.id}: ${e.message}`); }
      }
      fire({ what: 'serviceTier', channel, tier, ...(conv ? { threadId: conv.id } : {}) });
      return { ...r, tier, threads };
    },

    async feedbackKinds() { return FEEDBACK_KINDS.map((k) => ({ ...k })); },
    /* Sends the report to OpenAI: for a caller holding the user's yes to sending it. */
    async sendFeedback(o = {}) {
      const params = feedbackParams(o);
      const { s } = await where(o);
      const r = await s.request('feedback/upload', params, { timeoutMs: FEEDBACK_WAIT_MS });
      return { feedbackId: str(r && r.threadId) };
    },
    async saveFeedback(o = {}) {
      const params = feedbackParams(o);
      const savePath = str(o && o.savePath);
      if (!savePath || !path.isAbsolute(savePath)) throw new Error('saveFeedback needs the absolute path of a ZIP file to write');
      if (fs.existsSync(savePath)) throw new Error(`${savePath} is there already; Codex writes a file that is not`);
      const { s } = await where(o);
      const r = await s.request('feedback/save', { ...params, savePath }, { timeoutMs: FEEDBACK_WAIT_MS });
      return { savedPath: str(r && r.savedPath) || savePath, feedbackId: str(r && r.threadId) };
    },

    onDidChangeCodexSettings(fn) {
      if (typeof fn !== 'function') return { dispose() {} };
      listeners.add(fn);
      return { dispose: () => { listeners.delete(fn); } };
    },
  };

  /* feedback/upload's parameters: a kind of FEEDBACK_KINDS and the details Codex's dialog requires. */
  function feedbackParams(o) {
    const classification = str(o && o.classification);
    if (!FEEDBACK_KINDS.some((k) => k.id === classification)) throw new Error(`feedback needs one of the kinds ${FEEDBACK_KINDS.map((k) => k.id).join(', ')}`);
    const reason = str(o && o.reason).trim();
    if (!reason) throw new Error('feedback needs its details, as Codex\'s dialog does');
    const threadId = str(o && o.sessionId);
    return { classification, reason, threadId: threadId || null, includeLogs: o.includeLogs === true, tags: { app_version: version } };
  }

  return {
    engine,
    /* Channel `channel`'s app-server has read config.toml again (config-reload.js): what it answers for the hooks and
       the trust in them may have changed, so the pages that list them read them again. */
    configReloaded(channel) { fire({ what: 'hooks', channel: channel || '' }); },
    /* Codex opened conversation `id` at speed `tier`, as thread/start or thread/resume answered (null for standard). */
    tierOpened(id, tier) { if (id && tier !== undefined) noteTier(String(id), str(tier) || STANDARD_TIER); },
    onNotification(method, p, channel) {
      if (method === 'skills/changed') fire({ what: 'skills', channel: channel || '' });
      else if (method === 'thread/settings/updated' && p && str(p.threadId) && p.threadSettings && 'serviceTier' in p.threadSettings
        && !heldSpeed(p.threadId)) {
        const tier = str(p.threadSettings.serviceTier) || STANDARD_TIER;
        const was = threadTiers.has(p.threadId) ? threadTiers.get(p.threadId) : undefined;
        noteTier(p.threadId, tier);
        if (was !== undefined && was !== tier) fire({ what: 'serviceTier', channel: channel || '', threadId: p.threadId, tier: tier === STANDARD_TIER ? null : tier });
      }
      else if (method === 'configWarning' && p && str(p.summary)) {
        const ch = channel || '';
        if (!warnings.has(ch)) warnings.set(ch, new Map());
        const kept = warnings.get(ch);
        const key = `${p.summary}\0${str(p.path)}`;
        kept.delete(key);
        const r = p.range && typeof p.range === 'object' ? p.range : null;
        kept.set(key, { summary: p.summary, details: str(p.details) || null, path: str(p.path) || null, range: r });
        while (kept.size > WARNINGS_KEPT) kept.delete(kept.keys().next().value);
      }
      else if (method === 'mcpServer/oauthLogin/completed' && p && str(p.name)) {
        fire({ what: 'mcpServers', channel: channel || '', name: p.name, login: { success: p.success === true, error: str(p.error) || null, loginId: str(p.loginId) || null } });
      }
      else if (method === 'mcpServer/startupStatus/updated' && p && str(p.name)) {
        const startup = { status: str(p.status), error: str(p.error) || null, threadId: str(p.threadId) || null };
        startups.set(`${channel || ''}\0${p.name}`, startup);
        fire({ what: 'mcpServers', channel: channel || '', name: p.name, ...startup });
      }
    },
    dispose() { listeners.clear(); startups.clear(); threadTiers.clear(); warnings.clear(); },
  };
}

module.exports = { create, FEEDBACK_KINDS, skillsOf, sourceOf, pluginWords, serverOf, hookOf, pluginsOf, marketplacesOf, memoryConfigOf, tiersOf, savedTierOf, mcpEdits, tierKind,
  speedsAllowed, STANDARD_TIER };
