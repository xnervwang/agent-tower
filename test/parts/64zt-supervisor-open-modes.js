// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where a conversation is shown when a supervisor opens or resumes it (src/supervisors/relay.js openOf): a request
 * without --tab or --show asks the window or the host for no tab ('none'), --tab for a tab behind the active one
 * ('tab'), --show for one in front ('show'); each answer says which (`shown`). The call the request carries has to name
 * --tab and --show as the request does, and no other action takes them. The same for a Codex conversation it leads: a
 * --resume of it asks the same way, signed with the supervisor's line, and a message passed on to it is only delivered.
 * (--open starts a conversation of the supervisor's own agent, so it has no Codex case here.)
 * The relay hands the place that opens or resumes a conversation `first`, which it calls once the conversation is there
 * and before its first message goes: by then the conversation is ticked for the supervisor and led by it, so that the
 * turn its first message starts knows its lead; a place that does not call it has it ticked once it answers.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const SUP = '64ab0000-0000-4000-8000-0000000000aa';
const M = '64ab0000-0000-4000-8000-0000000000bb';
const CX = 'codex:01a2abcd-0000-7000-8000-0000000000cc';

module.exports = async ({ eq, tmp, root }) => {
  const service = require(path.join(root, 'src', 'supervisors', 'service.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  const clock = 2e12;
  const dir = tmp('sup-open-modes');
  const folder = tmp('sup-open-modes-folder');
  const rows = [{ key: SUP, title: 'Lead', activity: 'stopped', running: true, open: true }, { key: M, title: 'Docs', activity: 'stopped', running: true, open: false },
    { key: CX, title: 'Codex docs', activity: 'stopped', running: true, open: false }];
  const asked = [];
  const delivered = [];
  let resumeImpl = async (k, text, o) => { asked.push(['resume', o, k, text]); return { outcome: 'opened', reason: '' }; };
  let openImpl = async (asker, f, text, o) => { asked.push(['open', o]); const sid = crypto.randomUUID(); return { outcome: 'submitted', reason: '', sessionId: sid, sessionKey: sid }; };
  const svc = service.create({ dir, pid: process.pid, now: () => clock, sessions: () => rows, actsFor: (k) => k === SUP,
    deliver: async (...a) => { delivered.push(a); return { outcome: 'submitted', reason: '' }; }, confirm: async () => true,
    rename: async () => ({ outcome: 'done' }),
    resume: async (...a) => resumeImpl(...a),
    open: async (...a) => openImpl(...a) });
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
    table.setManaged(SUP, [M, CX], {}, { dir, title: 'Lead', now: clock - 3600000 });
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
      'a request with --tab is refused when its call does not name --tab, and on any action but --open and --resume');
    asked.length = 0;
    const signed = (text) => `${table.fromLine(SUP, 'Lead')}\n${text}`;
    const cxResumes = [];
    for (const extra of [{}, { tab: true }, { show: true }]) {
      cxResumes.push(await ask(Object.assign({ action: 'resume', to: CX, text: 'Go on.', call: call({ text: 'Go on.', to: CX }, extra) }, extra)));
    }
    eq([cxResumes.map((r) => r && [r.outcome, r.opened, r.shown]), asked.map(([k, o, key, text]) => [k, key, o.open, o.by, text])],
      [[['submitted', true, 'none'], ['submitted', true, 'background'], ['submitted', true, 'front']],
        [['resume', CX, 'none', 'Lead', signed('Go on.')], ['resume', CX, 'tab', 'Lead', signed('Go on.')], ['resume', CX, 'show', 'Lead', signed('Go on.')]]],
      'a --resume of a Codex conversation asks for no tab, a tab behind (--tab) or one in front (--show), signed with the supervisor\'s line and naming the supervisor for the notice, and the answer says which');
    asked.length = 0;
    delivered.length = 0;
    const relayed = await ask({ action: 'send', to: CX, text: 'A note.', call: { tool: 'supervise_relay', to: CX, text: 'A note.', asked: false } });
    eq([relayed && relayed.outcome, delivered, asked.length], ['submitted', [[CX, signed('A note.')]], 0],
      'a message passed on to a Codex conversation is only delivered, signed with the supervisor\'s line, and no tab is asked for');

    /* ── ticked before the first message ── */
    const leadsOf = require(path.join(root, 'src', 'supervisors', 'leads.js'));
    const look = (k) => { const st = table.state(dir); return [((st.table[SUP] || {}).manages || []).includes(k), leadsOf.leadOf(st.table, st.leads, k) || '']; };
    const NEW = crypto.randomUUID(), OLD = crypto.randomUUID(), BACK = crypto.randomUUID();
    let atDelivery = null;
    openImpl = async (asker, f, text, o) => { if (typeof o.first === 'function') o.first(NEW); atDelivery = look(NEW); return { outcome: 'submitted', reason: '', sessionId: NEW, sessionKey: NEW }; };
    const early = await ask({ action: 'open', to: folder, text: 'Begin the docs.', temp: false, call: call({ text: 'Begin the docs.', folder, temp: false }) });
    eq([early && early.outcome, early && early.ticked, atDelivery], ['submitted', true, [true, SUP]],
      'an --open: when the place delivers the first message, the new conversation is already on the supervisor\'s list and led by it');
    rows.push({ key: BACK, title: 'Old notes', activity: 'stopped', running: true, open: false });
    await svc.pass();
    resumeImpl = async (k, text, o) => { if (typeof o.first === 'function') o.first(); atDelivery = look(k); return { outcome: 'opened', reason: '' }; };
    const back = await ask({ action: 'resume', to: BACK, text: 'Go on.', call: call({ text: 'Go on.', to: BACK }) });
    eq([back && back.outcome, back && back.ticked, atDelivery], ['submitted', true, [true, SUP]],
      'and so a --resume of one no supervisor manages yet');
    openImpl = async () => ({ outcome: 'submitted', reason: '', sessionId: OLD, sessionKey: OLD });
    const late = await ask({ action: 'open', to: folder, text: 'Begin the index.', temp: false, call: call({ text: 'Begin the index.', folder, temp: false }) });
    eq([late && late.ticked, look(OLD)], [true, [true, SUP]], 'a place that does not call `first` has it ticked once it answers');
  } finally { svc.dispose(); }
};
