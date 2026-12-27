// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for where a conversation's events that the conversation host gives anew go (src/host/reset-history.js): given
 * while the conversation still opens in this window, they are what its page is made from, rather than the history read
 * before them, which is how a page came up empty after an update; given later, before its entry is made, they replace
 * that conversation's history, both ending with the lines this window draws after the history it opens with; once its
 * entry is made, they go to the entry as given, and each page that shows it draws them.
 * index.js opens a conversation and takes the host's resets through it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createResets } = require('../../src/host/reset-history');

const INDEX = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');
const historyFor = (events) => ({ events: events.slice(), records: events.map((e) => e.text) });
const WHOLE = [{ type: 'userMessage', text: 'the first question' }, { type: 'text', text: 'the whole reply' }];

function setup() {
  const entries = new Map();
  const pages = [];
  const r = createResets({ historyFor, entryOf: (id) => entries.get(id) || null, pagesOf: (id) => pages.filter((p) => p.id === id) });
  const page = (id) => { const p = { id, drawn: [], replaceHistory(ev) { this.drawn.push(ev); } }; pages.push(p); return p; };
  const conv = () => ({ saved: null, dropped: 0, dropLate() { this.dropped += 1; } });
  return { r, entries, page, conv };
}

test('events given anew while the conversation opens, before its history is in, are what its page is made from', () => {
  const { r, conv } = setup();
  const anew = r.watch('c1');
  /* The history the opening read: the empty one a relayed conversation has when the earlier host gave none. */
  const read = historyFor([]);
  assert.equal(r.reset({ id: 'c1', events: WHOLE }), 0, 'no page shows it yet');
  const c = conv();
  c.saved = anew.given() || read;
  anew.hand(c);
  assert.deepEqual(c.saved.events, WHOLE, 'the page is made from the events given anew, not from the empty history read before them');
});

test('events given anew after its history is in, before its entry is made, replace that history', () => {
  const { r, conv } = setup();
  const anew = r.watch('c1');
  const c = conv();
  c.saved = anew.given() || historyFor([]);
  anew.hand(c);
  assert.deepEqual(c.saved.events, [], 'nothing given anew yet');
  r.reset({ id: 'c1', events: WHOLE });
  assert.deepEqual(c.saved.events, WHOLE);
  assert.equal(c.dropped, 1, 'the events kept for the page that came before the reset are dropped');
});

test('once its entry is made, events given anew go to the entry and are drawn on each page that shows it', () => {
  const { r, entries, page, conv } = setup();
  const anew = r.watch('c1');
  const c = conv();
  c.saved = anew.given() || historyFor([]);
  anew.hand(c);
  entries.set('c1', { conversation: c });
  r.opened('c1');
  const p1 = page('c1');
  const p2 = page('c1');
  const other = page('c2');
  assert.equal(r.reset({ id: 'c1', events: WHOLE }), 2);
  assert.deepEqual(c.saved.events, WHOLE);
  assert.equal(c.dropped, 1, 'once, though the opening and the entry hold the same conversation');
  assert.deepEqual([p1.drawn, p2.drawn, other.drawn], [[WHOLE], [WHOLE], []]);
  /* Another conversation's reset, with no opening or entry of its own, changes nothing here. */
  assert.equal(r.reset({ id: 'c3', events: WHOLE }), 0);
});

test('events given anew while it opens end with the lines this window draws after its history; once its entry is made they are drawn as given', () => {
  const { r, entries, page, conv } = setup();
  /* The grey line saying what a Claude Code conversation with no model of its own opened with (index.js openSaid). */
  const NOTE = { type: 'other', kind: 'localCommand', text: 'opened on the transcript model' };
  const anew = r.watch('c1', [NOTE]);
  r.reset({ id: 'c1', events: WHOLE });
  const c = conv();
  c.saved = anew.given() || historyFor([NOTE]);
  anew.hand(c);
  assert.deepEqual(c.saved.events, [...WHOLE, NOTE], 'given before the history is in: the page is made from them and the line');
  r.reset({ id: 'c1', events: WHOLE });
  assert.deepEqual(c.saved.events, [...WHOLE, NOTE], 'given after the history is in, before its entry is made');
  entries.set('c1', { conversation: c });
  r.opened('c1');
  const p = page('c1');
  const LATER = [...WHOLE, { type: 'text', text: 'a later reply' }];
  r.reset({ id: 'c1', events: LATER });
  assert.deepEqual(c.saved.events, LATER, 'its page made, the line it showed once is not put after later replies');
  assert.deepEqual(p.drawn, [LATER]);
});

test('index.js watches an opening before it reads the history, makes its page from what was given anew, and takes the host\'s resets through it', () => {
  const noted = INDEX.indexOf("const noted = openSaid.map((t) => ({ type: 'other', kind: 'localCommand', title: t, at: Date.now() }));");
  const open = INDEX.indexOf('const anew = resets.watch(id, noted);');
  const read = INDEX.indexOf('try { ({ events, took } = await historyFrom(inner)); }');
  assert.ok(noted > 0 && open > noted, 'the lines saying what it opened with go with the opening');
  assert.ok(read > open, 'the opening is watched before its history is read');
  assert.match(INDEX, /if \(noted\.length\) events = \[\.\.\.\(Array\.isArray\(events\) \? events : \[\]\), \.\.\.noted\];/);
  assert.match(INDEX, /conv\.saved = anew\.given\(\) \|\| historyFor\(events\);\n\s*anew\.hand\(conv\);/);
  assert.match(INDEX, /subs\.push\(backend\.onDidReset\(\(\{ id, events \}\) => \{\n\s*const drawn = resets\.reset\(\{ id, events \}\);/);
  assert.match(INDEX, /subs\.push\(manager\.onDidChange\(\(e\) => \{ const id = e && e\.sessionId; if \(id && manager\.get\(id\)\) resets\.opened\(id\); \}\)\);/);
  assert.match(INDEX, /pagesOf: \(id\) => \[\.\.\.chats\]\.filter\(\(c\) => !c\.disposed && c\.conversation && c\.conversation\.id === id\)/);
});
