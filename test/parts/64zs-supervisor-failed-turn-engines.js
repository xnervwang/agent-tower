// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the notice of a failed turn (src/supervisors/notices.js `failed`) learns that a conversation's latest turn ended
 * with an error: the session table's `failed`, { at, error }, the first line of the error's message, from the
 * conversation's events (src/supervisors/turn-ends.js createFailedTurns). A Claude Code, a Codex and an OpenCode turn
 * that fails, as each engine's mapper ends it, gives it in every place that keeps a session table: the conversation
 * host's own (createTurnEnds annotate), its state file read by a window (src/agent-host/host.js, alive.js), a window's
 * from its chat pages' events (src/views.js, src/supervisors/window-events.js) and from another window's attention file
 * (src/attention.js). A later turn's start or end without an error clears it, and the turnEnd a refused message
 * resolves with, which names no turn, changes nothing.
 */
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');

const S = '5b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';

module.exports = async ({ eq, tmp, root, wait }) => {
  const { createTurnEnds, createFailedTurns } = require(path.join(root, 'src', 'supervisors', 'turn-ends.js'));
  const turnEvents = (evs) => evs.filter((e) => e && (e.type === 'turnStart' || e.type === 'turnEnd'));

  /* ── Each engine's failed turn, as its mapper ends it ── */
  const engines = [];
  {
    const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
    const m = M.createMapper({ now: () => 1000, durable: () => [] });
    m.feed({ type: 'system', subtype: 'init', session_id: S, model: 'claude-x', permissionMode: 'default', tools: ['Bash'] });
    const evs = [...(m.startTurn('t1') || []), ...m.feed({ type: 'result', subtype: 'error_during_execution', is_error: true, stop_reason: null, terminal_reason: 'api_error',
      api_error_status: 529, errors: ['API Error: 529 Overloaded\nThe server is busy.'], total_cost_usd: 0, usage: {}, session_id: S })];
    engines.push({ name: 'Claude Code', events: turnEvents(evs), first: 'API Error: 529 Overloaded' });
  }
  {
    const M = require(path.join(root, 'src', 'engines', 'codex', 'mapper.js'));
    const evs = [];
    const m = M.createLiveMapper((ev) => evs.push(ev), { now: () => 1000 });
    m.handle('turn/started', { threadId: 'th', turn: { id: 'ct1' } });
    m.handle('turn/completed', { threadId: 'th', turn: { id: 'ct1', status: 'failed', error: { message: 'stream disconnected before completion: request timed out',
      codexErrorInfo: { responseStreamDisconnected: { httpStatusCode: null } }, additionalDetails: 'idle timeout waiting for SSE' } } });
    engines.push({ name: 'Codex', events: turnEvents(evs), first: 'stream disconnected before completion: request timed out' });
  }
  {
    const M = require(path.join(root, 'chat', 'src', 'opencode', 'mapper.js'));
    const m = M.createMapper({ now: () => 1000 });
    const evs = [...m.begin('ot1', 'Port the lexer.', 1000), ...m.end(null, { message: 'Authentication required: provider authentication required\nRun opencode auth login.', code: -32000 })];
    engines.push({ name: 'OpenCode', events: turnEvents(evs), first: 'Authentication required: provider authentication required' });
  }
  for (const e of engines) {
    const end = e.events.find((x) => x.type === 'turnEnd');
    eq(!!end && [end.reason, !!end.turnId, String(end.error && end.error.message).split('\n')[0]], ['error', true, e.first], `${e.name}'s mapper ends a failed turn with its error`);
  }

  /* ── The conversation host's own session table ── */
  {
    const listeners = new Set();
    let clock = 5000;
    const ends = createTurnEnds({ onEvent: (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; }, now: () => clock });
    const fire = (key, ev) => { for (const fn of [...listeners]) fn({ key, ev }); };
    const row = (key) => ends.annotate([{ key }], (r) => r.key)[0];
    for (const e of engines) {
      for (const ev of e.events) fire(e.name, ev);
      const r = row(e.name);
      eq([r.failed, r.endedAt], [{ at: 5000, error: e.first }, 5000], `the conversation host's session table has a ${e.name} turn that failed, with the first line of its error, as it heard it end`);
    }
    fire('Codex', { type: 'turnEnd', turnId: '', reason: 'error', at: 1, error: { kind: 'badRequest', message: 'refused' } });
    eq(row('Codex').failed, { at: 5000, error: engines[1].first }, 'the turnEnd of a refused message, which names no turn, changes nothing');
    clock = 9000;
    fire('Codex', { type: 'turnStart', turnId: 'ct2', at: 9000 });
    eq(row('Codex').failed, undefined, 'a turn that starts after it clears it');
    fire('OpenCode', { type: 'turnEnd', turnId: 'ot2', reason: 'endTurn', at: 9000 });
    eq([row('OpenCode').failed, row('OpenCode').endedAt], [undefined, 9000], 'and so does a later turn that ends without an error');
    fire('Claude Code', { type: 'turnEnd', turnId: 't2', reason: 'aborted', at: 9000 });
    eq(row('Claude Code').failed, undefined, 'or that the user stopped');
    ends.dispose();

    const f = createFailedTurns({ now: () => 7 });
    f.event('k', { type: 'turnEnd', turnId: 'x', reason: 'error', error: { kind: 'exited', message: '\n\n  Claude Code exited with code 1  \nstderr…' } });
    eq(f.of('k'), { at: 7, error: 'Claude Code exited with code 1' }, 'the first line of the message that is not blank, trimmed');
    f.event('k', { type: 'turnEnd', turnId: 'y', reason: 'error', error: { kind: 'throttled' } });
    eq(f.of('k').error, 'throttled', "an error with no message is named by its kind");
  }

  /* ── The conversation host's state file, which a window reads ── */
  {
    const H = (file) => require(path.join(root, 'src', 'agent-host', file));
    const { dirs } = H('dirs.js');
    const { createHost } = H('host.js');
    const remote = H('remote.js');
    const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
    const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
    const until = async (fn, ms = 8000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return v; await wait(20); } };
    const base = tmp('host-failed');
    const d = dirs(base);
    const fake = createFakeEngine();
    let api = null;
    const host = createHost({ d, version: 't', log: () => {}, idleHostMs: 60000, runsUnasked: () => false,
      makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }),
      modules: [(a) => { api = a; return { dispose() {} }; }] });
    eq(await host.listen(), { listening: true }, 'the host listens');
    const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { opencode: { channels: () => [] , storageDir: base } } });
    await w.listSessions();
    await w.dispose();
    await until(() => api.windows() === 0);
    const rowOf = (id) => {
      try {
        const file = fs.readdirSync(d.instances).map((n) => path.join(d.instances, n, 'state.json')).find((x) => fs.existsSync(x));
        return JSON.parse(fs.readFileSync(file, 'utf8')).conversations[`opencode:${id}`] || null;
      } catch (_) { return null; }
    };
    try {
      const { createAlive } = H('alive.js');
      for (const e of engines) {
        const A = (await api.create(base, {})).id;
        await api.send(`opencode:${A}`, 'first');
        await until(() => { const r = rowOf(A); return r && r.state === 'stopped'; });
        for (const ev of e.events) fake.emitTo(A, Object.assign({}, ev, { at: Date.now() }));
        const r = await until(() => { const x = rowOf(A); return x && x.failed ? x : null; }, 3000);
        eq(r && r.failed && r.failed.error, e.first, `the host's state file says a ${e.name} turn failed, with the first line of its error`);
        const listed = createAlive({ instancesDir: d.instances }).list().find((x) => x.sessionId === A);
        eq(listed && listed.failed && listed.failed.error, e.first, 'and a window reads it there');
        fake.emitTo(A, { type: 'turnStart', turnId: 'again', at: Date.now() });
        fake.emitTo(A, { type: 'turnEnd', turnId: 'again', reason: 'endTurn', at: Date.now() });
        const cleared = await until(() => { const x = rowOf(A); return x && !x.failed ? x : null; }, 3000);
        eq(!!cleared, true, `and no longer once a later turn ends without an error (${e.name})`);
      }
    } finally { await host.close({}); }
  }

  /* ── A window's session table ── */
  const LEAD = 'Sup0065', LK = `codex:${LEAD}`;
  const ids = engines.map((e, i) => `Conv006${i}`);
  const conv = (sessionId, over = {}) => Object.assign({ sessionId, title: sessionId, cwd: '/w', state: 'idle', activity: 'stopped', unseen: false,
    running: true, lastActiveAt: 4321, lastReplyAt: 4321 }, over);
  const inWindow = async (body) => {
    let views = null;
    const b = boot(root, tmp, { config: { 'agentTower.notifications.enabled': false },
      views: (host, o) => { views = require(path.join(root, 'src', 'views.js')).create(host, o); return views; },
      viewOptions: { listWaitMs: 40, refreshMs: 1e9, attentionWarmupMs: 0, attentionBatchMs: 10 } });
    const fakeVscode = require(path.join(root, 'test', 'fake-vscode.js'));
    const changed = new fakeVscode.EventEmitter();
    b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['supervise', 'messages', 'shows'],
      listConversations: async () => [conv(LEAD, { title: 'Lead' }), ...ids.map((id) => conv(id, { title: `Build ${id.slice(-1)}` }))], onDidChangeConversations: changed.event,
      shows: () => true, canDeliver: () => true, madeRequest: () => true, deliverAnswer: async () => ({ outcome: 'submitted' }) });
    const listen = b.api.onDidChangeAllConversations(() => {});
    const until = async (fn, tries = 250) => { for (let i = 0; i < tries && !(await fn()); i++) await wait(20); return fn(); };
    try {
      const svcOf = () => views && views._parts.supervisors() && views._parts.supervisors().service();
      await until(() => svcOf() && svcOf().sessions().length === 1 + ids.length);
      const svc = svcOf();
      const rowOf = (id) => { svc.refresh(); return svc.sessions().find((c) => c.key === `codex:${id}`) || {}; };
      return await body({ b, rowOf, until, changed });
    } finally {
      listen.dispose();
      b.close();
    }
  };
  /* Of conversations this window's chat pages run, from their events. */
  await inWindow(async ({ b, rowOf, until, changed }) => {
    const windowEvents = require(path.join(root, 'src', 'supervisors', 'window-events.js'));
    engines.forEach((e, i) => { for (const ev of e.events) windowEvents.emit({ key: `codex:${ids[i]}`, ev }); });
    engines.forEach((e, i) => {
      const f = rowOf(ids[i]).failed;
      eq(!!f && [f.error, f.at > 0], [e.first, true], `a window's session table has a ${e.name} turn its chat page heard fail, with the first line of its error`);
    });
    changed.fire();
    const attention = require(path.join(root, 'src', 'attention.js'));
    const reported = await until(() => {
      const all = attention.readAll(path.join(b.home, attention.ATTENTION_DIR), Date.now()).merged;
      const got = ids.map((id) => all.get(attention.keyOf('codex', id)));
      return got.every((it) => it && it.failed) ? got : null;
    });
    eq(reported && reported.map((it) => it.failed.error), engines.map((e) => e.first), "and the window's attention file carries them for the other windows");
    /* A turn that starts changes the conversation's row in the list, which writes the window's report again. */
    windowEvents.emit({ key: `codex:${ids[0]}`, ev: { type: 'turnStart', turnId: 'next', at: Date.now() } });
    changed.fire();
    await until(() => rowOf(ids[0]).failed === undefined);
    eq([rowOf(ids[0]).failed, !!rowOf(ids[1]).failed], [undefined, true], 'a turn that starts after it clears it once the window has written its report again; the others keep theirs');
  });
  /* Of a conversation another window's chat pages run, from that window's attention file. */
  await inWindow(async ({ b, rowOf }) => {
    const attention = require(path.join(root, 'src', 'attention.js'));
    const at = Date.now();
    const items = attention.itemsOf([{ sourceId: 'codex', label: 'Codex', conversations: [conv(ids[2], { failed: { at, error: engines[2].first } })] }], () => true);
    fs.writeFileSync(path.join(b.home, attention.ATTENTION_DIR, 'w9-0000000d.json'), JSON.stringify({ format: attention.FORMAT, at, items }));
    eq(rowOf(ids[2]).failed, { at, error: engines[2].first }, "a window's session table has what another window's chat pages heard fail");
  });
  /* Of a conversation the host runs, from its state file. */
  {
    const { dirs } = require(path.join(root, 'src', 'agent-host', 'dirs.js'));
    const base = tmp('failed-host-home');
    const instances = dirs(base).instances;
    fs.mkdirSync(path.join(instances, 'live'), { recursive: true });
    fs.writeFileSync(path.join(instances, 'live', 'state.json'), JSON.stringify({ format: 1, instanceId: 'live', pid: process.pid, version: '0', protocol: 1, startedAt: 100, at: 100,
      conversations: { [`codex:${ids[1]}`]: { engine: 'codex', id: ids[1], state: 'stopped', title: 'Build 1', cwd: '/w', attached: 0, lastActiveAt: 5,
        failed: { at: 6000, error: engines[1].first } } } }));
    const was = process.env.AGENT_TOWER_HOST_HOME;
    process.env.AGENT_TOWER_HOST_HOME = base;
    try {
      await inWindow(async ({ rowOf, until }) => {
        await until(() => !!rowOf(ids[1]).failed);
        eq(rowOf(ids[1]).failed, { at: 6000, error: engines[1].first }, "a window's session table has what the conversation host heard fail of a conversation it runs");
      });
    } finally { if (was === undefined) delete process.env.AGENT_TOWER_HOST_HOME; else process.env.AGENT_TOWER_HOST_HOME = was; }
  }
};
