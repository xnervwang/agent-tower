// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * /status of a Codex conversation that waits for its first message (createSession opts.standby), on a channel other
 * than the default one, against the stand-in app-server. Such a conversation has no thread, and its id is one Codex
 * does not know, so the engine's statusInfo does not ask Codex for its sub-agents (thread/list with ancestorThreadId);
 * the rate limits are still those of the conversation's own channel, not the default channel's. Once its first message
 * has started a thread, /status asks for that thread's sub-agents as before.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, bad, tmp, root }) => {
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = [path.join(root, 'test', 'fake-codex', 'account.js'), path.join(root, 'test', 'fake-codex', 'modes.js')].join(path.delimiter);
  const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const { createCodexComposer } = require(path.join(root, 'chat', 'src', 'host', 'codex-composer.js'));

  /* Two channels, each signed in to ChatGPT with its own share of the main limit used. */
  const limitsOf = (p5h, pWeek) => ({ limitId: 'codex', limitName: null, planType: 'pro', rateLimitReachedType: null, credits: null,
    primary: { usedPercent: p5h, windowDurationMins: 300, resetsAt: 1797200000 }, secondary: { usedPercent: pWeek, windowDurationMins: 10080, resetsAt: 1797700000 } });
  const stateOf = (main) => ({ account: { account: { type: 'chatgpt', email: 'someone@example.com', planType: 'pro', workspaceName: null }, requiresOpenaiAuth: true },
    rateLimits: { rateLimits: main, rateLimitsByLimitId: { codex: main }, ordinaryUsageAllowed: true } });
  const states = { One: stateOf(limitsOf(42, 7)), Two: stateOf(limitsOf(60, 20)) };
  const logs = {}, modes = {};
  for (const name of ['One', 'Two']) {
    logs[name] = path.join(tmp(`codex-misc-status-${name}`), 'requests.jsonl');
    modes[name] = path.join(tmp(`codex-misc-status-modes-${name}`), 'state.json');
    fs.writeFileSync(logs[name], '');
    fs.writeFileSync(modes[name], '{}');
  }
  /* The ids thread/list was asked for the sub-agents of, on channel `name`'s app-server. */
  const subAgentAsks = (name) => readJsonLines(logs[name]).filter((r) => r.method === 'thread/list' && r.params && r.params.ancestorThreadId)
    .map((r) => r.params.ancestorThreadId);
  const engine = createEngine({ home: tmp('codex-misc-status-home'), storageDir: tmp('codex-misc-status-store'),
    channels: () => ['One', 'Two'].map((name) => ({ name, program: process.execPath, args: [fake],
      env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: logs[name], FAKE_MODES_STATE: modes[name], FAKE_CODEX_ACCOUNT_STATE: JSON.stringify(states[name]) } })),
    env: process.env });
  const vscode = { Uri: { file: (p) => ({ fsPath: p }) }, window: { showWarningMessage: async () => undefined, showSaveDialog: async () => undefined } };
  /* What the page's /status gets for `conv`: the status the host posts. */
  const statusOf = async (conv) => {
    const posts = [];
    const part = createCodexComposer({ conversation: conv, engine: () => engine, post: (m) => posts.push(m), vscode });
    try {
      await part.run('status');
      const m = posts.find((p) => p && p.type === 'codexStatus');
      return m && m.status ? m.status : { error: m ? m.error : 'no codexStatus' };
    } finally { part.dispose(); }
  };
  /* The share used of each window of the rate limits a status gives; the default channel's would be 42 and 7. */
  const shares = (st) => ((st && st.limits) || []).map((l) => l.usedPercent);
  try {
    const waiting = await engine.createSession('/w', { channel: 'Two', model: 'codex/gpt-test', standby: true });
    const before = await statusOf(waiting);
    eq([subAgentAsks('Two'), subAgentAsks('One')], [[], []],
      'a conversation that waits for its first message has Codex asked for no sub-agents when its /status opens: its id is not a thread of Codex\'s');
    eq([shares(before), before.sessionId, before.threadIds], [[60, 20], '', []],
      'its /status still has the rate limits of the channel it is on, not the default channel\'s, and names no conversation');
    const direct = await engine.statusInfo(waiting.id);
    eq([subAgentAsks('Two'), direct.threadIds, direct.channel, shares(direct)], [[], [], 'Two', [60, 20]],
      'nor does the engine ask when its status is read directly, which names the channel it read the limits of');
    waiting.dispose();

    /* The first message: the window starts the conversation of its own for it (chat-panel.js sendAnew). */
    const conv = await engine.createSession('/w', { channel: 'Two', model: 'codex/gpt-test' });
    const after = await statusOf(conv);
    eq([subAgentAsks('Two'), after.sessionId === conv.id, shares(after)], [[conv.id], true, [60, 20]],
      'after its first message /status asks Codex for the sub-agents of the thread that message started, as before');
    conv.dispose();
  } catch (e) {
    bad(`/status of a Codex conversation that waits for its first message threw: ${(e && e.stack) || e}`);
  } finally {
    await engine.dispose();
  }
};
