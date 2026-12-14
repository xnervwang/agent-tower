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
 *                                       Codex's Open config.toml does
 *   agentTower.chat.logOutOfCodex       signs a channel's Codex out of its account after "Log out?", as Codex's profile
 *                                       menu does; Account & usage then shows it signed out
 *   agentTower.chat.cycleCodexSpeed     Codex's Cycle speed: Standard, then each speed the model offers, then Standard
 *                                       again, for the Codex of the chat tab in front; with a ChatGPT or Amazon Bedrock
 *                                       sign-in only
 *
 * and what Show MCP Servers writes for a Codex conversation (mcpText), and the Settings and Log out links of Codex's
 * part of Account & usage (accountLinks).
 */
const brand = require('../brand');
const { createCodexSettings } = require('./codex-settings-panel');
const page = require('../../media/codex-settings');
const notices = require('../shared/notice-time');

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

const messageOf = (e) => String((e && e.message) || e || 'unknown error');

/*
 * Codex's part of Account & usage with its links: Settings always, Log out while an account is signed in (an email,
 * or a sign-in of a kind such as an API key), named for the channel the part is about when it names one.
 */
function accountLinks(info) {
  if (!info || typeof info !== 'object') return info;
  const rows = Array.isArray(info.rows) ? info.rows : [];
  const links = Array.isArray(info.links) ? info.links.slice() : [];
  const ch = rows.find((r) => r && r.label === 'Channel');
  const args = ch && typeof ch.value === 'string' && ch.value ? [ch.value] : [];
  const signedIn = rows.some((r) => r && (r.label === 'Email' || (r.label === 'Sign-in' && !['Reading', 'Not signed in', 'Not needed'].includes(String(r.value)))));
  if (signedIn && !links.some((l) => l && l.command === COMMANDS.signOut)) links.push({ label: 'Log out', command: COMMANDS.signOut, arguments: args });
  if (!links.some((l) => l && l.command === COMMANDS.openSettings)) links.push({ label: 'Settings', command: COMMANDS.openSettings, arguments: args.length ? [{ channel: args[0] }] : [] });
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
    openConfig: (o) => openConfig(o), log,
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

  async function openConfig(o) {
    const e = engine();
    if (!e || typeof e.configFile !== 'function') { tell('Codex has not started in this window.'); return false; }
    const f = await e.configFile({ ...(o || {}), create: true });
    if (!f || !f.path) return false;
    await vscode.window.showTextDocument(vscode.Uri.file(f.path));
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
    try { st = await e.serviceTiers(o); } catch (err) { notices.error(vscode, `Codex could not list its speeds: ${messageOf(err)}`); return false; }
    if (!st || st.available !== true) { tell('Codex offers its speeds only with a ChatGPT or Amazon Bedrock sign-in.'); return false; }
    if (!Array.isArray(st.tiers) || !st.tiers.length) { tell(`Codex offers no other speed for ${st.model || 'this model'}.`); return false; }
    const next = nextTier(st);
    try { await e.setServiceTier({ ...o, tier: next }); } catch (err) { notices.error(vscode, `Codex did not change its speed: ${messageOf(err)}`); return false; }
    const name = next ? (st.tiers.find((x) => x.id === next) || {}).name || next : 'Standard';
    tell(`Codex speed: ${name}. Its conversations use it from their next turn.`);
    return next;
  }

  async function signOut(arg) {
    const e = engine();
    if (!e || typeof e.signOut !== 'function') { tell('Codex has not started in this window.'); return false; }
    const channel = await channelToSignOut(arg);
    if (channel === null) return false;
    const many = channels().length > 1;
    const detail = `You’ll need to sign in again to keep using Codex${many && channel ? ` on the channel ${channel}` : ''}.`;
    const yes = await vscode.window.showWarningMessage('Log out?', { modal: true, detail }, LOG_OUT);
    if (yes !== LOG_OUT) return false;
    try {
      await e.signOut(channel ? { channel } : {});
    } catch (err) {
      log(`Codex log out: ${messageOf(err)}`);
      notices.error(vscode, `Codex could not log out: ${messageOf(err)}`);
      return false;
    }
    tell(many && channel ? `Logged out of Codex on the channel ${channel}.` : 'Logged out of Codex.');
    return true;
  }

  return {
    settings,
    engine,
    conversationOf,
    register() {
      return [
        vscode.commands.registerCommand(COMMANDS.openSettings, (arg) => {
          const o = targetOf(arg);
          const section = arg && typeof arg === 'object' && typeof arg.section === 'string' ? arg.section : '';
          settings.open({ sessionId: o.sessionId || '', channel: o.channel || '', section });
          return true;
        }),
        vscode.commands.registerCommand(COMMANDS.openConfig, (arg) => openConfig(targetOf(arg)).catch((err) => {
          notices.error(vscode, `Codex's config.toml could not be opened: ${messageOf(err)}`);
          return false;
        })),
        vscode.commands.registerCommand(COMMANDS.signOut, (arg) => signOut(arg)),
        vscode.commands.registerCommand(COMMANDS.cycleSpeed, (arg) => cycleSpeed(arg)),
        { dispose: () => settings.dispose() },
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

module.exports = { createCodexCommands, accountLinks, mcpText, nextTier, COMMANDS, LOG_OUT };
