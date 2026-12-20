// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A supervisor is told of the end of a turn that answered with quiet replies only (a dash or [[quiet]] after its last
 * tool call), as of any other turn that stops; the conversation stays read. Such a turn leaves lastReplyAt where it
 * was, and its source says when it ended in `quietAt`.
 *
 *   - The core keeps a conversation's quietAt (src/sources.js). Each window writes it into its report of a conversation
 *     and reads back the newest value any window has reported (src/attention.js). A stopped conversation with nothing
 *     unread that the window does not show stays out of its report, and the quiet turn is not announced to the user.
 *   - A window's session table takes a turn's end as the later of the reported lastReplyAt and quietAt, and the
 *     conversation host's quietAt for one whose agent goes on there (src/supervisors/window.js, src/agent-host/alive.js).
 *   - So in a window, a quiet turn that the supervisor's message started and that ran between two passes is told to the
 *     supervisor, as a turn that said something is, and the conversation stays read. In the conversation host, turnEnd
 *     reports a quiet turn's end like any other turn's (src/supervisors/turn-ends.js).
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');

const CX = '01a20000-0000-7000-8000-0000000009a1';
const CC = 'c1a0d000-1111-4222-8333-4444000009a2';

module.exports = async ({ eq, tmp, root, wait }) => {
  const until = async (fn, tries = 250) => { for (let i = 0; i < tries && !(await fn()); i++) await wait(20); return fn(); };
  const conv = (sessionId, over = {}) => Object.assign({ sessionId, title: sessionId, cwd: '/w', state: 'idle', activity: 'stopped', unseen: false,
    running: true, lastActiveAt: 4321, lastReplyAt: 4321 }, over);

  /* ── The core and the windows' reports ── */
  {
    const sources = require(path.join(root, 'src', 'sources.js'));
    const got = sources.conversations([conv('q1', { quietAt: 9876 }), conv('q2'), conv('q3', { quietAt: 'soon' })]);
    eq(got.map((c) => c.quietAt), [9876, undefined, undefined], "the core keeps a conversation's quietAt when it is a time");

    const attention = require(path.join(root, 'src', 'attention.js'));
    const lists = [{ sourceId: 'codex', label: 'Codex', conversations: [conv('shown', { quietAt: 9876 }), conv('away', { quietAt: 9876 }),
      conv('said', { state: 'unread', unseen: true, lastReplyAt: 9000, lastActiveAt: 9000 })] }];
    const items = attention.itemsOf(lists, (it) => it.sessionId === 'shown');
    eq(items.map((it) => [it.sessionId, it.here === true, it.quietAt || 0, it.lastReplyAt]).sort(), [['said', false, 0, 9000], ['shown', true, 9876, 4321]],
      "a window's report of a conversation it shows carries its quietAt; a stopped one with nothing unread that it does not show stays out");

    const dir = tmp('quiet-attention');
    const now = Date.now();
    const write = (name, list) => fs.writeFileSync(path.join(dir, name), JSON.stringify({ format: attention.FORMAT, at: now, items: list }));
    write('w1-0000000a.json', items);
    write('w2-0000000b.json', attention.itemsOf([{ sourceId: 'codex', label: 'Codex', conversations: [conv('shown', { quietAt: 9900 })] }], () => true));
    const it = attention.readAll(dir, now).merged.get(attention.keyOf('codex', 'shown'));
    eq(it && [it.quietAt, it.lastReplyAt, it.unseen, it.kind], [9900, 4321, false, ''],
      'reading the reports, the newest quietAt is kept, the last reply stays the one that said something, and there is nothing to announce');
  }

  /* ── A window's session table ── */
  {
    let views = null;
    const b = boot(root, tmp, { config: { 'agentTower.notifications.enabled': false, 'agentTower.supervisors.noticeBatchMinutes': 0 },
      views: (host, o) => { views = require(path.join(root, 'src', 'views.js')).create(host, o); return views; },
      viewOptions: { listWaitMs: 40, refreshMs: 1e9, attentionWarmupMs: 0, attentionBatchMs: 10 } });
    b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['supervise', 'messages', 'shows'],
      listConversations: async () => [conv('Sup0007', { title: 'Lead' }), conv('Conv0008', { title: 'Budget', quietAt: 9876 })],
      shows: () => true, canDeliver: () => true, deliverAnswer: async () => ({ outcome: 'submitted' }), madeRequest: () => true });
    const listen = b.api.onDidChangeAllConversations(() => {});
    const rowOf = () => { const s = views && views._parts.supervisors().service(); if (s) s.refresh(); return s ? s.sessions().find((c) => c.key === 'codex:Conv0008') : null; };
    await until(() => rowOf() && rowOf().endedAt >= 4321);
    await until(() => rowOf() && rowOf().endedAt === 9876, 100);
    const row = rowOf();
    eq(row && [row.endedAt, row.unseen], [9876, false], "a window's session table gives the end of a quiet turn as the windows report its quietAt, and the conversation stays read");
    listen.dispose();
    b.close();
  }

  /* ── One whose agent goes on in the conversation host with no window showing it ── */
  {
    const { createAlive } = require(path.join(root, 'src', 'agent-host', 'alive.js'));
    const { dirs } = require(path.join(root, 'src', 'agent-host', 'dirs.js'));
    const base = tmp('quiet-host-home');
    const instances = dirs(base).instances;
    const state = (conversations) => {
      fs.mkdirSync(path.join(instances, 'live'), { recursive: true });
      fs.writeFileSync(path.join(instances, 'live', 'state.json'), JSON.stringify({ format: 1, instanceId: 'live', pid: process.pid, version: '0', protocol: 1, startedAt: 100, at: 100, conversations }));
    };
    const hostRow = (engine, id, extra) => ({ [`${engine}:${id}`]: Object.assign({ engine, id, state: 'stopped', title: `T ${id.slice(-4)}`, cwd: '/w', attached: 0, lastActiveAt: 5, lastReplyAt: 4321 }, extra) });
    state({ ...hostRow('codex', CX, { quietAt: 9876 }), ...hostRow('claude', CC, { quietAt: 9877 }) });
    eq(createAlive({ instancesDir: instances }).list().map((r) => [r.engine, r.lastReplyAt, r.quietAt]).sort(), [['claude', 4321, 9877], ['codex', 4321, 9876]],
      "the host's state file read for a window gives each conversation's quietAt");

    const was = process.env.AGENT_TOWER_HOST_HOME;
    process.env.AGENT_TOWER_HOST_HOME = base;
    let views = null;
    const b = boot(root, tmp, { config: { 'agentTower.notifications.enabled': false, 'agentTower.supervisors.noticeBatchMinutes': 0 },
      views: (host, o) => { views = require(path.join(root, 'src', 'views.js')).create(host, o); return views; },
      viewOptions: { listWaitMs: 40, refreshMs: 1e9, attentionWarmupMs: 0, attentionBatchMs: 10 } });
    try {
      /* The Codex one is also in a source's list, as a stopped conversation with a plan is; the Claude Code one only in the
         host's file. */
      b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['supervise', 'messages', 'shows'],
        listConversations: async () => [conv('Sup0009', { title: 'Lead' }), conv(CX, { title: 'Budget', running: false })],
        shows: (x) => x === 'Sup0009', canDeliver: () => true, deliverAnswer: async () => ({ outcome: 'submitted' }), madeRequest: () => true });
      const listen = b.api.onDidChangeAllConversations(() => {});
      const keys = require(path.join(root, 'src', 'supervisors', 'keys.js'));
      const endsOf = () => {
        const s = views && views._parts.supervisors().service();
        if (s) s.refresh();
        const at = (k) => { const c = s ? s.sessions().find((x) => x.key === k) : null; return c ? Number(c.endedAt) || 0 : -1; };
        return [at(keys.keyOf('codex', CX)), at(keys.keyOf('claude-code', CC))];
      };
      await until(() => endsOf().every((v) => v >= 0));
      await until(() => endsOf()[0] === 9876 && endsOf()[1] === 9877, 100);
      eq(endsOf(), [9876, 9877], "a window's session table gives the end of a quiet turn the conversation host ran with no window, whether or not a source lists the conversation");
      listen.dispose();
    } finally {
      b.close();
      if (was === undefined) delete process.env.AGENT_TOWER_HOST_HOME; else process.env.AGENT_TOWER_HOST_HOME = was;
    }
  }

  /* ── In a window, the supervisor is told; the conversation stays read ── */
  const told = async (name, after) => {
    let views = null;
    const b = boot(root, tmp, { config: { 'agentTower.notifications.enabled': false, 'agentTower.supervisors.noticeBatchMinutes': 0 },
      views: (host, o) => { views = require(path.join(root, 'src', 'views.js')).create(host, o); return views; },
      viewOptions: { listWaitMs: 40, refreshMs: 1e9, attentionWarmupMs: 0, attentionBatchMs: 10 } });
    const fake = require(path.join(root, 'test', 'fake-vscode.js'));
    const changed = new fake.EventEmitter();
    const SUP = `Sup00${name}`, M = `Conv00${name}`, SK = `codex:${SUP}`, MK = `codex:${M}`;
    let m = conv(M, { title: 'Budget' });
    const delivered = [];
    b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['supervise', 'messages', 'shows'],
      listConversations: async () => [conv(SUP, { title: 'Lead' }), m], onDidChangeConversations: changed.event,
      shows: () => true, canDeliver: () => true, madeRequest: () => true,
      deliverAnswer: async (id, text) => { delivered.push([id, text]); return { outcome: 'submitted' }; } });
    const listen = b.api.onDidChangeAllConversations(() => {});
    try {
      const svcOf = () => views && views._parts.supervisors() && views._parts.supervisors().service();
      await until(() => svcOf() && svcOf().sessions().length === 2);
      const svc = svcOf();
      const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
      table.setManaged(SK, [MK], { [MK]: 'Budget' }, { dir: svc.dir, title: 'Lead', now: Date.now() });
      await svc.pass();
      const id = crypto.randomUUID();
      const term = table.state(svc.dir).leads[MK].term;
      fs.writeFileSync(path.join(svc.dir, 'relay', `${id}.v4.json`), JSON.stringify({ id, action: 'send', to: MK, text: 'Check the totals.', at: Date.now(), seq: 1,
        steward: SK, term, caller: SK, via: 'tool', call: { tool: 'supervise_relay', text: 'Check the totals.', to: MK, action: 'send', asked: false } }));
      await svc.take();
      await until(() => fs.existsSync(path.join(svc.dir, 'relay', `${id}.result.json`)));
      const outcome = JSON.parse(fs.readFileSync(path.join(svc.dir, 'relay', `${id}.result.json`), 'utf8')).outcome;
      await svc.pass();
      /* Its turn ran and ended between two passes, its end long enough ago to have held. */
      m = after(Date.now() - 2500);
      changed.fire();
      const notice = () => delivered.find(([to, text]) => to === SUP && /finished its turn/.test(text));
      await until(async () => { await svc.pass(); return !!notice(); }, 150);
      const row = svc.sessions().find((c) => c.key === MK);
      const reported = views._parts.needs.all().find((x) => x.sessionId === M);
      return { outcome, notice: notice() ? notice()[1] : '', unseen: !!(row && row.unseen), kind: reported ? reported.kind : null };
    } finally {
      listen.dispose();
      b.close();
    }
  };
  {
    const q = await told('31', (at) => conv(`Conv0031`, { title: 'Budget', quietAt: at }));
    eq(q.outcome, 'submitted', "the supervisor's message reaches the conversation");
    eq(/"Budget" \(codex:Conv0031\) finished its turn/.test(q.notice), true,
      'in a window, the end of a turn that answered [[quiet]] only, which ran between two passes, is told to the supervisor whose message started it');
    eq([q.unseen, q.kind], [false, ''], 'and the conversation stays read: no unread reply in the session table, nothing for the windows to announce');
    const s = await told('32', (at) => conv(`Conv0032`, { title: 'Budget', state: 'unread', unseen: true, lastReplyAt: at, lastActiveAt: at }));
    eq(/"Budget" \(codex:Conv0032\) finished its turn/.test(s.notice), true, 'a turn that said something is told as before');
    eq(s.unseen, true, 'and its reply is unread as before');
  }

  /* ── The conversation host ── */
  {
    const { createTurnEnds } = require(path.join(root, 'src', 'supervisors', 'turn-ends.js'));
    const listeners = new Set();
    const ends = createTurnEnds({ onEvent: (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; }, now: () => 7000 });
    const fire = (ev) => { for (const fn of [...listeners]) fn({ key: `codex:${CX}`, ev }); };
    fire({ type: 'turnStart', turnId: 'turn-1' });
    fire({ type: 'text', delta: '[[quiet]]' });
    fire({ type: 'turnEnd', turnId: 'turn-1', reason: 'endTurn', at: 6000 });
    const rows = ends.annotate([{ sessionId: CX, endedAt: 4321 }], (r) => `codex:${r.sessionId}`);
    eq(rows[0].endedAt, 7000, "in the conversation host, turnEnd reports a quiet turn's end like any other turn's");
    ends.dispose();
  }
};
