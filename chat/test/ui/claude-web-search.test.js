// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for a Claude Code WebSearch call's row as the panel's new look draws it: the engine gives the pages the call
 * found from the program's account of it, its tool result rather than the Links line in the text
 * (src/engines/claude/web-search-hits.js, through search-count.js). The count at the row's right opens and folds their
 * list, and while the row is folded the sites they are on show under it (media/claude-search-count.js). A call that
 * lists no page shows what it gave the model in the row's output box from the start, without the search's own first
 * line or its reminder to the model, and the row hides its input box (media/claude-web-search.js). A search's allowed
 * and blocked sites are a line under the row; chat.js wires them.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const SCT = require('../../media/claude-search-count.js');
const WS = require('../../media/claude-web-search.js');
const { Doc } = require('./home-dom');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..', '..');
const M = require(path.join(ROOT, 'src', 'engines', 'claude', 'mapper.js'));
const H = require(path.join(ROOT, 'src', 'engines', 'claude', 'history.js'));
const { searchCountOf } = require(path.join(ROOT, 'src', 'engines', 'claude', 'search-count.js'));
const { HITS_MOST, TEXT_MOST } = require(path.join(ROOT, 'src', 'engines', 'claude', 'web-search-hits.js'));
const MEDIA = path.join(ROOT, 'chat', 'media');
const PAGE = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');
const SHEET = fs.readFileSync(path.join(MEDIA, 'claude-web-search.css'), 'utf8');
const CHAT_SHEET = fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8');
const T = 1700000000000;
const SID = '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b';
const QUERY = 'tidewater ledger rounding';

const PAGES = Object.freeze([
  { title: 'Rounding in the tidewater ledger', url: 'https://www.ledger.example/rounding' },
  { title: 'Half-even rounding explained', url: 'https://docs.example.org/half-even' },
  { title: '', url: 'https://notes.example.net/a/b' },
  { title: 'Ledger rounding, again', url: 'https://ledger.example/again' },
  { title: 'Banker\'s rounding', url: 'https://wiki.example.com/bankers' },
  { title: 'A page on a local server', url: 'http://localhost:8080/x' },
]);
const TEXT = `Web search results for query: "${QUERY}"\n\nLinks: ${JSON.stringify(PAGES)}\n\nRounding there is half-even.\n\n`
  + 'REMINDER: You MUST include the sources above in your response to the user using markdown hyperlinks.';
const account = (results) => ({ query: QUERY, results, durationSeconds: 1.4 });
const ACCOUNT = account([{ tool_use_id: 'srvtoolu_01', content: PAGES.slice(0, 4) }, { tool_use_id: 'srvtoolu_02', content: PAGES.slice(4) }, 'Rounding there is half-even.']);
const HITS = PAGES.map((p) => ({ title: p.title, url: p.url }));

test('the engine lists the pages a search found, with their count, from the program\'s account of the call', () => {
  assert.deepEqual(searchCountOf('WebSearch', TEXT, ACCOUNT, false), { words: '6 results', opens: false, hits: HITS }, 'every search the call ran, in order');
  assert.deepEqual(searchCountOf('WebSearch', TEXT, account([{ tool_use_id: 's', content: PAGES.slice(1, 2) }]), false),
    { words: '1 result', opens: false, hits: HITS.slice(1, 2) }, 'one page');
  assert.equal(searchCountOf('WebSearch', TEXT, account([]), false), null, 'an account with no page lists none, though the text has a Links line');
  assert.equal(searchCountOf('WebSearch', TEXT, account(['Web search error: unavailable']), false), null, 'not one whose search failed');
  assert.equal(searchCountOf('WebSearch', TEXT, account([{ content: PAGES }, 'Web search error: too_many_requests']), false), null);
  assert.equal(searchCountOf('WebSearch', TEXT, null, false), null, 'no account');
  assert.equal(searchCountOf('WebSearch', 'Web search failed', ACCOUNT, true), null, 'a failed call');
  assert.deepEqual(searchCountOf('WebSearch', TEXT, account([{ content: [{ title: 1, url: 'https://a.example' }, { title: 'kept', url: 'https://b.example' }, null] }]), false).hits,
    [{ title: 'kept', url: 'https://b.example' }], 'an entry whose title or address is not text is dropped');
  const many = Array.from({ length: HITS_MOST + 5 }, (_, i) => ({ title: `t${i}`, url: `https://p${i}.example` }));
  assert.equal(searchCountOf('WebSearch', TEXT, account([{ content: many }]), false).hits.length, HITS_MOST, 'at most HITS_MOST pages');
  const long = searchCountOf('WebSearch', TEXT, account([{ content: [{ title: 'x'.repeat(TEXT_MOST + 9), url: `https://a.example/${'y'.repeat(TEXT_MOST)}` }] }]), false).hits[0];
  assert.equal(long.title.length, TEXT_MOST);
  assert.equal(long.url.length, TEXT_MOST);
});

/* The rows of `evs` reduced the way the page gets them. */
const rowsOf = (evs) => {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduceAll(evs, s, T + 300);
  return s.items.filter((i) => i.kind === 'tool' && i.name === 'WebSearch');
};

test('while the conversation runs, the row gets the pages, and its count folds their list', () => {
  const m = M.createMapper({ now: () => T, jobs: null, durable: () => [] });
  m.startTurn('turn-1');
  const evs = [{ type: 'turnStart', turnId: 'turn-1', at: T }];
  evs.push(...m.feed({ type: 'assistant', session_id: SID, parent_tool_use_id: null,
    message: { id: 'msg_1', role: 'assistant', content: [{ type: 'tool_use', id: 'toolu_w1', name: 'WebSearch', input: { query: QUERY } }] } }));
  evs.push(...m.feed({ type: 'user', session_id: SID, parent_tool_use_id: null,
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_w1', content: TEXT }] }, tool_use_result: ACCOUNT }));
  const [row] = rowsOf(evs);
  const end = SCT.endOf(row);
  assert.deepEqual(end, { words: '6 results', opens: false, hits: HITS });
  assert.equal(SCT.folds(end), true);
  assert.deepEqual(SCT.foldOf(end), { name: '6 results' }, 'the button is named by its words alone');
  assert.equal(SCT.endOf({ ...row, display: { search: { words: '6 results', opens: false, hits: [{ title: 'x', url: 7 }] } } }), null, 'pages not in the engine\'s shape are not listed');
  assert.equal(SCT.endOf({ ...row, state: 'running' }), null, 'not before the call ends');
  assert.equal(SCT.endOf({ ...row, name: 'WebFetch' }), null, 'only a WebSearch lists pages');
});

test('a conversation opened again reads the same pages from its transcript', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'web-search-'));
  const file = path.join(dir, `${SID}.jsonl`);
  const when = (ms) => new Date(T + ms).toISOString();
  let n = 0;
  const rec = (ms, o) => JSON.stringify({ sessionId: SID, cwd: '/w/proj', uuid: `u-${++n}`, timestamp: when(ms), ...o });
  const usage = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
  const lines = [
    rec(0, { type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'Look up the rounding rule.' }] }, origin: { kind: 'human' } }),
    rec(100, { type: 'assistant', message: { id: 'msg_h1', role: 'assistant', model: 'claude-sonnet-5-5', content: [{ type: 'tool_use', id: 'toolu_h1', name: 'WebSearch', input: { query: QUERY } }], stop_reason: 'tool_use', usage } }),
    rec(105, { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_h1', content: TEXT }] }, toolUseResult: ACCOUNT }),
  ];
  fs.writeFileSync(file, `${lines.join('\n')}\n`);
  try {
    const evs = await H.historyOf(file);
    const [row] = rowsOf(evs);
    assert.deepEqual(SCT.endOf(row), { words: '6 results', opens: false, hits: HITS });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the sites under a folded row: the first three, without www.', () => {
  assert.deepEqual(SCT.sitesOf(HITS), ['ledger.example', 'docs.example.org', 'notes.example.net'], 'ledger.example once, though two pages are on it');
  assert.deepEqual(SCT.sitesOf([{ title: '', url: 'http://localhost:8080/x' }, { title: '', url: 'ftp://files.example/a' }, { title: '', url: 'https://a.example' }]), ['a.example'],
    'not a server without a dot in its name, nor an address that is not the web\'s');
  assert.equal(SCT.hostOf('https://www.ledger.example:8443/p'), 'ledger.example:8443');
  assert.equal(SCT.hostOf('not an address'), 'not an address', 'text that is not an address comes back as it is');
});

/* A row's parts as chat.js makes them for paintList: its OUT box, the box's text and the foot with Open in editor. */
function rowParts() {
  const doc = new Doc();
  const outBox = doc.createElement('div');
  outBox.className = 'tool-row tool-out';
  const label = doc.createElement('div');
  label.className = 'tool-row-label';
  const wrap = doc.createElement('div');
  const outPre = doc.createElement('pre');
  const foot = doc.createElement('div');
  foot.className = 'out-foot';
  const outMore = doc.createElement('button');
  outMore.className = 'out-more';
  const outOpen = doc.createElement('button');
  outOpen.className = 'out-open';
  outOpen.hidden = true;
  foot.append(outMore, outOpen);
  wrap.append(outPre, foot);
  outBox.append(label, wrap);
  doc.body.append(outBox);
  return { doc, entry: { outBox, outPre, outMore, outOpen, outShown: TEXT } };
}
const shown = (pre) => pre.querySelectorAll('.search-hit').filter((r) => !r.closest('[hidden]'));

test('the list shows a row for each page: its title, a link to it, and the site it is on; the first four rows over "N more results"', () => {
  const { doc, entry } = rowParts();
  const posted = [];
  SCT.paintList(entry, { words: '6 results', opens: false, hits: HITS }, { openFile: () => posted.push(['file']), openResult: () => posted.push(['result']) });
  assert.ok(entry.outBox.classList.contains(SCT.LIST));
  const rows = entry.outPre.querySelectorAll('.search-hit');
  assert.equal(rows.length, 6);
  assert.equal(shown(entry.outPre).length, 4, 'the first four');
  const title = rows[0].querySelector('.search-title');
  assert.equal(title.tagName, 'A');
  assert.equal(title.getAttribute('href'), PAGES[0].url);
  assert.equal(title.textContent, PAGES[0].title);
  assert.equal(rows[0].querySelector('.search-host').textContent, 'ledger.example');
  assert.equal(rows[2].querySelector('.search-title').textContent, 'notes.example.net', 'a page without a title is named by its site');
  assert.equal(rows[5].querySelector('.search-title').tagName, 'A', 'a page on a local server is still a link');
  assert.equal(entry.searchMore.hidden, false);
  assert.equal(entry.searchMore.textContent, '2 more results');
  entry.searchMore.click();
  assert.equal(shown(entry.outPre).length, 6, 'the rest');
  assert.equal(entry.searchMore.textContent, SCT.SHOW_LESS);
  entry.searchMore.click();
  assert.equal(shown(entry.outPre).length, 4);
  rows[0].querySelector('.search-host').dispatchEvent(doc.event('click', { detail: 1 }));
  assert.deepEqual(posted.shift(), ['result'], 'a click anywhere on the list except a link opens the call\'s whole output');
  title.dispatchEvent(doc.event('click', { detail: 1 }));
  assert.equal(posted.length, 0, 'a click on a page\'s link is left to the link');
  assert.equal(entry.outOpen.hidden, false, 'Open in editor shows under the list');
  SCT.clearList(entry);
  assert.equal(entry.outPre.textContent, TEXT, 'the output chat.js wrote is back');
  SCT.paintList(entry, { words: '5 results', opens: false, hits: HITS.slice(0, 5) }, {});
  assert.equal(shown(entry.outPre).length, 4);
  assert.equal(entry.searchMore.textContent, '1 more result', 'with five pages one is folded');
  SCT.paintList(entry, { words: '4 results', opens: false, hits: HITS.slice(0, 4) }, {});
  assert.equal(shown(entry.outPre).length, 4);
  assert.equal(entry.searchMore.hidden, true, 'with four pages none is folded');
  const odd = SCT.paintList(entry, { words: '1 result', opens: false, hits: [{ title: 'Odd', url: 'javascript:alert(1)' }] }, {});
  assert.equal(odd, undefined);
  assert.equal(entry.outPre.querySelector('.search-title').tagName, 'SPAN', 'an address outside the web, such as javascript:, is not a link');
  const files = { words: '2 files', opens: false, list: { folder: '/w', files: ['a.py', 'b.py'] } };
  SCT.paintList(entry, files, {});
  assert.equal(entry.outPre.querySelectorAll('.search-hit').length, 0, 'a list of files after a list of pages');
  assert.equal(entry.outPre.querySelectorAll('.search-file').length, 2);
});

test('the text a search that lists no page shows in its box', () => {
  const said = 'Links: [{"title":"A","url":"https://a.example"}]\n\n\nRounding there is half-even.';
  const reminder = 'REMINDER: You MUST include the sources above in your response to the user using markdown hyperlinks.';
  assert.equal(WS.bodyText(`Web search results for query: "${QUERY}"\n\n${said}\n\n${reminder}`, QUERY),
    'Links: [{"title":"A","url":"https://a.example"}]\nRounding there is half-even.');
  assert.equal(WS.bodyText(`Results for "${QUERY}":\n${said}`, QUERY, QUERY), 'Links: [{"title":"A","url":"https://a.example"}]\nRounding there is half-even.',
    'a first line in other words that ends soon after the query');
  assert.equal(WS.bodyText(`${'w'.repeat(70)} ${QUERY} ${'w'.repeat(70)}\n${said}`, QUERY, QUERY), '', 'not a first line that runs on far past it');
  assert.equal(WS.bodyText(`Some words first\n${QUERY}\n${said}`, QUERY, QUERY), '', 'not a query after the first line');
  assert.equal(WS.bodyText(`<results "${QUERY}">\n${said}`, QUERY, QUERY), '', 'not a text in angle brackets but for the program\'s own first line');
  assert.equal(WS.bodyText(`Web search results for query: "${QUERY}"\n${reminder}`, QUERY), '', 'nothing left but the reminder');
  assert.equal(WS.queryOf(JSON.stringify({ query: QUERY })), QUERY);
  assert.equal(WS.queryOf('not json'), '');
  const item = { kind: 'tool', name: 'WebSearch', state: 'done', input: JSON.stringify({ query: QUERY }) };
  assert.equal(WS.shownText(item, `Web search results for query: "${QUERY}"\n\n${said}`), 'Links: [{"title":"A","url":"https://a.example"}]\nRounding there is half-even.');
  assert.equal(WS.shownText(item, 'A text of its own'), 'A text of its own', 'a text shownText cannot read is shown unchanged');
  assert.equal(WS.shownText({ ...item, state: 'error', failed: true }, `Web search results for query: "${QUERY}"\nWeb search failed`), 'Web search failed',
    'one marked failed on the program\'s own error line too');
  assert.equal(WS.shownText({ ...item, state: 'error' }, `Web search results for query: "${QUERY}"\nWeb search failed`), `Web search results for query: "${QUERY}"\nWeb search failed`,
    'not one the program marked an error: its text as it is');
  assert.equal(WS.shownText({ ...item, name: 'WebFetch' }, `Web search results for query: "${QUERY}"\nx`), `Web search results for query: "${QUERY}"\nx`, 'only a WebSearch');
});

test('the line of a search\'s allowed and blocked sites, in the new look\'s words or the old one\'s', () => {
  const input = JSON.stringify({ query: QUERY, allowed_domains: ['ledger.example', 'docs.example.org'], blocked_domains: 'spam.example' });
  assert.equal(WS.limitsOf(input, true), 'Only on ledger.example, docs.example.org \u00b7 Not on spam.example');
  assert.equal(WS.limitsOf(input, false), 'Allowed: ledger.example, docs.example.org \u00b7 Blocked: spam.example');
  assert.equal(WS.limitsOf(JSON.stringify({ query: QUERY, allowed_domains: [] }), true), '');
  assert.equal(WS.limitsOf(JSON.stringify({ query: QUERY }), true), '');
  assert.equal(WS.limitsOf('not json', true), '');
});

test('a search\'s row: no input box, a list of pages or the search\'s text from the start, the sites and the limits under the head', () => {
  const doc = new Doc();
  const el = doc.createElement('div');
  const head = doc.createElement('div');
  const bodyBox = doc.createElement('div');
  el.append(head, bodyBox);
  doc.body.append(el);
  const entry = { el, head, bodyBox };
  const item = { kind: 'tool', name: 'WebSearch', state: 'done', input: JSON.stringify({ query: QUERY, blocked_domains: ['spam.example'] }) };
  WS.paint(entry, item, { sites: ['ledger.example', 'docs.example.org', 'a-very-long-name-of-a-site.example.org'], newLook: true, doc });
  assert.ok(el.classList.contains(WS.ROW));
  const sites = el.querySelector('.search-sites');
  const limits = el.querySelector('.search-limits');
  assert.equal(sites.nextElementSibling, limits, 'the sites, then the limits');
  assert.equal(limits.nextElementSibling, bodyBox, 'both over the box');
  assert.equal(sites.hidden, false);
  assert.equal(sites.textContent, 'ledger.example \u00b7 docs.example.org \u00b7 a-very-long-name-of-a-site.example.org');
  assert.equal(sites.querySelectorAll('[aria-hidden="true"]').length, 2, 'the dots between them are not read out');
  assert.equal(sites.firstElementChild.title, 'ledger.example');
  assert.equal(limits.textContent, 'Not on spam.example');
  assert.equal(limits.hidden, false);
  WS.paint(entry, item, { sites: [], newLook: true, doc });
  assert.equal(sites.hidden, true, 'no sites, no line');
  WS.paint(entry, item, { sites: [], newLook: true, declined: true, doc });
  assert.equal(limits.hidden, true, 'a declined search shows only that it was declined');
  assert.equal(WS.opensAtOnce(item, { listed: false, declined: false }), true, 'a search that lists no page shows its text from the start');
  assert.equal(WS.opensAtOnce(item, { listed: true, declined: false }), false, 'one that lists its pages stays folded under its count');
  assert.equal(WS.opensAtOnce(item, { listed: false, declined: true }), false);
  assert.equal(WS.opensAtOnce({ ...item, state: 'running' }, { listed: false, declined: false }), false);
  assert.equal(WS.opensAtOnce({ ...item, state: 'error' }, { listed: false, declined: false }), false, 'a failed one does not open on this rule');
  assert.equal(WS.boxOpens(item), true, 'the box with what it gave the model opens that text in an editor, as the Claude Code panel\'s box does');
  assert.equal(WS.boxOpens({ ...item, state: 'error' }), false);
});

test('the page wires a search\'s row on a Claude Code page', () => {
  assert.match(PAGE, /const WS = AGENT === 'Claude Code' && window\.ClaudeWebSearch \? window\.ClaudeWebSearch : null;/);
  assert.match(PAGE, /if \(typeof WS !== 'undefined' && WS && item\.name === 'WebSearch'\) \{\n\s+entry\.inBox\.hidden = true;\n\s+WS\.paint\(entry, item, \{ sites: listed \? SCT\.sitesOf\(entry\.countEnd\.hits \|\| \[\]\) : \[\], declined: !!declined, newLook: NEW_LOOK, doc: document \}\);/);
  assert.match(PAGE, /if \(!entry\.shownOnce && prompt == null && WS\.opensAtOnce\(item, \{ listed, declined: !!declined \}\)\) \{ entry\.shownOnce = true; setOpen\(entry, true\); \}/);
  assert.match(PAGE, /if \(typeof WS !== 'undefined' && WS && it\.name === 'WebSearch'\) result = WS\.shownText\(it, result\);/, 'the box shows what the search said without its first line');
  assert.match(PAGE, /CFD\.folds\(entry\)\)\n\s+\|\| \(part === 'output' && typeof WS !== 'undefined' && !!WS && WS\.boxOpens\(entry\.item\) && !box\.classList\.contains\('search-list'\)\)\n(?:\s+\|\| \(part === 'output' && typeof TN [^\n]+\n)?\s+\|\| part === 'output' && !!entry\.outMore/,
    'its box opens the whole text in an editor, like any box that shows only part of its text');
  assert.doesNotMatch(PAGE, /function paintHits\(|function searchHits\(|tool-hits/, 'no list of its own read from the text');
  assert.doesNotMatch(CHAT_SHEET, /\.tool-hits|\.tool-hit\b/);
  assert.ok(at('claude-web-search.css') > at('claude-search-count.css'), 'the sheet after the search list\'s, whose rows it adds to');
  assert.ok(at('claude-web-search.js') > -1 && at('claude-web-search.js') < at('chat.js'));
  assert.match(SHEET, /\.tool\.web-search > \.tool-body > \.tool-out > \.tool-row-label \{[^}]*clip-path: inset\(50%\);/, 'no OUT over its box, still read out');
  assert.match(SHEET, /\.search-host \{[^}]*direction: rtl;[^}]*max-width: 40%;/);
  assert.match(SHEET, /\.tool\.web-search > \.tool-body > \.tool-out pre \{\n\s+background: transparent;/, 'its text on the box\'s own fill');
  assert.match(SHEET, /\.tool\.open > \.search-sites \{\n\s+display: none;/, 'the sites only while the row is folded');
  assert.match(SHEET, /\.tool\.web-search > \.tool-body:not\(:has\(> :not\(\[hidden\]\)\)\) \{\n\s+display: none;/, 'no empty box under a row with nothing to show yet');
});
