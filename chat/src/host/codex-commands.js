// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The commands for Codex's own settings and account, as Codex's own panel has them:
 *
 *   agentTower.chat.openCodexSettings   the Codex Settings tab (src/host/codex-settings-panel.js), for the Codex of the
 *                                       conversation it is given or of the chat tab in front, else of a channel
 *   agentTower.chat.openCodexConfig     Codex's config.toml in the editor, made empty first when it is not there, as
 *                                       Codex's Open config.toml does; in the Codex Settings tab's group while that tab
 *                                       is in front, as Codex's page opens it as one more tab of its own group
 *   agentTower.chat.logOutOfCodex       signs a channel's Codex out of its account after "Log out?", as Codex's profile
 *                                       menu does; Account & usage then shows it signed out. Only where Codex's page
 *                                       offers its Log out (the engine's logOutState()): elsewhere it says why and asks
 *                                       nothing, and the Command Palette leaves it out once every channel read is such
 *                                       (the context key NO_LOG_OUT_KEY)
 *   agentTower.chat.cycleCodexSpeed     Codex's Cycle speed: Standard, then each speed the model offers, then Standard
 *                                       again, for the Codex of the chat tab in front; with a ChatGPT or Amazon Bedrock
 *                                       sign-in only
 *
 * and what Show MCP Servers writes for a Codex conversation (mcpText), and Codex's part of Account & usage without a
 * Settings link (accountLinks).
 */
const brand = require('../brand');
const { createCodexSettings } = require('./codex-settings-panel');
const page = require('../../media/codex-settings');
const notices = require('../../../src/notice-time');
/* What a command that asked the background process and found none says (background.js unreachedNotice). */
const { unreachedNotice } = require('./background');

const COMMANDS = Object.freeze({
  openSettings: `${brand.prefix}.openCodexSettings`,
  openConfig: `${brand.prefix}.openCodexConfig`,
  signOut: `${brand.prefix}.logOutOfCodex`,
  cycleSpeed: `${brand.prefix}.cycleCodexSpeed`,
});

/* The speed after the one in use, in Codex's order: standard (null), then each of serviceTiers()'s `tiers`. */
function nextTier(st) {
  const order = [null, ...(st && Array.isArray(st.tiers) ? st.tiers.map((x) => x && x.id).filter(Boolean) : [])];
  const at = order.indexOf(st && st.selected ? st.selected : null);
  return order[(at + 1) % order.length];
}
const LOG_OUT = 'Log out';
/* Set while every Codex channel read takes no sign-in Log out ends (the engine's logOutChannels()); unset, as before a
   reading, the Command Palette offers Log Out of Codex. */
const NO_LOG_OUT_KEY = `${brand.prefix}.codexLogOutHidden`;

const messageOf = (e) => String((e && e.message) || e || 'unknown error');

/*
 * Codex's part of Account & usage as Claude Code's part has it: the engine's Sign in and Log out links
 * (src/engines/codex/account.js) and no Settings link, which Codex Settings in the command palette stands for.
 */
function accountLinks(info) {
  if (!info || typeof info !== 'object') return info;
  const links = (Array.isArray(info.links) ? info.links : []).filter((l) => l && l.command !== COMMANDS.openSettings);
  return { ...info, links: links.slice(0, 3) };
}

/* The lines Show MCP Servers writes for Codex: config.toml's servers, then those of plugins, each with its state. */
function mcpText(servers, { heading = '', now = Date.now() } = {}) {
  const { mine, plugins } = page.serverGroups(servers);
  const lines = [`Codex MCP servers${heading ? ` (${heading})` : ''}, ${new Date(now).toLocaleString()}`, ''];
  const line = (s) => {
    const how = page.serverHow(s);
    return `  ${s.name}  ${page.serverState(s)}${how ? `  ${how}` : ''}${s.pluginId ? `  from ${s.pluginId}` : ''}`;
  };
  lines.push('In config.toml:');
  lines.push(...(mine.length ? mine.map(line) : ['  (none)']));
  if (plugins.length) lines.push('', 'From plugins:', ...plugins.map(line));
  lines.push('', 'Turn a server on or off in Codex Settings; add one in config.toml\'s [mcp_servers] table.');
  return lines.join('\n');
}

/*
 * deps: { vscode, backend (src/host/backend.js), conversation(id) (the open Conversation of a chat tab, or null),
 * front() (the id of the chat tab in front, or ''), folder() (the workspace's first folder), extensionUri, log, tell }.
 * Returns { register() (disposables), settings, engine(), mcpText(sessionId), conversationOf(id) }.
 */
function createCodexCommands(deps) {
  const { vscode, backend } = deps;
  const log = typeof deps.log === 'function' ? deps.log : () => {};
  const tell = typeof deps.tell === 'function' ? deps.tell : (t) => notices.info(vscode, t);

  /* The Codex engine, made with the others when nothing has needed one yet. */
  const engine = () => {
    try { backend.engines(); } catch (_) { /* none */ }
    try { return backend.engine('codex') || null; } catch (_) { return null; }
  };
  const channels = () => {
    try {
      const e = (backend.engines() || []).find((x) => x && x.id === 'codex');
      return e && typeof e.channels === 'function' ? (e.channels() || []).map((c) => c && c.name).filter(Boolean) : [];
    } catch (_) { return []; }
  };
  const isCodex = (id) => { try { return !!id && backend.engineOf(id) === 'codex'; } catch (_) { return false; } };
  /* { title, cwd, channel } of the Codex conversation `id` open in this window, or null. */
  const conversationOf = (id) => {
    if (!isCodex(id)) return null;
    let conv = null;
    try { conv = deps.conversation(id); } catch (_) { conv = null; }
    if (!conv) return null;
    let channel = '';
    try { const o = (conv.options() || []).find((x) => x && x.id === 'channel'); channel = o && typeof o.value === 'string' ? o.value : ''; } catch (_) { channel = ''; }
    return { title: String(conv.title || ''), cwd: String(conv.cwd || ''), channel };
  };

  const settings = createCodexSettings({
    vscode, extensionUri: deps.extensionUri, engine, channels, conversation: conversationOf, folder: () => deps.folder() || '',
    openConfig: (o, at) => openConfig(o, at), log,
  });

  /* The engine's `o` for a command's argument: a conversation id, { sessionId?, channel? }, or the Codex tab in front. */
  const targetOf = (arg) => {
    const id = typeof arg === 'string' ? arg : arg && typeof arg.sessionId === 'string' ? arg.sessionId : '';
    const channel = arg && typeof arg === 'object' && typeof arg.channel === 'string' ? arg.channel : '';
    const sessionId = id || (channel ? '' : (() => { try { return deps.front() || ''; } catch (_) { return ''; } })());
    const conv = conversationOf(sessionId);
    if (conv) return { sessionId, cwd: conv.cwd };
    const folder = deps.folder() || '';
    return { ...(channel ? { channel } : {}), ...(folder ? { cwd: folder } : {}) };
  };

  /* Codex's page opens config.toml with vscode.open and no options: one more tab of the group its settings page is in,
     a preview tab the focus goes to. Here that group is the Codex Settings tab's, given by its number (`at.viewColumn`
     from the tab, or the tab's own while it is the tab in front), as a number takes the group even when it is locked:
     the tab opened from a conversation whose group is locked is in that group (codex-settings-panel.js columnFor), and
     with no number VS Code would open config.toml in a new group beside it. With no Settings tab in front, VS Code
     places it as before. */
  async function openConfig(o, at) {
    const e = engine();
    if (!e || typeof e.configFile !== 'function') { tell('Codex has not started in this window.'); return false; }
    const f = await e.configFile({ ...(o || {}), create: true });
    if (!f || !f.path) return false;
    const group = (n) => (Number.isInteger(n) && n > 0 ? n : 0);
    const tab = settings.panel;
    const column = group(at && at.viewColumn) || (tab && tab.active ? group(tab.viewColumn) : 0);
    await vscode.window.showTextDocument(vscode.Uri.file(f.path), ...(column ? [{ viewColumn: column }] : []));
    return true;
  }

  /* The channel to sign out: the one named, the only one, or the one the user picks. */
  async function channelToSignOut(arg) {
    const names = channels();
    const named = typeof arg === 'string' && names.includes(arg) ? arg : arg && typeof arg.channel === 'string' && names.includes(arg.channel) ? arg.channel : '';
    if (named || names.length <= 1) return named || names[0] || '';
    const pick = await vscode.window.showQuickPick(names, { placeHolder: 'The Codex channel to log out of' });
    return typeof pick === 'string' ? pick : null;
  }

  async function cycleSpeed(arg) {
    const e = engine();
    if (!e || typeof e.serviceTiers !== 'function' || typeof e.setServiceTier !== 'function') { tell('Codex has not started in this window.'); return false; }
    const o = targetOf(arg);
    let st = null;
    try { st = await e.serviceTiers(o); } catch (err) { notices.error(vscode, unreachedNotice(err) || `Codex could not list its speeds: ${messageOf(err)}`); return false; }
    if (!st || st.available !== true) { tell('Codex offers its speeds only with a ChatGPT or Amazon Bedrock sign-in.'); return false; }
    if (!Array.isArray(st.tiers) || !st.tiers.length) { tell(`Codex offers no other speed for ${st.model || 'this model'}.`); return false; }
    const next = nextTier(st);
    try { await e.setServiceTier({ ...o, tier: next }); } catch (err) { notices.error(vscode, unreachedNotice(err) || `Codex did not change its speed: ${messageOf(err)}`); return false; }
    const name = next ? (st.tiers.find((x) => x.id === next) || {}).name || next : 'Standard';
    tell(`Codex speed: ${name}. Its conversations use it from their next turn.`);
    return next;
  }

  /* The Command Palette's Log Out of Codex follows the engine's readings: left out once no channel read can log out. */
  let offAccount = null;
  let hidden = null;
  const loaded = () => { try { return backend.engine('codex') || null; } catch (_) { return null; } };
  async function showLogOut() {
    const e = loaded();
    if (!e || typeof e.logOutChannels !== 'function') return;
    let list = null;
    try { list = await e.logOutChannels(); } catch (_) { return; }
    const on = Array.isArray(list) && list.length > 0 && list.every((c) => c && c.read === true && c.offered === false);
    if (on === hidden || typeof vscode.commands.executeCommand !== 'function') return;
    hidden = on;
    Promise.resolve(vscode.commands.executeCommand('setContext', NO_LOG_OUT_KEY, on)).catch(() => {});
  }
  function follow() {
    const e = offAccount ? null : loaded();
    if (!e || typeof e.onDidChangeAccountInfo !== 'function') return;
    try { offAccount = e.onDidChangeAccountInfo(() => { void showLogOut(); }) || { dispose() {} }; } catch (_) { offAccount = null; return; }
    void showLogOut();
  }

  async function signOut(arg) {
    const e = engine();
    if (!e || typeof e.signOut !== 'function') { tell('Codex has not started in this window.'); return false; }
    follow();
    const channel = await channelToSignOut(arg);
    if (channel === null) return false;
    /* Codex's page offers Log out only for a sign-in it ends: a provider's settings in config.toml are not asked to go. */
    if (typeof e.logOutState === 'function') {
      let st = null;
      try { st = await e.logOutState(channel ? { channel } : {}); } catch (err) { log(`Codex log out: ${messageOf(err)}`); }
      if (st && st.offered === false) { tell(st.why || 'Codex has no sign-in to log out of.'); void showLogOut(); return false; }
    }
    const many = channels().length > 1;
    /* Codex's words, with no full stop after them; once signed out, Account & usage shows it and nothing else is said. */
    const detail = `You’ll need to sign in again to keep using Codex${many && channel ? ` on the channel ${channel}` : ''}`;
    const yes = await vscode.window.showWarningMessage('Log out?', { modal: true, detail }, LOG_OUT);
    if (yes !== LOG_OUT) return false;
    try {
      await e.signOut(channel ? { channel } : {});
    } catch (err) {
      log(`Codex log out: ${messageOf(err)}`);
      notices.error(vscode, unreachedNotice(err) || `Codex could not log out: ${messageOf(err)}`);
      return false;
    }
    return true;
  }

  return {
    settings,
    engine,
    conversationOf,
    register() {
      follow();
      const sessions = typeof backend.onDidChangeSessions === 'function' ? backend.onDidChangeSessions(() => follow()) : null;
      return [
        vscode.commands.registerCommand(COMMANDS.openSettings, (arg) => {
          const o = targetOf(arg);
          const section = arg && typeof arg === 'object' && typeof arg.section === 'string' ? arg.section : '';
          const source = arg && typeof arg === 'object' && typeof arg.source === 'string' ? arg.source : '';
          settings.open({ sessionId: o.sessionId || '', channel: o.channel || '', section, source });
          return true;
        }),
        vscode.commands.registerCommand(COMMANDS.openConfig, (arg) => openConfig(targetOf(arg)).catch((err) => {
          notices.error(vscode, unreachedNotice(err) || `Codex's config.toml could not be opened: ${messageOf(err)}`);
          return false;
        })),
        vscode.commands.registerCommand(COMMANDS.signOut, (arg) => signOut(arg)),
        vscode.commands.registerCommand(COMMANDS.cycleSpeed, (arg) => cycleSpeed(arg)),
        { dispose: () => settings.dispose() },
        { dispose: () => { if (sessions && typeof sessions.dispose === 'function') sessions.dispose(); if (offAccount && typeof offAccount.dispose === 'function') offAccount.dispose(); offAccount = null; } },
      ];
    },
    /* Show MCP Servers for the Codex conversation `sessionId` (or a channel's Codex without one). */
    async mcpText(sessionId) {
      const e = engine();
      if (!e || typeof e.mcpServers !== 'function') return 'Codex has not started in this window.';
      const conv = conversationOf(sessionId);
      try {
        const r = await e.mcpServers(conv ? { sessionId, cwd: conv.cwd } : targetOf({ channel: '' }));
        return mcpText(r && r.servers, { heading: conv ? conv.title || sessionId : 'the default channel' });
      } catch (err) {
        return `Codex could not list its MCP servers: ${messageOf(err)}`;
      }
    },
  };
}

module.exports = { createCodexCommands, accountLinks, mcpText, nextTier, COMMANDS, LOG_OUT, NO_LOG_OUT_KEY };
