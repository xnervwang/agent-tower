// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code supervisor moves conversations to another Claude Code conversation (steward-relay.py --transfer), as
 * Claude Code Plus does (src/supervisors/relay.js, service.js transferFor, table.js transfer): those it leads move, one
 * being handed over to another supervisor is refused with why; the target becomes a supervisor and leads them, gets one notice that
 * lists them, and its first message to each says it was handed over at the user's request; they leave the first
 * supervisor's list. A move with --auto takes one conversation New conversations brought, to a supervisor; a Codex
 * supervisor's request is refused. The command line is read back for the check that the supervisor made the call
 * (chat/src/host/shell-calls.js).
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const id = (c) => `64${c.repeat(6)}-0000-4000-8000-0000000000${c}${c}`;
const SUP = id('a'), OBS = id('b'), T = id('c'), M1 = id('d'), M2 = id('e');

module.exports = async ({ eq, tmp, root }) => {
  const service = require(path.join(root, 'src', 'supervisors', 'service.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  const { relayRequest } = require(path.join(root, 'chat', 'src', 'host', 'shell-calls.js'));
  let clock = 2.1e12;
  const dir = tmp('sup-transfer');
  const rows = [SUP, OBS, T, M1, M2].map((k) => ({ key: k, title: { [SUP]: 'Day', [OBS]: 'Night', [T]: 'Weekend', [M1]: 'Build', [M2]: 'Docs' }[k],
    activity: 'stopped', running: true, open: true, lastUserAt: clock }));
  const delivered = [];
  const svc = service.create({ dir, pid: process.pid, now: () => clock, sessions: () => rows, actsFor: () => true,
    deliver: async (k, text) => { delivered.push([k, text]); return { outcome: 'submitted', reason: '' }; }, confirm: async () => true });
  const ask = async (req) => {
    const rid = crypto.randomUUID();
    fs.mkdirSync(path.join(dir, 'relay'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'relay', `${rid}.v4.json`), JSON.stringify(Object.assign({ id: rid, at: clock, seq: 1, steward: SUP, caller: SUP, via: 'command' }, req)));
    await svc.take();
    try { return JSON.parse(fs.readFileSync(path.join(dir, 'relay', `${rid}.result.json`), 'utf8')); } catch (_) { return null; }
  };
  const move = (ids, extra = {}) => ask(Object.assign({ action: 'transfer', to: T, ids, named: ids, text: '', saidAt: clock - 60000,
    call: Object.assign({ tool: 'steward-relay.py', text: '', to: T, ids: ids.join(' '), auto: false }, extra.call || {}) }, extra.req || {}));
  try {
    table.setManaged(SUP, [M1, M2], {}, { dir, title: 'Day', now: clock });
    await svc.pass();
    table.setManaged(OBS, [M2], {}, { dir, title: 'Night', now: clock });
    await svc.pass();
    table.takeLead(dir, M2, OBS, { by: 'panel', now: clock });
    clock += 1000; await svc.pass();
    eq((table.state(dir).leads[M2].pending || {}).to, OBS, 'Docs is being handed over to Night');
    const r = await move([M1, M2]);
    eq([r && r.outcome, (r && r.results || []).map((x) => [x.key, x.outcome]), /being handed over to "Night"/.test(((r && r.results) || [])[1] && r.results[1].reason)],
      ['submitted', [[M1, 'moved'], [M2, 'refused']], true], 'the conversations it leads move; one being handed over to another supervisor is refused, saying to whom');
    const t = table.read(dir);
    eq([!!t[T], t[T] && t[T].manages, t[SUP].manages, table.state(dir).leads[M1].lead, table.state(dir).leads[M1].intro], [true, [M1], [M2], T, 'moved'],
      'the target is a supervisor now and leads it; it left the first supervisor\'s list');
    eq([/you now lead "Build" \(.*\), as the user asked "Day" \(.*\) to move it to you/.test((delivered.find(([k, x]) => k === T && /you now lead/.test(x)) || [])[1] || ''),
      delivered.filter(([k, x]) => k === T && /you now lead/.test(x)).length, /Agent Tower sent it one notice/.test((r && r.targetLine) || '')], [true, 1, true],
    'the target gets one notice that lists what it now leads, and the answer says so');

    const a = await ask({ action: 'transfer', to: T, ids: [M2], named: [M2], text: 'It belongs with the weekend work.', auto: true,
      call: { tool: 'steward-relay.py', text: 'It belongs with the weekend work.', to: T, ids: M2, auto: true } });
    eq([a && a.outcome, ((a && a.results) || [])[0] && a.results[0].outcome], ['submitted', 'refused'], 'a move with --auto of one New conversations did not bring is refused');
    const codex = await ask({ action: 'transfer', to: T, ids: [M2], named: [M2], text: '', via: 'tool', call: { tool: 'steward-relay.py', text: '', to: T, ids: M2, auto: false } });
    eq([codex && codex.outcome, /only a Claude Code supervisor/.test((codex && codex.reason) || '')], ['refused', true], 'a request that is not a Claude Code supervisor\'s command is refused');
  } finally { svc.dispose(); }

  eq(relayRequest(['--transfer', T, M1, M2, '--said-at', '2026-12-01 09:30:00 UTC'], undefined), { kind: 'transfer', text: '', fields: { to: T, ids: `${M1} ${M2}`, auto: false } },
    'the command line is read back as the call the request carries');
  eq(relayRequest(['--transfer', T, '--auto', M1], 'It belongs there.\n'), { kind: 'transfer', text: 'It belongs there.', fields: { to: T, ids: M1, auto: true } },
    'with --auto, its reason from standard input');
  eq(relayRequest(['--transfer', T, '--auto', M1, M2], 'x'), null, 'and --auto with more than one is not a request the script writes');
};
