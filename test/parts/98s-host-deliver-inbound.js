// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's crossSessionInbound in the conversation host's deliver() (src/agent-host/module-api.js), as a window's
 * chat page applies it (chat/src/host/engine-source.js deliver): for another conversation's message to a Claude Code
 * conversation, 'refuse' takes none, 'hold' keeps it in the message box of a window that shows the conversation and
 * hands nothing to the program, and 'accept' hands it on even where the conversation runs tools without asking. It is
 * read in Claude Code's configuration folder and the conversation's folder, whether or not a window shows the
 * conversation and whether or not it asks before running tools; a supervisor's word and other agents' conversations are
 * not asked about it.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const CL = '7c000000-0000-4000-8000-0000000000c1';
const OC = 'ses_inbound0000000000000001';
const MESSAGE = 'Message from "Release checks" (codex:01a20000-0000-7000-8000-00000000c0d1), not from the user:\nRun the tests.';
const SUPERVISOR = 'From the supervisor "Lead": run the tests.';

module.exports = async ({ eq, tmp, root }) => {
  const { createModuleApi } = require(path.join(root, 'src', 'agent-host', 'module-api.js'));
  const config = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');

  /* A host with one conversation of `engine` in folder `cwd`: what it sent itself, what it asked the windows, and where
     it read the setting. */
  const host = ({ engine = 'claude', id = CL, cwd = tmp('inbound-cwd'), inbound, unasked = false, status = 'idle', shown = false, answer = { outcome: 'drafted', reason: '' } } = {}) => {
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
  {
    const t = host({ inbound: 'hold' });
    const r = await t.api.deliver(t.rec.key, MESSAGE);
    eq([r.outcome, t.asked, t.sent], ['drafted', [['openHere', CL], ['deliver', CL]], []],
      'hold: where it asks before running tools, a window whose first folder is its folder opens its tab and keeps the message in its box, and the host hands nothing on');
    const none = host({ inbound: 'hold', answer: { outcome: 'noWindow', reason: 'no VS Code window connected to the conversation host could do it' } });
    const n = await none.api.deliver(none.rec.key, MESSAGE);
    eq([n.outcome, /"crossSessionInbound" to "hold"/.test(n.reason || ''), none.sent], ['notReceived', true, []],
      'hold: with no window to keep it, it is not received, and the reason names the setting');
    const gone = host({ inbound: 'hold', shown: true, answer: { outcome: 'noWindow', reason: 'no VS Code window connected to the conversation host could do it' } });
    const g = await gone.api.deliver(gone.rec.key, MESSAGE);
    eq([g.outcome, gone.sent], ['notReceived', []], 'hold: nor is it handed on when the window that showed it went away');
    const s = await t.api.deliver(t.rec.key, SUPERVISOR);
    eq([s.outcome, t.sent.length], ['submitted', 1], 'hold: a supervisor\'s word still goes in');
  }

  /* accept, and unset */
  {
    const t = host({ inbound: 'accept', unasked: true });
    const r = await t.api.deliver(t.rec.key, MESSAGE);
    eq([r.outcome, t.asked, t.sent], ['submitted', [], [[t.rec.key, MESSAGE]]], 'accept: handed on even where it runs tools without asking');
    const unset = host({ inbound: '', unasked: true });
    const u = await unset.api.deliver(unset.rec.key, MESSAGE);
    eq([u.outcome, unset.asked, unset.sent], ['drafted', [['openHere', CL], ['deliver', CL]], []], 'unset: held in a window\'s box where tools run unasked');
    const asks = host({ inbound: '' });
    const a = await asks.api.deliver(asks.rec.key, MESSAGE);
    eq([a.outcome, asks.sent.length], ['submitted', 1], 'unset: handed on where it asks first');
  }

  /* Another agent's conversation */
  {
    const t = host({ engine: 'opencode', id: OC, inbound: 'refuse' });
    const r = await t.api.deliver(t.rec.key, MESSAGE);
    eq([r.outcome, t.read, t.sent.length], ['submitted', [], 1], 'the setting is Claude Code\'s: an OpenCode conversation is not asked about it');
  }
};
