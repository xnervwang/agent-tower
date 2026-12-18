// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The parts of a chat page's saved state that are about its conversation (the list of the user's messages left open,
 * the subagent filter, the folded permission requests, the bookmarks, the plans answered) belong to that conversation
 * (media/view-state.js): the sidebar's pages share one saved state, so each conversation's parts are kept under its id
 * and a page takes only its own, as with its draft.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const V = require('../../media/view-state');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

test("a conversation's parts are its own: another conversation shown after it in the same view does not get them", () => {
  let s = V.put({ draft: 'kept apart', draftOf: 'a' }, 'a', { outline: true, subagentView: 'child-1', hideSubagents: false });
  s = V.put(s, 'a', { foldedRequests: ['r1'], bookmarks: ['m1'], planAnswered: ['p1'] });
  assert.deepEqual(V.own(s, 'a'), { outline: true, subagentView: 'child-1', hideSubagents: false, foldedRequests: ['r1'], bookmarks: ['m1'], planAnswered: ['p1'] });
  assert.deepEqual(V.own(s, 'b'), {}, 'the next conversation in the sidebar starts with its list shut, all its rows shown');
  s = V.put(s, 'b', { subagentView: 'all', hideSubagents: false });
  assert.equal(V.own(s, 'a').subagentView, 'child-1', 'what the other conversation saves leaves this one\'s as they were');
  assert.equal(V.own(s, 'a').outline, true);
  assert.deepEqual([s.draft, s.draftOf], ['kept apart', 'a'], 'the rest of the state, such as the draft, is untouched');
  for (const k of V.KEYS) assert.equal(Object.prototype.hasOwnProperty.call(s, k), false, `${k} is kept for its conversation only`);
});

test('a state saved before the parts named their conversation is the page\'s own, and only the conversations saved last are kept', () => {
  const old = { outline: true, hideSubagents: true, subagentView: 'main', draft: 'x' };
  assert.deepEqual(V.own(old, 'tab-1'), { outline: true, hideSubagents: true, subagentView: 'main' }, 'a tab restored after a reload keeps what it had');
  const s = V.put(old, 'tab-1', { outline: false });
  assert.deepEqual(V.own(s, 'tab-1'), { outline: false, hideSubagents: true, subagentView: 'main' }, 'and saving moves it under its conversation');
  let many = {};
  for (let i = 0; i < V.MAX + 5; i++) many = V.put(many, `c${i}`, { outline: true });
  assert.equal(Object.keys(many.views).length, V.MAX);
  assert.deepEqual(V.own(many, 'c0'), {}, 'the ones saved first are dropped');
  assert.equal(V.own(many, `c${V.MAX + 4}`).outline, true);
  many = V.put(many, 'c5', { outline: false });
  assert.equal(Object.keys(many.views).pop(), 'c5', 'a conversation saved again counts as saved last');
  assert.deepEqual(V.own(null, 'a'), {});
  assert.deepEqual(V.own({ views: [] }, 'a'), {}, 'views that are not a record give nothing');
});

test("a Codex page keeps no list of the user's messages open, as Codex's own page has it only while the page lives", () => {
  let s = V.put({}, 'a', { outline: true, subagentView: 'child-1' }, 'Codex');
  assert.deepEqual(V.own(s, 'a', 'Codex'), { subagentView: 'child-1' }, 'shown again in the sidebar, or its tab reloaded, the list is shut and the rest is kept');
  assert.equal(Object.prototype.hasOwnProperty.call(s.views.a, 'outline'), false, 'and it is not saved');
  s = V.put({ views: { a: { outline: true, bookmarks: ['m1'] } } }, 'a', { foldedRequests: ['r1'] }, 'Codex');
  assert.deepEqual(s.views.a, { bookmarks: ['m1'], foldedRequests: ['r1'] }, 'one saved open before is dropped the next time the page saves');
  assert.deepEqual(V.own({ outline: true, hideSubagents: true }, 'tab-1', 'Codex'), { hideSubagents: true }, 'a state from before the parts named their conversation too');
  const other = V.put({}, 'a', { outline: true }, 'Claude Code');
  assert.equal(V.own(other, 'a', 'Claude Code').outline, true, "another agent's page keeps its list open as it was left");
});

test('the page reads and saves those parts for the conversation its body names', () => {
  assert.match(PAGE, /const kept = \(\(\) => \{\n\s*if \(!window\.ViewState\) return api\.getState\(\) \|\| \{\};\n\s*const id = document\.body\.dataset\.conversation \|\| '';\n\s*const own = window\.ViewState\.own\(api\.getState\(\), id, AGENT\);/,
    'the parts saved for its conversation, or, if none are saved, those the previous page kept (src/ui/views-carry.js)');
  const keep = PAGE.slice(PAGE.indexOf('function keep(patch) {'), PAGE.indexOf('function keep(patch) {') + 300);
  assert.match(keep, /window\.ViewState\.put\(st, document\.body\.dataset\.conversation \|\| '', patch, AGENT\)/);
  assert.doesNotMatch(PAGE, /api\.setState\(\{ \.\.\.\(api\.getState\(\) \|\| \{\}\), planAnswered/, 'the plans answered are saved through keep() too');
  assert.match(PAGE, /keep\(\{ planAnswered: \[\.\.\.planAnswered\]\.slice\(-50\) \}\);/);
  const conversation = createFakeConversation({ turns: [] });
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {} });
  try {
    const html = panel.webview.html;
    const at = html.indexOf('view-state.js');
    assert.ok(at > 0 && at < html.indexOf('/chat.js"'), 'the page loads view-state.js before chat.js');
  } finally { chat.dispose(); }
});

test('a Codex page saves its reading position per conversation; the other agents\' pages save none', () => {
  const place = { id: 'i12', offset: 40, words: 'Earlier answer' };
  let s = V.put({}, 'a', { reading: place }, 'Codex');
  s = V.put(s, 'b', { reading: { id: 'i3', offset: 0, words: 'Other' } }, 'Codex');
  assert.deepEqual(V.own(s, 'a', 'Codex'), { reading: place }, 'shown again in the sidebar, the conversation has its own place');
  assert.deepEqual(V.own(s, 'b', 'Codex').reading.id, 'i3', 'the other conversation keeps its own place');
  s = V.put(s, 'a', { reading: null }, 'Codex');
  assert.deepEqual(V.own(s, 'a', 'Codex'), { reading: null }, 'at the log\'s end it keeps no row');
  for (const agent of ['Claude Code', 'OpenCode']) {
    assert.deepEqual(V.own(V.put({}, 'a', { reading: place }, agent), 'a', agent), {}, `a ${agent} page keeps no place`);
  }
});
