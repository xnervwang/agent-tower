// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation that has had no message yet in the conversation host (host.js unspoken), as New Conversation starts
 * one in a window: while a window shows it, the host lists it as a new conversation (module-api.js sessions() and
 * state.json `empty`); once no window shows it, the host closes it (host.js leftUnspoken), and neither its state file
 * nor alive.js names it; opened again, its first message lists it as any other. A conversation with messages is listed
 * with no window. A supervisor's message, carried out or refused, starts no conversation. One that a window's entry
 * beside the supervisors' table names as made ahead for its chat sidebar's empty view is out of the host's
 * supervisors' table until its first message.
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
    [true, true, '', true, true], 'a new conversation shown in a window, with no message yet, is listed as empty in the session table and the state file');

  /* ── Its tab closed before its first message: closed in the host ── */
  c.dispose();
  const closed = await until(() => !host.records.has(`opencode:${id}`));
  await until(() => !stateRow(id));
  eq([!!closed, stateRow(id), alive.has(sid, id), (tableRow(id) || {}).open === true], [true, null, false, false],
    'closed before its first message, the host closes it: the state file and alive.js no longer name it, and the session table has no open row of it');

  /* ── Its first message ── */
  const w2 = window();
  const again = await w2.session(id);
  await again.history();
  await again.send('first');
  again.dispose();
  await until(() => { const s = stateRow(id); return s && s.attached === 0 && s.empty === undefined; });
  const r2 = tableRow(id);
  eq([!!r2, r2 && r2.empty, r2 && r2.shown, (stateRow(id) || {}).empty], [true, undefined, false, undefined],
    'once it has had a message it is listed with no window showing it, and is no longer empty');

  /* ── Opened with a history ── */
  fake.records.set('ses_withhistory1', { cwd: base, title: 'Old one', events: [{ type: 'userMessage', text: 'hi', at: 1 }, { type: 'turnEnd', turnId: 't', reason: 'end', at: 2 }] });
  const old = await api.open('ses_withhistory1');
  await until(() => stateRow('ses_withhistory1'));
  const r3 = tableRow('ses_withhistory1');
  eq([old && old.key, !!r3, r3 && r3.empty, (stateRow('ses_withhistory1') || {}).empty], ['opencode:ses_withhistory1', true, undefined, undefined],
    'a conversation with a history is listed with no window');

  /* ── Supervisor messages ── */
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
    "no supervisor message starts a new conversation in the host: not one carried out, one refused, or one to a conversation no one has open");

  /* ── One a window's chat sidebar made ahead for its empty view, which that window's entry beside the table names
     (`ahead`): out of the host's supervisors' table, so that All does not take it in, until its first message ── */
  {
    const windowEntries = require(path.join(root, 'chat', 'src', 'shared', 'window-entries.js'));
    const { ownDomain } = require(path.join(root, 'chat', 'src', 'claude-workplan', 'pythons.js'));
    const w3 = window();
    const spare = await w3.createSession(base, {});
    await spare.history();
    const kSpare = `${sid}:${spare.id}`;
    const link2 = remote.connectWindow({ dirs: d, version: 't', reconnectMs: 100 });
    await link2.module('modules.run', { on: true });
    await until(() => mods.supervisors.service());
    const hostSvc = mods.supervisors.service();
    const has = () => hostSvc.sessions().some((c) => c.key === kSpare);
    eq(await until(() => { hostSvc.refresh(); return has(); }), true, "a new conversation a window shows is in the host's supervisors' table");
    windowEntries.publisher(hostSvc.dir, () => ({ name: 'Sidebar window', folders: [base], sessions: [], ahead: [kSpare] }), { pid: process.ppid, domain: ownDomain() })();
    eq(await until(() => { hostSvc.refresh(); return !has(); }), true, "once that window's entry names it as made ahead for its sidebar's empty view, the host's table leaves it out");
    await link2.module('supervisors.panel', { op: 'setSwitch', args: [kS, 'all', true] });
    const managed = () => (hostSvc.state().table[kS] || { manages: [] }).manages;
    await wait(600);
    eq(managed().includes(kSpare), false, 'and All does not take it in');
    await spare.send('first');
    eq(await until(() => { hostSvc.refresh(); return has(); }), true, 'its first message lists it again, though the entry still names it');
    eq(await until(() => managed().includes(kSpare)), true, 'and All takes it in');
    await link2.module('supervisors.panel', { op: 'setSwitch', args: [kS, 'all', false] });
    spare.dispose();
    link2.dispose();
    await w3.dispose();
  }

  await w.dispose();
  await w2.dispose();
  await host.close({});
};
