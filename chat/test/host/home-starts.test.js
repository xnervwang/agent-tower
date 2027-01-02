// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The mode and model buttons of the message box on the chat sidebar's home page of an agent other than Codex
 * (src/host/home-starts.js, media/home-starts.js, src/host/chat-sidebar.js): the choices and the starting value the host
 * tells the page, the same as that agent's new conversation page starts with; the page's buttons and menus; and the
 * picks the host takes from the page's first message, only those it offered, which start the conversation.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const HS = require('../../src/host/home-starts');
const page = require('../../media/home-starts');
const composer = require('../../media/composer');

const ROOT = path.join(__dirname, '..', '..');

test("OpenCode's modes are its new conversation page's: Build under OpenCode's own rules while it asks nothing first, else Ask before edits first", () => {
  const unasked = HS.modesOf('opencode', { bypass: true });
  assert.equal(unasked.value, composer.BYPASS);
  assert.deepEqual(unasked.entries.map((e) => [e.value, e.name]), [[composer.BYPASS, 'Build'], ['plan', 'Plan']]);
  const asks = HS.modesOf('opencode', { bypass: false });
  assert.equal(asks.value, composer.ASK, 'a new conversation starts asking before edits, as its page does');
  assert.deepEqual(asks.entries.map((e) => e.name), ['Ask before edits', 'Edit automatically', 'Plan']);
  assert.ok(asks.entries.every((e) => typeof e.description === 'string'));
});

test("Claude Code's modes are the panel's names, starting in the mode its settings start a new conversation in", () => {
  const m = HS.modesOf('claude', { claudeMode: 'acceptEdits' });
  assert.equal(m.value, 'acceptEdits');
  assert.deepEqual(m.entries.map((e) => e.name), ['Manual', 'Accept edits', 'Plan', 'Auto']);
  assert.deepEqual(HS.modesOf('claude', { claudeMode: 'bypassPermissions' }).entries.map((e) => e.value).slice(-1), ['bypassPermissions'],
    'Bypass permissions is listed where the settings start in it');
  assert.equal(HS.modesOf('claude', { claudeMode: 'nonsense' }).value, 'default');
  assert.equal(HS.modesOf('codex'), null, "Codex's home page has its own");
  assert.equal(HS.modesOf('antigravity'), null, 'an agent whose modes are known only from its program has no mode button');
});

test('the models are those the agent lists, the one a new conversation starts on current, or its own default first where none is named', () => {
  const listed = [{ id: 'opencode:fake/fake-small', name: 'Fake Small' }, { id: 'opencode:fake/fake-large', name: 'Fake Large' }, { id: 'claude/claude-opus', name: 'Opus' }];
  const own = (id) => (id.startsWith('opencode:') ? 'opencode' : id.startsWith('claude/') ? 'claude' : '');
  const m = HS.modelsOf('opencode', listed, 'opencode:fake/fake-large', { ofModel: own, label: 'OpenCode' });
  assert.deepEqual([m.value, m.entries.map((e) => e.name)], ['opencode:fake/fake-large', ['Fake Small', 'Fake Large']]);
  const none = HS.modelsOf('opencode', listed, '', { ofModel: own, label: 'OpenCode' });
  assert.deepEqual([none.value, none.entries[0]], ['', { value: '', name: 'Default', description: "OpenCode's default model" }]);
  assert.equal(HS.modelsOf('antigravity', listed, '', { ofModel: own, label: 'Antigravity' }), null, 'no button while the agent lists no model');
});

test('only a pick the host offered goes with the first message', () => {
  const told = { mode: { value: 'build', entries: [{ value: 'build' }, { value: 'plan' }] }, model: { value: 'a', entries: [{ value: '' }, { value: 'a' }, { value: 'b' }] } };
  assert.deepEqual(HS.picksOf(told, { mode: 'plan', model: 'b' }), { mode: 'plan', model: 'b' });
  assert.deepEqual(HS.picksOf(told, { mode: 'bypassPermissions', model: 'z' }), {}, 'one it did not offer is left out');
  assert.deepEqual(HS.picksOf(told, { mode: 'build', model: '' }), { mode: 'build' }, "the agent's own default model names none");
  assert.deepEqual(HS.picksOf(null, { mode: 'plan' }), {});
});

test('the page draws the two buttons from what the host says, opens their menus and gives what is picked', () => {
  const told = { mode: { value: 'build', entries: [{ value: 'build', name: 'Ask before edits', description: 'Each file edit waits for your answer' }, { value: 'plan', name: 'Plan', description: '' }] },
    model: { value: 'm1', entries: [{ value: 'm1', name: 'Fake Small', description: '' }, { value: 'm2', name: 'Fake Large', description: '' }] } };
  assert.equal(page.label('mode', told.mode, null), 'Ask before edits');
  assert.equal(page.label('model', told.model, 'm2'), 'Fake Large');
  assert.deepEqual(page.rows(told.model, 'm2').map((r) => [r.value, r.current]), [['m1', false], ['m2', true]]);
  assert.deepEqual(page.picked(told, { mode: 'plan', model: null }), { mode: 'plan', model: 'm1' }, 'what is not picked is the starting value');
  assert.deepEqual(page.picked(told, { mode: 'gone', model: 'm2' }), { mode: 'build', model: 'm2' }, 'a pick the host no longer offers falls back');
});

test('the home page embeds the buttons where the agent\'s new conversation page has them, and the host wires them up', () => {
  const side = fs.readFileSync(path.join(ROOT, 'src', 'host', 'chat-sidebar.js'), 'utf8');
  assert.match(side, /'home-attach\.js', 'home-starts\.js'/, 'the page script is embedded');
  assert.match(side, /<button id="homeStartModel" class="home-tool home-start" type="button" aria-haspopup="menu" hidden><\/button>/);
  assert.match(side, /<button id="homeStartMode" class="home-tool home-start" type="button" aria-haspopup="menu" hidden><\/button>/);
  assert.match(side, /\.\.\.\(HS \? HS\.picks\(\) : \{\}\)/, 'the first message carries the picks');
  assert.match(side, /const startPicks = homeStarts\.picksOf\(shownNow\.starts && shownNow\.starts\.told, m\);/, 'the host takes only the picks it offered');
  const index = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  assert.match(index, /starts: \(engine\) => homeStartsOf\(engine\)/, 'chat/index.js gives the sidebar what new conversations start with');
});
