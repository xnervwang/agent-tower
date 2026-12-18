// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation that has had no message yet in the conversation host (host.js unspoken), as New Conversation starts
 * one in a window: while a window shows it, the host lists it as a new conversation (module-api.js sessions() and
 * state.json `empty`); once no window shows it, it is in none of the host's lists of the user's conversations, though
 * the host still has it open (alive.js has()); its first message lists it as any other. A conversation with messages
 * is listed with no window, as before. A supervisor's message, carried out or refused, starts no conversation.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const modules = H('modules.js');
  const { createAlive } = H('alive.js');
  const sourceIds = require(path.join(root, 'src', 'source-ids.js'));
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 8000, step = 25) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  const base = tmp('host-empty');
  const shared = tmp('shared-empty');
  const d = dirs(base);
  const fake = createFakeEngine();
  let api = null, mods = null;
  const make = modules.create({ engines: ['opencode'], shared, confirmMs: 3000, pollMs: 50, passMs: 150, claimLaterMs: 0, verifyMs: 4000, messagePollMs: 100, log: () => {} });
  const host = createHost({ d, version: 't', log: () => {}, idleHostMs: 60000, actionMs: 1000,
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }),
    modules: [(a) => { api = a; mods = make(a); return mods; }], runsUnasked: () => false });
  await host.listen();
  const window = () => remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { opencode: { channels: () => [], storageDir: base } } });
  const sid = sourceIds.opencodeId();
  const stateRow = (id) => { const live = H('state.js').readStates(d.instances).find((x) => x && x.pid === process.pid); return live ? live.conversations[`opencode:${id}`] || null : null; };
  const alive = createAlive({ instancesDir: d.instances, everyMs: 0 });
  const tableRow = (id) => api.sessions().find((r) => r.sessionId === id) || null;

  /* ── Shown by a window: a new conversation ── */
  const w = window();
  const c = await w.createSession(base, {});
  await c.history();
  const id = c.id;
  const shownRow = await until(() => { const s = stateRow(id); return s && s.attached === 1 ? s : null; });
  const r1 = tableRow(id);
  eq([r1 && r1.empty, r1 && r1.shown, r1 && r1.title, shownRow && shownRow.empty, (alive.list().find((x) => x.sessionId === id) || {}).empty],
    [true, true, '', true, true], 'a new conversation a window shows, with no message yet, is listed as one that is empty: in the session table and the state file');

  /* ── Its tab closed before its first message: in no list, still open in the host ── */
  c.dispose();
  const leftRow = await until(() => { const s = stateRow(id); return s && s.attached === 0 ? s : null; });
  eq([tableRow(id), leftRow && leftRow.empty, alive.has(sid, id), host.records.has(`opencode:${id}`)], [null, true, true, true],
    'closed before its first message, it leaves the session table; the state file marks it empty with no window, and the host still has it open');
  const listed = alive.list().find((x) => x.sessionId === id);
  eq([!!listed, listed && listed.empty, listed && listed.attached], [true, true, 0], 'alive.js still names it, empty and shown nowhere, for the lists to leave out');

  /* ── Its first message lists it, also with no window ── */
  const w2 = window();
  const again = await w2.session(id);
  await again.history();
  await again.send('first');
  again.dispose();
  await until(() => { const s = stateRow(id); return s && s.attached === 0 && s.empty === undefined; });
  const r2 = tableRow(id);
  eq([!!r2, r2 && r2.empty, r2 && r2.shown, (stateRow(id) || {}).empty], [true, undefined, false, undefined],
    'once it has had a message it is listed with no window showing it, and is no longer empty');

  /* ── One opened with a history of messages is listed with no window ── */
  fake.records.set('ses_withhistory1', { cwd: base, title: 'Old one', events: [{ type: 'userMessage', text: 'hi', at: 1 }, { type: 'turnEnd', turnId: 't', reason: 'end', at: 2 }] });
  const old = await api.open('ses_withhistory1');
  await until(() => stateRow('ses_withhistory1'));
  const r3 = tableRow('ses_withhistory1');
  eq([old && old.key, !!r3, r3 && r3.empty, (stateRow('ses_withhistory1') || {}).empty], ['opencode:ses_withhistory1', true, undefined, undefined],
    'a conversation opened from a history with messages is listed though no window shows it');

  /* ── A supervisor's message, carried out or refused, starts no conversation ── */
  const S = (await api.create(base, {})).id, C = (await api.create(base, {})).id;
  for (const x of [S, C]) await api.send(`opencode:${x}`, 'hello');
  const kS = `${sid}:${S}`, kC = `${sid}:${C}`;
  const link = remote.connectWindow({ dirs: d, version: 't', reconnectMs: 100 });
  await link.module('modules.run', { on: true });
  await until(() => mods.supervisors.service());
  const svc = mods.supervisors.service();
  await link.module('supervisors.panel', { op: 'tick', args: [kS, kC, true] });
  link.dispose();
  await until(() => api.windows() === 0);
  const relayCall = (to, text) => `call ${JSON.stringify({ name: 'supervise_relay', input: { to, text, action: 'send', asked: false } })}`;
  const writeRelay = (to, text) => {
    const rid = crypto.randomUUID();
    const term = svc.state().leads[to] ? svc.state().leads[to].term : 0;
    fs.writeFileSync(path.join(svc.dir, 'relay', `${rid}.v4.json`), JSON.stringify({ id: rid, action: 'send', to, text, at: Date.now(), seq: 1, steward: kS, term, caller: kS, via: 'tool',
      call: { tool: 'supervise_relay', text, to, action: 'send', asked: false } }));
    return rid;
  };
  const resultOf = async (rid) => {
    const f = path.join(svc.dir, 'relay', `${rid}.result.json`);
    await until(() => fs.existsSync(f));
    try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return null; }
  };
  const before = [...host.records.keys()].sort();
  await api.send(`opencode:${S}`, relayCall(kC, 'Run the checks.'));
  const sent = await resultOf(writeRelay(kC, 'Run the checks.'));
  const refused = await resultOf(writeRelay(kC, 'Never called for.'));
  const gone = `${sid}:ses_notopenanywhere1`;
  await api.send(`opencode:${S}`, relayCall(gone, 'To nobody.'));
  const nowhere = await resultOf(writeRelay(gone, 'To nobody.'));
  await wait(300);
  eq([sent && sent.outcome, refused && refused.outcome, nowhere && nowhere.outcome !== 'submitted', [...host.records.keys()].sort()], ['submitted', 'refused', true, before],
    "a supervisor's message carried out, one refused and one to a conversation no one has open start no new conversation in the host");

  await w.dispose();
  await w2.dispose();
  await host.close({});
};
