// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model pill of a Codex page while the models load: its loading bar from the page's first frame, not the words the
 * page is written with ("Loading models…"), which showed for a frame, a little narrower than the bar, before the first
 * paint drew the bar, so that the pill widened and then narrowed to the model's name as the page opened
 * (media/codex-chrome.js). A pill chat.js has drawn already is left as it is. The window step cx-jumps reads the pill
 * on the first frames of the conversations it opens.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const OWN = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'codex-chrome.js'), 'utf8');
const PANEL = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'ui', 'chat-panel.js'), 'utf8');

test('the page is written with words in the model pill, which a Codex page turns into its loading bar as it starts', () => {
  assert.match(PANEL, /<button id="model" type="button" title="Model" aria-haspopup="listbox" aria-expanded="false">Loading models…<\/button>/, 'the words the page is written with');
  assert.match(OWN, /let modelsState = 'loading';/, 'the models load as the page starts');
  assert.match(OWN, /const MODEL_LOADING_WORDS = 'Loading models…';/, 'the words chat.js and the page give the pill while the models load');
  const at = OWN.indexOf("if (!$('model').querySelector('.model-name') || $('model').textContent.trim() === MODEL_LOADING_WORDS) modelPillState($('model'), modelsState);");
  assert.ok(at > 0, 'the pill drawn in its state at once where chat.js has not drawn a model\'s name in it');
  assert.ok(at > OWN.indexOf("let modelsState = 'loading';"), 'after the state is known');
  const CHAT = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
  assert.match(CHAT, /const name = loading \? 'Loading models…' :/, 'chat.js gives the pill those words while the models load');
});

test('while the models load, the pill gives up room first and the wider row keeps none beside it, so the bar takes no line of its own', () => {
  const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'codex-chrome.css'), 'utf8');
  assert.match(CSS, /body\.cx-chrome #tools \.model-pill:has\(> #model\[data-cx-model-state="loading"\]\) \{\n\s+flex-shrink: 9999;\n\}/);
  assert.match(OWN, /const keep = !!model && model\.dataset\.cxModelState === 'loading' \? 0 : ROW_KEEP;/);
  assert.match(OWN, /return rowFits\(true, line \? 0 : keep\);/);
  assert.match(OWN, /fits = \(\) => rowFits\(true, got\.line \? 0 : keep\);/);
});

test('in a box wider than 400px, Plan and IDE context have the row\'s room for their words before the loading bar does', () => {
  const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'codex-chrome.css'), 'utf8');
  const at = CSS.indexOf('@container composer not (max-width: 400px) {\n  body.cx-chrome #tools:has(#model[data-cx-model-state="loading"])');
  assert.ok(at > 0, 'only in the wider box, which codex-chrome.js lays out');
  const block = CSS.slice(at, CSS.indexOf('\n}\n', at));
  assert.match(block, /:is\(#planToggle, #ideCtx\) \{\n\s+flex-grow: 10000;\n\s+\}/, 'their words first');
  assert.match(block, /\.model-pill:has\(> #model\[data-cx-model-state="loading"\]\) \{\n\s+flex: 100 9999 40px;\n\s+max-width: max-content;\n\s+\}/, 'then the bar, up to its own width, before the spacer');
  assert.match(CSS, /body\.cx-chrome #tools #planToggle, body\.cx-chrome #tools #ideCtx \{\n\s+box-sizing: border-box;\n\s+flex: 100 1 28px;/, 'the weight theirs is a hundred times');
});

test('the wider row does not take the loading bar for words cut short, which its sliding band makes it look like', () => {
  const at = OWN.indexOf('const cutBy = (e) => {');
  assert.ok(at > 0);
  const body = OWN.slice(at, OWN.indexOf('return most;', at));
  assert.match(body, /if \(x\.classList\.contains\('cx-model-shimmer'\)\) continue;/);
});
