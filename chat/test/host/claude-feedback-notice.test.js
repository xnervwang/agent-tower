// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Report a problem's answer on the host (src/host/claude-extras.js): the page's box closes as soon as Send is pressed,
 * as Claude Code's panel's does, so every report that does not go is said in an error notification in the panel's
 * words: one the conversation refuses or cannot be asked for, and one whose call throws, as well as one the program
 * answers with an error. A report that went is said in a notification too.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const X = require('../../src/host/claude-extras');
const { createFakeVscode } = require('../ui/fake-vscode');

const until = async (ok, ms = 2000) => { const end = Date.now() + ms; while (!ok() && Date.now() < end) await new Promise((r) => setTimeout(r, 5)); return ok(); };

function host(conv) {
  const vscode = createFakeVscode();
  const c = { id: 'conv-fb', engine: 'claude', cwd: '/w', readSessionChanges: async () => ({ files: [] }), sessionChangeText: async () => null,
    commands: () => [], options: () => [{ id: 'mode', value: 'default' }], ...conv };
  const posted = [];
  const x = X.createClaudeExtras({ vscode, conversation: c, post: (m) => posted.push(m) });
  const done = () => posted.filter((m) => m.type === 'claudeOpDone');
  const submit = async (text) => {
    const n = done().length;
    x.onMessage({ type: 'claudeOp', seq: n + 1, kind: 'feedbackSubmit', text });
    await until(() => done().length > n);
    return done()[n];
  };
  return { vscode, submit };
}
const SENT = { offered: true, savesLocally: false };
const SAVED = { offered: true, savesLocally: true };

test('a conversation that cannot be asked for a report says so in an error notification', async () => {
  const h = host({ feedback: () => SENT });
  const r = await h.submit('it broke');
  assert.equal(r.ok, false);
  assert.deepEqual(h.vscode.rec.errors, ["Couldn't send feedback: Claude Code does not give this here."]);
});

test('a report whose call throws says why in an error notification, in the words for a report sent or saved', async () => {
  const sent = host({ feedback: () => SENT, submitFeedback: async () => { throw new Error('the host is gone'); } });
  assert.equal((await sent.submit('it broke')).ok, false);
  assert.deepEqual(sent.vscode.rec.errors, ["Couldn't send feedback: the host is gone"]);
  const saved = host({ feedback: () => SAVED, submitFeedback: async () => { throw new Error('disk full'); } });
  assert.equal((await saved.submit('it broke')).ok, false);
  assert.deepEqual(saved.vscode.rec.errors, ["Couldn't save the report to this computer: disk full"]);
});

test('a report the program refuses, and one that went, are each said in a notification once', async () => {
  const refused = host({ feedback: () => SENT, submitFeedback: async () => ({ error: "Couldn't send feedback: The feedback service is unavailable." }) });
  const r = await refused.submit('it broke');
  assert.deepEqual([r.ok, r.error && r.error.code, refused.vscode.rec.errors], [false, 'failed', ["Couldn't send feedback: The feedback service is unavailable."]]);
  const went = host({ feedback: () => SENT, submitFeedback: async () => ({ feedbackId: 'fb-9', notice: 'Thank you for your report! Feedback ID: fb-9' }) });
  assert.equal((await went.submit('it broke')).ok, true);
  await until(() => went.vscode.rec.infos.length > 0);
  assert.deepEqual([went.vscode.rec.infos, went.vscode.rec.errors], [['Thank you for your report! Feedback ID: fb-9'], []]);
});
