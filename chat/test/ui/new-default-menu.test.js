// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model menu's Set as default for new conversations, and the picks a page tells the window as the last ones used:
 *   - the page offers the row, last in the menu, on every agent's page the host offers it on (caps.newDefault), and a
 *     click asks the host ('setNewDefault'), which chat/index.js setNewDefault writes into the settings of the agent's
 *     new conversations;
 *   - the host tells the window of each model and effort the user picks on the page, once the conversation has it
 *     (modelPicked, effortPicked), which keeps Codex's and Antigravity's as the last ones used (pagePicked);
 *   - every router of the window and of the conversation host is given what was used last (start-choice.js);
 *   - while the settings of the agent's new conversations fix the model or the effort, the menu says so in a row over
 *     Set as default for new conversations (caps.newFixed, chat/src/host/new-settings.js fixedOf), with the model and
 *     the effort by their names on the page (composer.js newFixedRow), sent again once the settings change, and a
 *     click on it opens them ('openNewFixed', new-settings.js openFixed).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const chatText = require('./page-text');
const C = require('../../media/composer.js');

const ROOT = path.join(__dirname, '..', '..');
const TOP = path.join(ROOT, '..');
const PAGE = chatText.script();
const STYLE = chatText.style();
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
    "if (caps.newDefault) rows.push(modelRow('model-action', 'Set as default for new conversations', '', { action: 'newDefault' }, false));", 'newDefaultBox.hidden = !rows.length;',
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


test('the host tells the page what the settings of its agent\'s new conversations fix, again once they change, and opens them when the page asks', async () => {
  let fixed = { model: 'gpt-5.5', modelId: 'codex/gpt-5.5', effort: '', keys: ['agentTower.chat.codexNewConversationModel'] };
  const opened = [];
  const { panel, chat } = panelFor(conversation(), { setNewDefault: () => {}, newFixed: () => fixed, openNewFixed: () => { opened.push('open'); } });
  panel.fromPage({ type: 'ready' });
  await settle();
  assert.deepEqual(caps(panel).newFixed, { model: 'gpt-5.5', modelId: 'codex/gpt-5.5', effort: '', keys: ['agentTower.chat.codexNewConversationModel'] });
  fixed = { model: 'gpt-5.5', modelId: 'codex/gpt-5.5', effort: 'high', keys: ['agentTower.chat.codexNewConversationModel', 'agentTower.chat.codexNewConversationEffort'] };
  const before = panel.posted.filter((m) => m.type === 'caps').length;
  chat.newSettingsChanged();
  await settle();
  assert.equal(panel.posted.filter((m) => m.type === 'caps').length, before + 1, 'a change of the settings sends them again');
  assert.equal(caps(panel).newFixed.effort, 'high');
  fixed = null;
  chat.newSettingsChanged();
  await settle();
  assert.equal(caps(panel).newFixed, null, 'nothing fixed: no row');
  panel.fromPage({ type: 'openNewFixed' });
  await settle();
  assert.deepEqual(opened, ['open']);
  const none = panelFor(conversation());
  none.panel.fromPage({ type: 'ready' });
  await settle();
  assert.equal(caps(none.panel).newFixed, null, 'a host that gives none');
  none.panel.fromPage({ type: 'openNewFixed' });
});

test('the row\'s words: the model by its name in the list, else as the setting names it, and the effort by the name the model gives it', () => {
  const list = [{ id: 'amazon-bedrock/fake-haiku', name: 'Fake Haiku' }, { id: 'xai/fake-grok', name: 'Fake Grok' }];
  const efforts = [{ value: 'low', name: 'Low' }, { value: 'high', name: 'High' }];
  const model = { model: 'amazon-bedrock/fake-haiku', modelId: 'amazon-bedrock/fake-haiku', effort: '', keys: ['agentTower.chat.openCodeNewConversationModel'] };
  const a = C.newFixedRow(model, { list, efforts, agent: 'OpenCode' });
  assert.equal(a.name, 'New conversations: Fake Haiku');
  assert.equal(a.desc, 'Set in Settings');
  assert.match(a.title, /agentTower\.chat\.openCodeNewConversationModel/, 'the tooltip names the setting');
  assert.match(a.title, /this conversation alone/, 'and says a pick on the page stays with the conversation');
  assert.equal(C.newFixedRow({ ...model, model: 'amazon-bedrock/gone', modelId: 'amazon-bedrock/gone' }, { list, efforts, agent: 'OpenCode' }).name,
    'New conversations: amazon-bedrock/gone', 'one the list does not have, as the setting names it');
  assert.equal(C.newFixedRow({ ...model, effort: 'high', keys: [...model.keys, 'agentTower.chat.openCodeNewConversationEffort'] }, { list, efforts, agent: 'OpenCode' }).name,
    'New conversations: Fake Haiku, effort High');
  const effort = C.newFixedRow({ model: '', modelId: '', effort: 'xhigh', keys: ['agentTower.chat.claudeNewConversationEffort'] }, { list: [], efforts, agent: 'Claude Code' });
  assert.equal(effort.name, 'New conversations: effort Xhigh', 'a level the model does not name, with a capital');
  assert.match(effort.title, /agentTower\.chat\.claudeNewConversationEffort/);
  assert.equal(C.newFixedRow(null, { list, efforts }), null, 'nothing fixed: no row');
  assert.equal(C.newFixedRow({ model: '', modelId: '', effort: '', keys: [] }, { list, efforts }), null);
});

test('the page draws the row over Set as default for new conversations while its agent\'s settings fix either, and a click opens them', () => {
  for (const words of ["newFixed: m.newFixed && typeof m.newFixed === 'object' ? m.newFixed : null,", "const fixedRow = C.newFixedRow(caps.newFixed, { list: models.list, efforts: effortValues(), agent: AGENT });",
    "modelRow('model-new-fixed', fixedRow.name, fixedRow.desc, { action: 'newFixed' }, false)",
    "} else if (row.dataset.action === 'newFixed') {\n      api.postMessage({ type: 'openNewFixed' });"]) {
    assert.ok(PAGE.includes(words), words);
  }
  const at = PAGE.indexOf('function renderNewDefault()');
  const body = PAGE.slice(at, PAGE.indexOf('\n  }\n', at));
  assert.ok(body.indexOf("'model-new-fixed'") >= 0 && body.indexOf("'model-new-fixed'") < body.indexOf("'Set as default for new conversations'"), 'over the row that sets them');
  assert.match(STYLE, /\.menu-item\.model-new-fixed \.menu-name \{[^}]*white-space: normal;/, 'a long model name wraps, not out of the menu');
  assert.match(PAGE, /const ROWS = MF \? '[^']*\.model-new-fixed[^']*' : '[^']*\.model-new-fixed[^']*';/, 'a row the keys stop on, as Set as default for new conversations is');
});

test('the window gives every agent\'s page what its settings fix, opens them from the row, and tells the pages once they change', () => {
  assert.match(INDEX, /newFixed: startChoice\.SETTINGS\[conv\.engine\] \? \(\) => newSettings\.fixedOf\(vscode, conv\.engine\) : undefined,/);
  assert.match(INDEX, /openNewFixed: startChoice\.SETTINGS\[conv\.engine\] \? \(\) => newSettings\.openFixed\(vscode, conv\.engine\) : undefined,/);
  assert.match(INDEX, /if \(newSettings\.affects\(e\)\) for \(const c of chats\) if \(!c\.disposed\) c\.newSettingsChanged\(\);/);
});
