// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex engine's own toasts (src/engines/contract.js { type: 'toast' }), such as a move to another channel that
 * waits for Codex to let go of the conversation: the Codex host (src/host/codex-chrome.js) gives each to the page as a
 * note, which the Codex page shows in its notifications.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const host = require('../../src/host/codex-chrome');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

test('an engine toast reaches the Codex page as a note, which it shows in its notifications', async () => {
  const notes = [];
  const listeners = new Set();
  const conversation = { id: 'th1', cwd: '/w', on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); } };
  const c = host.createCodexChrome({ conversation, engine: () => null, post: (m) => { if (m.type === 'note') notes.push(m.text); }, vscode: {} });
  c.ready();
  await new Promise((r) => setImmediate(r));
  const text = 'Moving this conversation to channel Two. Codex on channel One lets go of it within about a minute; a message sent meanwhile goes once it has moved.';
  for (const fn of listeners) { fn({ type: 'toast', level: 'info', text, at: 1 }); fn({ type: 'toast', level: 'info', text: '', at: 2 }); fn({ type: 'text', delta: 'x' }); }
  assert.deepEqual(notes, [text], 'each toast with words goes to the page once, and nothing else does');
  assert.match(PAGE, /function showNote\(text, level\) \{\n    if \(AGENT === 'Codex' && window\.CodexMcpReauth\) \{ window\.CodexMcpReauth\.notify\(\{ el, icon \}, text, level\); return; \}/, 'the Codex page shows a note in its notifications');
  assert.match(PAGE, /\} else if \(m\.type === 'note'\) \{\n      showNote\(typeof m\.text === 'string' \? m\.text : '', m\.level\);/, 'and a note from the host is shown as one, at the level it gives');
  c.dispose();
});

test('Codex\'s warning that a model has no metadata reaches a page of the window once for the conversation, at the warning level', async () => {
  const text = 'Model metadata for `gpt-test` not found. Defaulting to fallback metadata; this can degrade performance and cause issues.';
  const page = (id) => {
    const notes = [];
    const listeners = new Set();
    const conversation = { id, cwd: '/w', on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); } };
    const c = host.createCodexChrome({ conversation, engine: () => null, post: (m) => { if (m.type === 'note') notes.push([m.text, m.level]); }, vscode: {} });
    return { c, notes, tell: (ev) => { for (const fn of listeners) fn(ev); } };
  };
  const one = page('th-metadata-1');
  const early = { type: 'toast', level: 'warning', text, at: 1 };
  one.tell(early);
  assert.deepEqual(one.notes, [], 'none goes to a page that is not up yet');
  one.c.ready();
  await new Promise((r) => setImmediate(r));
  one.tell(early);
  one.tell({ ...early, at: 2 });
  assert.deepEqual(one.notes, [[text, 'warning']], 'the first one once the page is up goes to it at the warning level, and the next ones do not');
  const again = page('th-metadata-1');
  again.c.ready();
  await new Promise((r) => setImmediate(r));
  again.tell({ ...early, at: 3 });
  assert.deepEqual(again.notes, [], 'nor to another page of the same conversation in this window');
  const other = page('th-metadata-2');
  other.c.ready();
  await new Promise((r) => setImmediate(r));
  other.tell({ ...early, at: 4 });
  assert.deepEqual(other.notes, [[text, 'warning']], 'another conversation gets its own');
  one.c.dispose(); again.c.dispose(); other.c.dispose();
});
