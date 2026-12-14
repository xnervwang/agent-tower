// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex Settings tab: Codex's own settings as Codex's settings page shows them, in an editor tab of its own, read
 * from and written through the Codex engine (src/engines/codex/settings.js), so a change lands in Codex's config.toml
 * or AGENTS.md and holds in Codex's own panel and terminal too. Its sections:
 *
 *   General           what Codex's General section sets, in this extension's own settings: App language (Auto detect:
 *                     the pages follow VS Code), Review delivery, Show context usage, Send message and Follow-up
 *                     behavior; read and written without Codex
 *   Configuration     config.toml, with Open config.toml
 *   Personalization   AGENTS.md (Codex instructions) with Save, and Codex's memories: Enable Codex memories, Allow
 *                     memories from tool-assisted chats, Delete Codex memories (after asking); left out when this Codex
 *                     has no memories feature
 *   MCP servers       config.toml's servers, each with its switch, and those plugins bring; tabs counting the plugins
 *                     installed, the servers and the marketplaces, a search, Add server (config.toml)
 *   Hooks             the hooks of config.toml, the project and the plugins, each source one line with its count and
 *                     issues that opens to its hooks, each with its switch, and Trust for one that is new or changed
 *                     since it was trusted (after asking: a hook runs outside the sandbox)
 *   Plugins           the plugins Codex installed, each with its switch, and in Marketplace (Browse directory) the
 *                     marketplaces' others; the same tabs and a search as MCP servers, Add (config.toml)
 *   Usage & billing   with a ChatGPT sign-in, the plan's limits with what is left and when each resets, the plan with View
 *                     plans, the credits and the gateway's spend limit, the usage resets with Use reset (asked twice on
 *                     the page, then spent once: the page gives the key a retry of that one attempt uses again) and
 *                     Codex's token counts; else the one line saying why there is none. Read again when the account
 *                     changes.
 *
 * The tab is for one Codex: the one of the conversation it was opened from, or a channel's. With more than one channel
 * the page lets the user pick one. One tab at most; opening it again brings it to the front for the Codex asked for.
 *
 * Page messages: ready, read { section }, peek { section } (read without making it the section shown), setGeneral { key,
 * value }, openDocs { url }, channel { name }, setMcp { name, enabled }, setHook { key, enabled },
 * trustHooks { keys }, setPlugin { id, enabled }, saveInstructions { contents }, setMemories { enabled?,
 * fromToolAssisted? }, resetMemories, openConfig, openFile { path }, useReset { creditId?, key }, openPlans { url }. The host posts: target { channels, channel,
 * conversation, home }, section { section, data } or { section, error }, and notice { section, text } after a write
 * that did not take.
 */
const path = require('path');
const crypto = require('crypto');

const VIEW_TYPE = 'agentTower.codexSettings';
const TITLE = 'Codex Settings';
const SECTIONS = Object.freeze(['general', 'configuration', 'personalization', 'mcp', 'hooks', 'plugins', 'usage']);
/* General's settings: the page's key, the setting and the values it takes. */
const GENERAL = Object.freeze({
  reviewDelivery: { key: 'codex.reviewDelivery', values: ['inline', 'detached'], fallback: 'inline' },
  followUp: { key: 'codex.followUpQueueMode', values: ['queue', 'steer'], fallback: 'queue' },
  contextMeter: { key: 'contextMeter', values: [true, false], fallback: true },
});
/* Send message's setting, and the older switch it falls back on while that setting is not there. */
const ENTER = 'codex.composerEnterBehavior';
const CTRL_ENTER = 'useCtrlEnterToSend';
const SENDS = Object.freeze(['enter', 'cmdIfMultiline', 'cmdAlways']);
/* Where Learn more of a section may go. */
const DOCS = /^https:\/\/developers\.openai\.com\/codex\//;
/* What each outcome of useLimitReset says, as Codex's page says the first. */
const RESET_WORDS = Object.freeze({ reset: 'Usage limits reset', nothingToReset: 'Nothing to reset: none of the limits has been used',
  noCredit: 'No usage reset is available', alreadyRedeemed: 'That usage reset was used already' });
/* Where View plans may go. */
const PLANS = /^https:\/\/chatgpt\.com\//;
const CODICONS = ['..', 'node_modules', '@vscode', 'codicons', 'dist'];
const TRUST = 'Trust';
const DELETE = 'Delete';
const MAX_INSTRUCTIONS = 1024 * 1024;

/* What a section says when another layer of Codex's configuration overrides the setting it wrote, as Codex's page
   words it for hooks. */
const OVERRIDDEN = Object.freeze({
  hooks: 'Hook settings are overridden by another config layer',
  mcp: 'MCP server settings are overridden by another config layer',
  plugins: 'Plugin settings are overridden by another config layer',
  personalization: 'Memory settings are overridden by another config layer',
});
/* The section each of the engine's change events is about. */
const SECTION_OF = Object.freeze({ mcpServers: 'mcp', hooks: 'hooks', plugins: 'plugins', memories: 'personalization', instructions: 'personalization' });

const str = (v, max = 400) => (typeof v === 'string' ? v.slice(0, max) : '');
const messageOf = (e) => String((e && e.message) || e || 'unknown error');
const isOverridden = (e) => /overrides this setting/i.test(messageOf(e));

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
function trustDetail(hooks, edits, max = 8) {
  const keys = new Set(edits.map((e) => e.key));
  const lines = (Array.isArray(hooks) ? hooks : []).filter((h) => keys.has(h.key)).map((h) => {
    const what = h.command || (h.server ? `${h.server}${h.tool ? ` ${h.tool}` : ''}` : h.handlerType || 'a hook');
    return `${h.eventName || 'Hook'}: ${String(what).replace(/\s+/g, ' ').slice(0, 160)}`;
  });
  const more = lines.length > max ? [`and ${lines.length - max} more`] : [];
  return ['Hooks run outside of the sandbox and may be unsafe. Trust only hooks you know.', '', ...lines.slice(0, max), ...more].join('\n');
}

/*
 * deps: { vscode, extensionUri (the chat pages' folder), engine() (the Codex engine or null), channels() (the names of
 * Codex's channels, the default first), conversation(sessionId) ({ title, cwd, channel } of a Codex conversation open in
 * this window, or null), folder() (the workspace's first folder or ''), openConfig(target) (the Open config.toml
 * command), log }. Returns { open({ sessionId?, channel?, section? }), dispose() }.
 */
function createCodexSettings(deps) {
  const { vscode } = deps;
  const log = typeof deps.log === 'function' ? deps.log : () => {};
  let panel = null;
  let target = { sessionId: '', channel: '' };
  let section = 'general';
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
    return { reviewDelivery: own(GENERAL.reviewDelivery), followUp: own(GENERAL.followUp), contextMeter: own(GENERAL.contextMeter) !== false,
      send: SENDS.includes(chosen) ? chosen : c.get(CTRL_ENTER, false) === true ? 'cmdAlways' : 'enter', threeSends: three, language: 'auto' };
  }
  async function setGeneral(key, value) {
    const c = config();
    const target = vscode.ConfigurationTarget ? vscode.ConfigurationTarget.Global : true;
    try {
      const g = GENERAL[key];
      if (g) { if (g.values.includes(value)) await c.update(g.key, value, target); }
      else if (key === 'send' && SENDS.includes(value)) {
        if (declared(ENTER)) await c.update(ENTER, value, target);
        else if (value !== 'cmdIfMultiline') await c.update(CTRL_ENTER, value === 'cmdAlways', target);
      }
    } catch (err) { post({ type: 'notice', section: 'general', text: messageOf(err) }); }
    await read('general');
  }

  async function read(name) {
    if (!SECTIONS.includes(name)) return;
    if (name === 'general') { post({ type: 'section', section: name, data: general() }); return; }
    const e = engine();
    if (!e) { post({ type: 'section', section: name, error: 'Codex has not started in this window.' }); return; }
    const o = where();
    try {
      let data;
      if (name === 'configuration') {
        const f = await e.configFile(o);
        data = { path: str(f && f.path, 4096), exists: !!(f && f.exists) };
      } else if (name === 'personalization') {
        data = await e.personalization(o);
      } else if (name === 'mcp') {
        data = await e.mcpServers(o);
      } else if (name === 'hooks') {
        const [h, p] = await Promise.all([e.hookList(o), e.pluginList(o).catch(() => null)]);
        hooksRead = (h && Array.isArray(h.hooks)) ? h.hooks : [];
        const names = {};
        for (const x of (p && Array.isArray(p.plugins) ? p.plugins : [])) if (x && x.id) names[x.id] = x.displayName || x.name || x.id;
        data = { ...h, pluginNames: names };
      } else if (name === 'usage') {
        data = await e.usageAndBilling(o);
      } else data = await e.pluginList(o);
      post({ type: 'section', section: name, data });
    } catch (err) {
      log(`Codex Settings, ${name}: ${messageOf(err)}`);
      post({ type: 'section', section: name, error: messageOf(err).slice(0, 400) });
    }
  }

  /* A write, then the section read again; a write that did not take leaves its words in the section. */
  async function write(name, fn) {
    const e = engine();
    if (!e) { post({ type: 'notice', section: name, text: 'Codex has not started in this window.' }); return false; }
    let ok = true;
    try {
      await fn(e, where());
    } catch (err) {
      ok = false;
      log(`Codex Settings, writing ${name}: ${messageOf(err)}`);
      post({ type: 'notice', section: name, text: writeError(name, err) });
    }
    await read(name);
    return ok;
  }

  async function onMessage(msg) {
    if (!msg || typeof msg.type !== 'string') return;
    switch (msg.type) {
      case 'ready':
        post({ type: 'show', section });
        postTarget();
        await read(section);
        break;
      case 'read':
        if (SECTIONS.includes(msg.section)) { section = msg.section; await read(section); }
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
        await read(section);
        break;
      }
      case 'setMcp':
        await write('mcp', (e, o) => e.setMcpServerEnabled({ ...o, name: str(msg.name, 200), enabled: msg.enabled === true }));
        break;
      case 'setHook':
        await write('hooks', (e, o) => e.setHookState({ ...o, hooks: [{ key: str(msg.key, 1000), enabled: msg.enabled === true }] }));
        break;
      case 'trustHooks': {
        const edits = trustEdits(hooksRead, msg.keys);
        if (!edits.length) { await read('hooks'); break; }
        const ask = edits.length === 1 ? 'Trust this hook?' : `Trust these ${edits.length} hooks?`;
        const yes = await vscode.window.showWarningMessage(ask, { modal: true, detail: trustDetail(hooksRead, edits) }, TRUST);
        if (yes !== TRUST) break;
        await write('hooks', (e, o) => e.setHookState({ ...o, hooks: edits }));
        break;
      }
      case 'setPlugin':
        await write('plugins', (e, o) => e.setPluginEnabled({ ...o, id: str(msg.id, 400), enabled: msg.enabled === true }));
        break;
      case 'saveInstructions': {
        if (typeof msg.contents !== 'string' || msg.contents.length > MAX_INSTRUCTIONS) break;
        await write('personalization', (e, o) => e.saveInstructions({ ...o, contents: msg.contents }));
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
        const detail = 'This deletes all the memories Codex keeps on this computer. It cannot be undone.';
        const yes = await vscode.window.showWarningMessage('Delete all Codex memories?', { modal: true, detail }, DELETE);
        if (yes !== DELETE) break;
        if (await write('personalization', (e, o) => e.resetMemories(o))) post({ type: 'notice', section: 'personalization', text: 'Codex memories deleted', ok: true });
        break;
      }
      case 'openConfig':
        await Promise.resolve(deps.openConfig(where())).catch((err) => post({ type: 'notice', section: 'configuration', text: messageOf(err) }));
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
        await Promise.resolve(vscode.window.showTextDocument(vscode.Uri.file(file))).catch((err) => post({ type: 'notice', section, text: messageOf(err) }));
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
    /* The account's usage, credits or sign-in changed: Usage & billing is read again while it shows. */
    try {
      if (typeof e.onDidChangeAccountInfo === 'function') {
        offAccount = e.onDidChangeAccountInfo(() => {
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
    const media = (name) => webview.asWebviewUri(vscode.Uri.joinPath(deps.extensionUri, 'media', name));
    const icons = webview.asWebviewUri(vscode.Uri.joinPath(deps.extensionUri, ...CODICONS, 'codicon.css'));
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
<body>
<nav id="nav" aria-label="Settings"></nav>
<main id="main"></main>
<script nonce="${nonce}" src="${media('codex-settings.js')}"></script>
</body>
</html>`;
  }

  return {
    VIEW_TYPE,
    /* Opens the tab, or brings it to the front, for the Codex of conversation `sessionId` or of `channel`. */
    open({ sessionId = '', channel = '', section: want = '' } = {}) {
      target = { sessionId: typeof sessionId === 'string' ? sessionId : '', channel: typeof channel === 'string' ? channel : '' };
      if (SECTIONS.includes(want)) section = want;
      try { deps.engine(); } catch (_) { /* read when the page asks */ }
      if (panel) {
        panel.reveal();
        post({ type: 'show', section });
        postTarget();
        read(section);
        follow();
        return panel;
      }
      const root = vscode.Uri.joinPath(deps.extensionUri, 'media');
      panel = vscode.window.createWebviewPanel(VIEW_TYPE, TITLE, vscode.ViewColumn.Active, {
        enableScripts: true, retainContextWhenHidden: true,
        localResourceRoots: [root, vscode.Uri.joinPath(deps.extensionUri, ...CODICONS)],
      });
      panel.iconPath = new vscode.ThemeIcon('settings-gear');
      panel.webview.html = html(panel.webview);
      panel.webview.onDidReceiveMessage((msg) => onMessage(msg).catch((err) => log(`Codex Settings: ${messageOf(err)}`)));
      /* General shows this extension's settings: a change made in VS Code's Settings shows here too. */
      const watch = vscode.workspace && typeof vscode.workspace.onDidChangeConfiguration === 'function'
        ? vscode.workspace.onDidChangeConfiguration((e) => { if (panel && section === 'general' && e.affectsConfiguration('agentTower.chat')) read('general'); }) : null;
      panel.onDidDispose(() => {
        panel = null;
        unfollow();
        if (watch) { try { watch.dispose(); } catch (_) { /* gone */ } }
      });
      post({ type: 'show', section });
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

module.exports = { createCodexSettings, trustEdits, trustDetail, writeError, VIEW_TYPE, SECTIONS, OVERRIDDEN, TRUST, DELETE, RESET_WORDS, GENERAL, SENDS };
