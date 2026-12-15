// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two parts of a Codex page's message box as Codex's composer has them: the effort box's Reset to default (media/
 * codex-chrome.js, src/host/codex-chrome.js), shown while the model and effort are no pair of Codex's default slider or
 * a model was picked from the list, and going back to the pair of Codex's default model; and the banner of a retiring
 * model (media/codex-composer.js), which stacks itself where it is narrower than 434 pixels, as in the sidebar.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CH = require('../../media/codex-chrome.js');
const host = require('../../src/host/codex-chrome');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const settle = () => new Promise((r) => setTimeout(r, 20));

const MODELS = [
  { id: 'codex/gpt-5.5', efforts: ['low', 'medium', 'high', 'xhigh'] },
  { id: 'codex/gpt-5.6-terra', efforts: ['low', 'medium', 'high', 'xhigh'] },
  { id: 'codex/gpt-5.6-sol', efforts: ['low', 'medium', 'high', 'xhigh', 'ultra'] },
];

test('Codex\'s default slider: 5.6 Terra Light and the 5.6 Sol pairs Codex lists, else 5.6 Terra\'s, else none', () => {
  assert.deepEqual(CH.defaultSet(MODELS), ['gpt-5.6-terra:low', 'gpt-5.6-sol:low', 'gpt-5.6-sol:medium', 'gpt-5.6-sol:high', 'gpt-5.6-sol:xhigh', 'gpt-5.6-sol:ultra']);
  assert.deepEqual(CH.defaultSet([MODELS[0], MODELS[1], { id: 'codex/gpt-5.6-sol', efforts: ['low'] }]), ['gpt-5.6-terra:low', 'gpt-5.6-terra:medium', 'gpt-5.6-terra:high', 'gpt-5.6-terra:xhigh'],
    'fewer than three Sol pairs: Terra\'s four');
  assert.deepEqual(CH.defaultSet([MODELS[0]]), [], 'neither: there is nothing to reset to');
});

test('Reset to default goes to Codex\'s default model at its default effort, else the Sol pair of that effort, else Sol Medium', () => {
  const set = CH.defaultSet(MODELS);
  assert.deepEqual(CH.resetTarget(set, { model: 'gpt-5.6-sol', effort: 'high' }), { model: 'gpt-5.6-sol', effort: 'high' });
  assert.deepEqual(CH.resetTarget(set, { model: 'gpt-5.5', effort: 'low' }), { model: 'gpt-5.6-sol', effort: 'low' }, 'a default outside the set: Sol at its effort, as 5.6 Sol Light on Codex\'s page');
  assert.deepEqual(CH.resetTarget(set, { model: 'gpt-5.5', effort: 'none' }), { model: 'gpt-5.6-sol', effort: 'medium' });
  assert.deepEqual(CH.resetTarget(set, null), { model: 'gpt-5.6-sol', effort: 'medium' });
  assert.equal(CH.resetTarget([], { model: 'gpt-5.5', effort: 'low' }), null);
});

test('the home page\'s box has the button while the choice is explicit, a conversation\'s page Default in its list: a model and effort outside the set, or a model picked from the list', () => {
  const set = CH.defaultSet(MODELS);
  assert.equal(CH.resetShown(set, { model: 'codex/openai.gpt-6.1-sol', effort: 'medium' }), true, 'a model Codex does not list, as Custom Medium');
  assert.equal(CH.resetShown(set, { model: 'codex/gpt-5.5', effort: 'high' }), true);
  assert.equal(CH.resetShown(set, { model: 'codex/gpt-5.6-sol', effort: 'low' }), false, 'a pair of the set: no button, as after a reset');
  assert.equal(CH.resetShown(set, { model: 'codex/gpt-5.6-sol', effort: 'low', picked: true }), true, 'unless the model was picked from the list');
  assert.equal(CH.resetShown([], { model: 'codex/gpt-5.5', effort: 'high' }), false);
  const own = read('media', 'codex-chrome.js');
  assert.match(own, /if \(reset\) \{ reset\.classList\.add\('cx-mp-reset'\); reset\.setAttribute\('role', 'menuitem'\); top\.append\(reset\); \}/, 'in the top right corner of the home page\'s head');
  assert.match(read('media', 'codex-home.js'), /if \(CH\.resetShown\(set, \{ model: H\.model, effort: H\.effort, picked: explicit \}\)\) \{/);
  assert.match(own, /const t = current \? null : resetTarget\(defaults\.set, defaults\);\n\s+if \(t\) \{ picked = false; goTo\(t\.model, t\.effort\);/, 'a conversation\'s page: Default, unless it is checked, to the pair it goes to');
  assert.match(own, /if \(slugOf\(modelNow\(\)\) !== model\) api\.postMessage\(\{ type: 'setModel', id: `codex\/\$\{model\}` \}\);/, 'the model first');
  assert.match(own, /if \(e\.value !== r\.effort && e\.values\.some\(\(v\) => v && v\.value === r\.effort\)\) api\.postMessage\(\{ type: 'setOption', id: 'effort', value: r\.effort \}\);/, 'then its effort');
});

test('the host sends Codex\'s default slider and default model once the page has loaded', async () => {
  const posts = [];
  const engine = { listModels: async () => MODELS, defaultChoice: async () => ({ model: 'gpt-5.5', effort: 'low' }) };
  const h = host.createCodexChrome({ conversation: { id: 'th1', cwd: '/w' }, engine: () => engine, post: (m) => posts.push(m), vscode: {} });
  h.ready();
  await settle();
  assert.deepEqual(posts.find((m) => m.type === 'cxChromeDefault'), { type: 'cxChromeDefault', set: CH.defaultSet(MODELS), model: 'gpt-5.5', effort: 'low', names: {} });
  h.dispose();
});

test('a retiring model\'s banner stacks itself where it is narrower than 434 pixels, as Codex\'s does in the sidebar', () => {
  const js = read('media', 'codex-composer.js');
  assert.match(js, /const wrap = el\('div', 'cx-upgrade-wrap'\);/, 'a container the banner\'s width is measured on');
  assert.match(js, /body\.append\(visual, text\);[\s\S]*?acts\.append\(now\);[\s\S]*?box\.append\(body, acts, x\);/, 'the icon and words, Switch now, then dismiss');
  const css = read('media', 'codex-composer.css');
  assert.match(css, /\.cx-upgrade-wrap \{\n\s+container: cx-upgrade \/ inline-size;/);
  const narrow = css.slice(css.indexOf('@container cx-upgrade (max-width: 433.98px)'));
  assert.ok(narrow.length > 40, 'a narrow layout');
  assert.match(narrow, /\.cx-upgrade \{\n\s+flex-direction: column;\n\s+align-items: stretch;/, 'the banner in a column');
  assert.match(narrow, /\.cx-upgrade-body \{\n\s+flex-direction: column;/, 'the icon over the words');
  assert.match(narrow, /\.cx-upgrade-acts \{\n\s+display: grid;\n\s+grid-auto-flow: column;\n\s+grid-auto-columns: minmax\(0, 1fr\);\n\s+gap: 12px;\n\s+width: 100%;/, 'Switch now across the whole width');
  assert.match(narrow, /\.cx-upgrade-x \{\n\s+position: absolute;\n\s+top: 16px;\n\s+right: 16px;/, 'dismiss in the top right corner');
});
