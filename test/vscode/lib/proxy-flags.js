// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The flags that route a test window's own network traffic through a proxy the run picks: set
 * AGENT_TOWER_UI_PROXY_SERVER to the proxy (http://127.0.0.1:9, where nothing listens, blocks it), and VS Code gets
 * --proxy-server=<it>, and with NO_PROXY (or no_proxy) set, --proxy-bypass-list with the same hosts, as Chromium writes
 * them. A machine that gives its tests such a proxy in HTTPS_PROXY, instead of blocking the network itself, reaches the
 * programs the window starts through that variable; VS Code itself takes no proxy from the environment but from its
 * command line, or else from the system's settings. Chromium sends localhost and the loopback addresses past a proxy by
 * itself, so the stand-in backends on this machine still answer. Unset or empty, there are no flags.
 */
const net = require('net');

function proxyFlags(env = process.env) {
  const server = String(env.AGENT_TOWER_UI_PROXY_SERVER || '').trim();
  if (!server) return [];
  const bypass = String(env.NO_PROXY || env.no_proxy || '').split(',').map((x) => x.trim()).filter(Boolean)
    .map((x) => (x.startsWith('.') ? `*${x}` : net.isIPv6(x) ? `[${x}]` : x));
  return [`--proxy-server=${server}`, ...(bypass.length ? [`--proxy-bypass-list=${bypass.join(';')}`] : [])];
}

module.exports = { proxyFlags };
