// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A click on a supervisor's name opens its conversation from two places: the small words under a message it passed on,
 * and the plan bar's supervisor label. When Agent Tower knows of no such conversation, each says so in its own words:
 * the message's names the supervisor that sent it, the plan bar's the conversation's supervisor.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const SUP = 'fa4efa4e-0000-4000-8000-000000000015';
const settle = (ms = 10) => new Promise((r) => setTimeout(r, ms));

function setup() {
  const vscode = createFakeVscode();
  vscode.env.language = 'en';
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.id = 'ses_target0002';
  const opened = [];
  const supervisor = { badge: () => ({ mode: 'auto' }), open: async (...a) => { opened.push(a); return 'nowhere'; } };
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {}, supervisor });
  return { vscode, panel, chat, opened };
}

test('the plan bar\'s supervisor label says where the click came from, and the name under a message does not', () => {
  const posted = [];
  P.planBarCalls((m) => posted.push(m)).onSupervisor({ sourceId: 'claude-code', sessionId: SUP, title: 'Lead' });
  assert.deepEqual(posted, [{ type: 'openSupervisor', sourceId: 'claude-code', sessionId: SUP, title: 'Lead', from: 'planBar' }]);
  const page = chatText.script();
  assert.match(page, /const relay = target\.closest\('a\.relay-name'\);[\s\S]{0,80}openRelay\(relay\);/);
  assert.match(page, /function openRelay\(name\) \{\n\s*const m = P\.relayOpens\(name\.dataset\);\n\s*if \(m\) api\.postMessage\(m\);/);
  assert.deepEqual(P.relayOpens({ source: 'claude-code', session: SUP, title: 'Lead' }), { type: 'openSupervisor', sourceId: 'claude-code', sessionId: SUP, title: 'Lead' });
  assert.equal(P.relayOpens({ source: 'claude-code', session: '' }), null);
});

test('a supervisor Agent Tower does not know of is named in the words of the place it was clicked', async () => {
  const t = setup();
  try {
    t.panel.fromPage({ type: 'openSupervisor', sourceId: 'claude-code', sessionId: SUP, title: 'Lead', from: 'planBar' });
    await settle();
    t.panel.fromPage({ type: 'openSupervisor', sourceId: 'claude-code', sessionId: SUP, title: 'Lead' });
    await settle();
    assert.equal(t.opened.length, 2, 'both open the supervisor\'s conversation');
    assert.deepEqual([t.vscode.rec.infos, t.vscode.rec.errors], [[
      "This conversation's supervisor is not among the conversations Agent Tower knows of.",
      "The supervisor's conversation that sent this message is not among the conversations Agent Tower knows of.",
    ], []]);
  } finally { t.chat.dispose(); }
});
