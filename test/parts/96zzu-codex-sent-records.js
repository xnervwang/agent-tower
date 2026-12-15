// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The record of each message a Codex conversation sends, on its page, against the stand-in app-server with
 * test/fake-codex/conv.js. Codex keeps a message under an id of its own, which it reports once the turn takes the
 * message up (its userMessage item, with the clientUserMessageId the message was sent under). The user row the page
 * drew as the message went takes that id, as the row of a replayed message has it, so that:
 *
 * - a bookmark on a reply after the message is named by that record (chat/src/ui/fork-marks.js named), as a tab
 *   opened again under its title carries its bookmarks (chat/index.js retitleTab, chat-panel.js marksToCarry);
 * - a page of the conversation built again from the same events (the conversation host's record of it) places that
 *   bookmark on the same reply (fork-marks.js placed);
 * - the first message, which the page shows as it sends it (ui.sending) before the conversation gives it back, and a
 *   message sent into the running turn are the same.
 *
 * Each message is still one userMessage, and the page still shows one row for it. A record for no row the page has,
 * and one on another agent's page, change nothing.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'conv.js');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const vm = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const forkMarks = require(path.join(root, 'chat', 'src', 'ui', 'fork-marks.js'));
  const log = path.join(tmp('codex-records-log'), 'requests.jsonl');
  const state = path.join(tmp('codex-records-state'), 'state.json');
  const home = tmp('codex-records-home');
  const requests = () => readJsonLines(log);
  const sent = (method) => requests().filter((r) => r.method === method).map((r) => r.params);
  const until = async (fn) => { for (let i = 0; i < 500 && !fn(); i++) await wait(10); return fn(); };
  const section = async (name, fn) => { fs.writeFileSync(state, '{}'); fs.writeFileSync(log, ''); try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const engineWith = () => createEngine({ home, channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
    env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log, FAKE_CONV_STATE: state } }], env: process.env });
  const watch = (conv) => { const evs = []; conv.on((ev) => evs.push(ev)); return evs; };
  /* Codex's record of the conversation: the id of each user message, in order. */
  const records = (id) => {
    const kept = JSON.parse(fs.readFileSync(state, 'utf8'))[id] || { turns: [] };
    return kept.turns.flatMap((t) => t.items.filter((i) => i.type === 'userMessage').map((i) => i.id));
  };
  /* The page's view of `events`, as a Codex page builds it. */
  const view = (events) => vm.reduceAll(events, vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' }));
  const userRows = (s) => s.items.filter((it) => it.kind === 'user').map((it) => ({ text: it.text, messageId: it.messageId || '' }));
  const replies = (s) => [...forkMarks.bookmarkable(s.items)];
  const typed = (evs) => evs.filter((e) => e.type === 'userMessage' && !e.synthetic).map((e) => e.text);

  await section('two messages, the second reply bookmarked, and a page built again', async () => {
    const engine = engineWith();
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      const evs = watch(conv);
      await conv.send('What does the importer do?');
      await conv.send('And the categories?');
      await until(() => records(conv.id).length === 2 && conv.status === 'idle');
      const ids = records(conv.id);
      eq(ids.length, 2, 'Codex keeps both messages');
      const s = view(evs);
      eq(userRows(s), [{ text: 'What does the importer do?', messageId: ids[0] }, { text: 'And the categories?', messageId: ids[1] }],
        'each user row the page drew as its message went takes the id Codex keeps the message under');
      eq(typed(evs), ['What does the importer do?', 'And the categories?'], 'each message is one userMessage');
      const can = replies(s);
      eq(can.length, 2, 'both replies can be bookmarked');
      const named = forkMarks.named(s.items, [can[1]]);
      eq(named, [{ messageId: ids[1], nth: 0 }], 'a bookmark on the second reply is named by the record of the message before it');
      const again = view(evs.slice());
      eq(forkMarks.placed(again.items, named), { ids: [replies(again)[1]], left: [] }, 'a page built again from the same events places it on that reply');
      const fromPage = view([{ type: 'ui.sending', text: 'What does the importer do?' }, ...evs]);
      eq(userRows(fromPage), [{ text: 'What does the importer do?', messageId: ids[0] }, { text: 'And the categories?', messageId: ids[1] }], 'the first message the page showed as it went takes its record too, in the same one row');
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  await section('a message sent into the running turn', async () => {
    const engine = engineWith();
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      const evs = watch(conv);
      const holding = conv.send('hold');
      await until(() => conv.status === 'working');
      const steered = conv.send('steer this', { followUp: 'steer' });
      await until(() => sent('turn/steer').length === 1 && records(conv.id).length === 2);
      await conv._server.request('fake/release', {});
      await holding;
      await steered;
      await until(() => conv.status === 'idle');
      const ids = records(conv.id);
      eq(userRows(view(evs)), [{ text: 'hold', messageId: ids[0] }, { text: 'steer this', messageId: ids[1] }],
        'the steered message\'s row takes its record as well');
      eq(typed(evs), ['hold', 'steer this'], 'and it is one userMessage too');
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  /* ── the page alone ── */
  const sentAs = [{ type: 'turnStart', turnId: 't1', at: 1000 }, { type: 'userMessage', text: 'Hi', at: 1001, clientId: 'c-1' }];
  const codexPage = view(sentAs);
  eq(view([...sentAs, { type: 'userMessageRecorded', clientId: 'c-2', messageId: 'm-2' }]).items, codexPage.items, 'a record for a message the page has no row of changes nothing');
  eq(view([...sentAs, { type: 'userMessageRecorded', clientId: 'c-1', messageId: '' }]).items, codexPage.items, 'nor does one without an id');
  const claudePage = (events) => vm.reduceAll(events, vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' }));
  eq(claudePage([...sentAs, { type: 'userMessageRecorded', clientId: 'c-1', messageId: 'm-1' }]).items, claudePage(sentAs).items, 'nor one on another agent\'s page');
  eq(userRows(view([...sentAs, { type: 'userMessageRecorded', clientId: 'c-1', messageId: 'm-1' }, { type: 'userMessageRecorded', clientId: 'c-1', messageId: 'm-1' }])),
    [{ text: 'Hi', messageId: 'm-1' }], 'the row takes its record once, however often it comes');
};
