// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A supervisor's list and its limits (src/supervisors/service.js isActive, activeOf, roomOf, fullFor; table.js tick and
 * transfer; relay.js; the panel's Select all). A conversation is active while it is open, at work, waiting for the user,
 * asking the user a question in its plan or running background work it started, for an hour after it joined the list,
 * and for an hour after its last activity, every agent's alike: a closed Codex conversation idle for hours is not.
 * Only active ones count toward the limit of 100: with 100 inactive ones on the list, "New conversations" on, a
 * supervisor still opens one and it is ticked, and the switch takes the next new one in. With 100 active ones, a tick,
 * --take, --open and the switch are refused, saying what counts as active; one already on the list that becomes active
 * again stays, past 100. A list holds at most 1000: there, the inactive conversation idle longest makes room. A move to
 * a list with 100 active ones is refused, and one to a list of inactive ones unticks none. Select all past the limit
 * ticks what fits and says how many it left out.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const id = (n) => `64${String(n).padStart(6, '0')}-0000-4000-8000-000000000000`;
const SUP = '64ffffff-0000-4000-8000-0000000000ff';
const HOUR = 3600000;

module.exports = async ({ eq, tmp, root }) => {
  const service = require(path.join(root, 'src', 'supervisors', 'service.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  const keys = require(path.join(root, 'src', 'supervisors', 'keys.js'));
  let clock = 2e12;
  const plans = tmp('sup-full-plans');
  const asking = path.join(plans, 'asking.json');
  fs.writeFileSync(asking, JSON.stringify({ nodes: [{ title: 'Pick one', state: 'waiting', waitingOn: 'user', question: 'Which?' }] }));
  const closed = (k, idleMs, extra = {}) => ({ key: k, title: k.slice(0, 12), activity: 'stopped', running: false, open: false, lastActiveAt: clock - idleMs, ...extra });

  /* A service of its own for each case, over `rows`; --open adds an open conversation to them. */
  const world = (name, rows) => {
    const dir = tmp(name);
    const opened = [];
    const svc = service.create({ dir, pid: process.pid, now: () => clock, sessions: () => rows, actsFor: (k) => k === SUP,
      deliver: async () => ({ outcome: 'submitted', reason: '' }), confirm: async () => true,
      open: async (asker, folder) => {
        const sid = crypto.randomUUID();
        opened.push(folder);
        rows.push({ key: sid, title: 'New', activity: 'stopped', running: true, open: true, createdAt: clock, lastActiveAt: clock });
        return { outcome: 'submitted', reason: '', sessionId: sid, sessionKey: sid };
      } });
    const ask = async (req) => {
      const rid = crypto.randomUUID();
      fs.mkdirSync(path.join(dir, 'relay'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'relay', `${rid}.v4.json`), JSON.stringify(Object.assign({ id: rid, at: clock, seq: 1, steward: SUP, caller: SUP, via: 'command' }, req)));
      await svc.take();
      try { return JSON.parse(fs.readFileSync(path.join(dir, 'relay', `${rid}.result.json`), 'utf8')); } catch (_) { return null; }
    };
    const folder = tmp(`${name}-folder`);
    const open = () => ask({ action: 'open', to: folder, text: 'Start.', temp: false, call: { tool: 'steward-relay.py', text: 'Start.', folder, temp: false } });
    return { dir, svc, opened, ask, open, list: () => (table.read(dir)[SUP] || { manages: [] }).manages };
  };
  /* What service.js gives, or null from a build without it, so that every case below still runs there. */
  const activeOf = (w) => (typeof w.svc.activeOf === 'function' ? w.svc.activeOf(SUP) : []);
  const fullFor = (w) => (typeof w.svc.fullFor === 'function' ? w.svc.fullFor(SUP) : '');
  const supRow = () => ({ key: SUP, title: 'Lead', activity: 'stopped', running: true, open: true, lastUserAt: clock });

  /* ── What counts as active ── */
  {
    const ids = Array.from({ length: 8 }, (_, i) => id(i));
    const cx = [keys.keyOf('codex', 'Idle01'), keys.keyOf('codex', 'Recent01')];
    const rows = [supRow(), closed(ids[0], 3 * HOUR, { open: true }), closed(ids[1], 3 * HOUR, { activity: 'working' }),
      closed(ids[2], 3 * HOUR, { plan: asking }), closed(ids[3], 3 * HOUR, { work: [{ key: 'job:1', running: true, why: '' }] }),
      closed(ids[4], 30 * 60000), closed(ids[5], 2 * HOUR), closed(ids[6], 3 * HOUR), closed(ids[7], 9 * HOUR),
      closed(cx[0], 2.5 * HOUR), closed(cx[1], 10 * 60000)];
    const w = world('sup-active', rows);
    try {
      table.setManaged(SUP, ids.slice(0, 7).concat(cx), {}, { dir: w.dir, title: 'Lead', now: clock - 2 * HOUR });
      await w.svc.pass();
      eq([activeOf(w).slice().sort(), w.svc.roomOf(SUP)], [ids.slice(0, 5).concat(cx[1]).sort(), [ids[6], cx[0], ids[5]]],
        'open, working, asking in its plan, running its own background work and active in the last hour are active, a Codex conversation '
          + 'active 10 minutes ago too; the closed ones idle for hours are not, a Codex one alike, and the longest idle of them comes first');
      eq(w.svc.panel.tick(SUP, ids[7], true).outcome, 'ticked', 'a conversation idle for 9 hours is ticked');
      eq(activeOf(w).includes(ids[7]), true, 'and is active for the hour after it joined');
    } finally { w.svc.dispose(); }
  }

  /* ── 100 inactive Codex conversations and New conversations: the supervisor still opens one ── */
  {
    const cxs = Array.from({ length: 100 }, (_, i) => keys.keyOf('codex', `Thread${String(i).padStart(3, '0')}`));
    const rows = [supRow()].concat(cxs.map((k, i) => closed(k, 2 * HOUR + i * 1000)));
    const w = world('sup-inactive', rows);
    try {
      table.setManaged(SUP, cxs, {}, { dir: w.dir, title: 'Lead', now: clock - 3 * HOUR });
      w.svc.panel.setSwitch(SUP, 'new', true);
      clock += 1000;
      await w.svc.pass();
      const o1 = await w.open();
      eq([o1 && o1.outcome, w.opened.length, o1 && o1.ticked, !!(o1 && o1.madeRoom), w.list().length, activeOf(w).length],
        ['submitted', 1, true, false, 101, 1],
        'with 100 inactive conversations on the list, the supervisor opens one and it is ticked, taking no one\'s place: 101 on the list, 1 active');
      clock += 1000;
      const late = crypto.randomUUID();
      rows.push({ key: late, title: 'Started later', activity: 'stopped', running: true, open: true, createdAt: clock, lastActiveAt: clock });
      await w.svc.pass();
      eq([w.list().includes(late), w.list().length], [true, 102], 'and New conversations takes the next new one in');

      /* ── 100 active ── */
      for (const r of rows) if (cxs.includes(r.key)) r.open = true;
      clock += 1000;
      await w.svc.pass();
      eq([w.list().length, activeOf(w).length], [102, 102],
        'conversations already on the list that become active again stay on it, and the active ones can then be more than 100');
      const o2 = await w.open();
      const why = (o2 && o2.reason) || '';
      /* --drop and supervise_manage's drop need the user's own request, so the way to make room is the user's. */
      eq([o2 && o2.outcome, w.opened.length, /has 100 active conversations/.test(why), /open, at work, waiting for the user/.test(why),
        /so first ask the user to untick one in the Supervisor panel, or wait until one is no longer active$/.test(why), /--drop|op drop/.test(why)],
      ['refused', 1, true, true, true, false], 'with 100 active ones, --open is refused, saying what counts as active and that the user makes room, not the supervisor');
      const other = crypto.randomUUID();
      rows.push({ key: other, title: 'Another', activity: 'stopped', running: true, open: true, createdAt: 0, lastActiveAt: clock });
      clock += 1000;
      await w.svc.pass();
      const take = w.svc.list(SUP, 'take', other);
      const tick = w.svc.panel.tick(SUP, other, true);
      eq([take.outcome, /has 100 active conversations/.test(take.reason), /; ask the user to untick one in the Supervisor panel first, or wait until one is no longer active$/.test(take.reason),
        tick.outcome, /has 100 active conversations/.test(tick.reason || ''), w.list().includes(other)],
      ['refused', true, true, 'full', true, false], '--take and a tick in the panel are refused the same way, --take saying that the user makes room');
      const later = crypto.randomUUID();
      rows.push({ key: later, title: 'Started later still', activity: 'stopped', running: true, open: true, createdAt: clock, lastActiveAt: clock });
      await w.svc.pass();
      eq(w.list().includes(later), false, 'and New conversations does not take one in');
      eq(/100 active conversations/.test(fullFor(w)), true, 'fullFor() gives the reason the panel and the relay use');
    } finally { w.svc.dispose(); }
  }

  /* ── 1000 on the list: the inactive one idle longest makes room ── */
  {
    const many = Array.from({ length: 1000 }, (_, i) => id(1000 + i));
    /* The first is idle longest of all but asks the user a question in its plan, so it is active; the second is next. */
    const rows = [supRow()].concat(many.map((k, i) => closed(k, 2 * HOUR + (1000 - i) * 60000, i === 0 ? { plan: asking } : {})));
    const w = world('sup-thousand', rows);
    try {
      table.setManaged(SUP, many, {}, { dir: w.dir, title: 'Lead', now: clock - 3 * HOUR });
      await w.svc.pass();
      eq([w.list().length, activeOf(w).length], [1000, 1], 'a list holds 1000 conversations');
      const fresh = id(5000);
      rows.push(closed(fresh, 0, { open: true }));
      await w.svc.pass();
      const r = w.svc.panel.tick(SUP, fresh, true);
      eq([r.outcome, r.unticked, w.list().length, w.list().includes(fresh), w.list().includes(many[0])], ['ticked', many[1], 1000, true, true],
        'past 1000 the inactive conversation idle longest leaves to make room; an active one idle longer stays');
    } finally { w.svc.dispose(); }
  }

  /* ── Moving conversations to another list ── */
  {
    const T = id(7000), M1 = id(7001), M2 = id(7002);
    const its = Array.from({ length: 100 }, (_, i) => id(7100 + i));
    const rows = [supRow(), { key: T, title: 'Target', activity: 'stopped', running: true, open: true, lastUserAt: clock },
      closed(M1, 0, { open: true, running: true }), closed(M2, 0, { open: true, running: true })].concat(its.map((k, i) => closed(k, 2 * HOUR + i * 1000)));
    const w = world('sup-move', rows);
    const move = (ids) => w.ask({ action: 'transfer', to: T, ids, named: ids, text: '', saidAt: clock - 60000,
      call: { tool: 'steward-relay.py', text: '', to: T, ids: ids.join(' '), auto: false } });
    try {
      table.setManaged(SUP, [M1, M2], {}, { dir: w.dir, title: 'Lead', now: clock - 3 * HOUR });
      await w.svc.pass();
      table.setManaged(T, its, {}, { dir: w.dir, title: 'Target', now: clock - 3 * HOUR });
      await w.svc.pass();
      const r1 = await move([M1]);
      const moved = ((r1 && r1.results) || []).find((x) => x.key === M1) || {};
      eq([r1 && r1.outcome, moved.outcome, (table.read(w.dir)[T] || { manages: [] }).manages.length, /unticked to make room/.test((r1 && r1.targetLine) || '')],
        ['submitted', 'moved', 101, false], 'a move to a list of 100 inactive conversations unticks none of them');
      for (const r of rows) if (its.includes(r.key)) r.open = true;
      clock += 1000;
      await w.svc.pass();
      const r2 = await move([M2]);
      const refused = ((r2 && r2.results) || []).find((x) => x.key === M2) || {};
      eq([refused.outcome, /has 100 active conversations already/.test(refused.reason || '')], ['refused', true], 'one to a list with 100 active ones is refused, saying so');
    } finally { w.svc.dispose(); }
  }

  /* ── Select all past the limit ── */
  {
    const ids = Array.from({ length: 99 }, (_, i) => id(8000 + i)), extra = [id(8100), id(8101), id(8102)];
    const rows = [supRow()].concat(ids.concat(extra).map((k) => closed(k, 0, { open: true, running: true })));
    const w = world('sup-select-all', rows);
    try {
      table.setManaged(SUP, ids, {}, { dir: w.dir, title: 'Lead', now: clock - 3 * HOUR });
      await w.svc.pass();
      const r = await w.svc.panel.selectAll(SUP, extra);
      eq([r.outcome, r.left, w.list().length, w.list().includes(extra[0]), /100 active conversations/.test(r.reason)], ['full', 2, 100, true, true],
        'Select all ticks what fits under the limit of active conversations and says how many it left out');
    } finally { w.svc.dispose(); }
  }
};
