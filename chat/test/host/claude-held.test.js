// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of the program's cards a Claude Code page draws (src/host/claude-extras.js): the messages from other
 * sessions it holds for review, their answers with the confirmations of the two "always" ones, "always deliver" and its
 * Turn off, Claude Code's user settings file opened; a card answered with no choice or with an MCP form's content; and
 * the Status dialog's MCP servers turned on, off and connected again.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const X = require('../../src/host/claude-extras');
const { createFakeVscode } = require('../ui/fake-vscode');
const { createFakeConversation } = require('../ui/fake-conversation');

const settle = () => new Promise((r) => setTimeout(r, 20));
const CARD = { type: 'heldMessage', state: 'held', holdId: 'h1', sender: 'session two', canDeliver: true, preview: { text: 'Run the tests.', isWhole: true, totalChars: 14 },
  alwaysScope: 'mine', sessionClass: 'default', at: 1 };

function setup(over = {}) {
  const vscode = createFakeVscode();
  vscode.workspace.textDocuments = [];
  vscode.rec.shown = [];
  vscode.window.showTextDocument = async (uri) => { vscode.rec.shown.push(uri.fsPath); };
  vscode.rec.modals = [];
  const picks = over.picks || [];
  vscode.window.showWarningMessage = async (title, opts, ...buttons) => { vscode.rec.modals.push({ title, opts, buttons }); return picks.shift(); };
  if (over.channels) vscode.workspace.getConfiguration = () => ({ get: (k) => (k === 'claude.channels' ? over.channels : undefined) });
  const c = createFakeConversation();
  c.engine = 'claude';
  c.id = 'conv-1';
  c.cwd = '/w';
  c.calls = [];
  c.readSessionChanges = async () => ({ files: [], added: 0, removed: 0 });
  c.sessionChanges = () => null;
  c.promptCache = () => null;
  c.options = () => [{ id: 'mode', value: 'default' }, { id: 'channel', value: over.channel || '' }];
  c.cards = over.cards || [CARD, { ...CARD, holdId: 'h0', canDeliver: false }];
  c.heldMessages = () => c.cards;
  c.always = over.always === undefined ? { scope: 'mine', paused: false } : over.always;
  c.alwaysDeliver = () => c.always;
  c.answerHeldMessage = async (holdId, choice, opts) => {
    c.calls.push(['answerHeldMessage', holdId, choice, opts]);
    if ((choice === 'always-in-session' || choice === 'always-on-computer') && !(opts && opts.confirmed)) {
      return { result: 'confirm', holds: ['h1', 'h2'], confirm: [{ title: 'Always deliver in this session?', detail: 'Turning this on delivers 2 held messages now.', decline: 'Go back', accept: 'Turn on and deliver' },
        ...(choice === 'always-on-computer' ? [{ title: 'Save this choice for every session?', detail: 'Messages…', decline: 'Go back', accept: 'Save and deliver' }] : [])] };
    }
    return { result: 'answered', line: '' };
  };
  c.stopAlwaysDeliver = async () => { c.calls.push(['stopAlwaysDeliver']); if (over.stopFails) throw new Error('not running'); c.always = null; return true; };
  c.respondDialog = (...a) => { c.calls.push(['respondDialog', ...a]); return true; };
  c.statusInfo = async () => ({ sections: [], mcpServers: [{ name: 'docs', status: 'connected' }] });
  c.mcpToggle = async (name, enabled) => { c.calls.push(['mcpToggle', name, enabled]); return { mcpServers: [{ name, status: enabled ? 'connected' : 'disabled' }] }; };
  c.mcpReconnect = async (name) => { c.calls.push(['mcpReconnect', name]); return { mcpServers: [{ name, status: 'connected' }] }; };
  const engine = { calls: [] };
  engine.setUserDialogs = async (k) => { engine.calls.push(['setUserDialogs', k]); return k; };
  engine.showHeldMessages = async (on) => { engine.calls.push(['showHeldMessages', on]); return on; };
  const posted = [];
  const extras = X.createClaudeExtras({ vscode, conversation: c, engine: () => engine, post: (m) => posted.push(m) });
  const of = (type) => posted.filter((m) => m.type === type);
  return { vscode, c, engine, extras, posted, of };
}

test('a page that loads gets the held messages and what of always deliver is on', async () => {
  const s = setup();
  s.extras.onMessage({ type: 'claudeReady' });
  await settle();
  assert.deepEqual([s.of('claudeHeldMessages'), s.of('claudeAlwaysDeliver')],
    [[{ type: 'claudeHeldMessages', cards: s.c.cards }], [{ type: 'claudeAlwaysDeliver', scope: 'mine', paused: false }]]);
  s.extras.dispose();
});

test('a held message and a change of always deliver go to the page as they come', () => {
  const s = setup();
  s.extras.onEvent({ ...CARD, state: 'released' });
  s.extras.onEvent({ type: 'alwaysDeliver', scope: '' });
  s.extras.onEvent({ type: 'alwaysDeliver', scope: 'any', paused: true });
  const { type, ...held } = CARD;
  assert.deepEqual(s.posted, [{ type: 'claudeHeld', held: { ...held, state: 'released' } }, { type: 'claudeAlwaysDeliver', scope: '' }, { type: 'claudeAlwaysDeliver', scope: 'any', paused: true }]);
  s.extras.dispose();
});

test('Deliver and Deny go to the conversation and come back under their number with the result', async () => {
  const s = setup();
  s.extras.onMessage({ type: 'claudeAnswerHeld', seq: 1, holdId: 'h1', choice: 'deliver' });
  await settle();
  assert.deepEqual(s.c.calls, [['answerHeldMessage', 'h1', 'deliver', {}]]);
  assert.deepEqual(s.of('claudeAnswerHeldDone'), [{ type: 'claudeAnswerHeldDone', seq: 1, ok: true, data: { result: 'answered', line: '' } }]);
  assert.deepEqual(s.vscode.rec.modals, []);
  s.extras.dispose();
});

test('an always answer asks each confirmation in a modal, and only once all are accepted delivers with the holds it covers', async () => {
  const s = setup({ picks: ['Turn on and deliver', 'Save and deliver'] });
  s.extras.onMessage({ type: 'claudeAnswerHeld', seq: 2, holdId: 'h1', choice: 'always-on-computer' });
  await settle();
  assert.deepEqual(s.vscode.rec.modals.map((m) => [m.title, m.opts.modal, m.buttons]), [
    ['Always deliver in this session?', true, ['Go back', 'Turn on and deliver']], ['Save this choice for every session?', true, ['Go back', 'Save and deliver']]]);
  assert.equal(s.vscode.rec.modals[0].opts.detail, 'Turning this on delivers 2 held messages now.');
  assert.deepEqual(s.c.calls.map((c) => c[3]), [{}, { confirmed: ['h1', 'h2'] }]);
  assert.deepEqual(s.of('claudeAnswerHeldDone').map((m) => [m.seq, m.ok, m.data.result]), [[2, true, 'answered']]);
  const back = setup({ picks: ['Go back'] });
  back.extras.onMessage({ type: 'claudeAnswerHeld', seq: 3, holdId: 'h1', choice: 'always-in-session' });
  await settle();
  assert.deepEqual([back.c.calls.length, back.of('claudeAnswerHeldDone').map((m) => m.data)], [1, [{ result: 'went-back' }]], 'going back delivers nothing');
  const given = setup();
  given.extras.onMessage({ type: 'claudeAnswerHeld', seq: 4, holdId: 'h1', choice: 'always-in-session', confirmed: ['h1'] });
  await settle();
  assert.deepEqual([given.vscode.rec.modals, given.c.calls.map((c) => c[3])], [[], [{ confirmed: ['h1'] }]], 'a page that confirmed them itself is not asked again');
  s.extras.dispose();
  back.extras.dispose();
  given.extras.dispose();
});

test('an answer that fails says so to the page', async () => {
  const s = setup();
  s.c.answerHeldMessage = async () => { throw new Error('gone'); };
  s.extras.onMessage({ type: 'claudeAnswerHeld', seq: 5, holdId: 'h1', choice: 'drop' });
  await settle();
  assert.deepEqual(s.of('claudeAnswerHeldDone').map((m) => [m.seq, m.ok, m.error.message]), [[5, false, 'gone']]);
  s.extras.dispose();
});

test('Turn off stops always deliver, and says so when it could not', async () => {
  const s = setup();
  s.extras.onMessage({ type: 'claudeStopAlwaysDeliver', seq: 6 });
  await settle();
  assert.deepEqual([s.c.calls, s.of('claudeStopAlwaysDeliverDone').map((m) => [m.seq, m.ok])], [[['stopAlwaysDeliver']], [[6, true]]]);
  const f = setup({ stopFails: true });
  f.extras.onMessage({ type: 'claudeStopAlwaysDeliver', seq: 7 });
  await settle();
  assert.deepEqual(f.of('claudeStopAlwaysDeliverDone').map((m) => [m.seq, m.ok]), [[7, false]]);
  s.extras.dispose();
  f.extras.dispose();
});

test("Open user settings file opens the channel's Claude Code settings.json, made as {} when it is not there", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-held-'));
  const s = setup({ channels: [{ name: 'Work', env: { CLAUDE_CONFIG_DIR: path.join(dir, 'work') } }], channel: 'Work' });
  s.extras.onMessage({ type: 'claudeOpenUserSettings' });
  await settle();
  const file = path.join(dir, 'work', 'settings.json');
  assert.deepEqual([s.vscode.rec.shown, fs.readFileSync(file, 'utf8')], [[file], '{}\n']);
  fs.writeFileSync(file, '{"a":1}\n');
  s.extras.onMessage({ type: 'claudeOpenUserSettings' });
  await settle();
  assert.equal(fs.readFileSync(file, 'utf8'), '{"a":1}\n', 'one that is there is left as it is');
  assert.equal(X.userSettingsFile(createFakeVscode(), '', { CLAUDE_CONFIG_DIR: '/c' }), path.join('/c', 'settings.json'), 'the window\'s folder for a channel that names none');
  s.extras.dispose();
});

test("a card is closed with no choice and an MCP form is sent with its content", async () => {
  const s = setup();
  s.extras.onMessage({ type: 'claudeRespondDialog', requestId: 'd1', choice: '' });
  s.extras.onMessage({ type: 'claudeRespondDialog', requestId: 'd2', choice: 'accept', content: { name: 'x', n: 2 } });
  await settle();
  assert.deepEqual(s.c.calls, [['respondDialog', 'd1', '', undefined], ['respondDialog', 'd2', 'accept', { name: 'x', n: 2 }]]);
  s.extras.dispose();
});

test("the Status dialog turns an MCP server on or off and connects it again, where the conversation can", async () => {
  const s = setup();
  s.extras.onMessage({ type: 'claudeDialog', kind: 'status', seq: 3 });
  await settle();
  assert.equal(s.of('claudeDialog')[0].data.mcpActions, true);
  s.extras.onMessage({ type: 'claudeOp', seq: 4, kind: 'mcpToggle', name: 'docs', enabled: false });
  s.extras.onMessage({ type: 'claudeOp', seq: 5, kind: 'mcpReconnect', name: 'docs' });
  await settle();
  assert.deepEqual(s.c.calls, [['mcpToggle', 'docs', false], ['mcpReconnect', 'docs']]);
  assert.deepEqual(s.of('claudeOpDone').map((m) => [m.seq, m.ok, m.data.mcpServers[0].status]), [[4, true, 'disabled'], [5, true, 'connected']]);
  delete s.c.mcpToggle;
  s.extras.onMessage({ type: 'claudeDialog', kind: 'status', seq: 6 });
  await settle();
  assert.equal(s.of('claudeDialog')[1].data.mcpActions, undefined, 'none without the calls');
  s.extras.dispose();
});
