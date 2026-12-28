// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where a chat page lists its bookmarks; this is the same for every agent. A page in a tab lists them in its Bookmarks panel,
 * which Bookmarks in its header opens, so the list of your messages behind the rail's handle has none and lists only
 * your messages; a page in the sidebar has no header and no Bookmarks panel, so it lists them with
 * your messages. A reply's Bookmark button says in its hover where the bookmark is listed.
 *
 * The page's own code runs here against stand-in elements: the hover (MARK_TIP and paintMark) and renderSide's call of outlineRows.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');
const chatText = require('./page-text');
const { pageHook } = require('./page-hook');

const PAGE = chatText.script();
const grab = (re) => { const m = re.exec(PAGE); assert.ok(m, `media/chat.js has ${re}`); return m[0]; };

/* The Bookmark button's hover on a page of agent `agent` (Codex by default) with Bookmarks panel `MP` (null if there
   is none), pressed if `on`; with `named`, the hover and the screen reader name as a pair. With `given`, the row's item
   is given to paintMark rather than held by the entry, as a failed row's is while its entry is made (fillTurnError). */
function hover(MP, on, agent = 'Codex', named = false, given = false) {
  const run = new Function('MP', 'marked', 'AGENT', 'named', 'given', 'hook',
    `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${grab(/\n {2}const MARK_TIP = [^\n]*\n/)}${grab(/\n {2}function paintMark\(host, item = host\.item\) \{[\s\S]*?\n {2}\}\n/)}
     const attrs = {};
     const btn = { title: '', classList: { toggle() {} }, setAttribute(k, v) { attrs[k] = v; } };
     const host = given ? { markBtn: btn } : { item: { id: 'i3' }, markBtn: btn };
     if (given) paintMark(host, { id: 'i3' }); else paintMark(host);
     return named ? [host.markBtn.title, attrs['aria-label']] : host.markBtn.title;`);
  return run(MP, new Set(on ? ['i3'] : []), agent, named, given, pageHook({ AGENT: agent }));
}

/* The rows renderSide lists for `items` with the bookmarks `marked`, on a page of `agent` with the panel `MP`, none of
   the replies bookmarked having gone back behind Show older messages (markedItems, markedAll). */
function listed(items, marked, MP, agent) {
  const run = new Function('C', 'entries', 'marked', 'MP', 'AGENT', 'KIT', 'stamp', 'markedItems', 'markedAll',
    `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${grab(/\n {4}const rows = C\.outlineRows\([\s\S]*?\);\n/)} return rows;`);
  const entries = items.map((item) => ({ item }));
  return run(C, entries, marked, MP, agent, null, () => '10:00', () => entries.map((e) => e.item), () => marked);
}

const ITEMS = [
  { id: 'i1', kind: 'user', text: 'Why does the import fail?', at: 1 },
  { id: 'i2', kind: 'text', text: 'Reading the importer.', at: 2 },
  { id: 'i3', kind: 'text', text: '## The date column\nIt is parsed as text.', at: 3 },
  { id: 'i4', kind: 'compaction', status: 'completed', at: 4 },
  { id: 'i5', kind: 'user', text: 'Fix it', at: 5 },
];

test('a page in a tab lists your messages behind the rail and its bookmarks only in its Bookmarks panel', () => {
  const panel = {};
  for (const agent of ['Claude Code', 'OpenCode', 'Codex']) {
    const rows = listed(ITEMS, new Set(['i3']), panel, agent);
    assert.deepEqual(rows.filter((r) => r.kind !== 'compaction' && r.kind !== 'rule').map((r) => [r.kind, r.id]), [['user', 'i1'], ['user', 'i5']],
      `${agent}: your messages, no bookmark`);
  }
  assert.equal(hover(panel, false), 'Bookmark the reply; your bookmarks are in Bookmarks at the top right',
    'a Codex page\'s Bookmark hover says where to open the panel: Bookmarks at the right end of the header');
  assert.equal(hover(panel, true), 'Remove the bookmark');
  /* On a Claude Code or OpenCode page the Bookmark button uses the Claude Code panel's words, for both its hover and
     its screen reader name. */
  for (const agent of ['Claude Code', 'OpenCode']) {
    assert.deepEqual(hover(panel, false, agent, true), ['Bookmark response', 'Bookmark response'], agent);
    assert.deepEqual(hover(panel, true, agent, true), ['Remove bookmark', 'Remove bookmark'], agent);
    assert.deepEqual(hover(null, false, agent, true), ['Bookmark response', 'Bookmark response'], `${agent}, in the sidebar`);
    assert.deepEqual(hover(panel, true, agent, true, true), ['Remove bookmark', 'Remove bookmark'], `${agent}, a failed row's Bookmark by the item given`);
  }
});

test('a page in the sidebar, with no Bookmarks panel, lists its bookmarks with your messages', () => {
  for (const agent of ['Claude Code', 'OpenCode', 'Codex']) {
    const rows = listed(ITEMS, new Set(['i3']), null, agent);
    assert.deepEqual(rows.filter((r) => r.kind !== 'compaction' && r.kind !== 'rule').map((r) => [r.kind, r.id, r.label]),
      [['user', 'i1', 'Why does the import fail?'], ['bookmark', 'i3', 'The date column'], ['user', 'i5', 'Fix it']], `${agent}: the bookmarked reply among your messages`);
  }
  assert.equal(hover(null, false), 'Bookmark the reply; your bookmarks are listed with your messages');
  assert.equal(hover(null, true), 'Remove the bookmark');
});

test('the page has the Bookmarks panel just where its header has Bookmarks', () => {
  assert.match(PAGE, /\n {2}const MP = headMarks && window\.BookmarksPanel \? window\.BookmarksPanel\.create\(\{/,
    'the panel is made for the header\'s Bookmarks, which only a page in a tab has (src/ui/chat-panel.js)');
});
