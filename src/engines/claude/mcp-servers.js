// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What Claude Code's MCP servers dialog shows of a conversation's servers, from its program's mcp_status, and what the
 * dialog's sign-in and Remove send (extras.js adds them to a conversation):
 *
 *   serversOf(r, { own })   the servers of mcp_status's answer `r` that have a configuration, as the dialog lists them:
 *                           [{ name, status, scope, source, error, errorCode, transport, urlHost, authHeader, tools,
 *                           neverConnected, version }]. `tools` are [{ name, readOnly, destructive }]; `authHeader`
 *                           says the configuration sends an Authorization header, whose value stays here. A server of
 *                           the engine's own (an in-process one named in `own`, isOwn()) is left out, as the panel
 *                           leaves out its own, and so is one with no configuration, as the panel lists none such.
 *   withoutOwn(r, own)      mcp_status's answer without the engine's own servers, for the other lists the user sees
 *   removeArgs(name, scope) the arguments of `claude mcp remove` for a server of a scope the dialog removes from
 *                           (REMOVABLE), or null for a name or scope it does not
 *
 * The claude.ai connectors page is where a connector (claudeai-proxy) is signed in to, as the panel opens it without
 * the organization it does not know.
 */
const MAX = 2000;
const TOOLS_MAX = 500;
const TRANSPORTS = Object.freeze(['stdio', 'sse', 'http', 'sdk', 'claudeai-proxy']);
const REMOVABLE = Object.freeze(['local', 'user', 'project']);
const CONNECTORS_URL = 'https://claude.ai/customize/connectors';
/* Transports whose servers sign in with OAuth through the program. */
const SIGNS_IN = Object.freeze(['sse', 'http']);

const text = (v, max = MAX) => (typeof v === 'string' ? v.slice(0, max) : '');

/* The host of a server's URL, or '' when it has none that parses. */
function hostOf(u) {
  try { return new URL(String(u)).host; } catch (_) { return ''; }
}

/* Whether server `s` of mcp_status is one the engine gives the program itself (named in `own`): in-process, with no
   configuration of the user's, as the program reports such a server. A configured server of the same name is the
   user's. */
function isOwn(s, own) {
  if (!s || !own.includes(s.name)) return false;
  const cfg = s.config && typeof s.config === 'object' ? s.config : null;
  return !cfg || cfg.type === 'sdk' || s.scope === 'dynamic' || s.source === 'sdk';
}

/* mcp_status's answer `r` without the engine's own servers, for every list the user sees: the Status dialog's, the MCP
   servers dialog's and Show MCP Servers, so that none of them offers to turn one off. */
function withoutOwn(r, own = []) {
  if (!r || !Array.isArray(r.mcpServers)) return r;
  return { ...r, mcpServers: r.mcpServers.filter((s) => !isOwn(s, own)) };
}

function serversOf(r, { own = [] } = {}) {
  const list = r && Array.isArray(r.mcpServers) ? r.mcpServers : [];
  return list.filter((s) => s && typeof s.name === 'string' && s.name && s.config && typeof s.config === 'object')
    .filter((s) => !isOwn(s, own))
    .map((s) => {
      const cfg = s.config;
      const type = typeof cfg.type === 'string' ? cfg.type : 'stdio';
      const headers = cfg.headers && typeof cfg.headers === 'object' && !Array.isArray(cfg.headers) ? cfg.headers : {};
      const out = { name: text(s.name, 500), status: text(s.status, 40), transport: TRANSPORTS.includes(type) ? type : text(type, 40) };
      if (s.scope) out.scope = text(s.scope, 40);
      if (s.source) out.source = text(s.source, 40);
      if (s.error) out.error = text(s.error);
      if (s.error_code) out.errorCode = text(s.error_code, 100);
      const host = typeof s.urlHost === 'string' ? s.urlHost : typeof cfg.url === 'string' ? hostOf(cfg.url) : '';
      if (host) out.urlHost = text(host, 500);
      if (Object.keys(headers).some((k) => k.toLowerCase() === 'authorization')) out.authHeader = true;
      if (s.neverConnected === true) out.neverConnected = true;
      if (s.serverInfo && typeof s.serverInfo === 'object' && s.serverInfo.version) out.version = text(s.serverInfo.version, 100);
      if (Array.isArray(s.tools)) {
        out.tools = s.tools.filter((t) => t && typeof t.name === 'string').slice(0, TOOLS_MAX).map((t) => {
          const a = t.annotations && typeof t.annotations === 'object' ? t.annotations : {};
          return { name: text(t.name, 500), ...(a.readOnly === true ? { readOnly: true } : {}), ...(a.destructive === true ? { destructive: true } : {}) };
        });
      }
      return out;
    });
}

/* The configuration of server `name` in mcp_status's answer `r`, or null. */
function configOf(r, name) {
  const s = (r && Array.isArray(r.mcpServers) ? r.mcpServers : []).find((x) => x && x.name === name);
  return s && s.config && typeof s.config === 'object' ? s.config : null;
}

function removeArgs(name, scope) {
  const n = typeof name === 'string' ? name : '';
  if (!n || n.length > 500 || n.startsWith('-') || /[\0\r\n]/.test(n) || !REMOVABLE.includes(scope)) return null;
  return ['mcp', 'remove', '--scope', scope, '--', n];
}

module.exports = { serversOf, withoutOwn, isOwn, configOf, removeArgs, hostOf, REMOVABLE, SIGNS_IN, CONNECTORS_URL };
