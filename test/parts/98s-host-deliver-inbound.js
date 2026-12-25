// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's crossSessionInbound in the conversation host's deliver() (src/agent-host/module-api.js), as a window's
 * chat page applies it (chat/src/host/engine-source.js deliver): for another conversation's message to a Claude Code
 * conversation, 'refuse' and 'hold' take none, each with its reason, and 'accept' or no value hands it on, also where
 * the conversation runs tools without asking or its engine cannot tell whether it asks; so does a Codex conversation in
 * Full access. A message refused so is handed to no window: none is asked to open a tab for it or put it in a message
 * box. The setting is read in Claude Code's configuration folder and the conversation's folder, whether or not a window
 * shows the conversation and whether or not it asks before running tools; a supervisor's word and other agents'
 * conversations are not asked about it.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const CL = '7c000000-0000-4000-8000-0000000000c1';
const OC = 'ses_inbound0000000000000001';
const CX = '01a20000-0000-7000-8000-0000000c0dc2';
const MESSAGE = 'Message from "Release checks" (codex:01a20000-0000-7000-8000-00000000c0d1), not from the user:\nRun the tests.';
const SUPERVISOR = 'From the supervisor "Lead": run the tests.';
const HOLD = 'its user set Claude Code\'s "crossSessionInbound" to "hold", so it takes no messages from other conversations; its user, or a supervisor that leads it, can pass this one on';

module.exports = async ({ eq, tmp, root }) => {
  const { createModuleApi } = require(path.join(root, 'src', 'agent-host', 'module-api.js'));
  const config = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');

  /* A host with one conversation of `engine` in folder `cwd`: what it sent itself, what it asked the windows, and where
     it read the setting. */
  const host = ({ engine = 'claude', id = CL, cwd = tmp('inbound-cwd'), inbound, unasked = false, status = 'idle', shown = false, answer = { outcome: 'submitted', reason: '' } } = {}) => {
    const sent = [], asked = [], read = [];
    const rec = { key: `${engine}:${id}`, id, engine, conv: { status, cwd, runsUnasked: () => unasked }, clients: new Set(shown ? ['page'] : []) };
    const inner = {
      records: new Map([[rec.key, rec]]), backend: () => null, stateOf: () => 'stopped', log: () => {},
      send: (key, text) => { sent.push([key, text]); },
      actions: { run: async (name, args) => { asked.push([name, args.sessionId]); return name === 'deliver' ? answer : { outcome: 'done' }; } },
    };
    if (inbound !== undefined) inner.inbound = (where) => { read.push(where); return inbound; };
    const { api } = createModuleApi(inner);
    return { api, rec, sent, asked, read, cwd };
  };

  /* refuse */
  {
    const t = host({ inbound: 'refuse' });
    const r = await t.api.deliver(t.rec.key, MESSAGE);
    eq([r.outcome, /"crossSessionInbound" to "refuse"/.test(r.reason || ''), t.sent, t.asked, t.read], ['notReceived', true, [], [], [{ config, cwd: t.cwd }]],
      'refuse: a Claude Code conversation no window shows, which asks before running tools, takes no message from another conversation, read for its folder in Claude Code\'s configuration folder');
    t.rec.conv.status = 'waiting';
    const w = await t.api.deliver(t.rec.key, MESSAGE);
    eq([w.outcome, /"refuse"/.test(w.reason || ''), w.waiting], ['notReceived', true, undefined], 'refuse: refused rather than kept waiting while it waits for an approval, as in a window');
    t.rec.conv.status = 'idle';
    const s = await t.api.deliver(t.rec.key, SUPERVISOR);
    eq([s.outcome, t.sent], ['submitted', [[t.rec.key, SUPERVISOR]]], 'refuse: a supervisor\'s word still goes in');
  }
  {
    const cwd = tmp('inbound-project');
    fs.mkdirSync(path.join(cwd, '.claude'), { recursive: true });
    fs.writeFileSync(path.join(cwd, '.claude', 'settings.json'), JSON.stringify({ crossSessionInbound: 'refuse' }));
    const t = host({ cwd });
    const r = await t.api.deliver(t.rec.key, MESSAGE);
    eq([r.outcome, t.sent], ['notReceived', []], 'refuse: read from the conversation\'s own .claude/settings.json');
  }

  /* hold */
  for (const [shown, unasked] of [[false, false], [true, false], [false, true]]) {
    const t = host({ inbound: 'hold', shown, unasked });
    const r = await t.api.deliver(t.rec.key, MESSAGE);
    eq([r.outcome, r.reason, t.asked, t.sent], ['notReceived', HOLD, [], []],
      `hold: where it ${unasked ? 'runs tools without asking' : 'asks before running tools'}, ${shown ? 'with' : 'with no'} window showing it, it takes no message from another conversation, no window is asked to open its tab or keep the message, and the reason names the setting`);
    const s = await t.api.deliver(t.rec.key, SUPERVISOR);
    eq([s.outcome, t.asked, t.sent], ['submitted', shown ? [['deliver', CL]] : [], shown ? [] : [[t.rec.key, SUPERVISOR]]],
      `hold: a supervisor's word still goes in, ${shown ? 'through the window that shows it' : 'from the host'}`);
  }

  /* accept, and unset */
  {
    const t = host({ inbound: 'accept', unasked: true });
    const r = await t.api.deliver(t.rec.key, MESSAGE);
    eq([r.outcome, t.asked, t.sent], ['submitted', [], [[t.rec.key, MESSAGE]]], 'accept: handed on even where it runs tools without asking');
    const unset = host({ inbound: '', unasked: true });
    const u = await unset.api.deliver(unset.rec.key, MESSAGE);
    eq([u.outcome, unset.asked, unset.sent], ['submitted', [], [[unset.rec.key, MESSAGE]]], 'unset: handed on as it came where tools run unasked, and no window is asked for it');
    const shown = host({ inbound: '', unasked: true, shown: true });
    const w = await shown.api.deliver(shown.rec.key, MESSAGE);
    eq([w.outcome, shown.asked, shown.sent], ['submitted', [['deliver', CL]], []], 'unset: through the window that shows it, which hands it on');
    const unknown = host({ inbound: '', unasked: null });
    const k = await unknown.api.deliver(unknown.rec.key, MESSAGE);
    eq([k.outcome, unknown.asked, unknown.sent], ['submitted', [], [[unknown.rec.key, MESSAGE]]], 'unset: and where its engine cannot tell whether it asks first');
    const asks = host({ inbound: '' });
    const a = await asks.api.deliver(asks.rec.key, MESSAGE);
    eq([a.outcome, asks.sent.length], ['submitted', 1], 'unset: handed on where it asks first');
  }

  /* A Codex conversation, which has no such setting */
  {
    const t = host({ engine: 'codex', id: CX, unasked: true });
    const r = await t.api.deliver(t.rec.key, MESSAGE);
    eq([r.outcome, t.asked, t.sent, t.read], ['submitted', [], [[t.rec.key, MESSAGE]], []], 'a Codex conversation in Full access takes the message as it came, and no window is asked for it');
  }

  /* Another agent's conversation */
  {
    const t = host({ engine: 'opencode', id: OC, inbound: 'refuse', unasked: true });
    const r = await t.api.deliver(t.rec.key, MESSAGE);
    eq([r.outcome, t.read, t.asked, t.sent], ['submitted', [], [], [[t.rec.key, MESSAGE]]],
      'the setting is Claude Code\'s: an OpenCode conversation is not asked about it, and takes the message as it came where its tools run unasked');
  }
};
