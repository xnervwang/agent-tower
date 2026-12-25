// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Text put in a message box from elsewhere, landing on a Codex sub-agent's page that has no message box: a prefill (the
 * work plan's pen, a supervisor's suggested answer) is not received for the same reason a message drafted from
 * another conversation is, and the reason says so.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const fake = require('./fake-vscode');

const { vscode: hostVscode } = fake.create();
fake.install(hostVscode);
const { ChatPanel } = require('../../src/ui/chat-panel');
const ui = require('../ui/fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');

function panel() {
  const vscode = ui.createFakeVscode();
  const fakePanel = ui.createFakePanel();
  const conv = { id: 'ses_nobox', on() { return () => {}; }, send() { throw new Error('a prefill sent a message'); }, abort() {}, setModel: async () => {}, setOption: async () => {}, dispose() {} };
  const chat = new ChatPanel({ vscode, panel: fakePanel, extensionUri: ui.Uri.file(ROOT), conversation: conv, listModels: async () => [], respond() {} });
  fakePanel.fromPage({ type: 'ready' });
  return { fakePanel, chat };
}

test('a prefill a page with no message box turns away resolves as noBox, and other refusals as false', async () => {
  const { fakePanel, chat } = panel();
  const asked = chat.prefill('About row 2 (Ship it): ', 2000);
  const m = fakePanel.posted.filter((x) => x.type === 'prefill').pop();
  fakePanel.fromPage({ type: 'prefilled', id: m.id, ok: false, noBox: true });
  assert.equal(await asked, 'noBox');
  const refused = chat.prefill('x', 2000);
  const m2 = fakePanel.posted.filter((x) => x.type === 'prefill').pop();
  fakePanel.fromPage({ type: 'prefilled', id: m2.id, ok: false });
  assert.equal(await refused, false);
  const taken = chat.prefill('y', 2000);
  const m3 = fakePanel.posted.filter((x) => x.type === 'prefill').pop();
  fakePanel.fromPage({ type: 'prefilled', id: m3.id, ok: true });
  assert.equal(await taken, true);
  chat.dispose();
});

test('the host says a prefill was not received because the page shows no message box', () => {
  const index = read('index.js');
  const prefill = index.slice(index.indexOf('async function prefill('), index.indexOf('const runsUnasked = () =>'));
  assert.ok(prefill.length > 0 && prefill.length < 2000, 'prefill() and the comment after it');
  assert.match(prefill, /if \(ok === 'noBox'\) return \{ outcome: 'notReceived', reason: 'its chat page shows no message box for it' \};/);
  assert.ok(prefill.indexOf("ok === 'noBox'") < prefill.indexOf('ok === false'), 'before the general refusal');
});
