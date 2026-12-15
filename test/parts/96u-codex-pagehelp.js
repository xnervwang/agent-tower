// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex conversation gives the chat page for two of its drawings, against the stand-in app-server with
 * test/fake-codex/pagehelp.js and test/fake-codex/modes.js: the questions Codex leaves in a reply (each with its id,
 * title and options; the conversation waiting for the answer once the turn is over, live and when it is opened again,
 * and a listed conversation waiting for it), and where the context window Codex works with comes from (the
 * contextWindow setting, config.toml or Codex's own default) with the full window it is.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = [path.join(root, 'test', 'fake-codex', 'pagehelp.js'), path.join(root, 'test', 'fake-codex', 'modes.js')].join(path.delimiter);
  const F = require(path.join(root, 'test', 'fake-codex', 'pagehelp.js'));
  const { createEngine } = require(path.join(dir, 'index.js'));
  const { NOTICE_HEAD } = require(path.join(dir, 'conversation.js'));
  const log = path.join(tmp('codex-pagehelp-log'), 'requests.jsonl');
  const state = path.join(tmp('codex-pagehelp-state'), 'state.json');
  const file = path.join(tmp('codex-pagehelp-fake'), 'fake.json');
  const requests = (method) => readJsonLines(log)
    .filter((r) => r.method === method).map((r) => r.params);
  const until = async (fn) => { for (let i = 0; i < 500 && !fn(); i++) await wait(10); return fn(); };
  const given = (d) => fs.writeFileSync(file, JSON.stringify(d));
  const section = async (name, d, fn) => {
    fs.writeFileSync(state, '{}'); fs.writeFileSync(log, ''); given(d);
    try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); }
  };
  const watch = (conv) => { const evs = []; conv.on((ev) => evs.push(ev)); return evs; };
  const engineWith = (opts = {}) => createEngine({ listReuseMs: 0,  storageDir: opts.storageDir, codexSettings: opts.settings ? () => opts.settings : undefined, pendingCheckMs: 50,
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log, FAKE_MODES_STATE: state, FAKE_PAGEHELP_FILE: file } }],
    env: process.env });
  const ASKS = { questions: [{ id: 'q0', title: 'Which database?', options: ['Postgres', 'SQLite'] }, { id: 'q1', title: 'Name the table.', options: [] }] };
  const asksOf = (evs) => evs.filter((e) => e.type === 'other' && e.kind === 'agentMessage');
  const texts = (evs) => evs.filter((e) => e.type === 'text').map((e) => e.delta).join('|');
  const waitingOf = (c) => [c.status, c.waitingKind, c.turnRunning];
  const ids = (n) => `01a2bbbb-0000-7000-8000-${String(n).padStart(12, '0')}`;

  await section('questions in a reply, live', {}, async () => {
    const engine = engineWith();
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      const evs = watch(conv);
      const end = await conv.send('questions');
      /* Each row as it stands last: it comes again, with its id, when how it is answered changes. */
      const asked = [...new Map(asksOf(evs).map((e) => [e.id, e])).values()];
      eq(asksOf(evs).map((e) => [e.answer, e.status]), [['turn', 'running'], ['message', 'done']],
        'the questions are asked of the turn while it runs, and left to the next message once it has ended without an answer');
      const plain = ({ itemId, ...rest }) => rest;
      eq([asked.map((e) => plain(e.detail)), asked.map((e) => /^ask-turn-/.test(e.detail.itemId))], [[ASKS], [true]],
        'the questions Codex left in its reply come with an id, the title and the options of each one, and the id of their message');
      eq(asked.map((e) => e.text), ['Which database?\n- Postgres\n- SQLite\n\nName the table.'], 'with the text that lists them');
      eq(texts(evs), 'I asked which database to use.', 'and only the reply proper is reply text: the questions are not given as text again');
      eq(end && end.waitingFor, 'question', 'the turn\'s end says the conversation waits for the answer to them');
      eq(waitingOf(conv), ['waiting', 'question', false], 'the conversation waits for a question with no turn running');
      eq(await until(() => evs.some((e) => e.type === 'pending')), true, 'what keeps it open is still told once the turn is over, as for an idle conversation');

      const told = await conv.sendNotice(`${NOTICE_HEAD} a command ended.`);
      eq((told || {}).waitingFor, 'question', 'a notice of the engine\'s is not the user\'s answer: the turn it starts ends still waiting');
      eq(waitingOf(conv), ['waiting', 'question', false], 'and the conversation still waits');

      const next = conv.send('count');
      eq(waitingOf(conv), ['idle', '', false], 'the user\'s next message ends the wait at once');
      const end2 = await next;
      eq([end2 && end2.waitingFor, conv.status, conv.waitingKind], [undefined, 'idle', ''], 'and the turn it starts ends with nothing to wait for');
      conv.dispose();

      const steered = await engine.createSession('/w', { model: 'codex/gpt-test' });
      const end3 = await steered.send('questions steered');
      eq([end3 && end3.waitingFor, steered.status], [undefined, 'idle'], 'a message of the user\'s that came after the questions in the same turn answered them');
      steered.dispose();
    } finally { await engine.dispose(); }
  });

  const T1 = ids(1);
  const T2 = ids(2);
  const asking = (id) => ({ id, items: [F.userItem(`u-${id}`, 'Set up the store.'), F.asksItem(`a-${id}`), { type: 'agentMessage', id: `m-${id}`, text: 'I asked which database to use.', phase: 'final_answer' }] });
  const answered = (id) => ({ id, items: [F.userItem(`u-${id}`, 'Postgres'), { type: 'agentMessage', id: `m-${id}`, text: 'Using Postgres.' }] });
  const notice = (id) => ({ id, items: [F.userItem(`u-${id}`, `${NOTICE_HEAD} a command ended.`), { type: 'agentMessage', id: `m-${id}`, text: 'Noted.' }] });

  await section('questions in a reply, opened again', { threads: { [T1]: [asking('ta'), notice('tn')], [T2]: [asking('tb'), answered('tc')] } }, async () => {
    const engine = engineWith();
    try {
      const conv = await engine.session(T1, { cwd: '/w' });
      const evs = await conv.history();
      eq(asksOf(evs).map((e) => e.detail), [{ itemId: 'a-ta', ...ASKS }], 'a replay gives the questions with the same fields');
      eq(texts(evs), 'I asked which database to use.|Noted.', 'and does not give them as reply text');
      eq(evs.filter((e) => e.type === 'turnEnd').map((e) => e.waitingFor), ['question', 'question'],
        'each turn\'s end from the questions on says the conversation waits for the answer, a notice\'s turn too');
      eq(waitingOf(conv), ['waiting', 'question', false], 'and the conversation opened again waits for it');
      conv.dispose();

      const other = await engine.session(T2, { cwd: '/w' });
      const evs2 = await other.history();
      eq(evs2.filter((e) => e.type === 'turnEnd').map((e) => e.waitingFor), ['question', undefined], 'questions answered by a later message wait no longer');
      eq(waitingOf(other), ['idle', '', false], 'so that conversation does not wait');
      other.dispose();
    } finally { await engine.dispose(); }
  });

  const L = [ids(11), ids(12), ids(13), ids(14), ids(15)];
  const row = (id, updatedAt, more = {}) => ({ id, updatedAt, name: `Row ${id.slice(-2)}`, status: { type: 'idle' }, ...more });
  await section('a listed conversation waiting for the answer to questions', {
    list: [row(L[0], 100), row(L[1], 100), row(L[2], 100, { status: { type: 'active', activeFlags: [] } }), row(L[3], 100), row(L[4], 100)],
    threads: { [L[0]]: [answered('l0'), asking('l1')], [L[1]]: [asking('l2'), answered('l3')], [L[2]]: [asking('l4')], [L[3]]: [asking('l5'), notice('l6')], [L[4]]: [answered('l7')] },
  }, async () => {
    const engine = engineWith();
    try {
      const pick = (rows) => L.map((id) => { const r = rows.find((x) => x.id === id) || {}; return [r.status, r.waitingFor]; });
      eq(pick(await engine.listSessions({})), [['waiting', { kind: 'question' }], ['idle', undefined], ['working', undefined], ['waiting', { kind: 'question' }], ['idle', undefined]],
        'a conversation whose last questions have had no message of the user\'s since is listed waiting for a question, the first time it is listed');
      const read = () => requests('thread/items/list').map((p) => p.threadId).sort();
      eq(read(), [L[0], L[1], L[3], L[4]].sort(), 'each idle conversation\'s newest items are read once, an active one\'s not at all');
      eq(requests('thread/items/list').map((p) => [p.limit <= 50, p.sortDirection]), [[true, 'desc'], [true, 'desc'], [true, 'desc'], [true, 'desc']],
        'newest first and a page at a time, never the whole record');
      await engine.listSessions({});
      eq(read().length, 4, 'a conversation not changed since is not read again');

      given({ list: [row(L[0], 100), row(L[1], 200), row(L[2], 100, { status: { type: 'active', activeFlags: [] } }), row(L[3], 100), row(L[4], 100)],
        threads: { [L[0]]: [answered('l0'), asking('l1')], [L[1]]: [asking('l2'), answered('l3'), asking('l8')], [L[2]]: [asking('l4')], [L[3]]: [asking('l5'), notice('l6')], [L[4]]: [answered('l7')] } });
      eq(pick(await engine.listSessions({}))[1], ['waiting', { kind: 'question' }], 'one that changed is read again and listed as it is now');
      eq(read().filter((x) => x === L[1]).length, 2, 'only it');

      const conv = await engine.session(L[0], { cwd: '/w' });
      eq(waitingOf(conv), ['waiting', 'question', false], 'a conversation opened while it is listed waiting waits before its history is read');
      const before = read().length;
      await conv.send('count');
      eq(pick(await engine.listSessions({}))[0], ['idle', undefined], 'one open here is listed as it is here, which a message of the user\'s ended');
      eq(read().length, before, 'without reading Codex\'s records for it');
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  await section('a Codex that cannot list items', { list: [row(L[0], 100)] }, async () => {
    const engine = engineWith();
    try {
      const rows = await engine.listSessions({});
      eq(rows.filter((r) => r.id === L[0]).map((r) => [r.status, r.waitingFor]), [['idle', undefined]], 'gives the rows without the field');
      await engine.listSessions({});
      eq(requests('thread/items/list').length, 1, 'and is asked once');
    } finally { await engine.dispose(); }
  });

  /* The stand-in reports 95% of the window it works with, which is the model_context_window given, else 500,000, at
     most 872,000. */
  const usageOf = (evs) => evs.filter((e) => e.type === 'usage');
  const fromOf = async (opts, d) => {
    let out = null;
    await section(opts.name, d, async () => {
      const engine = engineWith(opts);
      try {
        const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
        const evs = watch(conv);
        await conv.send('count');
        out = usageOf(evs).map((u) => [u.contextWindow, u.contextWindowFrom]);
        conv.dispose();
      } finally { await engine.dispose(); }
    });
    return out;
  };
  const userConfig = (v) => ({ config: { '': { config: { model_context_window: v }, origins: { model_context_window: { name: { type: 'user', file: '/h/.codex/config.toml', profile: null }, version: '1' } } } } });
  eq(await fromOf({ name: 'a window from the setting', settings: { contextWindow: { 'gpt-test': 600000 } } }, userConfig(300000)),
    [[570000, { kind: 'setting', value: 600000 }]], 'a usage event says the window comes from the contextWindow setting, which wins over config.toml, with the full window given');
  eq(await fromOf({ name: 'a window above the model\'s', settings: { contextWindow: { 'gpt-test': 1000000 } } }, {}),
    [[828400, { kind: 'setting', value: 872000, asked: 1000000, most: true }]], 'a window Codex caps is the one it works with, with the one asked for and that it is Codex\'s maximum');
  eq(await fromOf({ name: 'a window from config.toml' }, userConfig(300000)),
    [[285000, { kind: 'config', value: 300000, file: '/h/.codex/config.toml' }]], 'config.toml\'s model_context_window, naming the file');
  eq(await fromOf({ name: 'a window from a project\'s config.toml' }, { config: { '': { config: {}, origins: {} },
    '/w': { config: { model_context_window: 320000 }, origins: { model_context_window: { name: { type: 'project', dotCodexFolder: '/w/.codex' }, version: '1' } } } } }),
  [[304000, { kind: 'config', value: 320000, file: path.join('/w/.codex', 'config.toml') }]], 'the project\'s .codex/config.toml, read for the conversation\'s folder');
  eq(await fromOf({ name: 'Codex\'s own window' }, { config: { '': { config: {}, origins: {} } } }),
    [[475000, { kind: 'default', value: 500000 }]], 'Codex\'s own window for the model when nothing sets one');
  eq(await fromOf({ name: 'a window set before config.toml changed' }, { ...userConfig(300000), stale: true }),
    [[475000, undefined]], 'a window none of them gives, as one set when Codex loaded the conversation before config.toml changed, says nothing of where it comes from');

  await section('the window\'s source when a conversation is opened again', userConfig(300000), async () => {
    const storageDir = tmp('codex-pagehelp-storage');
    let engine = engineWith({ storageDir });
    let id = '';
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      id = conv.id;
      await conv.send('count');
      conv.dispose();
    } finally { await engine.dispose(); }
    engine = engineWith({ storageDir });
    try {
      const conv = await engine.session(id, { cwd: '/w' });
      const evs = watch(conv);
      await until(() => evs.some((e) => e.type === 'usage'));
      eq(usageOf(evs).map((u) => [u.contextWindow, u.contextWindowFrom]), [[285000, { kind: 'config', value: 300000, file: '/h/.codex/config.toml' }]],
        'the count Codex sends as it loads the conversation says where the window comes from');
      const replayed = await conv.history();
      eq(usageOf(replayed).filter((u) => u.contextWindowFrom).length, 0, 'a replay\'s counts, each of its own turn, say nothing of it');
      conv.dispose();
    } finally { await engine.dispose(); }
  });
};
