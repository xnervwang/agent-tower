// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model menu's Set as default for new conversations, and the picks a page tells the window as the last ones used:
 *   - the page offers the row, last in the menu, on every agent's page the host offers it on (caps.newDefault), and a
 *     click asks the host ('setNewDefault'), which chat/index.js setNewDefault writes into the settings of the agent's
 *     new conversations;
 *   - the host tells the window of each model and effort the user picks on the page, once the conversation has it
 *     (modelPicked, effortPicked), which keeps Codex's and Antigravity's as the last ones used (pagePicked);
 *   - every router of the window and of the conversation host is given what was used last (start-choice.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const TOP = path.join(ROOT, '..');
const PAGE = chatText.script();
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));

function conversation(more = {}) {
  const listeners = new Set();
  let effort = 'low';
  const c = {
    engine: 'codex',
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    send() {}, abort() {}, setModel: async () => {},
    options: () => [{ id: 'effort', name: 'Effort', value: effort, values: [{ value: 'low', name: 'Low' }, { value: 'high', name: 'High' }] }],
    setOption: async (id, v) => { if (id === 'effort') effort = v; },
    commands: () => [],
    attachments: () => ({ images: false, files: false, selection: false }),
    dispose() {},
    ...more,
  };
  return c;
}
function panelFor(conv, extra = {}) {
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: conv, respond() {},
    listModels: async () => [{ id: 'codex/gpt-5.5', name: 'GPT-5.5' }, { id: 'codex/gpt-5.4', name: 'GPT-5.4' }], ...extra });
  return { panel, chat };
}
const caps = (panel) => panel.posted.filter((m) => m.type === 'caps').pop();

test('the host offers the row only where it can set the default, and a click from the page reaches it', async () => {
  const asked = [];
  const { panel } = panelFor(conversation(), { setNewDefault: () => { asked.push('set'); } });
  panel.fromPage({ type: 'ready' });
  await settle();
  assert.equal(caps(panel).newDefault, true);
  panel.fromPage({ type: 'setNewDefault' });
  await settle();
  assert.deepEqual(asked, ['set']);
  const none = panelFor(conversation());
  none.panel.fromPage({ type: 'ready' });
  await settle();
  assert.equal(caps(none.panel).newDefault, false, 'without it, no row');
  none.panel.fromPage({ type: 'setNewDefault' });
});

test('a model and an effort picked on the page are told once the conversation has them; one that fails is not', async () => {
  const told = [];
  const { panel } = panelFor(conversation(), { modelPicked: (id) => told.push(['model', id]), effortPicked: (v) => told.push(['effort', v]) });
  panel.fromPage({ type: 'ready' });
  await settle(50);
  panel.fromPage({ type: 'setModel', id: 'codex/gpt-5.4' });
  await settle();
  panel.fromPage({ type: 'setOption', id: 'effort', value: 'high' });
  await settle();
  panel.fromPage({ type: 'setOption', id: 'effort', value: 'nonsense' });
  await settle();
  assert.deepEqual(told, [['model', 'codex/gpt-5.4'], ['effort', 'high']]);
  const failing = panelFor(conversation({ setModel: async () => { throw new Error('refused'); } }), { modelPicked: (id) => told.push(['failed', id]) });
  failing.panel.fromPage({ type: 'ready' });
  await settle(50);
  failing.panel.fromPage({ type: 'setModel', id: 'codex/gpt-5.4' });
  await settle();
  assert.equal(told.some((t) => t[0] === 'failed'), false);
});

test('the page draws the row last in the model menu, as its actions are drawn, and asks the host on a click', () => {
  for (const words of ["const newDefaultBox = el('div', 'model-new-default');", 'modelMenu.appendChild(newDefaultBox);',
    "newDefaultBox.hidden = !caps.newDefault;", "modelRow('model-action', 'Set as default for new conversations', '', { action: 'newDefault' }, false)",
    "} else if (row.dataset.action === 'newDefault') {\n      api.postMessage({ type: 'setNewDefault' });", 'newDefault: m.newDefault === true']) {
    assert.ok(PAGE.includes(words), words);
  }
  assert.ok(PAGE.indexOf('modelMenu.appendChild(switchBox);') < PAGE.indexOf('modelMenu.appendChild(newDefaultBox);'), 'after the switches, last');
  assert.match(PAGE, /function renderSwitches\(\) \{\n\s+renderNewDefault\(\);/, 'drawn with the switches, which every page\'s menu draws before it lights a row');
});

test('the window writes the settings from the menu, keeps Codex\'s and Antigravity\'s picks, and gives its routers what was used last', () => {
  assert.match(INDEX, /setNewDefault: startChoice\.SETTINGS\[conv\.engine\] \? \(\) => setNewDefault\(conv, chat\) : undefined,/, 'every agent with settings of new conversations');
  assert.match(INDEX, /await newSettings\.setNew\(vscode, engine, \{ model: value, effort \}\);/, 'the model in use and its effort');
  assert.match(INDEX, /modelPicked: \(id\) => pagePicked\(conv, \{ model: id \}\),\n\s+effortPicked: \(value\) => pagePicked\(conv, \{ effort: value \}\),/);
  assert.match(INDEX, /const set = fixed && typeof fixed === 'object' \? fixed : newOf\(engine\);\n\s+try \{ startKept\.keep\(engine, \{ model, effort: set\.newEffort \? '' : effort, asLast: !set\.newModel \}\)/,
    'a part the settings fix is not kept, by the settings as the pick was made when it brings them');
  assert.match(INDEX, /recentModelsHost\.keepPicksIn\(\(pick\) => keepStartPick\('opencode', \{ model: pick\.model, effort: pick\.effort, fixed: pick\.context \}\), \(\) => newOf\('opencode'\)\);/,
    'OpenCode\'s from its Recent models, with the settings as each was picked');
  assert.match(INDEX, /options: \(\) => \(\{\n\s+log,\n\s+kept: startKept,/, 'the window\'s router, in the window or with the conversation host');
  assert.match(fs.readFileSync(path.join(TOP, 'src', 'agent-host', 'remote.js'), 'utf8'), /kept: options\.kept \|\| null,/);
  assert.match(fs.readFileSync(path.join(TOP, 'src', 'agent-host', 'main.js'), 'utf8'), /createBackend\(\{ engines: contexts\.contexts\(\), log, kept \}\)/, 'and the conversation host\'s own');
  assert.match(INDEX, /const oldModelTaken = newSettings\.takeOldModel\(/, 'the one model setting before them is carried over');
  assert.match(INDEX, /const ofModel = model \? engineOfModel\(model\) : '';\n\s+await oldModelTaken;/, 'before a new conversation is started');
});
