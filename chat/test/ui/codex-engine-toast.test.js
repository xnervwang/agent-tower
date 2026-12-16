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
