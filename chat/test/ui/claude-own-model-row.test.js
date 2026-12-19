// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * When the model chosen in a Claude Code conversation drops out of the program's model list, the page's list keeps a
 * row for it, as Claude Code's panel does (src/host/claude-own-model-row.js; chat-panel.js postModels, pickResolves and
 * its setModel message). The host remembers the row while the list has it and the choice is held on a running program
 * (src/engines/claude/conversation.js pickHeldBy). It is given back after the models on offer, or after the locked ones
 * when it was locked, while the choice, the run and the list's account stay the same. No row is remembered for
 * Default, and only a Claude Code conversation's list gets one.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const own = require('../../src/host/claude-own-model-row');
const { ChatPanel } = require('../../src/ui/chat-panel');

const row = (value, name, more = {}) => ({ id: `claude/${value}`, name, ...more });
const X = 'claude/claude-sonnet-4-6';
/* The first list has Sonnet 4.6, the second no longer does; both of the same account. */
const FIRST = [row('default', 'Default', { resolvedModel: 'claude-opus-5-5' }), row('opus', 'Opus', { resolvedModel: 'claude-opus-5-5' }),
  row('claude-sonnet-4-6', 'Sonnet 4.6', { description: 'Sonnet 4.6 \u00b7 Legacy', resolvedModel: 'claude-sonnet-4-6', overflow: true }),
  row('opusplan', 'Opus Plan Mode', { description: 'an alias of opus and sonnet' })];
const SECOND = [FIRST[0], FIRST[1], row('claude-opus-4-1', 'Opus 4.1', { resolvedModel: 'claude-opus-4-1' }), FIRST[3]];
const LOCKED = [row('fable', 'Fable', { unavailable: true, resolvedModel: 'claude-fable-5-2' })];
const ids = (rows) => rows.map((m) => m.id);

test('the panel finds the choice\'s row by its value, then by the model that a row other than Default runs, and takes Default when there is no choice', () => {
  assert.equal(own.rowFor(FIRST, X).name, 'Sonnet 4.6');
  assert.equal(own.rowFor([row('sonnet46', 'Sonnet 4.6', { resolvedModel: 'claude-sonnet-4-6' })], X).id, 'claude/sonnet46', 'by the model it runs');
  assert.equal(own.rowFor(FIRST, 'claude/claude-opus-5-5').id, 'claude/opus', 'not by Default\'s');
  assert.equal(own.rowFor(FIRST, '').id, 'claude/default', 'none chosen: Default');
  assert.equal(own.rowFor(SECOND, X), null);
});

test('the row of a choice held on a running program is remembered while the list has it and added back to later lists without it', () => {
  const first = own.keep(null, { offered: FIRST, locked: LOCKED, selection: X, heldBy: '41:1', account: '' });
  assert.equal(first.add, null, 'the list has it: nothing to add');
  assert.deepEqual([first.kept.row.id, first.kept.row.name, first.kept.locked], [X, 'Sonnet 4.6', false]);
  const second = own.keep(first.kept, { offered: SECOND, locked: LOCKED, selection: X, heldBy: '41:1', account: '' });
  assert.deepEqual([second.add.row.id, second.add.row.name, second.add.row.description, second.add.row.overflow, second.add.locked],
    [X, 'Sonnet 4.6', 'Sonnet 4.6 \u00b7 Legacy', true, false], 'given back with its name, its line and its marks as the list had them');
  const third = own.keep(second.kept, { offered: SECOND, locked: LOCKED, selection: X, heldBy: '41:1', account: '' });
  assert.equal(third.add.row.id, X, 'and on every list after that one');
});

test('when a choice matches a row through the model that row runs, the row is remembered under the choice\'s id', () => {
  const by = [row('default', 'Default'), row('sonnet46', 'Sonnet 4.6', { resolvedModel: 'claude-sonnet-4-6' })];
  const k = own.keep(null, { offered: by, selection: X, heldBy: '7:1' }).kept;
  assert.deepEqual([k.row.id, k.row.name], [X, 'Sonnet 4.6']);
  assert.equal(own.keep(k, { offered: [by[0]], selection: X, heldBy: '7:1' }).add.row.id, X);
});

test('a locked choice is given back after the locked models', () => {
  const k = own.keep(null, { offered: SECOND, locked: [...LOCKED, row('claude-sonnet-4-6', 'Sonnet 4.6', { unavailable: true })], selection: X, heldBy: '9:2' }).kept;
  assert.equal(k.locked, true);
  const add = own.keep(k, { offered: SECOND, locked: LOCKED, selection: X, heldBy: '9:2' }).add;
  assert.deepEqual([add.row.id, add.locked], [X, true]);
});

test('no row is remembered for Default, for a choice not held on a running program, or for a choice the list never had', () => {
  assert.equal(own.keep(null, { offered: FIRST, selection: 'claude/default', heldBy: '1:1' }).kept, null, 'Default');
  const was = own.keep(null, { offered: FIRST, selection: X, heldBy: '1:1' }).kept;
  assert.equal(own.keep(was, { offered: FIRST, selection: 'claude/default', heldBy: '1:1' }).kept, null, 'Default chosen after it forgets the row');
  assert.equal(own.keep(null, { offered: FIRST, selection: X, heldBy: '' }).kept, null, 'the settings\' model alone, or no program running');
  assert.equal(own.keep(null, { offered: SECOND, selection: X, heldBy: '1:1' }).kept, null, 'a list that never had it');
});

test('nothing is given back after the program restarts or exits, or for another choice or another account', () => {
  const k = own.keep(null, { offered: FIRST, selection: X, heldBy: '41:1', account: '{"a":1}' }).kept;
  const now = (o) => own.keep(k, { offered: SECOND, selection: X, heldBy: '41:1', account: '{"a":1}', ...o });
  assert.equal(now({ heldBy: '52:2' }).add, null, 'another run');
  assert.equal(now({ heldBy: '52:2' }).kept, null, 'another run also forgets the row');
  assert.equal(now({ heldBy: '' }).add, null, 'the program gone');
  assert.equal(now({ selection: 'claude/claude-mystery-9' }).add, null, 'another choice the list has no row for');
  assert.equal(now({ selection: 'claude/claude-mystery-9' }).kept.row.id, X, 'the row is still remembered');
  assert.equal(now({ selection: 'claude/opus' }).kept.row.id, 'claude/opus', 'a listed choice is remembered in its place');
  assert.equal(now({ account: '{"a":2}' }).add, null, 'a list for another account');
  assert.equal(now({ account: '{"a":2}' }).kept.row.id, X, 'and the row is still remembered after it');
  assert.equal(now({}).add.row.id, X, 'with the run, the choice and the account unchanged, the list gets the row back');
  assert.equal(own.keep(k, { offered: [...SECOND, row('sonnet46', 'S', { resolvedModel: 'claude-sonnet-4-6' })], selection: X, heldBy: '41:1', account: '{"a":1}' }).add, null,
    'a list that has a row running the same model already offers the choice');
});

/* A host for the page of an `engine` conversation whose program reports `locked` as the models the account cannot
   use; post() runs ChatPanel's postModels on it, starting from the FIRST list. */
function hostOf(engine, { locked = [], heldBy = '41:1', selection = X } = {}) {
  const sent = [];
  const self = { models: FIRST.map((m) => ({ ...m, listedFor: '' })), modelsError: '', state: { model: null }, ready: true,
    conversation: { engine, modelSelection: () => selection, unavailableModels: () => locked, savedModel: () => 'claude/default', pickHeldBy: () => heldBy },
    post: (m) => sent.push(m), pickResolves: () => {} };
  return { self, sent, post: () => ChatPanel.prototype.postModels.call(self) };
}

test('the host gives the page\'s list the row of the choice after the models on offer, ahead of the locked ones, while the program\'s list no longer has it', () => {
  const h = hostOf('claude', { locked: LOCKED });
  h.post();
  assert.deepEqual(ids(h.sent[0].models), ['claude/default', 'claude/opus', X, 'claude/opusplan', 'claude/fable']);
  h.self.models = SECOND.map((m) => ({ ...m, listedFor: '' }));
  h.post();
  const m = h.sent[1].models;
  assert.deepEqual(ids(m), ['claude/default', 'claude/opus', 'claude/claude-opus-4-1', 'claude/opusplan', X, 'claude/fable'],
    'the page then puts aliases after it, as the panel does');
  const x = m.find((r) => r.id === X);
  assert.deepEqual([x.name, x.description, x.resolvedModel, !!x.overflow, !!x.unavailable], ['Sonnet 4.6', 'Sonnet 4.6 \u00b7 Legacy', 'claude-sonnet-4-6', true, false]);
  assert.equal('listedFor' in x, false, 'the account stays in the host');
  assert.equal(h.sent[1].selection, X);
  assert.equal(h.self.ownRowShown.id, X);
});

test('the row of a locked choice comes back marked locked, after the other locked models', () => {
  const h = hostOf('claude', { locked: [...LOCKED, row('claude-sonnet-4-6', 'Sonnet 4.6')] });
  h.self.models = SECOND.map((m) => ({ ...m, listedFor: '' }));
  h.post();
  h.self.conversation.unavailableModels = () => LOCKED;
  h.post();
  const m = h.sent[1].models;
  assert.deepEqual(ids(m).slice(-2), ['claude/fable', X]);
  assert.equal(m[m.length - 1].unavailable, true);
});

test('another agent\'s page, a choice not held, and a list for another account get no such row', () => {
  const run = (engine, o = {}, second = SECOND.map((m) => ({ ...m, listedFor: '' }))) => {
    const h = hostOf(engine, o);
    h.post();
    h.self.models = second;
    h.post();
    return ids(h.sent[1].models).includes(X);
  };
  assert.equal(run('claude'), true);
  assert.equal(run('codex'), false, 'a Codex page');
  assert.equal(run('opencode'), false, 'an OpenCode page');
  assert.equal(run('claude', { heldBy: '' }), false, 'the settings\' model alone');
  assert.equal(run('claude', {}, SECOND.map((m) => ({ ...m, listedFor: '{"email":"x"}' }))), false, 'another account\'s list');
});

test('the host resolves the choice with that row, sends a pick of the row to the conversation, and keeps the row after a later pick fails', async () => {
  const h = hostOf('claude');
  h.post();
  h.self.models = SECOND.map((m) => ({ ...m, listedFor: '' }));
  const picks = [];
  h.self.state = { model: null, pickResolved: '' };
  h.self.dispatch = (ev) => picks.push(ev);
  ChatPanel.prototype.postModels.call(h.self);
  ChatPanel.prototype.pickResolves.call(h.self, X);
  assert.deepEqual(picks.filter((e) => e.type === 'ui.pick').pop(), { type: 'ui.pick', resolvedModel: 'claude-sonnet-4-6' }, 'the model it runs, from its row');
  const asked = [];
  let fail = false;
  Object.assign(h.self, { disposed: false, onPage: null, showError: () => {}, followModel: () => {}, postModels: () => ChatPanel.prototype.postModels.call(h.self) });
  h.self.conversation.setModel = async (m) => { asked.push(m.id); if (fail) throw new Error('refused'); };
  ChatPanel.prototype.onMessage.call(h.self, { type: 'setModel', id: X });
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(asked, [X], 'the pick reaches the conversation\'s setModel');
  const before = h.self.claudeOwnRow;
  fail = true;
  h.self.conversation.modelSelection = () => 'claude/opus';
  ChatPanel.prototype.onMessage.call(h.self, { type: 'setModel', id: 'claude/opus' });
  h.self.conversation.modelSelection = () => X;
  await new Promise((r) => setTimeout(r, 0));
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(asked, [X, 'claude/opus']);
  assert.equal(h.self.claudeOwnRow, before, 'after the failed pick the row is still remembered for the choice');
  assert.equal(ids(h.sent[h.sent.length - 1].models).includes(X), true, 'and the list has it again');
});
