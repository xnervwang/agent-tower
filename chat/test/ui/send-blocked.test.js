// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation that takes no message, as a Codex one started with no folder open (src/engines/codex/no-folder.js):
 * the panel tells the page with its caps (src/host/send-blocked.js), the page refuses before it empties the box and
 * shows Codex's own dialog in the page (media/send-blocked.js), and a send the engine refused all the same brings the
 * dialog up with the words back in the box, rather than an error notification.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const host = require('../../src/host/send-blocked');
const SB = require('../../media/send-blocked.js');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const OWN = fs.readFileSync(path.join(ROOT, 'media', 'send-blocked.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'send-blocked.css'), 'utf8');
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
const NO_FOLDER = 'Please open a folder or workspace to continue';
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));

function setup(conversation) {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {} });
  return { vscode, panel, chat };
}
const conv = (more = {}) => ({ id: '01a27300-0000-7000-8000-00000000b10c', engine: 'codex', cwd: '', on: () => () => {}, abort() {}, setModel: async () => {}, ...more });

test('the host: a conversation\'s reason gives the dialog, a send refused for want of a folder gives it too', () => {
  assert.deepEqual(host.blockOf(conv({ sendBlocked: () => NO_FOLDER })), { title: 'Unable to send message', message: NO_FOLDER });
  assert.equal(host.blockOf(conv({ sendBlocked: () => '' })), null);
  assert.equal(host.blockOf(conv()), null, 'an engine without sendBlocked() sends');
  assert.equal(host.blockOf(conv({ sendBlocked: () => { throw new Error('gone'); } })), null);
  const refused = { type: 'turnEnd', turnId: '', reason: 'error', at: 1, error: { kind: 'unavailable', message: NO_FOLDER, noFolder: true } };
  assert.deepEqual(host.refusedOf(refused), { title: 'Unable to send message', message: NO_FOLDER });
  assert.equal(host.refusedOf({ ...refused, error: { kind: 'unavailable', message: 'The conversation is closed' } }), null, 'another refusal is not this one');
  assert.equal(host.refusedOf(null), null);
});

test('the panel: the caps carry the reason, and a send the engine refused brings the dialog up with the words back in the box', async () => {
  const sent = [];
  const blocked = setup(conv({ sendBlocked: () => NO_FOLDER, send: async (text) => { sent.push(text); return { type: 'turnEnd', turnId: '', reason: 'error', at: 1, error: { kind: 'unavailable', message: NO_FOLDER, noFolder: true } }; } }));
  blocked.panel.fromPage({ type: 'ready' });
  await settle();
  const caps = blocked.panel.posted.filter((m) => m.type === 'caps').pop();
  assert.deepEqual(caps && caps.sendBlock, { title: 'Unable to send message', message: NO_FOLDER });
  blocked.panel.fromPage({ type: 'send', text: 'hello' });
  await settle();
  assert.deepEqual(sent, ['hello'], 'the engine is still asked, and refuses');
  const after = blocked.panel.posted.filter((m) => m.type === 'sendBlocked' || m.type === 'draft').map(({ now, ...m }) => m);
  assert.deepEqual(after, [{ type: 'sendBlocked', title: 'Unable to send message', message: NO_FOLDER }, { type: 'draft', text: 'hello' }]);
  assert.deepEqual(blocked.vscode.rec.errors, [], 'no error notification');
  blocked.chat.dispose();

  const plain = setup(conv({ cwd: '/w', send: async () => null }));
  plain.panel.fromPage({ type: 'ready' });
  await settle();
  assert.equal(plain.panel.posted.filter((m) => m.type === 'caps').pop().sendBlock, null, 'a conversation that sends has no reason');
  plain.chat.dispose();
});

test('the page: what the caps and the message say, and where chat.js asks before it sends', () => {
  assert.deepEqual(SB.blockOf({ type: 'caps', sendBlock: { title: 'Unable to send message', message: NO_FOLDER } }), { title: 'Unable to send message', message: NO_FOLDER });
  assert.deepEqual(SB.blockOf({ type: 'sendBlocked', message: NO_FOLDER }), { title: 'Unable to send message', message: NO_FOLDER }, 'Codex\'s title when none is given');
  assert.equal(SB.blockOf({ type: 'caps', sendBlock: null }), null);
  assert.equal(SB.blockOf({ type: 'caps', sendBlock: { message: '  ' } }), null);
  assert.equal(SB.refuse(), false, 'nothing refused before the caps say so');
  const fn = PAGE.slice(PAGE.indexOf('  function submit(how) {'), PAGE.indexOf("  input.addEventListener('keydown'"));
  const at = fn.indexOf('window.SendBlocked.refuse()');
  assert.ok(at > 0 && at < fn.indexOf("input.value = ''") && at < fn.indexOf("api.postMessage({ type: 'setGoal'") && at < fn.indexOf('api.postMessage(msg)'),
    'chat.js asks before it sends anything or empties the box');
  assert.ok(PANEL.indexOf("media('send-blocked.js')") > 0 && PANEL.indexOf("media('send-blocked.js')") < PANEL.indexOf("media('chat.js')"), 'the page loads it before chat.js');
  assert.match(PANEL, /media\('send-blocked\.css'\)/);
});

test('the dialog: Codex\'s words, OK and the close button, Escape and a click beside it close it, and its colours are the theme\'s', () => {
  assert.match(OWN, /ok\.textContent = 'OK';/);
  assert.match(OWN, /shut\.setAttribute\('aria-label', 'Close dialog'\);/);
  assert.match(OWN, /box\.setAttribute\('role', 'dialog'\);/);
  assert.match(OWN, /window\.addEventListener\('keydown', \(e\) => \{\n\s*if \(!cover \|\| cover\.hidden\) return;\n\s*if \(e\.key === 'Escape'/, 'Escape is taken before the page\'s own keys, wherever the focus is');
  assert.match(OWN, /if \(e\.target === cover\) close\(\);/);
  assert.doesNotMatch(OWN, /innerHTML/, 'its words are set as text');
  assert.doesNotMatch(CSS, /#[0-9a-f]{3,8}\b|rgba?\(/i, 'no colour of its own');
  assert.match(CSS, /\.sb-ok \{[^}]*width: 100%;[^}]*background: var\(--vscode-button-background\);/s, 'a wide OK in the button colour');
  assert.match(CSS, /\.sb-cover \{[^}]*background: color-mix\(in oklab, var\(--vscode-editor-background\) 80%, transparent\);/s,
    "the page shows through the editor's background at 80%, as through the cover of Codex's own dialogs");
  assert.doesNotMatch(CSS, /\.sb-cover \{[^}]*widget-shadow/s, 'not through the darker shadow colour');
});
