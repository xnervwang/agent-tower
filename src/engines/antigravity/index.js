// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Antigravity engine wraps chat/src/antigravity/index.js, which drives Google Antigravity's `agy acp` over ACP.
 * ctx.channels() names the program, arguments and variables agy starts with (the first channel's); ctx.spawn, when
 * there is one (the conversation host's runners), starts it, and ctx.env is the environment it starts from. A change
 * of the channels starts agy again once no turn runs. ctx.dataDir keeps the model list agy last gave; ctx.home, for
 * the checks, is the home folder agy and its data folder (~/.gemini/antigravity-cli) are looked for under.
 *
 * In the conversation host, ctx.inConversation and ctx.windowOfConversation go to the engine core: a start of agy made
 * for a conversation reads the channels and environment of the window it is in, and the log names that window
 * (chat/src/antigravity/handle.js). One agy still runs every conversation of the host.
 *
 * agy signs in with `agy acp --login` in a terminal, which works over SSH too; signedIn(channel) asks agy on a channel
 * first, with `agy login --status`. accountInfo() and onDidChangeAccountInfo() give the session list's Account & usage
 * the account's quota, which `agy usage --json` reports from agy 1.5.22 on; the conversation host passes them on to the
 * windows by their own calls (src/agent-host/host.js accountInfo), not by remoteCalls. Its conversation ids are UUIDs of
 * version 4, the shape of Claude Code's, so owns() goes by what agy listed and what it keeps on disk, never by the
 * shape.
 */
const os = require('os');

function createEngine(ctx = {}) {
  const mod = require('../../../chat/src/antigravity');
  const ag = mod.createAntigravity({
    channels: typeof ctx.channels === 'function' ? () => ctx.channels() : undefined,
    baseEnv: () => ctx.env || process.env,
    inConversation: typeof ctx.inConversation === 'function' ? (id, fn) => ctx.inConversation(id, fn) : undefined,
    windowOfConversation: typeof ctx.windowOfConversation === 'function' ? (id) => ctx.windowOfConversation(id) : undefined,
    root: ctx.dataDir,
    home: ctx.home || os.homedir(),
    spawn: typeof ctx.spawn === 'function' ? ctx.spawn : undefined,
    log: ctx.log,
  });
  const engine = {};
  for (const k of Object.keys(ag)) {
    const v = ag[k];
    engine[k] = typeof v === 'function' ? v.bind(ag) : v;
  }
  if (typeof ctx.onDidChangeChannels === 'function') {
    ctx.onDidChangeChannels(() => {
      ag.accountChannelsChanged();
      ag.restart().catch((e) => { if (ctx.log) ctx.log(`starting agy again for the new channels failed: ${(e && e.message) || e}`); });
    });
  }
  return Object.assign(engine, {
    id: 'antigravity',
    label: 'Antigravity',
    reportsPending: mod.REPORTS_PENDING === true,
    /* A message sent after a stopped turn waits here, not in agy, so suspend() does not leave it to the next host
       (src/agent-host/host.js holdsHandover). */
    suspendDropsHeld: true,
    /* One agy runs every conversation of a host, and a host that runs one of its own cannot take another on (adopt()),
       as with OpenCode (src/agent-host/host.js leavesNow()). */
    sharedProgram: true,
    /* The engine's own calls a window reaches through the conversation host (src/engines/contract.js): Show Status's
       lines about agy (src/engine-status.js), Show MCP Servers' `agy mcp list` (chat/src/host/mcp-servers.js), Sign In
       to an Agent's `agy login --status` (chat/src/host/sign-in.js), a page's Restart now while agy waits to start
       again with new channels (chat/src/host/engine-restart.js), why agy cannot delete a conversation here, for the
       session list's Delete and temporary conversations (deleteRefusal(), chat/src/host/engine-source.js), and whether
       agy keeps the work plan plugin off until its hooks are reviewed (pluginReview(),
       chat/src/host/antigravity-work-plan.js). */
    remoteCalls: ['statusRows', 'mcpListing', 'signedIn', 'restartNow', 'deleteRefusal', 'pluginReview'],
    loginArgs: ['acp', '--login'],
    program: async () => {
      try { const found = ag.programFound(); return (found && found.path) || ''; } catch (_) { return ''; }
    },
    owns: (id) => ag.owns(id),
    absent: async (id) => (typeof ag.absent === 'function' ? (await ag.absent(id)) === true : false),
    listSessions: (opts = {}) => ag.listSessions({ cwd: opts.cwd, limit: opts.limit, background: opts.background === true }),
    session: (id, o) => ag.openSession(id, o),
  });
}

module.exports = { createEngine };
