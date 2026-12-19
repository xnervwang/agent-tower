// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A live web search: Codex reports it started before the model has said what to search for (its started item
 * has no query) and gives the query on the completed item. Its call reaches the page once, with the query, so that the
 * row names what was searched for (src/engines/codex/mapper.js). A search whose started item already has its query is
 * drawn at once.
 */
const path = require('path');

module.exports = async ({ eq, bad, root }) => {
  const mapper = require(path.join(root, 'src', 'engines', 'codex', 'mapper.js'));
  const vm = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const live = () => {
    const got = [];
    const m = mapper.createLiveMapper((ev) => got.push(ev), { now: () => 5000, solicited: () => true });
    m.handle('turn/started', { threadId: 'th', turn: { id: 't1' } });
    return { got, m };
  };

  await section('a search started without its query', async () => {
    const { got, m } = live();
    m.handle('item/started', { threadId: 'th', turnId: 't1', item: { type: 'webSearch', id: 'ws1', query: '', action: null }, startedAtMs: 1000 });
    eq(got.filter((e) => e.type === 'toolCall').length, 0, 'no call is drawn until Codex says what it searches for');
    m.handle('item/completed', { threadId: 'th', turnId: 't1', item: { type: 'webSearch', id: 'ws1', query: 'RFC 4180 CSV format', action: { type: 'search', query: 'RFC 4180 CSV format' } }, completedAtMs: 3000 });
    const calls = got.filter((e) => e.type === 'toolCall');
    eq(calls.map((c) => [c.id, c.name, c.input.query]), [['ws1', 'websearch', 'RFC 4180 CSV format']], 'once Codex has said it, one call is drawn with the query');
    eq(got.filter((e) => e.type === 'toolResult').map((r) => r.id), ['ws1'], 'and its result follows');
    const s = vm.reduceAll(got, vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' }), 1);
    const rows = s.items.filter((it) => it.kind === 'tool');
    eq(rows.map((r) => [r.name, r.summary, r.state]), [['websearch', 'RFC 4180 CSV format', 'done']], 'the page has one row for it, naming the query, not the input as JSON');
  });

  await section('a search started with its query', async () => {
    const { got, m } = live();
    m.handle('item/started', { threadId: 'th', turnId: 't1', item: { type: 'webSearch', id: 'ws2', query: 'csv quoting' }, startedAtMs: 1000 });
    eq(got.filter((e) => e.type === 'toolCall').map((c) => c.input.query), ['csv quoting'], 'is drawn as it starts');
    m.handle('item/completed', { threadId: 'th', turnId: 't1', item: { type: 'webSearch', id: 'ws2', query: 'csv quoting' }, completedAtMs: 2000 });
    eq(got.filter((e) => e.type === 'toolCall').length, 1, 'and not again when it completes');
  });

  await section('a page opened', async () => {
    const { got, m } = live();
    m.handle('item/started', { threadId: 'th', turnId: 't1', item: { type: 'webSearch', id: 'ws3', query: '', action: { type: 'openPage', url: 'https://example.com/spec' } }, startedAtMs: 1000 });
    eq(got.filter((e) => e.type === 'toolCall').map((c) => c.input.url), ['https://example.com/spec'], 'a search that opens a page is drawn as it starts, with the page\'s address');
  });
};
