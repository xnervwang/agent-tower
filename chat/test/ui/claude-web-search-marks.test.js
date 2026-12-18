// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for what a Claude Code WebSearch call's row reads from the program besides the result text, as the Claude Code
 * panel 2.1.352 does (src/engines/claude/web-search-hits.js, media/claude-web-search.js):
 *   - a result not marked an error whose text ends on "Web search error: <code>" with no Links line is a failed call:
 *     its row says Failed, and when a subagent ran the search, that search's step ends Failed, both live and from the
 *     transcript;
 *   - the row lists no page where a plugin rewrote the result, where the call ran a query other than its input's, or
 *     where a plugin may have screened the result and its text leaves out any of the pages, both live and from the
 *     transcript;
 *   - a first line worded otherwise than the program's own heading is taken as that heading only when the query the
 *     program's account of the call says it ran is the input's query; a result the program marked an error is shown as
 *     it is.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const SCT = require('../../media/claude-search-count.js');
const WS = require('../../media/claude-web-search.js');
const EF = require('../../media/claude-edit-failure.js');

const ROOT = path.join(__dirname, '..', '..', '..');
const M = require(path.join(ROOT, 'src', 'engines', 'claude', 'mapper.js'));
const H = require(path.join(ROOT, 'src', 'engines', 'claude', 'history.js'));
const T = 1700000000000;
const SID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c9d';
const QUERY = 'harbour crane schedule';
const REMINDER = 'REMINDER: You MUST include the sources above in your response to the user using markdown hyperlinks.';
const PAGES = Object.freeze([
  { title: 'Crane hours at the north quay', url: 'https://quay.example/cranes' },
  { title: 'Harbour "timetable"', url: 'https://harbour.example.org/t?x=1&y=2' },
]);
const textOf = (q, links = PAGES) => `Web search results for query: "${q}"\n\nLinks: ${JSON.stringify(links)}\n\nThe cranes work two shifts.\n\n${REMINDER}`;
const TEXT = textOf(QUERY);
/* The same words with no Links line, as a plugin may leave them. */
const BARE = `Web search results for query: "${QUERY}"\n\nThe cranes work two shifts.\n\n${REMINDER}`;
const FAILED_TEXT = `Web search results for query: "${QUERY}"\n\nWeb search error: unavailable`;
const accountOf = (q = QUERY, results = [{ tool_use_id: 'srvtoolu_m1', content: PAGES }, 'The cranes work two shifts.']) => ({ query: q, results, durationSeconds: 0.9 });
const FAILED_ACCOUNT = accountOf(QUERY, ['Web search error: unavailable']);

/* The rows of `evs` reduced the way the page gets them. */
function rowsOf(evs) {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduceAll(evs, s, T + 300);
  return s.items.filter((i) => i.kind === 'tool' && i.name === 'WebSearch');
}

/* The events of one live WebSearch call: its input, its result text and is_error, the program's account of it and the
   message's tool_result_meta, and the subagent call it came from when `parent` is set. */
function live({ input = { query: QUERY }, text = TEXT, isError = false, account = accountOf(), meta = undefined, parent = null } = {}) {
  const m = M.createMapper({ now: () => T, jobs: null, durable: () => [] });
  m.startTurn('turn-1');
  const evs = [{ type: 'turnStart', turnId: 'turn-1', at: T }];
  if (parent) {
    evs.push(...m.feed({ type: 'assistant', session_id: SID, parent_tool_use_id: null,
      message: { id: 'msg_0', role: 'assistant', content: [{ type: 'tool_use', id: parent, name: 'Agent', input: { description: 'Look it up', prompt: 'Find it.' } }] } }));
  }
  evs.push(...m.feed({ type: 'assistant', session_id: SID, parent_tool_use_id: parent,
    message: { id: 'msg_1', role: 'assistant', content: [{ type: 'tool_use', id: 'toolu_m1', name: 'WebSearch', input }] } }));
  evs.push(...m.feed({ type: 'user', session_id: SID, parent_tool_use_id: parent,
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_m1', content: text, ...(isError ? { is_error: true } : {}) }] },
    tool_use_result: account, ...(meta ? { tool_result_meta: meta } : {}) }));
  return evs;
}
const resultOf = (evs) => evs.find((e) => e.type === 'toolResult' && e.id === 'toolu_m1');
const childResultOf = (evs) => evs.filter((e) => e.type === 'subagent' && e.event && e.event.type === 'toolResult').map((e) => e.event).find((e) => e.id === 'toolu_m1');

/* The events of a conversation opened again from a transcript whose result record carries `extra` beside its
   toolUseResult `account`, the call's input `input` and the result `text`. */
async function replayed({ input = { query: QUERY }, text = TEXT, isError = false, account = accountOf(), extra = {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'web-search-marks-'));
  const file = path.join(dir, `${SID}.jsonl`);
  let n = 0;
  const rec = (ms, o) => JSON.stringify({ sessionId: SID, cwd: '/w/proj', uuid: `u-${++n}`, timestamp: new Date(T + ms).toISOString(), ...o });
  const usage = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
  fs.writeFileSync(file, `${[
    rec(0, { type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'Look up the crane hours.' }] }, origin: { kind: 'human' } }),
    rec(100, { type: 'assistant', message: { id: 'msg_h1', role: 'assistant', model: 'claude-sonnet-5-5', content: [{ type: 'tool_use', id: 'toolu_m1', name: 'WebSearch', input }], stop_reason: 'tool_use', usage } }),
    rec(105, { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_m1', content: text, ...(isError ? { is_error: true } : {}) }] }, toolUseResult: account, ...extra }),
  ].join('\n')}\n`);
  try {
    return await H.historyOf(file);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
/* The version a recent program writes on a transcript's record. */
const NEW = { version: '2.1.346' };

test('a search whose result is not an error but ends on the program\'s "Web search error: <code>" is a failed call, live', () => {
  const evs = live({ text: FAILED_TEXT, account: FAILED_ACCOUNT });
  assert.equal(resultOf(evs).failed, true, 'the engine marks the result failed');
  const [row] = rowsOf(evs);
  assert.equal(row.state, 'error', 'its row is a failed call\'s, with the red dot');
  assert.equal(row.failed, true);
  assert.equal(EF.failedWord(row, 'Claude Code'), 'Failed', 'and says Failed, as any failed call\'s row');
  assert.equal(WS.shownText(row, row.result), 'Web search error: unavailable', 'its box shows the error without the first line');
  assert.equal(resultOf(live({ text: `${FAILED_TEXT}\n\nLinks: []`, account: FAILED_ACCOUNT })).failed, undefined, 'not with a Links line after it');
  assert.equal(resultOf(live({ text: `Web search results for query: "${QUERY}"\n\nLinks: [{"title":"A","url":"https://a.example"}]\n\nWeb search error: unavailable` })).failed, undefined,
    'not with a Links line before it');
  assert.equal(resultOf(live({ text: `${FAILED_TEXT} now` })).failed, undefined, 'not when the line goes on after the code');
  assert.equal(resultOf(live({ text: `Web search results for query: "${QUERY}"\nWeb search error: unavailable` })).failed, undefined, 'not without the empty line before it');
  assert.equal(resultOf(live({ text: TEXT })).failed, undefined, 'not for a search that found its pages');
  const marked = live({ text: FAILED_TEXT, isError: true, account: FAILED_ACCOUNT });
  assert.equal(resultOf(marked).failed, undefined, 'a result the program already marked as an error is not marked failed');
  assert.equal(rowsOf(marked)[0].state, 'error');
  assert.equal(rowsOf(marked)[0].failed, undefined);
  /* The query is taken out of the text first: the program's line counts only outside it. */
  const q = 'quay\n\nWeb search error: none\nmore';
  assert.equal(resultOf(live({ input: { query: q }, text: `Web search results for query: "${q}"\n\nThe cranes work two shifts.`, account: accountOf(q, []) })).failed, undefined,
    'a query that holds the words is not a failure');
});

test('a subagent\'s failed search ends Failed among its calls', () => {
  const evs = live({ text: FAILED_TEXT, account: FAILED_ACCOUNT, parent: 'toolu_agent1' });
  const r = childResultOf(evs);
  assert.ok(r, 'the subagent\'s result');
  assert.equal(r.end, 'Failed', 'its end is Failed, not Done');
  assert.equal(r.failed, true);
  const done = childResultOf(live({ text: TEXT, parent: 'toolu_agent1' }));
  assert.equal(done.end, undefined, 'a search that found its pages has no end of its own, so it shows Done');
});

test('a conversation opened again shows the same search as failed', async () => {
  const evs = await replayed({ text: FAILED_TEXT, account: FAILED_ACCOUNT, extra: NEW });
  assert.equal(resultOf(evs).failed, true);
  const [row] = rowsOf(evs);
  assert.equal(row.state, 'error');
  assert.equal(EF.failedWord(row, 'Claude Code'), 'Failed');
  assert.equal(resultOf(await replayed({ text: TEXT, extra: NEW })).failed, undefined);
  assert.equal(resultOf(await replayed({ text: FAILED_TEXT, account: FAILED_ACCOUNT, isError: true, extra: NEW })).failed, undefined);
});

/* The count at the end of the row of events `evs`: its words, or null for a row that lists no page. */
const countOf = (evs) => { const e = SCT.endOf(rowsOf(evs)[0]); return e ? e.words : null; };

test('while it runs, a row lists no page where a plugin rewrote the result or the call ran another query', () => {
  assert.equal(countOf(live()), '2 results', 'a search as it ran');
  assert.equal(countOf(live({ meta: [{ id: 'toolu_m1', rewritten_by_plugin: true }] })), null, 'a plugin rewrote the result');
  assert.equal(countOf(live({ input: { query: 'harbour cranes' }, account: accountOf(QUERY), meta: [{ id: 'toolu_m1', input_changed: true }] })), null,
    'the call ran a query other than its input\'s');
  assert.equal(countOf(live({ meta: [{ id: 'toolu_m1', input_changed: true }] })), '2 results', 'its input changed, but not its query');
  assert.equal(countOf(live({ input: { query: 'harbour cranes' }, account: accountOf(QUERY) })), '2 results', 'a different query with no change of input');
  assert.equal(countOf(live({ input: { query: 'quay \\u202Eflip' }, account: accountOf('quay \u202Eflip'), meta: [{ id: 'toolu_m1', input_changed: true }] })), '2 results',
    'a query with \\u202E written as an escape matches the account\'s query holding the character itself');
});

test('while it runs, a result a plugin may have screened lists its pages only when its text holds every one of them', () => {
  assert.equal(countOf(live({ text: BARE, meta: [{ id: 'toolu_m1', screened_by_plugin: true }] })), null, 'screened, and no page in its text');
  assert.equal(countOf(live({ text: TEXT, meta: [{ id: 'toolu_m1', screened_by_plugin: true }] })), '2 results', 'screened, with every page in its text as the program writes them');
  assert.equal(countOf(live({ text: textOf(QUERY, PAGES.slice(0, 1)), meta: [{ id: 'toolu_m1', screened_by_plugin: true }] })), null, 'one page missing');
  assert.equal(countOf(live({ text: BARE, account: { ...accountOf(), mayBeMasked: true } })), null, 'the account says it may be masked');
  assert.equal(countOf(live({ text: BARE })), '2 results', 'not screened: the account alone');
});

test('opened again, the row reads the account as the panel\'s history reader keeps it', async () => {
  assert.equal(countOf(await replayed({ extra: NEW })), '2 results');
  assert.equal(countOf(await replayed({ extra: { ...NEW, toolResultRewritten: true } })), null, 'a plugin rewrote the result');
  assert.equal(countOf(await replayed({ input: { query: 'harbour cranes' }, extra: { ...NEW, executedInput: { sources: ['settings-hook'] } } })), null, 'the call ran a query other than its input\'s');
  assert.equal(countOf(await replayed({ extra: { ...NEW, executedInput: { sources: ['settings-hook'] } } })), '2 results', 'its input changed, but not its query');
  assert.equal(countOf(await replayed({ input: { query: 'harbour cranes' }, extra: { ...NEW, executedInput: { sources: ['plugin-hook'] } } })), '2 results',
    'the panel knows none of the sources the transcript names');
  assert.equal(countOf(await replayed({ input: { query: 'harbour cranes' }, extra: { version: '2.1.300', executedInput: { sources: ['settings-hook'] } } })), '2 results',
    'a transcript of an older program keeps no query to compare');
  assert.equal(countOf(await replayed({ text: BARE, extra: NEW })), null, 'the transcript does not rule out a plugin\'s screening, and the text lacks the pages');
  assert.equal(countOf(await replayed({ text: BARE, extra: { ...NEW, toolResultScreened: false } })), '2 results', 'the transcript says no plugin screened it');
});

test('the query in the first line is the one the account says ran, for the conversation\'s own calls', async () => {
  const queryOf = (evs) => { const r = resultOf(evs) || childResultOf(evs); return r.display ? r.display.query : undefined; };
  assert.equal(queryOf(live()), QUERY, 'live');
  assert.equal(queryOf(live({ account: accountOf('harbour cranes') })), 'harbour cranes', 'the account\'s, not the input\'s');
  assert.equal(queryOf(live({ parent: 'toolu_agent1' })), undefined, 'not a subagent\'s');
  assert.equal(queryOf(live({ meta: [{ id: 'toolu_m1', rewritten_by_plugin: true }] })), undefined, 'not where a plugin rewrote the result');
  assert.equal(queryOf(live({ account: { ...accountOf(), mayBeRewritten: true } })), undefined, 'not where the account may have been rewritten');
  assert.equal(queryOf(live({ input: { query: 'q'.repeat(501) }, account: accountOf('q'.repeat(501)) })), undefined, 'not a query over 500 characters');
  assert.equal(queryOf(await replayed({ extra: NEW })), QUERY, 'opened again');
  assert.equal(queryOf(await replayed({ extra: { version: '2.1.331' } })), undefined, 'not from an older program');
  assert.equal(queryOf(await replayed({ extra: {} })), undefined, 'not a record with no version');
  assert.equal(queryOf(await replayed({ extra: { version: '2.1.332-dev.20261124.t000100' } })), QUERY, 'a 2.1.332 dev build from after the first one that keeps the query');
  assert.equal(queryOf(await replayed({ extra: { version: '2.1.332-dev.20261101.t000100' } })), undefined, 'not one before it');
  assert.equal(queryOf(await replayed({ extra: { version: '2.1.332' } })), QUERY, 'its release');
  assert.equal(queryOf(await replayed({ extra: { ...NEW, toolResultRewritten: true } })), undefined, 'not where a plugin rewrote the result');
});

test('the box takes a first line in other words for the program\'s only where the query it names is the one the call ran', () => {
  const said = 'Links: [{"title":"A","url":"https://a.example"}]\n\nThe cranes work two shifts.';
  const shown = 'Links: [{"title":"A","url":"https://a.example"}]\nThe cranes work two shifts.';
  const other = `Results for "${QUERY}":\n${said}`;
  assert.equal(WS.bodyText(other, QUERY, QUERY), shown, 'the query ran as asked');
  assert.equal(WS.bodyText(other, QUERY), '', 'no query the call ran');
  assert.equal(WS.bodyText(other, QUERY, 'harbour crane schedule 2026'), '', 'another query ran');
  assert.equal(WS.bodyText(`Web search results for query: "${QUERY}"\n\n${said}`, QUERY), shown, 'the program\'s own first line counts without it');
  const item = (o = {}) => ({ kind: 'tool', name: 'WebSearch', state: 'done', input: JSON.stringify({ query: 'crane schedule' }), ...o });
  /* A hook made the query longer: the first line names the query that ran, which contains the input's. */
  const ran = `Web search results for query: "crane schedule 2026"\n\n${said}`;
  assert.equal(WS.shownText(item({ display: { query: 'crane schedule 2026' } }), ran), ran, 'the first line names a query other than the input\'s: the text as it is');
  assert.equal(WS.shownText(item(), ran), ran, 'likewise when no query is known to have run');
  assert.equal(WS.shownText(item({ display: { query: 'crane schedule' } }), `Results for "crane schedule":\n${said}`), shown, 'the input\'s query ran');
  const error = `Web search results for query: "crane schedule"\nWeb search failed`;
  assert.equal(WS.shownText(item({ state: 'error' }), error), error, 'a result the program marked an error, as it is');
  assert.equal(WS.shownText(item({ state: 'error', failed: true }), `Web search results for query: "crane schedule"\n\nWeb search error: unavailable`), 'Web search error: unavailable',
    'one that failed in the program\'s words, without its first line');
});
