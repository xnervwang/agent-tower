// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A supervisor is told of each turn's end, as Codex's own extension tells of each turn/completed, also of a turn that
 * started and ended between two passes of the notices (src/supervisors/notices.js `endedAt`): with a stand-in session
 * table, the end of a short turn the supervisor's message started is told once, once the stop has held, also when its
 * end time is read a pass late; one that ends with background work left is told at once; a turn seen working is told once, however late its end time comes,
 * while one seen working before the message and stamped as ended well before it is not; and a
 * conversation first seen with an end time tells nothing. The conversation host takes the end times from its
 * conversations' turnEnd events (src/supervisors/turn-ends.js, src/agent-host/host-supervisors.js), not from the
 * turnEnd a refused message resolves with; a window takes them from what the windows report of their sources'
 * conversations (src/attention.js, their lastReplyAt; src/supervisors/window.js).
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');

const SUP = 'codex:01a20000-0000-7000-8000-0000000005a1';
const M = 'codex:01a20000-0000-7000-8000-0000000005b2';

module.exports = async ({ eq, tmp, root, wait }) => {
  const service = require(path.join(root, 'src', 'supervisors', 'service.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  let clock = 1.8e12;
  const worlds = [];
  const world = (name) => {
    const dir = tmp(`short-turn-${name}`);
    const w = { dir, delivered: [], sessions: [] };
    w.add = (key, over = {}) => { w.sessions = w.sessions.filter((c) => c.key !== key).concat([Object.assign({ key, title: key, activity: 'stopped', open: true, running: true }, over)]); };
    w.svc = service.create({ dir, pid: process.pid, noticeBatchMs: 0, now: () => clock, sessions: () => w.sessions, actsFor: (k) => k === SUP,
      deliver: async (k, text) => { w.delivered.push([k, text]); return { outcome: 'submitted', reason: '' }; },
      rename: async () => ({ outcome: 'done', reason: '' }), close: async () => ({ outcome: 'closed', reason: '' }),
      resume: async () => ({ outcome: 'opened', reason: '', opened: true }), open: async () => ({ outcome: 'submitted', reason: '' }),
      setModel: async () => ({ outcome: 'set', reason: '' }), draft: async () => ({ outcome: 'drafted', reason: '' }), archive: async () => [],
      confirm: async () => true });
    worlds.push(w);
    w.add(SUP, { title: 'Lead' });
    w.add(M, { title: 'Budget', endedAt: clock - 600000 });
    table.setManaged(SUP, [M], { [M]: 'Budget' }, { dir, title: 'Lead', now: 1 });
    return w;
  };
  /* The supervisor's message to M, carried out, which makes it the one whose turn's end it is told of. */
  const relay = async (w) => {
    const id = crypto.randomUUID();
    const term = table.state(w.dir).leads[M].term;
    fs.mkdirSync(path.join(w.dir, 'relay'), { recursive: true });
    fs.writeFileSync(path.join(w.dir, 'relay', `${id}.v4.json`), JSON.stringify({ id, action: 'send', to: M, text: 'Check the totals.', at: clock, seq: 1,
      steward: SUP, term, caller: SUP, via: 'tool', call: { tool: 'supervise_relay', text: 'Check the totals.', to: M, action: 'send', asked: false } }));
    await w.svc.take();
    return JSON.parse(fs.readFileSync(path.join(w.dir, 'relay', `${id}.result.json`), 'utf8')).outcome;
  };
  const ends = (w) => w.delivered.filter(([k, t]) => k === SUP && /finished its turn/.test(t));
  const pass = async (w, ms) => { clock += ms; await w.svc.pass(); };

  try {
    /* ── A turn shorter than a pass ── */
    {
      const w = world('short');
      await pass(w, 1000);
      eq(await relay(w), 'submitted', 'the supervisor\'s message reaches the conversation');
      await pass(w, 3000);
      /* The turn ran and ended between two passes: no pass saw it working. */
      w.add(M, { title: 'Budget', endedAt: clock + 500, lastActiveAt: clock + 500 });
      await pass(w, 3000);
      eq(ends(w).length, 1, "the end of a turn that started and ended between two passes is told, as Codex's own extension tells of each turn's end");
      eq(/"Budget" \(codex:01a20000-0000-7000-8000-0000000005b2\) finished its turn/.test(ends(w)[0] ? ends(w)[0][1] : ''), true, 'naming the conversation');
      await pass(w, 61000);
      await pass(w, 3000);
      eq(ends(w).length, 1, 'and told once');
    }

    /* ── One whose end has not held for the stable time by the next pass ── */
    {
      const w = world('held');
      await pass(w, 1000);
      await relay(w);
      await pass(w, 3000);
      w.add(M, { title: 'Budget', endedAt: clock + 2500, lastActiveAt: clock + 2500 });
      await pass(w, 3000);
      eq(ends(w).length, 0, 'a stop half a second old is not told yet: a queued message may start the next turn');
      await pass(w, 3000);
      eq(ends(w).length, 1, 'it is told at the next pass, once the stop has held');
    }

    /* ── One whose end time comes a pass after it stopped ── */
    {
      const w = world('late');
      await pass(w, 1000);
      await relay(w);
      await pass(w, 3000);
      const endedAt = clock + 500;
      await pass(w, 3000);
      w.add(M, { title: 'Budget', endedAt, lastActiveAt: endedAt });
      await pass(w, 3000);
      eq(ends(w).length, 1, 'a short turn whose end time is read only at a later pass is told then');
    }

    /* ── Background work left running ── */
    {
      const w = world('background');
      await pass(w, 1000);
      await relay(w);
      await pass(w, 3000);
      w.add(M, { title: 'Budget', activity: 'background', endedAt: clock + 2900, lastActiveAt: clock + 2900 });
      await pass(w, 3000);
      eq(ends(w).length, 1, 'a short turn that left background work running is told at once, as one seen working is');
    }

    /* ── A turn seen working, whose end time comes late ── */
    {
      const w = world('seen');
      await pass(w, 1000);
      await relay(w);
      w.add(M, { title: 'Budget', activity: 'working' });
      await pass(w, 3000);
      const endedAt = clock + 1000;
      w.add(M, { title: 'Budget', activity: 'stopped' });
      await pass(w, 3000);
      await pass(w, 3000);
      eq(ends(w).length, 1, 'a turn seen working is told when it stops');
      w.add(M, { title: 'Budget', activity: 'stopped', endedAt });
      await pass(w, 61000);
      await pass(w, 3000);
      eq(ends(w).length, 1, 'and not again when its end time is read later');
    }

    /* ── A turn seen working before the message, whose end is stamped well before it ── */
    {
      const w = world('before');
      await pass(w, 1000);
      w.add(M, { title: 'Budget', activity: 'working' });
      await pass(w, 3000);
      const endedAt = clock + 1000;
      await pass(w, 30000);
      await relay(w);
      w.add(M, { title: 'Budget', activity: 'stopped', endedAt, lastActiveAt: endedAt });
      await pass(w, 3000);
      await pass(w, 3000);
      eq(ends(w).length, 0, "a turn seen working before the supervisor's message and stamped as ended well before it is not told as the turn the message started");
    }

    /* ── Seen first with an end time ── */
    {
      const w = world('first');
      w.add(M, { title: 'Budget', endedAt: clock + 500 });
      await pass(w, 3000);
      await relay(w);
      await pass(w, 3000);
      await pass(w, 3000);
      eq(ends(w).length, 0, 'a conversation first seen with an end time tells nothing of it');
    }
  } finally {
    for (const w of worlds.splice(0)) w.svc.dispose();
  }

  /* ── The conversation host: the end times come from its conversations' turnEnd events ── */
  {
    const { createTurnEnds } = require(path.join(root, 'src', 'supervisors', 'turn-ends.js'));
    const { createHostSupervisors } = require(path.join(root, 'src', 'agent-host', 'host-supervisors.js'));
    const listeners = new Set();
    let t = 5000;
    const ends = createTurnEnds({ onEvent: (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; }, now: () => t });
    const fire = (key, ev) => { for (const fn of [...listeners]) fn({ key, ev }); };
    fire('codex:a', { type: 'turnEnd', turnId: 'turn-1', reason: 'endTurn', at: 1 });
    t = 6000;
    fire('codex:b', { type: 'turnEnd', turnId: '', reason: 'error', at: 2 });
    fire('codex:a', { type: 'text', delta: 'x' });
    const rows = ends.annotate([{ sessionId: 'a', endedAt: 0 }, { sessionId: 'b' }], (r) => `codex:${r.sessionId}`);
    eq(rows.map((r) => r.endedAt), [5000, undefined], 'a turn counts by a turnEnd that names it, at the time it was heard; the turnEnd a refused message resolves with does not');
    ends.dispose();
    eq(listeners.size, 0, 'and it stops listening when disposed');

    const shared = tmp('short-turn-host');
    const hostListeners = new Set();
    const sid = '01a20000-0000-7000-8000-0000000005c3';
    const api = {
      onEvent: (fn) => { hostListeners.add(fn); return { dispose: () => hostListeners.delete(fn) }; },
      sessions: () => [{ key: `codex:${sid}`, sourceId: 'codex', sessionId: sid, engine: 'codex', title: 'Budget', activity: 'stopped', running: true, open: true }],
      hostKeyOf: (sourceId, sessionId) => `codex:${sessionId}`, engineOfSource: (s) => (s === 'codex' ? 'codex' : ''), record: () => null,
      deliver: async () => ({ outcome: 'submitted' }), handle: () => ({ dispose() {} }), windowAction: async () => ({ outcome: 'noWindow' }),
    };
    /* Each change told at the next pass, as a window that wrote a batch of 0 minutes leaves it (notice-batch.js):
       batching is 64zb's subject. */
    require(path.join(root, 'src', 'supervisors', 'notice-batch.js')).write(path.join(shared, 'supervisors'), 0);
    const hs = createHostSupervisors(api, { checks: { confirm: async () => true, forget() {} }, engines: ['codex'], shared, now: () => 7000, passMs: 1e9 });
    await hs.start();
    for (const fn of [...hostListeners]) fn({ key: `codex:${sid}`, id: sid, engine: 'codex', seq: 3, ev: { type: 'turnEnd', turnId: 'turn-9', reason: 'endTurn', at: 1 } });
    hs.service().refresh();
    const got = hs.service().sessions().find((c) => c.key === `codex:${sid}`);
    eq(got && got.endedAt, 7000, "the host's session table gives each conversation's latest turn end from its events");
    await hs.stop();
    hs.dispose();
    eq(hostListeners.size, 0, 'and the host stops listening once it is disposed');
  }

  /* ── A window: the end times come from the conversations its sources list ── */
  {
    let views = null;
    const b = boot(root, tmp, { config: { 'agentTower.notifications.enabled': false, 'agentTower.supervisors.noticeBatchMinutes': 0 },
      views: (host, o) => { views = require(path.join(root, 'src', 'views.js')).create(host, o); return views; },
      viewOptions: { listWaitMs: 40, refreshMs: 1e9, attentionWarmupMs: 0, attentionBatchMs: 10 } });
    const X1 = 'Sup0005', X2 = 'Conv0006';
    b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['supervise', 'messages', 'shows'],
      listConversations: async () => [
        { sessionId: X1, title: 'Lead', cwd: '/w', lastActiveAt: 1000, running: true, state: 'idle', activity: 'stopped' },
        { sessionId: X2, title: 'Budget', cwd: '/w', lastActiveAt: 1000, lastReplyAt: 4321, running: true, state: 'unread', activity: 'stopped', unseen: true }],
      shows: () => true, canDeliver: () => true, deliverAnswer: async () => ({ outcome: 'submitted' }), madeRequest: () => true });
    const listen = b.api.onDidChangeAllConversations(() => {});
    const svcOf = () => { const s = views && views._parts.supervisors(); return s && s.service(); };
    const rowOf = () => { const svc = svcOf(); if (svc) svc.refresh(); return svc ? svc.sessions().find((c) => c.key === `codex:${X2}`) : null; };
    for (let i = 0; i < 200 && !(rowOf() && rowOf().endedAt); i++) await wait(20);
    const row = rowOf();
    eq(row && row.endedAt, 4321, "a window's session table gives a conversation's latest turn end as the windows report its source's lastReplyAt");
    listen.dispose();
    b.close();
  }
};
