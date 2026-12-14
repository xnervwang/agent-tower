// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of the prompt a Codex conversation's page shows for an MCP server whose sign-in expired, as Codex's
 * own page shows it (chat/media/codex-mcp-reauth.js draws it): "Reconnect MCP server “<name>”", "Authentication expired.
 * Reconnect to keep using this MCP server", and Reconnect, which signs in to the server again in the browser.
 *
 * The engine says which servers wait (src/engines/codex/mcp-reauth.js: mcpReauthPrompts, onDidChangeMcpReauth) for the
 * channel of the page's conversation, and starts the sign-in (mcpReconnect), whose address the host opens. A page knows
 * what Codex's page knows: the servers Codex's list says are not signed in, and those Codex said wanted a sign-in after
 * the page opened or for its own conversation; a page opened later does not prompt for an earlier startup's.
 *
 * The page hears 'codexMcpReauth' { servers: [name] } each time the list changes, 'codexMcpReauthBusy' { server, busy }
 * while Reconnect starts, and 'codexMcpReauthNote' { text } for what Codex's page says in a red toast (the sign-in could
 * not start, or did not finish); it asks with 'codexMcpReconnect' { server }.
 *
 * createCodexMcpReauth({ conversation, engine, post, vscode, log }) returns { ready(), onMessage(msg), dispose() }:
 * ready() once the page has loaded, onMessage() true for a message it took.
 */
const MAX = 20;
const str = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
const messageOf = (e) => String((e && e.message) || e || 'unknown error');

function createCodexMcpReauth({ conversation, engine, post, vscode, log = () => {} } = {}) {
  const sid = () => String((conversation && conversation.id) || '');
  const codex = () => { try { const e = engine(); return e && typeof e === 'object' ? e : null; } catch (_) { return null; } };
  const say = (msg) => { try { post(msg); } catch (_) { /* the page has gone */ } };
  let shown = [];
  const opened = Date.now();
  let off = null;
  let disposed = false;

  /* `withList`: Codex's list of MCP servers is read too, as Codex's page reads it when it opens. */
  async function read(withList = false) {
    const e = codex();
    if (disposed || !e || typeof e.mcpReauthPrompts !== 'function') return;
    let list = [];
    try { list = await e.mcpReauthPrompts({ sessionId: sid(), ...(withList ? { list: true } : {}) }); } catch (err) { log(`MCP sign-ins of ${sid()}: ${messageOf(err)}`); return; }
    const known = (p) => p && (p.listed === true || !(Number(p.at) < opened) || (sid() && p.threadId === sid()));
    const servers = [...new Set((Array.isArray(list) ? list : []).filter(known).map((p) => str(p.server)).filter(Boolean))].slice(0, MAX);
    if (disposed || JSON.stringify(servers) === JSON.stringify(shown)) return;
    shown = servers;
    say({ type: 'codexMcpReauth', servers });
  }
  function follow() {
    if (off || disposed) return;
    const e = codex();
    if (!e || typeof e.onDidChangeMcpReauth !== 'function') return;
    try {
      off = e.onDidChangeMcpReauth((change) => {
        const failed = str(change && change.failed);
        if (failed && shown.includes(failed)) say({ type: 'codexMcpReauthNote', text: `Authentication for MCP server “${failed}” was not completed` });
        read();
      });
    } catch (_) { off = null; }
  }

  async function reconnect(server) {
    const e = codex();
    if (!e || typeof e.mcpReconnect !== 'function') return;
    say({ type: 'codexMcpReauthBusy', server, busy: true });
    try {
      const r = await e.mcpReconnect({ sessionId: sid(), server });
      const url = str(r && r.url, 8000);
      if (/^https?:\/\/\S+$/i.test(url)) await Promise.resolve(vscode.env.openExternal(vscode.Uri.parse(url))).catch((err) => log(`opening the sign-in of ${server}: ${messageOf(err)}`));
    } catch (err) {
      say({ type: 'codexMcpReauthNote', text: messageOf(err) });
    } finally {
      say({ type: 'codexMcpReauthBusy', server, busy: false });
    }
  }

  return {
    ready() { follow(); shown = []; read(true); },
    onMessage(msg) {
      if (!msg || msg.type !== 'codexMcpReconnect') return false;
      const server = str(msg.server);
      if (server && shown.includes(server)) reconnect(server);
      return true;
    },
    dispose() {
      disposed = true;
      if (off) { try { off.dispose(); } catch (_) { /* gone */ } off = null; }
    },
  };
}

module.exports = { createCodexMcpReauth };
