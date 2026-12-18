// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The panel sends the agent map before a reset of the view (src/ui/chat-panel.js sendReset): the page draws a reset's
 * rows, the subagent filter among them, in the same frame as the reset, and each message after it in a task of its
 * own, so the map's pill comes in the same frame as the filter or before it, not frames later; on a narrow box the pill
 * pulls the filter up onto its line.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const SID = '0b7f5a1e-0000-4000-8000-00000000c0de';

function conversation() {
  const listeners = new Set();
  return {
    id: SID, engine: 'claude', sent: [],
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    send() {}, abort() {}, setModel: async () => {}, options: () => [],
    attachments: () => ({ images: false, files: false, selection: false }),
    dispose() {},
  };
}

test('a reset of the view comes after the agent map it shows, as the page opens on saved turns and as another page\'s view is adopted', async () => {
  const ended = [{ kind: 'subagent', id: 'a1', title: 'Look around', since: 1000, endedAt: 2000, status: 'done', summary: 'Done.' }];
  let snap = { sessionId: SID, title: 'Notes', activity: 'stopped', background: [], ended };
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: conversation(), listModels: async () => [], respond() {}, snapshot: () => snap });
  /* The saved turns are drawn into the view before the page has loaded, as when a tab opens on a conversation. */
  chat.replay([{ type: 'user', text: 'Look around', at: 1000 }, { type: 'text', text: 'Looked.', at: 2000 }]);
  panel.fromPage({ type: 'ready' });
  await settle();
  const kinds = (list) => list.map((m) => m.type).filter((t) => t === 'reset' || t === 'agentMap');
  const first = panel.posted;
  const mapAt = first.findIndex((m) => m.type === 'agentMap');
  const resetAt = first.findIndex((m) => m.type === 'reset');
  assert.ok(resetAt >= 0, 'the page gets a reset');
  assert.ok(mapAt >= 0 && mapAt < resetAt, `the map comes before it (${kinds(first).join(', ')})`);
  assert.equal(first[mapAt].shown, true);
  assert.deepEqual(first[mapAt].subagents.map((x) => x.title), ['Look around']);
  assert.equal(first.filter((m) => m.type === 'agentMap').length, 1, 'the map is not sent again after the reset');
  /* Another page's view of the conversation, with one more subagent. */
  const from = panel.posted.length;
  snap = { ...snap, ended: [...ended, { ...ended[0], id: 'a2', title: 'Check the notes', since: 3000, endedAt: 4000 }] };
  chat.adopt(chat.state, null);
  await settle();
  const after = panel.posted.slice(from);
  assert.deepEqual(kinds(after).slice(0, 2), ['agentMap', 'reset'], 'the new map before the view');
  assert.deepEqual(after.find((m) => m.type === 'agentMap').subagents.map((x) => x.title), ['Look around', 'Check the notes']);
  chat.dispose();
});
