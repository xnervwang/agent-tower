// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex Settings tab: Codex's own settings as Codex's settings page shows them, in an editor tab of its own, read
 * from and written through the Codex engine (src/engines/codex/settings.js), so a change lands in Codex's config.toml
 * or AGENTS.md and holds in Codex's own panel and terminal too. Its sections:
 *
 *   General           what Codex's General section sets, in this extension's own settings: App language (Auto detect:
 *                     the pages follow VS Code), Review delivery, Show context usage, Send message and Follow-up
 *                     behavior, read and written without Codex; and Speed, the speeds Codex offers the tab's model
 *                     (serviceTiers), shown while it offers one besides standard and written through Codex
 *   Configuration     config.toml, with Open config.toml, and a box for each warning Codex gave about it
 *   Personalization   Codex instructions, AGENTS.md's text to edit, with Save (Ctrl+S), and Codex's memories: Enable Codex
 *                     memories, Allow memories from tool-assisted chats, Delete Codex memories (after asking); left out
 *                     when this Codex has no memories feature
 *   Usage & billing   listed with a ChatGPT sign-in or a model provider that reports its own usage: the plan's limits
 *                     with what is left and when each resets, Your plan with View plans for a personal plan, the usage
 *                     resets with Use reset (asked twice on the page, then spent once: the page gives the key a retry of
 *                     that one attempt uses again), and the provider's spending. Read again when the account changes.
 *   MCP servers       config.toml's servers, each with its switch, Settings and Authenticate, and those plugins bring; the
 *                     tabs, a search, Add server (the server's form), Restart extension after a change
 *   Hooks             the hooks of config.toml, the project and the plugins, each source one line with its count, its
 *                     issues and what needs review, that opens to its hooks, each with its switch, and Trust for one that
 *                     is new or changed since it was trusted (after asking: a hook runs outside the sandbox); Reload hooks
 *   Plugins           while Codex's plugins feature is on: the plugins Codex installed, each with its switch and
 *                     Uninstall, the skills, and in Marketplace the marketplaces, each to upgrade or remove (after
 *                     asking); tabs as Codex's page shows them, a search, Browse directory (ChatGPT's, in the browser),
 *                     Add (an MCP server, a marketplace)
 *   Skills            in Plugins' place while that feature is off
 *
 * A write this Codex's engine has no method for is not offered: the page is told which it has (`can`).
 *
 * The tab is for one Codex: the one of the conversation it was opened from, or a channel's. With more than one channel
 * the page lets the user pick one. One tab at most; opening it again brings it to the front for the Codex asked for.
 *
 * Page messages: ready, read { section, refresh? }, peek { section } (read without making it the section shown),
 * setGeneral { key, value } (Speed's value a speed's id, '' for standard), openDocs { url }, channel { name }, setMcp { name, enabled }, saveMcp { name, config },
 * removeMcp { name }, loginMcp { name }, restartMcp, setHook { key, enabled }, trustHooks { keys }, setPlugin { id,
 * enabled }, uninstallPlugin { id }, addMarketplace { source, refName, sparsePaths }, removeMarketplace { name },
 * upgradeMarketplace { name }, setSkill { path, enabled }, saveInstructions { contents }, setMemories { enabled?,
 * fromToolAssisted? }, resetMemories, openConfig, openFile { path, line?, column? }, useReset { creditId?, key },
 * openPlans { url }, openBrowse. The host posts: target { channels, channel, conversation }, nav { usage, plugins },
 * section { section, data } or { section, error }, and notice { section, text, ok?, what? } after a write.
 */
const path = require('path');
const crypto = require('crypto');
const brand = require('../brand');
const longDialog = require('../../../src/long-dialog');
const { pageUri } = require('../../../src/page-mark');
/* Undo, Redo and Select All in the right-click menu of the page's boxes (media/edit-keys.js). */
const editMenu = require('../../../src/edit-menu');
const { HOOK_LAYERS } = require('../../media/codex-settings');

const VIEW_TYPE = 'agentTower.codexSettings';
const TITLE = 'Codex Settings';
const SECTIONS = Object.freeze(['general', 'configuration', 'personalization', 'usage', 'mcp', 'hooks', 'plugins', 'skills']);
/* The engine's writes the page offers only where the engine has them. */
const CAN = Object.freeze({
  mcp: ['writeMcpServer', 'loginMcpServer', 'reloadMcpServers'],
  plugins: ['addMarketplace', 'removeMarketplace', 'upgradeMarketplace', 'uninstallCodexPlugin'],
  skills: ['setSkillEnabled'],
});

/* The fields of an MCP server's entry that its form changed, as Codex's page lists them for the write. */
function changedFields(previous, value) {
  const a = previous && typeof previous === 'object' ? previous : {};
  const b = value && typeof value === 'object' ? value : {};
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
}
/* Where Browse directory goes: Codex's directory of plugins on ChatGPT. */
const BROWSE = 'https://chatgpt.com/plugins';
/* General's settings: the page's key, the setting and the values it takes. */
/* Whether Codex pages show the context meter, from the agentTower.chat settings `c`:
   agentTower.chat.codex.contextMeter, which Codex Settings' Show context usage sets, once it has a value of its own;
   until then agentTower.chat.contextMeter, if the user has set it; otherwise off,
   which is Codex's own default. */
/* Here rather than in codex-settings.js, because the conversation host's copy leaves that file out and keeps this one
   (src/agent-host/install.js COPIED). */
function codexContextMeter(c) {
  const setIn = (key) => {
    let v = null;
    try { v = typeof c.inspect === 'function' ? c.inspect(key) : null; } catch (_) { v = null; }
    return !!v && [v.globalValue, v.workspaceValue, v.workspaceFolderValue].some((x) => typeof x === 'boolean');
  };
  try {
    if (setIn('codex.contextMeter')) return c.get('codex.contextMeter') !== false;
    return setIn('contextMeter') && c.get('contextMeter', true) !== false;
  } catch (_) { return false; }
}

const GENERAL = Object.freeze({
  reviewDelivery: { key: 'codex.reviewDelivery', values: ['inline', 'detached'], fallback: 'inline' },
  followUp: { key: 'codex.followUpQueueMode', values: ['queue', 'steer'], fallback: 'queue' },
  contextMeter: { key: 'codex.contextMeter', values: [true, false], fallback: false },
});
/* Send message's setting, and the older switch it falls back on while that setting is not there. */
const ENTER = 'codex.composerEnterBehavior';
const CTRL_ENTER = 'useCtrlEnterToSend';
const SENDS = Object.freeze(['enter', 'cmdIfMultiline', 'cmdAlways']);
/* Where Learn more of a section may go. */
const DOCS = /^https:\/\/developers\.openai\.com\/codex\//;
/* What each outcome of useLimitReset says, as Codex's page says them. */
const RESET_WORDS = Object.freeze({ reset: 'Usage limits reset', nothingToReset: 'Your usage does not need a reset right now',
  noCredit: 'No resets are available', alreadyRedeemed: 'This reset was already used' });
/* Where View plans may go. */
const PLANS = /^https:\/\/chatgpt\.com\//;
const CODICONS = ['..', 'node_modules', '@vscode', 'codicons', 'dist'];
const TRUST = 'Trust';
/* The computer Codex's page names in Personalization: in VS Code, the local one, Local. */
const HOST_NAME = 'Local';
const DELETE = 'Delete';
const MAX_INSTRUCTIONS = 1024 * 1024;
/* An MCP server's name as config.toml's mcp_servers table takes it, and the most its form may write. */
const SERVER_NAME = /^[A-Za-z0-9_-]{1,100}$/;
const MAX_SERVER = 64 * 1024;

/* What a section says when another layer of Codex's configuration overrides the setting it wrote, as Codex's page
   words it for hooks. */
const OVERRIDDEN = Object.freeze({
  hooks: 'Hook settings are overridden by another config layer',
  mcp: 'MCP server settings are overridden by another config layer',
  plugins: 'Plugin settings are overridden by another config layer',
  personalization: 'Memory settings are overridden by another config layer',
});
/* The section each of the engine's change events is about. */
const SECTION_OF = Object.freeze({ mcpServers: 'mcp', hooks: 'hooks', plugins: 'plugins', skills: 'skills', memories: 'personalization', instructions: 'personalization',
  serviceTier: 'general' });

const str = (v, max = 400) => (typeof v === 'string' ? v.slice(0, max) : '');
const pos = (v) => (Number.isInteger(v) && v > 0 ? v : 0);

/* The warnings Codex gave about config.toml or its rules, as Configuration shows them: { summary, details, path, range }. */
function configWarnings(list) {
  return (Array.isArray(list) ? list : []).filter((w) => w && typeof w.summary === 'string' && w.summary).slice(0, 20).map((w) => {
    const start = w.range && w.range.start && pos(w.range.start.line) ? { line: pos(w.range.start.line), column: pos(w.range.start.column) || 1 } : null;
    return { summary: str(w.summary, 2000), details: str(w.details, 4000) || null, path: str(w.path, 4096) || null, range: start ? { start } : null };
  });
}
const messageOf = (e) => String((e && e.message) || e || 'unknown error');
const isOverridden = (e) => /overrides this setting/i.test(messageOf(e));
/* A failure as Codex's page says it for an MCP server's form: Codex's own words when they say something, else `words`. */
const codexWordsOr = (words) => (e) => (e && typeof e.message === 'string' && e.message.trim() ? e.message.slice(0, 400) : words);

/* The words a failed write leaves in its section. */
function writeError(section, e) {
  return isOverridden(e) ? OVERRIDDEN[section] || messageOf(e) : `Codex did not take the change: ${messageOf(e)}`;
}

/* The hooks the page's trustHooks names that need trusting, with the hash hookList gave each: [{ key, trustedHash }]. */
function trustEdits(hooks, keys) {
  const want = new Set((Array.isArray(keys) ? keys : []).map(String));
  return (Array.isArray(hooks) ? hooks : []).filter((h) => h && want.has(h.key) && (h.trustStatus === 'untrusted' || h.trustStatus === 'modified') && h.currentHash)
    .map((h) => ({ key: h.key, trustedHash: h.currentHash }));
}

/* What the Trust confirmation lists: each hook's event and what it runs, at most `max`. */
function trustDetail(hooks, edits, max = 8, chars = 160) {
  const keys = new Set(edits.map((e) => e.key));
  const lines = (Array.isArray(hooks) ? hooks : []).filter((h) => keys.has(h.key)).map((h) => {
    const what = h.command || (h.server ? `${h.server}${h.tool ? ` ${h.tool}` : ''}` : h.handlerType || 'a hook');
    return `${h.eventName || 'Hook'}: ${String(what).replace(/\s+/g, ' ').slice(0, chars)}`;
  });
  const more = lines.length > max ? [`and ${lines.length - max} more`] : [];
  return ['Hooks run outside of the sandbox and may be unsafe. Trust only hooks you know.', '', ...lines.slice(0, max), ...more].join('\n');
}

/* The view type of a conversation's chat tab (src/host/agenttower-source.js). */
const CHAT_VIEW = `${brand.prefix}.chat`;
/* The column the tab opens in: the number of the active group while its tab in front is the chat tab of conversation
   `sessionId`, as Codex's own panel opens its settings in the group of the page that asked for them; else the active
   group. A number takes the group even when it is locked, where ViewColumn.Active would open a new group beside it. */
function columnFor(vscode, sessionId) {
  try {
    const group = sessionId ? vscode.window.tabGroups.activeTabGroup : null;
    const input = group && group.activeTab ? group.activeTab.input : null;
    const chat = !!input && typeof vscode.TabInputCustom === 'function' && input instanceof vscode.TabInputCustom && String(input.viewType).endsWith(CHAT_VIEW)
      && !!input.uri && String(input.uri.path || '').replace(/^\/+/, '').split('/')[0] === sessionId;
    if (chat && Number.isInteger(group.viewColumn) && group.viewColumn > 0) return group.viewColumn;
  } catch (_) { /* no tab groups */ }
  return vscode.ViewColumn.Active;
}

/*
 * deps: { vscode, extensionUri (the chat pages' folder), engine() (the Codex engine or null), channels() (the names of
 * Codex's channels, the default first), conversation(sessionId) ({ title, cwd, channel } of a Codex conversation open in
 * this window, or null), folder() (the workspace's first folder or ''), openConfig(target) (the Open config.toml
 * command), log }. Returns { open({ sessionId?, channel?, section?, source? }), dispose() }. With section 'hooks',
 * `source` is a layer of Codex's configuration (one of HOOK_LAYERS' values) and the page opens that layer's lists of
 * hooks, as Codex's page does from Hook feedback.
 */
function createCodexSettings(deps) {
  const { vscode } = deps;
  const log = typeof deps.log === 'function' ? deps.log : () => {};
  let panel = null;
  let target = { sessionId: '', channel: '' };
  let section = 'general';
  /* The layer the Hooks section opens at, until the page has been told. */
  let layer = '';
  const show = () => post({ type: 'show', section, ...(section === 'hooks' && layer ? { source: layer } : {}) });
  let off = null;
  /* The hooks as last read, for Trust: the page names hooks by key, and the hash trusted is the one read. */
  let hooksRead = [];

  const engine = () => { try { return deps.engine() || null; } catch (_) { return null; } };
  const post = (msg) => { if (panel) Promise.resolve(panel.webview.postMessage(msg)).catch(() => {}); };
  /* The engine's `o` for the tab's Codex. */
  const where = () => {
    const conv = target.sessionId ? deps.conversation(target.sessionId) : null;
    if (conv) return { sessionId: target.sessionId, cwd: conv.cwd || '' };
    const folder = deps.folder() || '';
    return { ...(target.channel ? { channel: target.channel } : {}), ...(folder ? { cwd: folder } : {}) };
  };

  function postTarget() {
    const names = (() => { try { return deps.channels() || []; } catch (_) { return []; } })();
    const conv = target.sessionId ? deps.conversation(target.sessionId) : null;
    if (target.sessionId && !conv) target = { sessionId: '', channel: target.channel };
    const channel = conv ? conv.channel || names[0] || '' : target.channel || names[0] || '';
    post({ type: 'target', channels: names, channel, conversation: conv ? str(conv.title, 200) || true : '' });
  }

  /* Whether this build of the extension has `key` among its settings. */
  const declared = (key) => {
    try { return Object.prototype.hasOwnProperty.call(require('../../../package.json').contributes.configuration.properties, `agentTower.chat.${key}`); } catch (_) { return false; }
  };
  const config = () => vscode.workspace.getConfiguration('agentTower.chat');
  function general() {
    const c = config();
    const own = (g) => { const v = c.get(g.key, g.fallback); return g.values.includes(v) ? v : g.fallback; };
    const three = declared(ENTER);
    const set = three && typeof c.inspect === 'function' ? c.inspect(ENTER) : null;
    const chosen = set && (set.globalValue !== undefined || set.workspaceValue !== undefined || set.workspaceFolderValue !== undefined) ? c.get(ENTER) : '';
    return { reviewDelivery: own(GENERAL.reviewDelivery), followUp: own(GENERAL.followUp), contextMeter: codexContextMeter(c),
      send: SENDS.includes(chosen) ? chosen : c.get(CTRL_ENTER, false) === true ? 'cmdAlways' : 'enter', threeSends: three, language: 'auto',
      /* The shortcuts' modifier is ⌘ on macOS, as Codex's page writes them for the platform its host runs on. */
      platform: process.platform };
  }
  /* General's Speed as last read: the speeds Codex offers besides standard and the one in use, or null for no row. */
  let speedRead = null;
  async function readSpeed() {
    const e = engine();
    if (!e || typeof e.serviceTiers !== 'function') return null;
    try {
      const st = await e.serviceTiers(where());
      const tiers = (st && st.available === true && Array.isArray(st.tiers) ? st.tiers : []).filter((t) => t && str(t.id, 100))
        .map((t) => ({ id: str(t.id, 100), name: str(t.name, 100) || str(t.id, 100), description: str(t.description, 400), kind: t.kind === 'fast' || t.kind === 'ultrafast' ? t.kind : null }));
      return tiers.length ? { tiers, selected: str(st.selected, 100) || null } : null;
    } catch (err) {
      log(`Codex Settings, speed: ${messageOf(err)}`);
      return null;
    }
  }
  /* Speed writes a speed Codex offered, or standard ('' or null). */
  async function setSpeed(value) {
    const e = engine();
    const tier = typeof value === 'string' && value ? value.slice(0, 100) : null;
    if (!e || typeof e.setServiceTier !== 'function' || !speedRead || (tier && !speedRead.tiers.some((t) => t.id === tier))) return;
    await e.setServiceTier({ ...where(), tier });
  }

  async function setGeneral(key, value) {
    const c = config();
    const target = vscode.ConfigurationTarget ? vscode.ConfigurationTarget.Global : true;
    try {
      const g = GENERAL[key];
      if (g) { if (g.values.includes(value)) await c.update(g.key, value, target); }
      else if (key === 'speed') await setSpeed(value);
      else if (key === 'send' && SENDS.includes(value)) {
        if (declared(ENTER)) await c.update(ENTER, value, target);
        else if (value !== 'cmdIfMultiline') await c.update(CTRL_ENTER, value === 'cmdAlways', target);
      }
    } catch (err) { post({ type: 'notice', section: 'general', text: messageOf(err) }); }
    await read('general');
  }

  /* The channels whose MCP servers were changed here since they were last started again. */
  const restartWanted = new Set();
  const channelKey = () => {
    const conv = target.sessionId ? deps.conversation(target.sessionId) : null;
    return (conv && conv.channel) || target.channel || '';
  };
  const mcpChanged = () => { restartWanted.add(channelKey()); };
  /* The plugins as last read, for Remove marketplace's question, and config.toml's entry of each server as last read,
     the one a write replaces. */
  let pluginsRead = [];
  let serversRead = new Map();

  /* Which sections this Codex has, as Codex's page lists them in VS Code: Usage & billing with a ChatGPT sign-in, and
     Plugins, or else Skills, by Codex's plugins feature. */
  let navAsked = 0;
  async function postNav() {
    const e = engine();
    if (!e) return;
    const asked = ++navAsked;
    const o = where();
    const [p, u] = await Promise.all([
      typeof e.pluginList === 'function' ? Promise.resolve(e.pluginList(o)).catch(() => null) : null,
      typeof e.usageAndBilling === 'function' ? Promise.resolve(e.usageAndBilling(o)).catch(() => null) : null,
    ]);
    if (asked !== navAsked) return;
    const usage = !!(u && u.signIn && u.signIn.kind === 'chatgpt');
    post({ type: 'nav', usage, plugins: !(p && p.featureEnabled === false) });
  }

  /* Reads section `name` and gives it to the page; true when it was read. */
  async function read(name) {
    if (!SECTIONS.includes(name)) return false;
    if (name === 'general') {
      /* The rows of this extension's settings at once, with Speed as last read; then Speed as Codex says it now. */
      const withSpeed = () => (speedRead ? { ...general(), speed: speedRead } : general());
      post({ type: 'section', section: name, data: withSpeed() });
      const e = engine();
      if (e && typeof e.serviceTiers === 'function') {
        speedRead = await readSpeed();
        post({ type: 'section', section: name, data: { ...general(), speed: speedRead } });
      }
      return true;
    }
    const e = engine();
    if (!e) { post({ type: 'section', section: name, error: 'Codex has not started in this window.' }); return false; }
    const o = where();
    try {
      let data;
      if (name === 'configuration') {
        const f = await e.configFile(o);
        data = { path: str(f && f.path, 4096), exists: !!(f && f.exists), warnings: configWarnings(f && f.warnings) };
      } else if (name === 'personalization') {
        data = await e.personalization(o);
      } else if (name === 'mcp') {
        /* Restart extension shows once a server was changed, until it is used. */
        data = { ...(await e.mcpServers(o)), restart: restartWanted.has(channelKey()) };
        serversRead = new Map((Array.isArray(data.servers) ? data.servers : []).filter((s) => s && s.name && s.configured).map((s) => [s.name, s.config || null]));
      } else if (name === 'skills') {
        data = await e.skillList({ ...o, all: true });
      } else if (name === 'hooks') {
        const [h, p] = await Promise.all([e.hookList(o), e.pluginList(o).catch(() => null)]);
        hooksRead = (h && Array.isArray(h.hooks)) ? h.hooks : [];
        const names = {};
        for (const x of (p && Array.isArray(p.plugins) ? p.plugins : [])) if (x && x.id) names[x.id] = x.displayName || x.name || x.id;
        data = { ...h, pluginNames: names };
      } else if (name === 'usage') {
        data = await e.usageAndBilling(o);
      } else {
        data = await e.pluginList(o);
        pluginsRead = data && Array.isArray(data.plugins) ? data.plugins : [];
      }
      if (CAN[name]) data = { ...data, can: Object.fromEntries(CAN[name].map((m) => [m, typeof e[m] === 'function'])) };
      post({ type: 'section', section: name, data });
      return true;
    } catch (err) {
      log(`Codex Settings, ${name}: ${messageOf(err)}`);
      post({ type: 'section', section: name, error: messageOf(err).slice(0, 400) });
      return false;
    }
  }

  /* A write, then the section read again; a write that did not take leaves its words in the section, or `failed`'s
     (words, or a function of the error that gives them). */
  async function write(name, fn, { failed = '' } = {}) {
    const e = engine();
    if (!e) { post({ type: 'notice', section: name, text: 'Codex has not started in this window.' }); return false; }
    let ok = true;
    try {
      await fn(e, where());
    } catch (err) {
      ok = false;
      log(`Codex Settings, writing ${name}: ${messageOf(err)}`);
      const own = typeof failed === 'function' ? failed(err) : failed;
      post({ type: 'notice', section: name, text: own && !isOverridden(err) ? own : writeError(name, err) });
    }
    await read(name);
    return ok;
  }

  async function onMessage(msg) {
    if (!msg || typeof msg.type !== 'string') return;
    switch (msg.type) {
      case 'ready':
        show();
        layer = '';
        postTarget();
        await Promise.all([read(section), postNav()]);
        break;
      case 'read':
        if (SECTIONS.includes(msg.section)) {
          section = msg.section;
          /* Reload hooks says so once they are read again, as Codex's page does. */
          if (await read(section) && msg.refresh === true && section === 'hooks') post({ type: 'notice', section: 'hooks', text: 'Refreshed hooks', ok: true });
        }
        break;
      case 'peek':
        if (SECTIONS.includes(msg.section)) await read(msg.section);
        break;
      case 'setGeneral':
        await setGeneral(str(msg.key, 40), msg.value);
        break;
      case 'openDocs': {
        const url = str(msg.url, 400);
        if (DOCS.test(url)) await Promise.resolve(vscode.env.openExternal(vscode.Uri.parse(url))).catch(() => {});
        break;
      }
      case 'channel': {
        const name = str(msg.name, 200);
        const names = deps.channels() || [];
        if (!names.includes(name)) break;
        target = { sessionId: '', channel: name };
        postTarget();
        await Promise.all([read(section), postNav()]);
        break;
      }
      case 'setMcp':
        await write('mcp', async (e, o) => { await e.setMcpServerEnabled({ ...o, name: str(msg.name, 200), enabled: msg.enabled === true }); mcpChanged(); });
        break;
      case 'saveMcp': {
        const name = str(msg.name, 100);
        const config = msg.config && typeof msg.config === 'object' && !Array.isArray(msg.config) && JSON.stringify(msg.config).length <= MAX_SERVER ? msg.config : null;
        if (!SERVER_NAME.test(name) || !config) { post({ type: 'notice', section: 'mcp', text: 'Could not save MCP server' }); break; }
        const previous = serversRead.has(name) ? serversRead.get(name) : null;
        if (await write('mcp', async (e, o) => { await e.writeMcpServer({ ...o, name, value: config, previous, changedFields: changedFields(previous, config) }); mcpChanged(); },
          { failed: codexWordsOr('Could not save MCP server') })) {
          post({ type: 'notice', section: 'mcp', text: `${name} saved`, ok: true, what: 'mcpSaved' });
        }
        break;
      }
      case 'removeMcp': {
        const name = str(msg.name, 100);
        if (!name) break;
        const previous = serversRead.has(name) ? serversRead.get(name) : null;
        if (await write('mcp', async (e, o) => { await e.writeMcpServer({ ...o, name, value: null, previous }); mcpChanged(); }, { failed: codexWordsOr('Could not uninstall MCP server') })) {
          post({ type: 'notice', section: 'mcp', text: `${name} uninstalled`, ok: true, what: 'mcpRemoved' });
        }
        break;
      }
      case 'loginMcp': {
        const name = str(msg.name, 100);
        if (!name) break;
        /* Codex answers with the server's sign-in page, which opens in the browser. */
        await write('mcp', async (e, o) => {
          const r = await e.loginMcpServer({ ...o, name });
          const url = str(r && r.authorizationUrl, 4000);
          if (/^https?:\/\//i.test(url)) await Promise.resolve(vscode.env.openExternal(vscode.Uri.parse(url))).catch(() => {});
        });
        break;
      }
      case 'restartMcp':
        await write('mcp', async (e, o) => { await e.reloadMcpServers(o); restartWanted.delete(channelKey()); });
        break;
      case 'uninstallPlugin': {
        const id = str(msg.id, 400);
        if (!id) break;
        await write('plugins', (e, o) => e.uninstallCodexPlugin({ ...o, id }));
        break;
      }
      case 'addMarketplace': {
        const source = str(msg.source, 2000).trim();
        if (!source) break;
        const refName = str(msg.refName, 200).trim();
        const sparsePaths = (Array.isArray(msg.sparsePaths) ? msg.sparsePaths : []).map((p) => str(p, 400)).filter(Boolean).slice(0, 50);
        let added = '';
        let already = false;
        if (await write('plugins', async (e, o) => {
          const r = await e.addMarketplace({ ...o, source, ...(refName ? { refName } : {}), ...(sparsePaths.length ? { sparsePaths } : {}) });
          added = str(r && r.marketplaceName, 200) || source;
          already = !!(r && r.alreadyAdded);
        }, { failed: 'Failed to add marketplace' })) {
          /* As Codex's page says either. */
          post(already ? { type: 'notice', section: 'plugins', text: `${added} is already added` }
            : { type: 'notice', section: 'plugins', text: `${added} marketplace added`, ok: true, what: 'marketAdded' });
        }
        break;
      }
      case 'removeMarketplace': {
        const name = str(msg.name, 200);
        if (!name) break;
        /* As Codex's page asks: the plugins of the marketplace that are installed are uninstalled with it. */
        const installed = pluginsRead.filter((p) => p && p.installed && p.marketplace === name);
        /* Every plugin that goes: the dialog keeps what fits on the screen, and Show Details opens the whole list
           (src/long-dialog.js). */
        const detail = installed.length
          ? ['The following plugins will be uninstalled, and can\'t be re-installed unless you add this marketplace again.', '',
            ...installed.map((p) => p.displayName || p.name || p.id)].join('\n')
          : 'Its plugins will not appear or be available for installation unless you add it again';
        const go = installed.length ? 'Uninstall & remove' : 'Remove';
        const yes = await longDialog.ask(vscode, { message: `Remove ${name}?`, detail, buttons: [go] });
        if (yes !== go) break;
        if (await write('plugins', async (e, o) => {
          for (const p of installed) await e.uninstallCodexPlugin({ ...o, id: p.id });
          await e.removeMarketplace({ ...o, name });
        }, { failed: 'Failed to remove marketplace' })) post({ type: 'notice', section: 'plugins', text: `${name} marketplace removed`, ok: true });
        break;
      }
      case 'upgradeMarketplace': {
        const name = str(msg.name, 200);
        if (!name) break;
        /* An upgrade that reports errors did not take. */
        const upgrade = async (e, o) => {
          const r = await e.upgradeMarketplace({ ...o, name });
          if (r && Array.isArray(r.errors) && r.errors.length) throw new Error('marketplace upgrade failed');
        };
        if (await write('plugins', upgrade, { failed: 'Failed to upgrade marketplace' })) {
          post({ type: 'notice', section: 'plugins', text: `${name} marketplace upgraded`, ok: true });
        }
        break;
      }
      case 'setSkill': {
        const file = str(msg.path, 4096);
        if (!file) break;
        await write('skills', (e, o) => e.setSkillEnabled({ ...o, path: file, enabled: msg.enabled === true }));
        break;
      }
      case 'openBrowse':
        await Promise.resolve(vscode.env.openExternal(vscode.Uri.parse(BROWSE))).catch(() => {});
        break;
      case 'setHook':
        await write('hooks', (e, o) => e.setHookState({ ...o, hooks: [{ key: str(msg.key, 1000), enabled: msg.enabled === true }] }));
        break;
      case 'trustHooks': {
        const edits = trustEdits(hooksRead, msg.keys);
        if (!edits.length) { await read('hooks'); break; }
        const ask = edits.length === 1 ? 'Trust this hook?' : `Trust these ${edits.length} hooks?`;
        const yes = await longDialog.ask(vscode, { message: ask, detail: trustDetail(hooksRead, edits), buttons: [TRUST], text: trustDetail(hooksRead, edits, Infinity, Infinity) });
        if (yes !== TRUST) break;
        await write('hooks', (e, o) => e.setHookState({ ...o, hooks: edits }));
        break;
      }
      case 'setPlugin':
        await write('plugins', (e, o) => e.setPluginEnabled({ ...o, id: str(msg.id, 400), enabled: msg.enabled === true }));
        break;
      case 'saveInstructions': {
        if (typeof msg.contents !== 'string' || msg.contents.length > MAX_INSTRUCTIONS) break;
        /* As Codex's page says either. */
        if (await write('personalization', (e, o) => e.saveInstructions({ ...o, contents: msg.contents }), { failed: 'Unable to save instructions' })) {
          post({ type: 'notice', section: 'personalization', text: 'Instructions updated', ok: true, what: 'instructions' });
        }
        break;
      }
      case 'setMemories': {
        const wish = {};
        if (typeof msg.enabled === 'boolean') wish.enabled = msg.enabled;
        if (typeof msg.fromToolAssisted === 'boolean') wish.fromToolAssisted = msg.fromToolAssisted;
        if (!Object.keys(wish).length) break;
        await write('personalization', (e, o) => e.setMemories({ ...o, ...wish }));
        break;
      }
      case 'resetMemories': {
        const detail = `This deletes all Codex memories for ${HOST_NAME}`;
        const yes = await vscode.window.showWarningMessage('Delete all Codex memories?', { modal: true, detail }, DELETE);
        if (yes !== DELETE) break;
        if (await write('personalization', (e, o) => e.resetMemories(o), { failed: 'Unable to delete Codex memories' })) post({ type: 'notice', section: 'personalization', text: 'Codex memories deleted', ok: true });
        break;
      }
      case 'openConfig':
        /* In this tab's group, by its number, as Codex's page opens config.toml in the group of its settings page. */
        await Promise.resolve(deps.openConfig(where(), { viewColumn: panel ? panel.viewColumn : undefined }))
          .catch((err) => post({ type: 'notice', section: 'configuration', text: messageOf(err) }));
        await read('configuration');
        break;
      case 'useReset': {
        const key = str(msg.key, 100);
        if (!/^[A-Za-z0-9_-]{8,100}$/.test(key)) break;
        const creditId = str(msg.creditId, 200);
        let outcome = '';
        const ok = await write('usage', async (e, o) => {
          const r = await e.useLimitReset({ ...o, ...(creditId ? { creditId } : {}), idempotencyKey: key });
          outcome = str(r && r.outcome, 40);
        });
        if (ok) post({ type: 'notice', section: 'usage', text: RESET_WORDS[outcome] || `Codex answered ${outcome || 'nothing'}`, ok: outcome === 'reset', key });
        break;
      }
      case 'openPlans': {
        const url = str(msg.url, 400);
        if (PLANS.test(url)) await Promise.resolve(vscode.env.openExternal(vscode.Uri.parse(url))).catch(() => {});
        break;
      }
      case 'openFile': {
        const file = str(msg.path, 4096);
        if (!file || !path.isAbsolute(file)) break;
        /* At the line and column a warning names, when it names them; in this tab's group, by its number, which takes the
           group even when it is locked, as config.toml opens. */
        const line = pos(msg.line);
        const column = panel ? pos(panel.viewColumn) : 0;
        const at = { ...(line && typeof vscode.Range === 'function' ? { selection: new vscode.Range(line - 1, (pos(msg.column) || 1) - 1, line - 1, (pos(msg.column) || 1) - 1) } : {}),
          ...(column ? { viewColumn: column } : {}) };
        await Promise.resolve(vscode.window.showTextDocument(vscode.Uri.file(file), Object.keys(at).length ? at : undefined)).catch((err) => post({ type: 'notice', section, text: messageOf(err) }));
        break;
      }
      default:
        break;
    }
  }

  let offAccount = null;
  let usageReading = false;
  function follow() {
    if (off) return;
    const e = engine();
    if (!e || typeof e.onDidChangeCodexSettings !== 'function') return;
    try {
      off = e.onDidChangeCodexSettings((ev) => {
        const name = SECTION_OF[ev && ev.what];
        if (panel && name && name === section) read(name);
      });
    } catch (_) { off = null; }
    /* The account's usage, credits or sign-in changed: whether Usage & billing is listed is asked again, and the
       section is read again while it shows. */
    try {
      if (typeof e.onDidChangeAccountInfo === 'function') {
        offAccount = e.onDidChangeAccountInfo(() => {
          if (panel) postNav().catch(() => {});
          /* Codex offers speeds by the sign-in. */
          if (panel && section === 'general') read('general').catch(() => {});
          if (!panel || section !== 'usage' || usageReading) return;
          usageReading = true;
          read('usage').finally(() => { usageReading = false; });
        });
      }
    } catch (_) { offAccount = null; }
  }
  const unfollow = () => {
    if (off) { try { off.dispose(); } catch (_) { /* gone */ } off = null; }
    if (offAccount) { try { offAccount.dispose(); } catch (_) { /* gone */ } offAccount = null; }
  };

  function html(webview) {
    const media = (name) => pageUri(webview, vscode.Uri.joinPath(deps.extensionUri, 'media', name));
    const icons = pageUri(webview, vscode.Uri.joinPath(deps.extensionUri, ...CODICONS, 'codicon.css'));
    const nonce = crypto.randomBytes(16).toString('base64');
    const src = webview.cspSource;
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${src} data:; style-src ${src} 'unsafe-inline'; font-src ${src}; script-src ${src} 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link rel="stylesheet" href="${icons}">
<link rel="stylesheet" href="${media('codex-settings.css')}">
<title>${TITLE}</title>
</head>
<body data-look="codex">
<nav id="nav" aria-label="Settings"></nav>
<main id="main"></main>
<script nonce="${nonce}" src="${media('edit-keys.js')}"></script>
<script nonce="${nonce}" src="${media('codex-settings.js')}"></script>
</body>
</html>`;
  }

  return {
    VIEW_TYPE,
    /* Opens the tab, or brings it to the front, on section `want` (else General), for the Codex a conversation uses
       (`sessionId`) or for a channel (`channel`). Codex's Settings entries all open its General section whatever was
       shown before. */
    open({ sessionId = '', channel = '', section: want = '', source = '' } = {}) {
      target = { sessionId: typeof sessionId === 'string' ? sessionId : '', channel: typeof channel === 'string' ? channel : '' };
      section = SECTIONS.includes(want) ? want : 'general';
      layer = want === 'hooks' && Object.values(HOOK_LAYERS).includes(source) ? source : '';
      try { deps.engine(); } catch (_) { /* read when the page asks */ }
      if (panel) {
        panel.reveal();
        show();
        layer = '';
        postTarget();
        read(section);
        follow();
        return panel;
      }
      const root = vscode.Uri.joinPath(deps.extensionUri, 'media');
      panel = vscode.window.createWebviewPanel(VIEW_TYPE, TITLE, columnFor(vscode, target.sessionId), {
        enableScripts: true, retainContextWhenHidden: true,
        localResourceRoots: [root, vscode.Uri.joinPath(deps.extensionUri, ...CODICONS)],
      });
      panel.iconPath = new vscode.ThemeIcon('settings-gear');
      panel.webview.html = html(panel.webview);
      panel.webview.onDidReceiveMessage((msg) => onMessage(msg).catch((err) => log(`Codex Settings: ${messageOf(err)}`)));
      const menu = editMenu.watch(panel.webview);
      panel.onDidDispose(() => menu.dispose());
      /* General shows this extension's settings: a change made in VS Code's Settings shows here too. */
      const watch = vscode.workspace && typeof vscode.workspace.onDidChangeConfiguration === 'function'
        ? vscode.workspace.onDidChangeConfiguration((e) => { if (panel && section === 'general' && e.affectsConfiguration('agentTower.chat')) read('general'); }) : null;
      panel.onDidDispose(() => {
        panel = null;
        unfollow();
        if (watch) { try { watch.dispose(); } catch (_) { /* gone */ } }
      });
      show();
      follow();
      return panel;
    },
    /* For the checks: the page's message handler. */
    onMessage,
    get panel() { return panel; },
    dispose() {
      unfollow();
      if (panel) { try { panel.dispose(); } catch (_) { /* gone */ } }
      panel = null;
    },
  };
}

module.exports = { createCodexSettings, codexContextMeter, trustEdits, trustDetail, writeError, configWarnings, VIEW_TYPE, SECTIONS, OVERRIDDEN, TRUST, DELETE, RESET_WORDS,
  GENERAL, SENDS, CAN, BROWSE };
