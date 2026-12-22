// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An Antigravity supervisor asks with steward-relay.js, run from agy's shell tool, as a Claude Code one does, and has
 * no supervise_* tools: what the supervisors' window side tells it says so (src/supervisors/keys.js usesTools). The
 * note asking a lead to hand a conversation over (relay.js handOverAsked), an observer's refusal (relay.js) and the
 * notice to a new lead (service.js), for an Antigravity supervisor beside a Codex and a Claude Code one, with a stand-in
 * session table and stand-ins for what a window does.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const S = (n) => `${String(n).repeat(8)}-0000-4000-8000-${String(n).repeat(12)}`;
const M = S(4), CL = S(1);
const AG = 'antigravity:e5f6a7b8-2c3d-4e4f-8a5b-6c7d8e9f0a1b', AG2 = 'antigravity:f6a7b8c9-3d4e-4f5a-9b6c-7d8e9f0a1b2c', CX = 'codex:Sup64vb';

module.exports = async ({ eq, tmp, root }) => {
  const keys = require(path.join(root, 'src', 'supervisors', 'keys.js'));
  const relay = require(path.join(root, 'src', 'supervisors', 'relay.js'));
  const service = require(path.join(root, 'src', 'supervisors', 'service.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));

  const usesTools = typeof keys.usesTools === 'function' ? keys.usesTools : () => null;
  eq([AG, CX, CL, `opencode:ses_Sup64vbSession`, ''].map((k) => usesTools(k)), [false, true, false, true, false],
    'of the supervisors, a Codex and an OpenCode one ask with the supervise_* tools, an Antigravity and a Claude Code one do not');

  const handOver = (lead) => ((/Run (steward-relay\.(?:py|js)) --hand-over /.exec(relay.handOverAsked(M, '"Fix the build"', '"Night"', lead)) || [])[1] || false);
  eq([AG, CX, CL].map(handOver), ['steward-relay.js', false, 'steward-relay.js'],
    'an Antigravity lead is asked to hand a conversation over with steward-relay.js --hand-over, as a Claude Code one is, and a Codex one with its tool');

  let clock = 1e12;
  const worlds = [];
  const world = (name) => {
    const dir = tmp(`sup-agy-${name}`);
    const w = { dir, delivered: [], sessions: [] };
    w.add = (key, title) => { w.sessions = w.sessions.concat([{ key, title, activity: 'stopped', open: true, running: true }]); };
    w.svc = service.create({ dir, pid: process.pid, now: () => clock, sessions: () => w.sessions, actsFor: () => true,
      deliver: async (k, text) => { w.delivered.push([k, text]); return { outcome: 'submitted', reason: '' }; },
      rename: async () => ({ outcome: 'done', reason: '' }), close: async () => ({ outcome: 'closed', reason: '' }),
      resume: async () => ({ outcome: 'opened', reason: '', opened: true }), open: async () => ({ outcome: 'submitted', reason: '' }),
      setModel: async () => ({ outcome: 'set', reason: '' }), draft: async () => ({ outcome: 'drafted', reason: '' }), archive: async () => [],
      lastTyped: () => null, confirm: async () => true });
    worlds.push(w);
    return w;
  };
  const request = (w, req) => {
    const id = crypto.randomUUID();
    fs.mkdirSync(path.join(w.dir, 'relay'), { recursive: true });
    fs.writeFileSync(path.join(w.dir, 'relay', `${id}.v4.json`), JSON.stringify(Object.assign({ id, at: clock, seq: 1 }, req)));
    return id;
  };
  const answer = (w, id) => { try { return JSON.parse(fs.readFileSync(path.join(w.dir, 'relay', `${id}.result.json`), 'utf8')); } catch (_) { return null; } };

  try {
    /* An observer's send. */
    {
      const w = world('observer');
      w.add(AG, 'Antigravity lead'); w.add(AG2, 'Antigravity night'); w.add(CX, 'Codex night'); w.add(M, 'Fix the build');
      table.setManaged(AG, [M], { [M]: 'Fix the build' }, { dir: w.dir, title: 'Antigravity lead', now: 1 });
      table.setManaged(AG2, [M], { [M]: 'Fix the build' }, { dir: w.dir, title: 'Antigravity night', now: 2 });
      table.setManaged(CX, [M], { [M]: 'Fix the build' }, { dir: w.dir, title: 'Codex night', now: 3 });
      const term = table.state(w.dir).leads[M].term;
      const send = (who, via) => request(w, { action: 'send', to: M, text: 'Stop.', steward: who, term, caller: who, via,
        call: { tool: 'supervise_relay', text: 'Stop.', to: M, action: 'send', asked: false } });
      const fromAgy = send(AG2, 'command'), fromCodex = send(CX, 'tool');
      await w.svc.pass();
      eq([answer(w, fromAgy) && answer(w, fromAgy).reason, answer(w, fromCodex) && answer(w, fromCodex).reason],
        [`"Fix the build" is led by "Antigravity lead"; you observe it. To act on it, run steward-relay.js --take-lead ${M} --ask and ask the user.`,
          `"Fix the build" is led by "Antigravity lead"; you observe it. To act on it, call supervise_take_lead with key ${M} and ask true.`],
        'an Antigravity observer is told to take the conversation over with steward-relay.js, a Codex one with its tool');
    }

    /* A new lead's notice. */
    {
      const w = world('lead');
      w.add(AG, 'Antigravity lead'); w.add(CX, 'Codex night'); w.add(M, 'Fix the build');
      table.setManaged(CX, [M], { [M]: 'Fix the build' }, { dir: w.dir, title: 'Codex night', now: 1 });
      table.setManaged(AG, [M], { [M]: 'Fix the build' }, { dir: w.dir, title: 'Antigravity lead', now: 2 });
      clock += 1000;
      table.takeLead(w.dir, M, AG, { by: 'panel', now: clock });
      clock += 1000;
      table.takeLead(w.dir, M, CX, { by: 'panel', now: clock });
      const told = (k) => (w.delivered.find(([to, t]) => to === k && /you now lead "Fix the build"/.test(t)) || [])[1] || '';
      eq([/send it a message with steward-relay\.js;/.test(told(AG)), /send it a message with supervise_relay;/.test(told(CX))], [true, true],
        'a new Antigravity lead is told to message the conversation with steward-relay.js, a Codex one with supervise_relay');
    }
  } finally {
    for (const w of worlds) w.svc.dispose();
  }
};
