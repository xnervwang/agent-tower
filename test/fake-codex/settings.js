// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's settings methods for the stand-in app-server (test/fake-codex-app-server.js, FAKE_CODEX_EXTRA), for the checks
 * of src/engines/codex/settings.js, in the shapes Codex 0.177 answers with.
 *
 * The configuration is kept in the JSON file FAKE_CODEX_SETTINGS_FILE, so that an app-server started later reads what an
 * earlier one wrote, as Codex reads its config.toml: config/value/write and config/batchWrite change it (a null value
 * takes a key out), and with "overridden": true in it they answer okOverridden and change nothing. skills/config/write
 * { name, enabled } keeps an entry { name, enabled: false } in skills.config for enabled false and takes it out for
 * true, as Codex 0.177 does; one given a `path` instead keeps that skill's switch as below. config/read gives it with the skills.config list of FAKE_CODEX_SKILLS when that is set. hooks/list, plugin/list, mcpServerStatus/list and
 * experimentalFeature/list answer from SKILLS, HOOKS, MARKETPLACES and MCP_STATUS below, with what the configuration
 * turns off or trusts; mcpServerStatus/list and experimentalFeature/list answer in two pages.
 * account/logout answers {} and sends account/updated with no auth mode; feedback/upload answers with the thread it was
 * given; feedback/save writes a small file at savePath. fake/notify { method, params } sends that notification.
 * plugin/install, plugin/uninstall and the three marketplace/ requests answer in their shapes and change nothing;
 * mcpServer/oauth/login answers with an address and then sends mcpServer/oauthLogin/completed, a success.
 * config/mcpServer/reload answers {}; skills/config/write keeps the skill's switch in the configuration's
 * skills.state, which skills/list then answers with; the plugins feature is on unless the configuration turns it off.
 */
const fs = require('fs');

const PLUGIN_ID = 'agent-work-plan@agent-tower';
const SKILLS = [
  { name: 'demo', description: 'A skill of the user\'s own. It says hello.', shortDescription: 'Says hello', path: '/home/u/.codex/skills/demo/SKILL.md', scope: 'user', enabled: true, pluginId: null },
  { name: 'agent-work-plan:maintain', description: 'Keep the work plan', path: '/home/u/.codex/plugins/cache/agent-tower/agent-work-plan/1.0.0/skills/maintain/SKILL.md', scope: 'user', enabled: true, pluginId: PLUGIN_ID },
  { name: 'imagegen', description: 'Make images', path: '/opt/codex/skills/imagegen/SKILL.md', scope: 'system', enabled: true, pluginId: null, interface: { displayName: 'Image Gen', shortDescription: null } },
  { name: 'repo-skill', description: 'From the project', path: '/w/.agents/skills/repo-skill/SKILL.md', scope: 'repo', enabled: true, pluginId: null },
  { name: 'off-skill', description: 'Turned off', path: '/home/u/.codex/skills/off/SKILL.md', scope: 'user', enabled: false, pluginId: null },
];
const HOOK_KEY = `${PLUGIN_ID}:hooks/hooks.json:pre_tool_use:0:0`;
const HOOKS = [
  { key: HOOK_KEY, eventName: 'preToolUse', handlerType: 'command', command: 'python3 hook.py pre', matcher: null, source: 'plugin', sourcePath: '/p/hooks/hooks.json',
    pluginId: PLUGIN_ID, currentHash: 'sha256:abc', displayOrder: 0, isManaged: false, timeoutSec: 30, statusMessage: null },
  { key: 'user:hooks.json:stop:0:0', eventName: 'stop', handlerType: 'command', command: 'echo done', matcher: null, source: 'user', sourcePath: '/home/u/.codex/hooks.json',
    pluginId: null, currentHash: 'sha256:def', displayOrder: 1, isManaged: false, timeoutSec: 600, statusMessage: 'Finishing' },
];
const MARKETPLACES = [
  { name: 'agent-tower', path: '/s/marketplace.json', interface: null, plugins: [
    { id: PLUGIN_ID, name: 'agent-work-plan', installed: true, enabled: true, localVersion: '1.0.0', source: { type: 'local', path: '/s/agent-work-plan' },
      interface: { displayName: 'Work plan', shortDescription: 'A per-conversation tree of what is still to do', capabilities: [] } },
    { id: 'spare@agent-tower', name: 'spare', installed: false, enabled: false, localVersion: null, source: { type: 'local', path: '/s/spare' },
      interface: { composerIcon: '/s/spare/assets/icon.svg', logoUrl: 'https://example.com/spare.png', capabilities: [], screenshots: [], screenshotUrls: [] } },
  ] },
];
const MCP_STATUS = [
  { name: 'echo', pluginId: null, serverInfo: { name: 'echo-probe', title: 'Echo probe', version: '1.2.3' }, tools: { echo: { name: 'echo', title: 'Echo', description: 'Echoes', inputSchema: {} } },
    toolsError: null, authStatus: 'unsupported', resources: [], resourceTemplates: [] },
  { name: 'work_plan', pluginId: PLUGIN_ID, serverInfo: null, tools: { plan_read: { name: 'plan_read', inputSchema: {} } }, toolsError: null, authStatus: 'unsupported', resources: [], resourceTemplates: [] },
  { name: 'broken', pluginId: null, serverInfo: null, tools: {}, toolsError: 'MCP startup failed: No such file or directory (os error 2)', authStatus: 'unsupported', resources: [], resourceTemplates: [] },
];
const FEATURES = [{ name: 'analytics_plan_history', stage: 'beta' }, { name: 'memories', stage: 'stable' }, { name: 'plugins', stage: 'stable', defaultOn: true }];

const file = () => process.env.FAKE_CODEX_SETTINGS_FILE || '';
function load() {
  try { return JSON.parse(fs.readFileSync(file(), 'utf8')); } catch (_) { return { config: {} }; }
}
/* Written whole through a file beside it: a reader, a test or another stand-in, finds the old content or the new. */
function save(state) {
  if (!file()) return;
  const tmp = `${file()}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 1));
  fs.renameSync(tmp, file());
}

/* A config key path's parts, quotes taken off. */
function partsOf(keyPath) {
  const out = [];
  const re = /"((?:[^"\\]|\\.)*)"|([^.]+)/g;
  let m;
  while ((m = re.exec(keyPath))) out.push(m[1] !== undefined ? JSON.parse(`"${m[1]}"`) : m[2]);
  return out;
}
function setIn(obj, keyPath, value) {
  const parts = partsOf(keyPath);
  let at = obj;
  for (const p of parts.slice(0, -1)) { if (!at[p] || typeof at[p] !== 'object') at[p] = {}; at = at[p]; }
  const last = parts[parts.length - 1];
  if (value === null) delete at[last]; else at[last] = value;
}
const get = (obj, ...keys) => keys.reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), obj);

function write(edits, fake) {
  const state = load();
  if (state.overridden) { fake.reply({ status: 'okOverridden', version: 'v0', filePath: `${process.env.CODEX_HOME || '/nowhere'}/config.toml` }); return true; }
  for (const e of edits) setIn(state.config, e.keyPath, e.value);
  save(state);
  fake.reply({ status: 'ok', version: `v${Date.now()}`, filePath: `${process.env.CODEX_HOME || '/nowhere'}/config.toml`, overriddenMetadata: null });
  return true;
}

module.exports = {
  PLUGIN_ID, HOOK_KEY,
  handle(method, params, fake) {
    const p = params || {};
    const cfg = () => load().config;
    switch (method) {
      case 'config/read': {
        const own = (cfg().skills && Array.isArray(cfg().skills.config)) ? cfg().skills.config : [];
        fake.reply({ config: { ...cfg(), skills: { ...(cfg().skills || {}), config: process.env.FAKE_CODEX_SKILLS ? JSON.parse(process.env.FAKE_CODEX_SKILLS) : own } }, origins: {} });
        return true;
      }
      case 'config/value/write': return write([{ keyPath: p.keyPath, value: p.value }], fake);
      case 'skills/config/write': {
        const state = load();
        state.config.skills = state.config.skills && typeof state.config.skills === 'object' ? state.config.skills : {};
        if (typeof p.path === 'string' && p.path) {
          /* By path, as the settings page's Skills writes it: the switch in skills.state, which skills/list answers with. */
          state.config.skills.state = { ...(state.config.skills.state || {}), [p.path]: p.enabled === true };
          save(state);
          fake.reply({ effectiveEnabled: p.enabled === true });
          return true;
        }
        /* By name: an entry in skills.config for enabled false, taken out for true. */
        const list = (Array.isArray(state.config.skills.config) ? state.config.skills.config : []).filter((e) => e && e.name !== p.name);
        if (p.enabled === false) list.push({ name: p.name, enabled: false });
        if (list.length) state.config.skills.config = list; else delete state.config.skills.config;
        save(state);
        fake.reply({ effectiveEnabled: p.enabled !== false });
        return true;
      }
      case 'config/batchWrite': return write(p.edits || [], fake);
      case 'skills/list': {
        const switched = get(cfg(), 'skills', 'state') || {};
        const skills = SKILLS.map((x) => (x.path in switched ? { ...x, enabled: switched[x.path] === true } : x));
        fake.reply({ data: [{ cwd: (p.cwds && p.cwds[0]) || '/w', skills, errors: [{ path: '/home/u/.codex/skills/bad/SKILL.md', message: 'missing description' }] }] });
        return true;
      }
      case 'config/mcpServer/reload': fake.reply({}); return true;
      case 'hooks/list': {
        const states = get(cfg(), 'hooks', 'state') || {};
        const hooks = HOOKS.map((h) => {
          const st = states[h.key] || {};
          return { ...h, enabled: st.enabled !== false, trustStatus: st.trusted_hash === h.currentHash ? 'trusted' : st.trusted_hash ? 'modified' : 'untrusted' };
        });
        fake.reply({ data: [{ cwd: (p.cwds && p.cwds[0]) || '/w', hooks, warnings: ['a warning'], errors: [] }] });
        return true;
      }
      case 'plugin/list': {
        const plugins = cfg().plugins || {};
        fake.reply({ featuredPluginIds: [], marketplaceLoadErrors: [{ marketplacePath: '/bad/marketplace.json', message: 'not JSON' }],
          marketplaces: MARKETPLACES.map((m) => ({ ...m, plugins: m.plugins.map((x) => ({ ...x, enabled: x.installed && get(plugins, x.id, 'enabled') !== false })) })) });
        return true;
      }
      case 'mcpServerStatus/list': {
        const servers = cfg().mcp_servers || {};
        const all = MCP_STATUS.map((s) => {
          const off = get(servers, s.name, 'enabled') === false;
          return { ...s, tools: off ? {} : s.tools, runtimeStatus: p.threadId ? (off ? 'disabled' : s.toolsError ? 'failed' : 'connected') : null };
        });
        if (p.cursor === 'page2') fake.reply({ data: all.slice(2), nextCursor: null });
        else fake.reply({ data: all.slice(0, 2), nextCursor: 'page2' });
        return true;
      }
      case 'experimentalFeature/list': {
        const on = cfg().features || {};
        const all = FEATURES.map(({ defaultOn, ...f }) => ({ ...f, displayName: null, description: null, announcement: null, defaultEnabled: !!defaultOn,
          enabled: f.name in on ? on[f.name] === true : !!defaultOn }));
        if (p.cursor === 'f2') fake.reply({ data: all.slice(1), nextCursor: null });
        else fake.reply({ data: all.slice(0, 1), nextCursor: 'f2' });
        return true;
      }
      case 'memory/status': fake.reply({ v2ConsolidatedThreads: 3, v2Ready: true }); return true;
      case 'memory/reset': fake.reply({}); return true;
      case 'account/logout':
        fake.reply({});
        fake.send({ method: 'account/updated', params: { authMode: null, planType: null, reason: null } });
        return true;
      case 'feedback/upload': fake.reply({ threadId: p.threadId || 'feedback-1', promptHash: null }); return true;
      case 'feedback/save':
        fs.writeFileSync(p.savePath, 'PK');
        fake.reply({ savedPath: p.savePath, threadId: p.threadId || 'feedback-2', promptHash: null });
        return true;
      case 'plugin/install': fake.reply({ appsNeedingAuth: [], authPolicy: 'ON_INSTALL' }); return true;
      case 'plugin/uninstall': fake.reply({}); return true;
      case 'marketplace/add': fake.reply({ marketplaceName: 'added', installedRoot: '/m/added', alreadyAdded: false }); return true;
      case 'marketplace/remove': fake.reply({ marketplaceName: p.marketplaceName, installedRoot: `/m/${p.marketplaceName}` }); return true;
      case 'marketplace/upgrade': fake.reply({ selectedMarketplaces: p.marketplaceName ? [p.marketplaceName] : ['agent-tower'], upgradedRoots: [], errors: [] }); return true;
      case 'mcpServer/oauth/login':
        fake.reply({ authorizationUrl: `https://auth.example.com/authorize?server=${encodeURIComponent(p.name)}`, loginId: 'login-1' });
        fake.send({ method: 'mcpServer/oauthLogin/completed', params: { name: p.name, success: true, error: null, loginId: 'login-1', threadId: null } });
        return true;
      case 'fake/notify':
        fake.send({ method: p.method, params: p.params || {} });
        fake.reply({});
        return true;
      default: return false;
    }
  },
};
