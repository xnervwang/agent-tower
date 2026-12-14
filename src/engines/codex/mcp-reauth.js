// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An MCP server that wants a new sign-in, as Codex's page prompts for it while config.toml's desktop setting
 * mcp_startup_authentication is on (Codex's page reads it with config/read each time; it is off unless set): the page
 * shows "Reconnect MCP server “<name>”" with Reconnect, which signs in to the server again (mcpServer/oauth/login, the
 * address it gives opened in the browser).
 *
 * A server wants it when Codex says its sign-in expired (mcpServer/startupStatus/updated, status failed, failureReason
 * reauthenticationRequired), or when Codex's list of MCP servers (mcpServerStatus/list), read after the server last
 * stopped wanting it, says it is not signed in (authStatus notLoggedIn). It stops wanting it when it starts (status
 * ready, or a list that gives its server info), the sign-in finishes (mcpServer/oauthLogin/completed with success), or,
 * for one only a list said wants it, when a whole list no longer has it. The list is read as Codex's page reads it: when
 * a page opens (mcpReauthPrompts with `list`, at most once every LIST_MS), after Codex says how a server started, and
 * after another sign-in.
 *
 * The engine gets (`o` is { sessionId?, channel? }: an open conversation, whose channel is the one meant, or the channel,
 * the default one when not named):
 *   mcpReauthPrompts(o)       the servers of that channel waiting, [{ channel, server, threadId, at, listed }],
 *                             threadId '' when Codex named none, `at` when Codex last said the server wants a sign-in,
 *                             `listed` true when only Codex's list said so; with o.list, Codex's list is read too (once
 *                             every LIST_MS)
 *   onDidChangeMcpReauth(fn)  fn(change) each time a channel's list changes, change { channel, done?: server,
 *                             failed?: server } (done and failed: a sign-in that finished, or that did not)
 *   mcpReconnect({ ...o, server })   Promise of { url }: the sign-in's address, which the caller opens; refused
 *                             (EngineError 'unsupported') in the words of Codex's page when Codex cannot start it
 *
 * The prompt goes with the app-server it came from (its channel), as Codex's page keeps one per host.
 */
const { EngineError } = require('../contract');

/* What Codex answers mcpServer/oauth/login for a server that is not reached over streamable HTTP. */
const NOT_HTTP = /OAuth login is only supported for streamable HTTP servers/i;
const KEY = 'mcp_startup_authentication';
const MAX = 50;
/* The least time between two reads of a channel's list that pages ask for. */
const LIST_MS = 10000;
const LIST_PAGES = 5;
/* Codex's own server of the ChatGPT apps, whose server info says nothing of a sign-in. */
const APPS = 'codex_apps';

const str = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
const messageOf = (e) => String((e && e.message) || e || 'unknown error');

/* Whether config/read's answer has the desktop setting on, as Codex's page reads it (off when it is not a boolean). */
function startupAuthOn(result) {
  const c = result && result.config && typeof result.config === 'object' ? result.config : {};
  const d = c.desktop && typeof c.desktop === 'object' ? c.desktop : null;
  return !!d && d[KEY] === true;
}

function create(api) {
  const log = (line) => { try { api.log(`mcp sign-in: ${line}`); } catch (_) { /* not logged */ } };
  /* By `<channel>\n<server>`: { channel, server, threadId, at (when Codex last said it wants a sign-in), listed (only a
     list said so) }. */
  const waiting = new Map();
  /* By the same key: when the server last stopped wanting a sign-in, which a list read before then does not undo. */
  const settled = new Map();
  const settle = (key) => { settled.set(key, Date.now()); while (settled.size > MAX * 4) settled.delete(settled.keys().next().value); return waiting.delete(key); };
  const listeners = new Set();
  /* By channel: when its list was last read for a page, and the read under way. */
  const listedAt = new Map();
  const listing = new Map();
  const keyOf = (channel, server) => `${channel}\n${server}`;
  const prompts = (channel) => [...waiting.values()].filter((w) => !channel || w.channel === channel).map(({ channel: c, server, threadId, at, listed }) => ({ channel: c, server, threadId, at, listed }));
  const tell = (channel, extra = {}) => {
    const change = { channel, ...extra };
    for (const fn of [...listeners]) { try { fn(change); } catch (e) { log(`listener: ${e.message}`); } }
  };
  const channelOf = (ch) => (typeof ch === 'string' && ch ? ch : api.pick().name);
  /* The channel `o` names: an open conversation's, the one named, or the default one. */
  const nameOf = (o) => {
    const c = o && typeof o.sessionId === 'string' && o.sessionId ? api.open.get(o.sessionId) : null;
    return c && c._channel ? c._channel : api.pick(o && typeof o.channel === 'string' && o.channel ? o.channel : undefined).name;
  };

  async function gateOn(s, channel) {
    try {
      return startupAuthOn(await s.request('config/read', { includeLayers: false, cwd: null }));
    } catch (e) {
      log(`reading the desktop setting on channel ${channel}: ${messageOf(e)}`);
      return false;
    }
  }
  const want = (channel, server, threadId, at, listed = false) => {
    const key = keyOf(channel, server);
    const had = waiting.get(key);
    waiting.set(key, { channel, server, threadId: threadId || (had ? had.threadId : ''), at, listed: listed && (!had || had.listed) });
    while (waiting.size > MAX) waiting.delete(waiting.keys().next().value);
    return !had;
  };

  /* Reads channel `channel`'s list of MCP servers, as Codex's page takes it in: a server not signed in wants a sign-in,
     one that started does not, and with the whole list read, one it does not have and that nothing said wants a
     sign-in since the read began no longer does. */
  function readList(channel) {
    if (listing.has(channel)) return listing.get(channel);
    const run = (async () => {
      const s = await api.server(channel);
      if (!await gateOn(s, channel)) {
        let dropped = false;
        for (const [k, w] of [...waiting]) if (w.channel === channel) { waiting.delete(k); dropped = true; }
        if (dropped) tell(channel);
        return;
      }
      const began = Date.now();
      const seen = new Set();
      let changed = false;
      let cursor = null;
      let whole = true;
      for (let i = 0; i < LIST_PAGES; i++) {
        const r = await s.request('mcpServerStatus/list', { cursor, detail: 'toolsAndAuthOnly', limit: 100 });
        for (const x of (r && Array.isArray(r.data) ? r.data : [])) {
          const server = str(x && x.name);
          if (!server) continue;
          seen.add(server);
          const key = keyOf(channel, server);
          if (x.authStatus === 'notLoggedIn') { if (began > (settled.get(key) || 0) && want(channel, server, '', began, true)) changed = true; }
          else if (server !== APPS && x.serverInfo != null && waiting.has(key) && waiting.get(key).at <= began) { settle(key); changed = true; }
        }
        cursor = r && r.nextCursor;
        if (!cursor) break;
        if (i === LIST_PAGES - 1) whole = false;
      }
      if (whole) for (const [k, w] of [...waiting]) if (w.listed && w.channel === channel && !seen.has(w.server) && w.at <= began) { waiting.delete(k); changed = true; }
      if (changed) tell(channel);
    })().catch((e) => log(`mcpServerStatus/list on channel ${channel}: ${messageOf(e)}`)).finally(() => listing.delete(channel));
    listing.set(channel, run);
    return run;
  }

  /* Codex's list read again a moment after Codex says how servers started, once for a burst of them. */
  const soon = new Map();
  const listSoon = (channel) => {
    if (soon.has(channel)) return;
    const t = setTimeout(() => { soon.delete(channel); readList(channel); }, 200);
    if (typeof t.unref === 'function') t.unref();
    soon.set(channel, t);
  };
  async function onStartup(p, channel) {
    const server = str(p.name);
    if (!server) return;
    const key = keyOf(channel, server);
    if (p.status === 'ready') {
      if (settle(key)) tell(channel);
    } else if (p.status === 'failed' && p.failureReason === 'reauthenticationRequired') {
      const s = await api.server(channel);
      if (await gateOn(s, channel) && want(channel, server, str(p.threadId), Date.now())) tell(channel);
    }
    listSoon(channel);
  }

  return {
    engine: {
      mcpReauthPrompts(o) {
        const channel = nameOf(o);
        const last = listedAt.get(channel) || 0;
        if (o && o.list === true && Date.now() - last >= LIST_MS) { listedAt.set(channel, Date.now()); readList(channel); }
        return prompts(channel);
      },
      onDidChangeMcpReauth(fn) {
        if (typeof fn !== 'function') return { dispose() {} };
        listeners.add(fn);
        return { dispose: () => { listeners.delete(fn); } };
      },
      async mcpReconnect(o = {}) {
        const server = str(o && o.server);
        if (!server) throw new EngineError('unsupported', 'Name the MCP server to reconnect.');
        const channel = nameOf(o);
        const w = waiting.get(keyOf(channel, server));
        const s = await api.server(channel);
        let r;
        try {
          r = await s.request('mcpServer/oauth/login', { name: server, ...(w && w.threadId ? { threadId: w.threadId } : {}) });
        } catch (e) {
          log(`mcpServer/oauth/login of ${server}: ${messageOf(e)}`);
          throw new EngineError('unsupported', NOT_HTTP.test(messageOf(e))
            ? `Can’t reconnect to MCP server “${server}”. Sign-in requires Streamable HTTP.`
            : `Couldn’t connect to MCP server “${server}”. Try again.`);
        }
        const url = str(r && r.authorizationUrl, 8000);
        if (!/^https?:\/\//i.test(url)) throw new EngineError('unsupported', `Couldn’t connect to MCP server “${server}”. Try again.`);
        return { url };
      },
    },
    onNotification(method, p, channel) {
      if (!p || typeof p !== 'object') return;
      const ch = channelOf(channel);
      if (method === 'mcpServer/startupStatus/updated') {
        onStartup(p, ch).catch((e) => log(`startup status of ${str(p.name)}: ${messageOf(e)}`));
      } else if (method === 'mcpServer/oauthLogin/completed') {
        const server = str(p.name);
        if (!server) return;
        const key = keyOf(ch, server);
        if (p.success === true) { if (settle(key)) tell(ch, { done: server }); }
        else if (waiting.has(key)) tell(ch, { failed: server });
      } else if (method === 'account/updated' && p.authMode != null) {
        /* Another sign-in may see other servers' sign-ins, as Codex's page reads its list again then. */
        readList(ch);
      }
    },
    dispose() { listeners.clear(); waiting.clear(); for (const t of soon.values()) clearTimeout(t); soon.clear(); },
  };
}

module.exports = { create, startupAuthOn, LIST_MS };
