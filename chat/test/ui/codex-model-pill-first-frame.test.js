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
