// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The effort of a model Codex does not list (media/codex-chrome.js, src/host/codex-chrome.js): its conversation's
 * options have no effort, so the page takes the one Codex runs the conversation with, which the host reads from the
 * conversation's givenEffort() and sends, and names it as Codex's composer does ("Custom Medium"), with the slider
 * Codex's composer offers; the meter's box names the effort as Codex runs it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CH = require('../../media/codex-chrome.js');
const host = require('../../src/host/codex-chrome');
const { withModelChoice } = require('../../src/host/model-choice');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const OWN = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.js'), 'utf8');
const COMPOSER_HOST = fs.readFileSync(path.join(ROOT, 'src', 'host', 'codex-composer.js'), 'utf8');

test('an effort Codex gives a model it does not list is named as its composer names it, and is on its slider', () => {
  const ultra = CH.givenOption('ultra', null);
  assert.deepEqual([ultra.value, ultra.name, ultra.values.map((v) => v.value)], ['medium', 'Medium', ['low', 'medium', 'high', 'xhigh']],
    'one outside the composer\'s six is Medium, which Codex\'s composer falls back on; the slider has its four');
  assert.equal(CH.givenOption('high', null).value, 'high');
  assert.deepEqual(CH.givenOption('max', null).values.map((v) => v.value), ['low', 'medium', 'high', 'xhigh', 'max'], 'one of the six that the slider does not show by default is added to it');
  assert.equal(CH.givenOption('', null), null, 'Codex gives none: the pill names no effort');
  assert.equal(CH.givenOption('ultra', { id: 'codex/gpt-5.5' }), null, 'a model Codex lists keeps its own levels');
  const w = CH.modelWords('codex/openai.gpt-6.1-sol', null, ultra.value);
  assert.equal(`${w.model} ${w.effort}`, 'Custom Medium');
});

test('the page asks for it where the conversation offers no effort, and draws the pill and slider again when it comes', () => {
  assert.match(PAGE, /if \(!values\.length\) return CH && models\.list\.length \? CH\.givenEffort\(models\.list\.find\(\(x\) => x\.id === \(modelSel\.dataset\.current \|\| ''\)\)\) : null;/,
    'effortNow() gives the page the effort of a model Codex does not list, once the list is known');
  assert.match(PAGE, /repaintModel: \(\) => \{ paintModelBtn\(!lastModels\); if \(!modelMenu\.hidden\) renderEffort\(\); \}/);
  assert.match(OWN, /if \(m\.type === 'cxChromeEffort'\) \{/);
  assert.match(OWN, /const m = meterModel\(h, \{ effort: deps\.effort\(\) \|\| given, plan,/, 'the meter\'s box names the effort as Codex runs it (… ultra)');
  assert.equal(CH.meterModel({ model: { id: 'openai.gpt-6.1-sol' }, contextUsed: 1, contextWindow: 100, compactAt: 90 }, { effort: 'ultra' }).who, 'openai.gpt-6.1-sol ultra');
});

test('the host sends the effort once the page has loaded, and again when the conversation\'s options or turn change it', async () => {
  const posts = [];
  const listeners = new Set();
  let effort = 'ultra';
  const conversation = { id: 'th1', cwd: '/w', givenEffort: async () => effort, on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); } };
  /* The effort's messages alone: the page hears where its folder is as it loads as well. */
  const c = host.createCodexChrome({ conversation, engine: () => null, post: (m) => { if (m.type === 'cxChromeEffort') posts.push(m); }, vscode: {} });
  const settle = () => new Promise((r) => setImmediate(r));
  c.ready();
  await settle();
  assert.deepEqual(posts, [{ type: 'cxChromeEffort', effort: 'ultra' }]);
  for (const fn of listeners) fn({ type: 'text', delta: 'x' });
  await settle();
  assert.equal(posts.length, 1, 'other events read nothing');
  effort = 'low';
  for (const fn of listeners) fn({ type: 'options', options: [] });
  await settle();
  for (const fn of listeners) fn({ type: 'turnStart', turnId: 't', effort: 'low' });
  await settle();
  assert.deepEqual(posts.map((m) => m.effort), ['ultra', 'low'], 'a change goes once');
  c.ready();
  await settle();
  assert.deepEqual(posts.map((m) => m.effort), ['ultra', 'low', 'low'], 'a page loaded again gets it again');
  assert.equal(listeners.size, 1, 'one listener however often the page loads');
  c.dispose();
  assert.equal(listeners.size, 0);
  const none = host.createCodexChrome({ conversation: { id: 'th2' }, engine: () => null, post: (m) => { if (m.type === 'cxChromeEffort') posts.push(m); }, vscode: {} });
  none.ready();
  await settle();
  assert.equal(posts.length, 3, 'a conversation without givenEffort() sends nothing');
  assert.match(COMPOSER_HOST, /readUpgrade\(\); chrome\.ready\(\);/, 'the host\'s part learns that the page loaded from its codexReady');
  assert.match(COMPOSER_HOST, /chrome\.dispose\(\);\n\s+\},/);
});

test('a pick on the slider of an effort Codex gives goes to the host, which sets it while the conversation lists no effort', async () => {
  assert.match(OWN, /api\.postMessage\(e\.given \? \{ type: 'cxChromeEffortPick', value: stop\.effort \} : \{ type: 'setOption', id: 'effort', value: stop\.effort \}\);/,
    'the page\'s own setOption sets only an option the conversation lists');
  assert.match(OWN, /if \(e\.given \|\| s\.kind === 'default'\) \{\n\s+track\.addEventListener\('click', \(c\) => \{[\s\S]*?c\.stopPropagation\(\);\n\s+pick\(s\.stops\.find\(/);
  const set = [];
  let options = [{ id: 'mode', value: 'ask', values: [{ value: 'ask' }] }];
  const conversation = { id: 'th1', givenEffort: async () => 'ultra', options: () => options, setOption: async (id, v) => { set.push([id, v]); } };
  const c = host.createCodexChrome({ conversation, engine: () => null, post: () => {}, vscode: {} });
  for (const value of ['high', 'ultra', 'persistent', 'xhigh']) c.onMessage({ type: 'cxChromeEffortPick', value });
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(set, [['effort', 'high'], ['effort', 'xhigh']], 'only an effort Codex\'s composer offers a model it does not list');
  options = [{ id: 'effort', value: 'low', values: [{ value: 'low' }, { value: 'high' }] }];
  c.onMessage({ type: 'cxChromeEffortPick', value: 'high' });
  await new Promise((r) => setImmediate(r));
  assert.equal(set.length, 2, 'a conversation that lists its efforts sets them through its own option');
  c.dispose();
});

test('the chat host\'s wrapper passes givenEffort() through', async () => {
  const facade = withModelChoice({ on: () => () => {}, givenEffort: async () => 'high' }, { needsChoice: false, choose: async () => null, tell: () => {} });
  assert.equal(await facade.givenEffort(), 'high');
  assert.equal(typeof withModelChoice({ on: () => () => {} }, { needsChoice: false, choose: async () => null, tell: () => {} }).givenEffort, 'undefined');
});
