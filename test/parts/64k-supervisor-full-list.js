// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A supervisor's list at its limit of 100, as Claude Code Plus keeps it (src/supervisors/service.js roomOf, relay.js,
 * the panel's Select all): a conversation keeps its place while it is open, at work, asks the user a question in its
 * plan, runs background work it started, or joined in the last hour, and another agent's (Codex, OpenCode) closed one
 * always keeps it; the others give theirs up, the longest idle first.
 * A supervisor opens a conversation on a full list when one can make room, and is refused with why none can otherwise;
 * Select all past the limit ticks one by one in the places given up, and says how many it left out.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const id = (n) => `64${String(n).padStart(6, '0')}-0000-4000-8000-000000000000`;
const SUP = '64ffffff-0000-4000-8000-0000000000ff';

module.exports = async ({ eq, tmp, root }) => {
  const service = require(path.join(root, 'src', 'supervisors', 'service.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  let clock = 2e12;
  const dir = tmp('sup-full');
  const plans = tmp('sup-full-plans');
  const asking = path.join(plans, 'asking.json');
  fs.writeFileSync(asking, JSON.stringify({ nodes: [{ title: 'Pick one', state: 'waiting', waitingOn: 'user', question: 'Which?' }] }));
  const ids = Array.from({ length: 100 }, (_, i) => id(i));
  /* 0 open, 1 working, 2 asks a question in its plan, 3 runs a claude --bg session it started; 4.. idle, 4 the longest. */
  const rows = [{ key: SUP, title: 'Lead', activity: 'stopped', running: true, open: true }]
    .concat(ids.map((k, i) => ({ key: k, title: `C${i}`, activity: i === 1 ? 'working' : 'stopped', running: true, open: i === 0,
      plan: i === 2 ? asking : '', work: i === 3 ? [{ key: 'job:1', running: true, why: '' }] : undefined, lastActiveAt: clock - (i === 4 ? 9e6 : 1e6 - i) })));
  const opened = [];
  const svc = service.create({ dir, pid: process.pid, now: () => clock, sessions: () => rows, actsFor: (k) => k === SUP,
    deliver: async () => ({ outcome: 'submitted', reason: '' }), confirm: async () => true,
    open: async (asker, folder) => { const sid = crypto.randomUUID(); opened.push(folder); rows.push({ key: sid, title: 'New', activity: 'stopped', running: true, open: true }); return { outcome: 'submitted', reason: '', sessionId: sid, sessionKey: sid }; } });
  try {
    table.setManaged(SUP, ids, {}, { dir, title: 'Lead', now: clock - 2 * 3600000 });
    await svc.pass();
    const room = svc.roomOf(SUP);
    eq([room[0], [0, 1, 2, 3].some((i) => room.includes(ids[i])), room.length], [ids[4], false, 96],
      'open, working, asking in its plan and running its own background work keep their place; the longest idle gives it up first');

    /* A supervisor's --open on the full list. */
    const folder = tmp('sup-full-folder');
    const ask = async () => {
      const rid = crypto.randomUUID();
      fs.mkdirSync(path.join(dir, 'relay'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'relay', `${rid}.v4.json`), JSON.stringify({ id: rid, at: clock, seq: 1, action: 'open', to: folder, text: 'Start.', temp: false,
        steward: SUP, caller: SUP, via: 'command', call: { tool: 'steward-relay.py', text: 'Start.', folder, temp: false } }));
      await svc.take();
      try { return JSON.parse(fs.readFileSync(path.join(dir, 'relay', `${rid}.result.json`), 'utf8')); } catch (_) { return null; }
    };
    const o1 = await ask();
    eq([o1 && o1.outcome, opened.length, o1 && o1.ticked, !!(o1 && o1.madeRoom)], ['submitted', 1, true, true],
      'with a conversation that can make room, the full list does not stop the supervisor opening one; it is ticked in the place given up');
    for (const r of rows) if (r.key !== SUP) r.open = true;
    clock += 1000; await svc.pass();
    const o2 = await ask();
    eq([o2 && o2.outcome, /is full at 100 conversations, and none of them can make room/.test((o2 && o2.reason) || '')], ['refused', true],
      'with none that can, it is refused, saying why none can');

    /* Select all past the limit. */
    for (const r of rows) if (r.key !== SUP) r.open = false;
    clock += 2 * 3600000; await svc.pass();
    const extra = [id(200), id(201)];
    for (const k of extra) rows.push({ key: k, title: k, activity: 'stopped', running: true, open: true });
    clock += 1000; await svc.pass();
    const r1 = await svc.panel.selectAll(SUP, extra);
    const now = table.read(dir)[SUP].manages;
    eq([r1.outcome, extra.every((k) => now.includes(k)), now.length], ['ticked', true, 100], 'Select all past the limit ticks them one by one in the places given up');

    /* Another agent's closed conversation keeps its place, as in Claude Code Plus, however long it has been idle. */
    const keys = require(path.join(root, 'src', 'supervisors', 'keys.js'));
    const cx = keys.keyOf('codex', id(300)), oc = keys.keyOf(keys.OTHER_SOURCES[1], id(301));
    for (const k of [cx, oc]) rows.push({ key: k, title: k, activity: 'stopped', running: false, open: false, lastActiveAt: clock - 9e9 });
    table.setManaged(SUP, [cx, oc, ids[10]], {}, { dir, title: 'Lead', now: clock - 3 * 3600000 });
    for (const r of rows) if (r.key !== SUP) r.open = false;
    clock += 1000; await svc.pass();
    eq(svc.roomOf(SUP), [ids[10]], 'a closed Codex or OpenCode conversation keeps its place on a full list; only a Claude Code one gives its up');
  } finally { svc.dispose(); }
};
