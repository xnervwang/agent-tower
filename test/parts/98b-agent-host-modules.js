// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the conversation host gives its modules (src/agent-host/module-api.js) and the window actions
 * (src/agent-host/window-actions.js), with the fake engine of test/fake-host-engine.js in a host started in this
 * process: the session table, a new conversation, a message handed over or held back while the conversation waits, the
 * events, a rename and a model change; a window action with no window, with a window that cannot do it and one that
 * can, the window that shows the conversation asked first; a module answering a window's request.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ ok, bad, eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const sourceIds = require(path.join(root, 'src', 'source-ids.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  const base = tmp('host-modules');
  const d = dirs(base);
  const fake = createFakeEngine();
  let api = null;
  let unasked = false;
  const host = createHost({ d, version: 't', log: () => {}, idleHostMs: 60000, actionMs: 400,
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }),
    modules: [(a) => { api = a; return { dispose() {} }; }], runsUnasked: () => unasked });
  eq(await host.listen(), { listening: true }, 'the host listens');
  eq(typeof (api && api.sessions), 'function', 'a module gets the module calls');
  /* The chat backend configures the host; until then it has no engines. */
  const chatWindow = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { opencode: { channels: () => [], storageDir: base } } });
  await chatWindow.listSessions();

  /* ── The session table ── */
  const made = await api.create(base, {});
  const id = made.id;
  const sid = sourceIds.opencodeId();
  eq([made.key, made.engine], [`opencode:${id}`, 'opencode'], 'create() opens a new conversation in the host');
  /* A conversation no window shows that has had no message yet is not one of the user's: the table leaves it out, and
     the state file marks it empty for the windows' lists (src/agent-host/alive.js). Its first message lists it. */
  const stateRow = () => { const live = H('state.js').readStates(d.instances).find((x) => x && x.pid === process.pid); return live ? live.conversations[`opencode:${id}`] : null; };
  eq([api.sessions().some((r) => r.sessionId === id), (await until(() => stateRow())) && stateRow().empty], [false, true],
    'a new conversation with no message and no window is left out of the session table, and is empty in the state file');
  const firstSeen = [];
  const firstSub = api.onEvent((e) => { if (e.id === id) firstSeen.push(e.ev.type); });
  await api.send(`opencode:${id}`, 'first');
  await until(() => firstSeen.includes('turnEnd'));
  firstSub.dispose();
  eq([api.sessions().some((r) => r.sessionId === id && r.empty !== true), await until(() => stateRow() && stateRow().empty === undefined)], [true, true],
    'its first message puts it in the table, no longer empty, and the state file says so');
  let rows = api.sessions();
  const row = rows.find((r) => r.sessionId === id);
  eq(row && [row.key, row.sourceId, row.open, row.running, row.shown, row.supervises, row.activity], [`${sid}:${id}`, sid, true, true, false, true, 'stopped'],
    "its row is keyed with OpenCode's source id in use, open and running in the host, shown by no window");
  eq(!!row && path.basename(row.plan) === `${id}.json` && path.isAbsolute(row.plan), true, 'the row names its plan file');
  eq([api.hostKeyOf(sid, id), api.sessionKeyOf(`opencode:${id}`)], [`opencode:${id}`, `${sid}:${id}`], 'keys go between the host and the session table');
  fake.records.set('ses_listed01', { cwd: base, title: 'listed', events: [] });
  await api.relist();
  rows = api.sessions();
  const listed = rows.find((r) => r.sessionId === 'ses_listed01');
  eq(listed && [listed.open, listed.running, listed.activity, listed.title], [false, false, 'stopped', 'listed'], 'a conversation the host does not have open comes from the list, stopped');

  /* ── Handing over a message ── */
  const seen = [];
  const sub = api.onEvent((e) => { if (e.id === id) seen.push(e.ev); });
  eq(await api.deliver(`opencode:${id}`, 'hello'), { outcome: 'submitted', reason: '' }, 'deliver() hands a message to an idle conversation at once');
  await until(() => seen.some((e) => e.type === 'turnEnd'));
  eq(seen.filter((e) => e.type === 'userMessage').map((e) => e.text), ['hello'], 'the conversation took it as the next message');
  const asking = api.send(`opencode:${id}`, 'ask');
  await until(() => api.record(`opencode:${id}`).status === 'waiting');
  const held = await api.deliver(`opencode:${id}`, 'later');
  eq([held.outcome, held.waiting, /approve bash/.test(held.reason)], ['notReceived', true, true], 'deliver() holds a message back while the conversation waits for an approval, saying so');
  eq(api.sessions().find((r) => r.sessionId === id).waitingFor, { kind: 'permission', tool: 'bash' }, 'the table says what it waits for');
  const rec = host.records.get(`opencode:${id}`);
  for (const ev of rec.ring.all()) if (ev.type === 'permission') rec.conv.respondPermission(ev.requestId, 'allowOnce');
  await asking;
  eq((await api.deliver('opencode:ses_nothere', 'x')).outcome, 'notReceived', 'deliver() to a conversation the host does not have open is not received');
  sub.dispose();

  /* ── Events, rename, model ── */
  const all = api.events(`opencode:${id}`, 0);
  eq([all.full, all.events[0].type], [true, 'turnStart'], 'events(key, 0) gives every event so far');
  const tail = api.events(`opencode:${id}`, all.seq - 1);
  eq([tail.full, tail.events.length, tail.events[0].seq], [false, 1, all.seq], 'events(key, n) gives those after n');
  eq(api.events('opencode:ses_nothere', 0), null, 'and null for a conversation the host does not have open');
  eq(await api.rename(`opencode:${id}`, '  a  new   name '), { outcome: 'done', reason: '' }, 'rename() renames through the engine');
  eq(fake.records.get(id).title, 'a new name', 'with the spaces of the title folded');
  const m = await api.setModel(`opencode:${id}`, { model: 'fake/model' });
  eq([m.outcome, m.model, m.from.model], ['unchanged', 'fake/model', 'fake/model'], 'setModel() answers unchanged for the model the conversation uses already');
  eq((await api.setModel(`opencode:${id}`, { model: 'nope' })).outcome, 'refused', 'and refuses one it does not');

  /* ── Window actions ── */
  eq((await api.windowAction('close', { sessionId: id })).outcome, 'noWindow', 'a window action with no window connected answers noWindow');
  const asked = [];
  const w1 = remote.connectWindow({ dirs: d, version: 't', reconnectMs: 100, actions: {
    close: (args) => { asked.push(['w1', args.sessionId]); return { outcome: 'notHere' }; },
  } });
  const w2 = remote.connectWindow({ dirs: d, version: 't', reconnectMs: 100, actions: {
    close: (args) => { asked.push(['w2', args.sessionId]); return { outcome: 'closed', reason: '' }; },
    reveal: () => new Promise(() => {}),
  } });
  eq([await w1.running(), await w2.running()], [true, true], 'two windows connect without starting anything');
  eq(await api.windowAction('close', { sessionId: id }), { outcome: 'closed', reason: '' }, 'a window that cannot do it says notHere and the next one does it');
  eq(asked, [['w1', id], ['w2', id]], 'the windows are asked one at a time');
  eq((await api.windowAction('reveal', { sessionId: id })).outcome, 'noWindow', "a window that does not answer in time counts as not there");
  eq((await api.windowAction('archive', {})).outcome, 'noWindow', 'nor does a name no window takes');
  /* The window attached to the conversation is asked first. */
  const shown = await chatWindow.session(id);
  await shown.history();
  const w3 = remote.connectWindow({ dirs: d, version: 't', reconnectMs: 100, actions: { draft: () => ({ outcome: 'drafted', who: 'w3' }) } });
  await w3.running();
  const conns = [...host.records.get(`opencode:${id}`).clients];
  eq(conns.length, 1, 'the chat window is attached to the conversation');
  conns[0].actions = ['draft'];
  let viaChat = 0;
  const chatSock = conns[0].sock;
  const origWrite = chatSock.write.bind(chatSock);
  chatSock.write = (line, ...rest) => { if (String(line).includes('"windowAction"')) viaChat++; return origWrite(line, ...rest); };
  const dr = await api.windowAction('draft', { sessionId: id }, { key: `opencode:${id}` });
  eq([viaChat, dr.outcome], [1, 'drafted'], 'the window attached to the conversation is asked first');
  chatSock.write = origWrite;
  /* With a list of tests, the windows each names are asked in its order, and the answer says whose window gave it. */
  {
    const { createWindowActions } = require(path.join(root, 'src', 'agent-host', 'window-actions.js'));
    const order = [];
    const wins = ['a', 'b', 'c', 'd'].map((name) => ({ name, actions: ['draft'] }));
    const answers = { a: 'notHere', b: 'notHere', c: 'drafted', d: 'drafted' };
    const wa = createWindowActions({ conns: () => wins, send: (c, msg) => { order.push(c.name); setImmediate(() => wa.answer(c, { id: msg.params.id, result: { outcome: answers[c.name] } })); return true; } });
    const got = await wa.run('draft', {}, { prefer: [(c) => c.name === 'c', (c) => c.name === 'b'] });
    eq([order, got], [['c'], { outcome: 'drafted', tier: 0 }], 'the windows the first test names are asked first');
    order.length = 0;
    answers.c = 'notHere';
    eq([await wa.run('draft', {}, { prefer: [(c) => c.name === 'c', (c) => c.name === 'b'] }), order], [{ outcome: 'drafted', tier: -1 }, ['c', 'b', 'a', 'd']],
      'then those the second names, then the others in the order they connected, and the answer says none of the tests named the one that gave it');
    order.length = 0;
    eq([await wa.run('draft', {}, { prefer: (c) => c.name === 'd' }), order], [{ outcome: 'drafted' }, ['d']], 'a single test gives the answer as the window gave it');
  }

  /* A message from another conversation goes to the conversation as it came, also where it runs tools without asking:
     no window is asked to put it in a message box. */
  {
    const line = require(path.join(root, 'src', 'message-line.js'));
    const body = line.compose({ title: 'Other', sourceId: sid, sessionId: 'ses_other001', text: 'hi there' });
    eq((await api.deliver(`opencode:${id}`, body)).outcome, 'submitted', 'a message to one that asks before running tools is sent');
    await until(() => api.record(`opencode:${id}`).status === 'idle');
    unasked = true;
    conns[0].actions = ['deliver'];
    const got = [];
    const wd = remote.connectWindow({ dirs: d, version: 't', reconnectMs: 100, actions: { deliver: (args) => { got.push(args.text === body); return { outcome: 'drafted', reason: '' }; } } });
    await wd.running();
    conns[0].actions = [];
    eq([(await api.deliver(`opencode:${id}`, body)).outcome, got], ['submitted', []],
      'so is one to a conversation that runs tools without asking, with a window that could put it in a box, which is not asked');
    await until(() => api.record(`opencode:${id}`).status === 'idle');
    wd.dispose();
    unasked = false;
  }

  /* ── A module answers a window ── */
  const h = api.handle('echo', (args, from) => ({ args, pid: from.pid }));
  eq(await w1.module('echo', { a: 1 }), { args: { a: 1 }, pid: process.pid }, "a window's module request gets the module's answer");
  h.dispose();
  let refused = '';
  try { await w1.module('echo', null); } catch (e) { refused = e.code; }
  eq(refused, 'unsupported', 'a request no module answers is refused');

  /* ── The environment of the window that has a folder open ── */
  {
    const inner = path.join(base, 'proj', 'sub');
    eq(api.windowEnvFor(inner), null, 'before a window names its folders, no window has a folder open');
    await chatWindow.listSessions({ folders: [path.join(base, 'proj')] });
    const w = api.windowEnvFor(inner);
    eq([w && w.folder, !!(w && w.env && typeof w.env.PATH === 'string'), api.windowEnvFor(path.join(tmp('host-elsewhere'), 'x')), api.windowEnvFor('relative/path')],
      [path.join(base, 'proj'), true, null, null], 'the window whose folder holds it gives its environment; for another folder, none');
  }

  for (const w of [w1, w2, w3]) w.dispose();
  await chatWindow.dispose();
  await host.close({});
  ok('the host closed');
  if (fs.existsSync(d.socket) && process.platform !== 'win32') bad('the entry is left behind');
};
