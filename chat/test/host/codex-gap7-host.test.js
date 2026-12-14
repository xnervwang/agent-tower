// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of what a Codex page has as Codex's own has it: the home page's MCP list has only the servers
 * Codex's status list has, a sign-in Codex does not know said to support none; the Share feedback dialog only sends,
 * with no copy kept on this machine; a sub-agent's page is given its nickname and own title; and a message drafted
 * from elsewhere for a page with no message box is not received, saying why.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const cmds = require('../../src/host/codex-cmds');
const X = require('../../src/host/codex-composer');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const settle = () => new Promise((r) => setTimeout(r, 20));

test('the home page\'s MCP list has only the servers Codex\'s status list has, by name', () => {
  const rows = cmds.homeServers([
    { name: 'notes', listed: true, enabled: true, authStatus: 'unsupported' },
    { name: 'project_notes', listed: false, enabled: true, authStatus: 'unknown' },
    { name: 'http_dead', listed: true, enabled: true, authStatus: 'unknown' },
    { name: 'off_one', listed: true, enabled: false, authStatus: 'unsupported' },
    { name: 'oauth', listed: true, enabled: true, authStatus: 'oAuth' },
  ]);
  assert.deepEqual(rows, [
    { name: 'http_dead', state: 'Enabled', how: 'Auth unsupported' },
    { name: 'notes', state: 'Enabled', how: 'Auth unsupported' },
    { name: 'oauth', state: 'Enabled', how: 'Authenticated (OAuth)' },
    { name: 'off_one', state: 'Disabled', how: 'Auth unsupported' },
  ], 'a server only the project\'s config.toml names, which Codex\'s status list has not, is not listed; an unknown sign-in is said to support none');
  assert.deepEqual(cmds.homeServers(null), []);
  assert.match(read('src', 'host', 'codex-cmds.js'), /const servers = homeServers\(r && r\.servers\);/);
});

function composerWith(engine, answer) {
  const posts = [];
  const asked = [];
  const vscode = { Uri: { file: (p) => ({ fsPath: p }) }, window: { showWarningMessage: async (t, o, b) => { asked.push([t, o.detail, b]); return answer; } } };
  const c = X.createCodexComposer({ conversation: { id: 'c1', cwd: '/w' }, engine: () => engine, post: (m) => posts.push(m), vscode });
  return { c, posts, asked };
}

test('the Share feedback dialog only sends: it offers no saving, and a page asking to save is answered as a no', async () => {
  const saved = [];
  const engine = { sendFeedback: async () => ({}), saveFeedback: async (o) => { saved.push(o); return {}; }, feedbackKinds: async () => X.FEEDBACK_KINDS };
  const { c, posts, asked } = composerWith(engine, X.SEND);
  await c.run('feedback');
  await settle();
  const open = posts.find((m) => m.type === 'codexFeedbackOpen');
  assert.ok(open && !('canSave' in open), 'the dialog is opened with no Save locally');
  c.onMessage({ type: 'codexFeedback', action: 'save', classification: 'bug', reason: 'Keep it' });
  await settle();
  assert.deepEqual([saved.length, asked.length, posts.pop()], [0, 0, { type: 'codexFeedbackDone', ok: false, cancelled: true }]);
  assert.equal('feedbackFileName' in X, false);
});

test('a sub-agent\'s page is given its nickname and own title, and a page with no message box takes no drafted message', () => {
  const panel = read('src', 'ui', 'chat-panel.js');
  assert.match(panel, /const own = word\('agentName'\), nickname = word\('nickname'\), ownTitle = word\('ownTitle'\);/);
  assert.match(panel, /\.\.\.\(nickname \? \{ nickname \} : \{\}\), \.\.\.\(ownTitle \? \{ ownTitle \} : \{\}\),\n\s+\.\.\.\(own \? \{ agentName: own \} : \{\}\) \} : null;/);
  assert.match(panel, /if \(done\) done\(msg\.ok === true \? 'drafted' : msg\.busy === true \? 'busy' : msg\.noBox === true \? 'noBox' : false\);/);
  assert.match(panel, /resolve\(r === 'drafted' \|\| r === 'busy' \|\| r === 'noBox' \? r : false\);/);
  assert.match(read('index.js'), /if \(r === 'noBox'\) return \{ outcome: 'notReceived', reason: 'its chat page shows no message box for it' \};/);
});
