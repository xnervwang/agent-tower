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
 *                            for the list beside the plans
 *   mcpServers(o)            MCP servers: config.toml's mcp_servers with mcpServerStatus/list (toolsAndAuthOnly, as Codex's
 *                            page asks), with the conversation's thread when one is named so that the state is the one
 *                            it runs with; setMcpServerEnabled writes mcp_servers.<name>.enabled with config/value/write
 *   hookList(o)              hooks/list for the folder; setHookState writes hooks.state."<key>".enabled and .trusted_hash
 *                            with config/batchWrite, reloading the user's config
 *   pluginList(o)            plugin/list of the local marketplaces for the folder; setPluginEnabled writes
 *                            plugins.<id>.enabled. An installed plugin that loads has the `mention` the message box sends
 *                            for it (the "+" menu's Plugins group)
 *   personalization(o)       <CODEX_HOME>/AGENTS.md and whether AGENTS.override.md overrides it, and Codex's memories:
 *                            the memories feature (experimentalFeature/list, with no thread as Codex's page lists it) and
 *                            config.toml's memories table, read with Codex's page's defaults; saveInstructions writes
 *                            AGENTS.md, setMemories writes the two
 *                            switches as that page does, resetMemories sends memory/reset
 *   configFile(o)            <CODEX_HOME>/config.toml, which { create: true } makes empty when it is not there, as
 *                            Codex's "Open config.toml" does before it opens the file
 *   signOut(o)               account/logout; the account part (account.js) hears account/updated and reads again
 *   serviceTiers(o)          the speeds Codex offers the conversation's model, or o.model's (model/list's serviceTiers, read with the
 *                            hidden models as Codex's page reads them) and the one in use: config.toml's service_tier (the
 *                            profile's when one is in use), "default" being standard speed, else the model's
 *                            defaultServiceTier. Codex's page offers speeds only for a ChatGPT or Amazon Bedrock sign-in.
 *                            setServiceTier writes service_tier with config/batchWrite as that page does ("default" for
 *                            standard) and, since reloading config.toml leaves the tier of a loaded conversation as it
 *                            was, gives it to each conversation open here on that channel with thread/settings/update,
 *                            for its next turns
 *   feedbackKinds(),         the kinds Codex's Share feedback dialog offers, and feedback/upload with the conversation's
 *   sendFeedback(o)          thread, which sends the report (and with includeLogs Codex's logs) to OpenAI, so a page asks
 *                            the user first; saveFeedback(o) is feedback/save, the same report kept in a ZIP file on this
 *                            machine
 *   onDidChangeCodexSettings(fn)   fn({ what, channel, ... }) when Codex says its skills changed ('skills'), an MCP server
 *                            started or failed ('mcpServers', with name, status, error, threadId), a conversation's speed
 *                            changed ('serviceTier', with threadId and tier, from thread/settings/updated), or after one
 *                            of the writes above ('mcpServers', 'hooks', 'plugins', 'memories', 'instructions', 'account',
 *                            'serviceTier' with tier)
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
const TIER_ACCOUNTS = new Set(['chatgpt', 'amazonBedrock']);
const STANDARD_TIER = 'default';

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

const errorsOf = (list, at = 'path') => (Array.isArray(list) ? list : []).filter((e) => e && typeof e.message === 'string')
  .map((e) => ({ path: str(e[at]), message: e.message }));

/*
 * The skills of a skills/list entry the `$` list offers: those Codex has on, as Codex's page filters them. `description`
 * is the one line the list shows (the short description when the skill has one), `longDescription` all of it, and
 * `mention` what the message box sends with the message, { kind: 'skill', name, path }.
 */
function skillsOf(entry) {
  const out = [];
  const seen = new Set();
  for (const s of (entry && Array.isArray(entry.skills) ? entry.skills : [])) {
    if (!s || s.enabled === false || !str(s.name) || !str(s.path)) continue;
    const key = `${s.name}\0${s.path}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const face = table(s.interface);
    const short = str(s.shortDescription) || str(s.short_description) || str(face.shortDescription);
    out.push({ name: s.name, displayName: str(face.displayName) || s.name, description: short || str(s.description), longDescription: str(s.description),
      path: s.path, scope: str(s.scope) || 'user', pluginId: str(s.pluginId) || null, source: sourceOf(s), mention: { kind: 'skill', name: s.name, path: s.path } });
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
      out.push({
        id: p.id, name: str(p.name), displayName, description: str(face.shortDescription) || str(face.longDescription),
        marketplace: str(m.name), marketplacePath: str(m.path) || null, installed: p.installed === true, enabled: p.enabled !== false,
        version: str(p.localVersion) || null, source: str(p.source && p.source.type), ours: p.id === names.PLUGIN_ID,
        mention: loads ? { kind: 'plugin', name: displayName, path: `plugin://${p.id}` } : null,
      });
    }
  }
  return out;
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

/* Written beside `file` and put in its place, with Windows' brief refusals of the rename tried again; a copy that could
   not be put in place is removed. */
function writeAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, text);
  try {
    replaceFile.renameSync(tmp, file);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (_) { /* not there */ }
    throw e;
  }
}

function overridden(r) {
  if (r && r.status === 'okOverridden') throw new Error('Another layer of Codex\'s configuration overrides this setting, so writing it to config.toml changes nothing');
  return { filePath: str(r && r.filePath), status: str(r && r.status) };
}

/* The speeds a model entry of model/list offers: its serviceTiers, or the ids of the older additionalSpeedTiers. */
function tiersOf(m) {
  const list = m && Array.isArray(m.serviceTiers) && m.serviceTiers.length ? m.serviceTiers
    : (m && Array.isArray(m.additionalSpeedTiers) ? m.additionalSpeedTiers : []).map((id) => ({ id, name: id, description: '' }));
  return list.filter((t) => t && str(t.id)).map((t) => ({ id: t.id, name: str(t.name) || t.id, description: str(t.description) }));
}

/* config.toml's speed as Codex resolves it: the profile's when one is in use. */
function savedTierOf(config) {
  const c = table(config);
  const profile = str(c.profile);
  const own = profile ? table(table(c.profiles)[profile]) : {};
  return { profile: profile || null, saved: str(own.service_tier) || str(c.service_tier) || null };
}

function create(api) {
  const listeners = new Set();
  /* `${channel}\0${name}` -> the last startup state Codex reported for that MCP server. */
  const startups = new Map();
  /* The speed each thread last reported in thread/settings/updated. */
  const threadTiers = new Map();
  const fire = (ev) => { for (const fn of [...listeners]) { try { fn(ev); } catch (e) { api.log(`settings listener: ${e.message}`); } } };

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
      return { skills: skillsOf(entry), errors: errorsOf(entry.errors) };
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
      const servers = Object.keys(configured).map((n) => serverOf(n, configured[n], byName.get(n), startups.get(`${channel}\0${n}`)));
      for (const [n, st] of byName) if (!(n in configured)) servers.push(serverOf(n, null, st, startups.get(`${channel}\0${n}`)));
      return { servers };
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
      const r = await s.request('plugin/list', { ...cwdsOf(cwd), marketplaceKinds: ['local'] });
      return { plugins: pluginsOf(r && r.marketplaces), errors: errorsOf(r && r.marketplaceLoadErrors, 'marketplacePath') };
    },
    async setPluginEnabled(o = {}) {
      const id = str(o && o.id);
      if (!id) throw new Error('setPluginEnabled needs the id of a plugin');
      const { s, channel } = await where(o);
      const r = await batch(s, [{ keyPath: `plugins.${keyPart(id)}.enabled`, value: !!o.enabled, mergeStrategy: 'upsert' }]);
      fire({ what: 'plugins', channel, id });
      return r;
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
      const { s } = await where(o);
      const file = path.join(homeOf(s), 'config.toml');
      let exists = fs.existsSync(file);
      let created = false;
      if (!exists && o && o.create === true) {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        try { fs.writeFileSync(file, '', { flag: 'wx' }); created = true; } catch (e) { if (!e || e.code !== 'EEXIST') throw e; }
        exists = true;
      }
      return { path: file, exists, created };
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
      const { s, threadId } = await where(o);
      const none = { available: false, model: null, tiers: [], selected: null, saved: null, defaultTier: null, profile: null };
      const acct = await s.request('account/read', {}).catch(() => null);
      const type = acct && acct.account ? str(acct.account.type) : '';
      if (!TIER_ACCOUNTS.has(type)) return none;
      const cfg = await s.request('config/read', { includeLayers: false, cwd: null });
      const config = table(cfg && cfg.config);
      const { profile, saved } = savedTierOf(config);
      /* With the hidden models, as Codex's page reads them for a conversation that runs one (model-catalog.js). */
      const list = await catalog(s);
      const conv = threadId ? api.open.get(threadId) : null;
      const want = str(o.model).replace(/^codex\//, '') || (conv && String(conv.getModel() || '').replace(/^codex\//, '')) || str(config.model);
      const m = (want ? list.find((x) => x && (x.model === want || x.id === want)) : null) || (want ? null : list.find((x) => x && x.isDefault)) || null;
      const defaultTier = m ? str(m.defaultServiceTier) || null : null;
      const selected = saved ? (saved === STANDARD_TIER ? null : saved) : defaultTier;
      return { available: true, model: m ? str(m.model) || str(m.id) : want || null, tiers: tiersOf(m), selected, saved, defaultTier, profile };
    },
    /* `tier` is a tier id, or null for standard speed. */
    async setServiceTier(o = {}) {
      const tier = o && typeof o.tier === 'string' && o.tier ? o.tier : null;
      if (o && o.tier !== null && o.tier !== undefined && typeof o.tier !== 'string') throw new Error('setServiceTier needs a tier id, or null for standard speed');
      const { s, channel } = await where(o);
      const cfg = await s.request('config/read', { includeLayers: false, cwd: null });
      const { profile } = savedTierOf(cfg && cfg.config);
      const value = tier || STANDARD_TIER;
      const r = await batch(s, [{ keyPath: profile ? `profiles.${keyPart(profile)}.service_tier` : 'service_tier', value, mergeStrategy: 'upsert' }]);
      const threads = [];
      for (const conv of api.open.values()) {
        if (!conv || conv._channel !== channel || !conv._server) continue;
        /* The thread/settings/updated this brings is not told again. */
        threadTiers.delete(conv.id);
        threadTiers.set(conv.id, value);
        try {
          await conv._server.request('thread/settings/update', { threadId: conv.id, serviceTier: value });
          threads.push(conv.id);
        } catch (e) { api.log(`thread/settings/update of the speed for ${conv.id}: ${e.message}`); }
      }
      fire({ what: 'serviceTier', channel, tier });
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
    return { classification, reason, threadId: threadId || null, includeLogs: o.includeLogs === true };
  }

  return {
    engine,
    onNotification(method, p, channel) {
      if (method === 'skills/changed') fire({ what: 'skills', channel: channel || '' });
      else if (method === 'thread/settings/updated' && p && str(p.threadId) && p.threadSettings && 'serviceTier' in p.threadSettings) {
        const tier = str(p.threadSettings.serviceTier) || null;
        const was = threadTiers.has(p.threadId) ? threadTiers.get(p.threadId) : undefined;
        threadTiers.delete(p.threadId);
        threadTiers.set(p.threadId, tier);
        while (threadTiers.size > 500) threadTiers.delete(threadTiers.keys().next().value);
        if (was !== undefined && was !== tier) fire({ what: 'serviceTier', channel: channel || '', threadId: p.threadId, tier: tier === STANDARD_TIER ? null : tier });
      }
      else if (method === 'mcpServer/startupStatus/updated' && p && str(p.name)) {
        const startup = { status: str(p.status), error: str(p.error) || null, threadId: str(p.threadId) || null };
        startups.set(`${channel || ''}\0${p.name}`, startup);
        fire({ what: 'mcpServers', channel: channel || '', name: p.name, ...startup });
      }
    },
    dispose() { listeners.clear(); startups.clear(); threadTiers.clear(); },
  };
}

module.exports = { create, FEEDBACK_KINDS, skillsOf, sourceOf, pluginWords, serverOf, hookOf, pluginsOf, memoryConfigOf, tiersOf, savedTierOf, STANDARD_TIER };
