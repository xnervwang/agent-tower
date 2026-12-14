// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The effort box's slider as Codex's composer picks it (media/codex-chrome.js sliderOf, on a conversation's page and on
 * the sidebar's home page, media/codex-home.js): while the model and effort are a pair of Codex's default slider and no
 * model was picked from the list, the slider is that one's pairs, the head the pair in one line ("5.6 Sol Light"),
 * and a stop of another model goes to that model; otherwise the model's own efforts. The choice counts as explicit,
 * as Codex's composer takes it, when the box first opens on a model and effort that are no pair of the set.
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
  { id: 'codex/gpt-5.5', name: 'GPT-5.5', efforts: ['low', 'medium', 'high', 'xhigh'] },
  { id: 'codex/gpt-5.6-terra', name: 'GPT-5.6-Terra', efforts: ['low', 'medium', 'high', 'xhigh'] },
  { id: 'codex/gpt-5.6-sol', name: 'GPT-5.6-Sol', efforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'] },
];
const SET = CH.defaultSet(MODELS);
const NAMES = { 'gpt-5.5': 'GPT-5.5', 'gpt-5.6-terra': 'GPT-5.6-Terra', 'gpt-5.6-sol': 'GPT-5.6-Sol' };

test('a pair of the default slider, the choice not explicit: the slider is the set\'s pairs, 5.6 Sol Light second of six', () => {
  const s = CH.sliderOf({ set: SET, names: NAMES, model: 'codex/gpt-5.6-sol', effort: 'low', picked: false, efforts: MODELS[2].efforts });
  assert.equal(s.kind, 'default');
  assert.deepEqual(s.stops.map((x) => x.name), ['5.6 Terra Light', '5.6 Sol Light', '5.6 Sol Medium', '5.6 Sol High', '5.6 Sol Extra High', '5.6 Sol Ultra']);
  assert.deepEqual(s.stops.map((x) => x.model), ['gpt-5.6-terra', 'gpt-5.6-sol', 'gpt-5.6-sol', 'gpt-5.6-sol', 'gpt-5.6-sol', 'gpt-5.6-sol']);
  assert.equal(s.at, 1);
  assert.equal(`${s.stops[s.at].name}, ${s.at + 1} of ${s.stops.length}`, '5.6 Sol Light, 2 of 6', 'the words Codex\'s slider says');
  assert.deepEqual(CH.sliderOf({ set: SET, model: 'codex/gpt-5.6-terra', effort: 'low', efforts: MODELS[1].efforts }).stops[0].name, '5.6 Terra Light',
    'a model\'s name from its id when Codex gives none');
});

test('the model\'s own efforts otherwise: a model picked from the list, a pair outside the set, or no set', () => {
  const picked = CH.sliderOf({ set: SET, names: NAMES, model: 'codex/gpt-5.6-sol', effort: 'low', picked: true, efforts: MODELS[2].efforts });
  assert.equal(picked.kind, 'model');
  assert.deepEqual(picked.stops.map((x) => x.name), ['Light', 'Medium', 'High', 'Extra High', 'Ultra'], 'the efforts Codex\'s model controls offer, Max not among them');
  assert.equal(picked.at, 0);
  const outside = CH.sliderOf({ set: SET, names: NAMES, model: 'codex/gpt-5.5', effort: 'high', efforts: MODELS[0].efforts });
  assert.deepEqual([outside.kind, outside.at, outside.stops.length], ['model', 2, 4]);
  assert.equal(CH.sliderOf({ set: [], model: 'codex/gpt-5.6-sol', effort: 'low', efforts: MODELS[2].efforts }).kind, 'model');
});

test('a conversation\'s page draws the pair in one line on the default slider, and a stop of another model goes to it', () => {
  const own = read('media', 'codex-chrome.js');
  assert.match(own, /: sliderOf\(\{ set: defaults\.set, names: defaults\.names, model: current, effort: e\.value, picked: picked === true, efforts: e\.values\.map\(\(v\) => v\.value\) \}\);/);
  assert.match(own, /const pair = s\.kind === 'default';[\s\S]{0,900}const h = pickerHead\(document, \{\n\s+pair,/);
  assert.match(own, /effort: \{ text: effortName\(value\), cls: pair \? `cx-effort-pair-effort\$\{mx \? ' cx-max' : ''\}` : /);
  assert.match(own, /model: pair \? shortName\(defaults\.names\[current\] \|\| current\) : modelName \|\| '',/);
  assert.match(own, /const said = powerSaid\(\{ model: s\.kind === 'default' \? shortName\(defaults\.names\[s\.stops\[at\]\.model\] \|\| s\.stops\[at\]\.model\) : modelName \|\| '', effort: e\.value, place, all \}\);/, 'the live line names the stop in use, on the default slider by its model');
  assert.match(own, /const place = apart\.on \? all : at \+ 1;/);
  assert.match(own, /if \(shell\) shell\.slider\(box, top, slide, \{ track, persistent: persistentBtn, words: said \}\);/);
  assert.match(own, /if \(stop\.model !== current\) \{ goTo\(stop\.model, stop\.effort\); return; \}/, 'another model\'s stop: that model, then that effort');
  assert.match(own, /if \(picked === null && defaults\.set\.length\) picked = !defaults\.set\.includes\(`\$\{current\}:\$\{e\.value\}`\);/,
    'explicit from the first opening when the model and effort are no pair of the set, as Codex\'s composer keeps it');
  const css = read('media', 'codex-chrome.css');
  /* The pair in one line: the head's button a row, 16px before it to balance its arrow. */
  assert.match(css, /\.cx-mp-top::before \{\n\s+content: "";\n\s+flex: none;\n\s+width: 16px;/);
  assert.match(css, /\.cx-mp-toggle-in \{[^}]*display: flex;\n\s+align-items: center;\n\s+gap: 2px;/);
});

test('the sidebar\'s home page draws the same slider, "5.6 Sol Light ›" over the set\'s pairs, a stop of another model running it', () => {
  const own = read('media', 'codex-home.js');
  assert.match(own, /const s = CH\.sliderOf\(\{ set, names, model: H\.model, effort: H\.effort, picked: explicit, efforts \}\);/);
  assert.match(own, /effort: \{ text: CH\.effortName\(value\), cls: pair \? 'home-pair-effort' : /);
  assert.match(own, /model: pair \? CH\.shortName\(names\[slug\] \|\| slug\) : CH\.modelShort\(H\.model, known\),/, 'the same head as a conversation\'s page (pickerHead)');
  assert.match(own, /if \(H\.explicit === null && set\.length\) H\.explicit = !set\.includes\(`\$\{slug\}:\$\{H\.effort\}`\);/);
  assert.match(own, /H\.model = model;\n\s+H\.effort = stop\.effort;/);
  assert.match(own, /H\.picked = false;\n\s+H\.explicit = false;/, 'Reset to default makes the choice the default one again');
});

test('the host sends the names Codex gives the default slider\'s models', async () => {
  const posts = [];
  const engine = { listModels: async () => MODELS, defaultChoice: async () => ({ model: 'gpt-5.6-sol', effort: 'medium' }) };
  const h = host.createCodexChrome({ conversation: { id: 'th1', cwd: '/w' }, engine: () => engine, post: (m) => posts.push(m), vscode: {} });
  h.ready();
  await settle();
  assert.deepEqual(posts.find((m) => m.type === 'cxChromeDefault').names, { 'gpt-5.6-terra': 'GPT-5.6-Terra', 'gpt-5.6-sol': 'GPT-5.6-Sol' });
  h.dispose();
});
