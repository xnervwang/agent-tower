// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An empty page's Recent sessions (src/host/recent-rows.js, read by chat/index.js recentConversations), as the Claude
 * Code panel's new look lists only the sessions that have a summary: a conversation with no title that has had no
 * message of the user is left out, one kept for a message it had is named as its tab names it, and the page's own
 * conversation is left out.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { recentRows } = require('../../src/host/recent-rows');

const INDEX = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');
const row = (id, extra = {}) => ({ id, title: `Title of ${id}`, agent: 'OpenCode', at: 1000, ...extra });
const untitled = (id, extra = {}) => row(id, { title: '(untitled)', untitled: true, engine: 'opencode', ...extra });

test('a conversation with no title and no message of the user is left out, the titled ones kept in their order', () => {
  const list = [row('a'), untitled('b'), row('c'), untitled('d', { engine: 'claude' })];
  assert.deepEqual(recentRows(list).map((r) => r.id), ['a', 'c']);
});

test('one with no title that the user wrote in is kept, named as its tab and the session list name it', () => {
  const list = [untitled('b', { sent: true }), untitled('x', { engine: 'codex', sent: true }), untitled('y', { engine: 'claude', sent: true })];
  assert.deepEqual(recentRows(list).map((r) => [r.id, r.title]), [['b', 'New conversation'], ['x', '(untitled)'], ['y', 'New conversation']]);
  assert.equal(list[0].title, '(untitled)', 'the list it was given is left as it was');
});

test('what the listing did not say is asked of `sent`, a conversation open here that the user wrote in', () => {
  const list = [untitled('b'), untitled('c')];
  assert.deepEqual(recentRows(list, { sent: (r) => r.id === 'c' }).map((r) => [r.id, r.title]), [['c', 'New conversation']]);
  assert.deepEqual(recentRows(list, { sent: () => { throw new Error('gone'); } }), [], 'a `sent` that fails counts as no message');
});

test("the page's own conversation is left out, and at most `max` rows are given, counted after the ones left out", () => {
  const list = [row('a'), untitled('b'), row('c'), row('d'), row('e')];
  assert.deepEqual(recentRows(list, { except: 'a', max: 2 }).map((r) => r.id), ['c', 'd']);
  assert.deepEqual(recentRows(null), []);
  assert.deepEqual(recentRows([null, { title: 'no id' }, row('a')]).map((r) => r.id), ['a']);
});

test("the empty page's list is read through it, with the folder's rows marked untitled and sent, and the open ones' messages", () => {
  assert.match(INDEX, /const \{ recentRows \} = require\('\.\/src\/host\/recent-rows'\);/);
  const fn = INDEX.slice(INDEX.indexOf('async function folderConversations('), INDEX.indexOf('/* The linked working tree of the window folder'));
  assert.match(fn, /\.\.\.\(marks\.withoutMarks\(r\.title \|\| ''\) \? \{\} : \{ untitled: true, engine: r\.engine \|\| 'opencode' \}\)/, 'a row with no title is marked, with its agent');
  assert.match(fn, /\.\.\.\(Number\(r\.lastUserAt\) > 0 \? \{ sent: true \} : \{\}\)/, 'and one the user wrote in');
  assert.match(fn, /recentRows\(l, \{ except, max: 5, sent: \(r\) => \{ const s = here\.get\(r\.id\); return !!s && Number\(s\.lastUserAt\) > 0; \} \}\)/,
    'the open conversations say whether the user wrote in them');
});

test("the folder's conversations are told by the test the session list uses, which reads a Windows folder without case", () => {
  /* VS Code writes a workspace folder's drive letter small; Codex's list gives a conversation's folder as the system
     spells it, the letter in capitals (src/engines/codex/session-list.js realPath). Compared as strings, every Codex
     conversation would be left out of Recent sessions on Windows. */
  const fn = INDEX.slice(INDEX.indexOf('async function folderConversations('), INDEX.indexOf('/* The linked working tree of the window folder'));
  assert.match(fn, /const inHere = folderTest\(\[folder\(\)\]\);/, "src/folders.js folderTest, on the window's folder");
  assert.ok(!/real\(cwd\) === mine/.test(fn), 'not a comparison of the two paths as strings');
  assert.match(INDEX, /const \{ folderTest \} = require\('\.\.\/src\/folders'\);/);
});

test("the empty page's list names the engines it asks, and Antigravity is not among them: listing starts agy", () => {
  const fn = INDEX.slice(INDEX.indexOf('async function folderConversations('), INDEX.indexOf('/* The linked working tree of the window folder'));
  assert.match(fn, /const quiet = engineRegistry\.ids\(\(d\) => d\.listsQuietly\);/);
  assert.match(fn, /backend\.listSessions\(\{ engines: running \? \[\.\.\.quiet, 'opencode'\] : quiet \}\)/);
  assert.deepEqual(require('../../../src/engines/registry').ids((d) => d.listsQuietly), ['claude', 'codex'], 'the engines listed at once: Claude Code and Codex');
});
