// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where a conversation a supervisor opens or resumes is shown (src/supervisors/relay.js openOf): a request without --tab
 * or --show asks the window or the host for no tab ('none'), --tab for a tab behind the one in front ('tab'), --show for
 * one in front ('show'); each answer says which (`shown`). The call the request carries has to name --tab and --show as
 * the request does, and no other action takes them.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const SUP = '64ab0000-0000-4000-8000-0000000000aa';
const M = '64ab0000-0000-4000-8000-0000000000bb';

module.exports = async ({ eq, tmp, root }) => {
  const service = require(path.join(root, 'src', 'supervisors', 'service.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  const clock = 2e12;
  const dir = tmp('sup-open-modes');
  const folder = tmp('sup-open-modes-folder');
  const rows = [{ key: SUP, title: 'Lead', activity: 'stopped', running: true, open: true }, { key: M, title: 'Docs', activity: 'stopped', running: true, open: false }];
  const asked = [];
  const svc = service.create({ dir, pid: process.pid, now: () => clock, sessions: () => rows, actsFor: (k) => k === SUP,
    deliver: async () => ({ outcome: 'submitted', reason: '' }), confirm: async () => true,
    rename: async () => ({ outcome: 'done' }),
    resume: async (k, text, o) => { asked.push(['resume', o]); return { outcome: 'opened', reason: '' }; },
    open: async (asker, f, text, o) => { asked.push(['open', o]); const sid = crypto.randomUUID(); return { outcome: 'submitted', reason: '', sessionId: sid, sessionKey: sid }; } });
  const ask = async (req) => {
    const rid = crypto.randomUUID();
    fs.mkdirSync(path.join(dir, 'relay'), { recursive: true });
    const term = (table.state(dir).leads[req.to] || {}).term;
    fs.writeFileSync(path.join(dir, 'relay', `${rid}.v4.json`), JSON.stringify(Object.assign({ id: rid, at: clock, seq: 1, steward: SUP, caller: SUP, via: 'command', term }, req)));
    await svc.take();
    try { return JSON.parse(fs.readFileSync(path.join(dir, 'relay', `${rid}.result.json`), 'utf8')); } catch (_) { return null; }
  };
  const call = (fields, extra) => Object.assign({ tool: 'steward-relay.py' }, fields, extra);
  try {
    table.setManaged(SUP, [M], {}, { dir, title: 'Lead', now: clock - 3600000 });
    await svc.pass();
    const opens = [];
    for (const extra of [{}, { tab: true }, { show: true }]) {
      opens.push(await ask(Object.assign({ action: 'open', to: folder, text: 'Start.', temp: false, call: call({ text: 'Start.', folder, temp: false }, extra) }, extra)));
    }
    eq([opens.map((r) => r && [r.outcome, r.shown]), asked.map(([k, o]) => [k, o.open, o.by])],
      [[['submitted', 'none'], ['submitted', 'background'], ['submitted', 'front']], [['open', 'none', 'Lead'], ['open', 'tab', 'Lead'], ['open', 'show', 'Lead']]],
      'an --open asks for no tab unless it has --tab (a tab behind) or --show (one in front), names the supervisor for the notice, and the answer says which');
    asked.length = 0;
    const resumes = [];
    for (const extra of [{}, { tab: true }]) {
      resumes.push(await ask(Object.assign({ action: 'resume', to: M, text: 'Go on.', call: call({ text: 'Go on.', to: M }, extra) }, extra)));
    }
    eq([resumes.map((r) => r && [r.outcome, r.opened, r.shown]), asked.map(([k, o]) => [k, o.open])],
      [[['submitted', true, 'none'], ['submitted', true, 'background']], [['resume', 'none'], ['resume', 'tab']]],
      'and so does a --resume');
    asked.length = 0;
    const unnamed = await ask({ action: 'resume', to: M, text: 'Go on.', tab: true, call: call({ text: 'Go on.', to: M }) });
    const renamed = await ask({ action: 'rename', to: M, text: 'Docs pass', tab: true, call: { tool: 'supervise_relay', action: 'rename', to: M, text: 'Docs pass', asked: false } });
    eq([unnamed && unnamed.outcome, renamed && renamed.outcome, /only --open and --resume take --tab and --show/.test((renamed && renamed.reason) || ''), asked.length],
      ['refused', 'refused', true, 0],
      'a request with --tab whose call does not name it is refused, and no action but --open and --resume takes it');
  } finally { svc.dispose(); }
};
