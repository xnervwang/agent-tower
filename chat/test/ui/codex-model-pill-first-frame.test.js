// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * While the model list loads, the Codex page shows the model pill's loading bar from the first frame
 * (media/codex-chrome.js); waiting until the first paint to draw the bar would show the slightly narrower "Loading
 * models…" text from the page's HTML for one frame, so the pill would widen to fit the bar and then narrow to fit the
 * model's name. If chat.js already shows a model's name, the page leaves the pill as it is; if chat.js shows only the
 * loading text, the page draws the bar. The window step cx-jumps reads the pill on the first frames of the
 * conversations it opens.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const OWN = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'codex-chrome.js'), 'utf8');
const PANEL = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'ui', 'chat-panel.js'), 'utf8');

test('the page\'s HTML has words in the model pill, and a Codex page turns them into its loading bar as it starts', () => {
  assert.match(PANEL, /<button id="model" type="button" title="Model" aria-haspopup="listbox" aria-expanded="false">Loading models…<\/button>/, 'the words in the page\'s HTML');
  assert.match(OWN, /let modelsState = 'loading';/, 'the models load as the page starts');
  assert.match(OWN, /const MODEL_LOADING_WORDS = 'Loading models…';/, 'the loading words chat.js and the page put in the pill');
  const at = OWN.indexOf("if (!$('model').querySelector('.model-name') || $('model').textContent.trim() === MODEL_LOADING_WORDS) modelPillState($('model'), modelsState);");
  assert.ok(at > 0, 'the pill drawn in its state at once where chat.js has not drawn a model\'s name in it');
  assert.ok(at > OWN.indexOf("let modelsState = 'loading';"), 'after the state is known');
  const CHAT = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
  assert.match(CHAT, /const name = loading \? 'Loading models…' :/, 'chat.js shows those words in the pill while the models load');
});

test('while the models load and the bar\'s width is not set, the pill shrinks first and the wider box\'s row reserves no room beside it, so the bar does not wrap onto a line of its own', () => {
  const CSS = ['codex-chrome.css', 'codex-model-popup.css'].map((f) => fs.readFileSync(path.join(__dirname, '..', '..', 'media', f), 'utf8')).join('');
  assert.match(CSS, /body\.cx-chrome #tools:not\(\[data-cx-guess\]\) \.model-pill:has\(> #model\[data-cx-model-state="loading"\]\) \{\n\s+flex-shrink: 9999;\n\}/);
  assert.match(OWN, /const keep = !guess && !!model && model\.dataset\.cxModelState === 'loading' \? 0 : ROW_KEEP;/);
  assert.match(OWN, /return rowFits\(true, line \? 0 : keep\);/);
  assert.match(OWN, /fits = \(\) => rowFits\(true, got\.line \? 0 : keep\);/);
});

test('in a box wider than 400px, while the bar\'s width is not set, Plan and IDE context have the row\'s room for their words before the loading bar does', () => {
  const CSS = ['codex-chrome.css', 'codex-model-popup.css'].map((f) => fs.readFileSync(path.join(__dirname, '..', '..', 'media', f), 'utf8')).join('');
  const at = CSS.indexOf('@container composer not (max-width: 400px) {\n  body.cx-chrome #tools:not([data-cx-guess]):has(#model[data-cx-model-state="loading"])');
  assert.ok(at > 0, 'only in the wider box, which codex-chrome.js lays out');
  const block = CSS.slice(at, CSS.indexOf('\n}\n', at));
  assert.match(block, /:is\(#planToggle, #ideCtx\) \{\n\s+flex-grow: 10000;\n\s+\}/, 'their words first');
  assert.match(block, /#tools:not\(\[data-cx-guess\]\) \.model-pill:has\(> #model\[data-cx-model-state="loading"\]\) \{\n\s+flex: 100 9999 40px;\n\s+max-width: max-content;\n\s+\}/, 'then the bar, up to its own width, before the row\'s spacer');
  assert.match(CSS, /body\.cx-chrome #tools #planToggle, body\.cx-chrome #tools #ideCtx \{\n\s+box-sizing: border-box;\n\s+flex: 100 1 28px;/, 'outside that block their flex-grow is 100, the same as the bar\'s inside it');
});

test('the wider row does not treat the loading bar as cut-off words, which its sliding band makes it resemble', () => {
  const at = OWN.indexOf('const cutBy = (e) => {');
  assert.ok(at > 0);
  const body = OWN.slice(at, OWN.indexOf('return most;', at));
  assert.match(body, /if \(x\.classList\.contains\('cx-model-shimmer'\)\) continue;/);
});

test('while the models load, the wider row is laid out for the name the pill will show, where the page knows the model', () => {
  const at = OWN.indexOf('const guessWidth = () => {');
  assert.ok(at > 0);
  const guess = OWN.slice(at, OWN.indexOf('const guessAt = (w) => {', at));
  assert.match(guess, /model\.dataset\.cxModelState !== 'loading'\) return 0;/, 'only while they load');
  assert.match(guess, /const bare = String\(model\.dataset\.current \|\| ''\)\.split\('\/'\)\.pop\(\);\n\s*if \(!bare\) return LOADING_BAR_WIDTH;/, 'the model chat.js has from the head, and the bar\'s own width before the head names one');
  const CSS = ['codex-chrome.css', 'codex-model-popup.css'].map((f) => fs.readFileSync(path.join(__dirname, '..', '..', 'media', f), 'utf8')).join('');
  assert.match(OWN, /const LOADING_BAR_WIDTH = 144;/);
  assert.match(CSS, /\.cx-model-shimmer \{\n\s+position: relative;\n\s+display: inline-block;\n\s+flex: none;\n\s+width: 144px;/, 'the bar\'s width in codex-model-popup.css');
  assert.match(guess, /modelWords\(bare, \{ name: bare \}, typeof deps\.effort === 'function' \? deps\.effort\(\) : ''\)/, 'named as Codex\'s composer names a listed model, with the effort');
  assert.match(guess, /ruler\.font = `\$\{c\.fontStyle\} \$\{c\.fontWeight\} \$\{c\.fontSize\} \$\{c\.fontFamily\}`;/, 'in the pill\'s font');
  const CH = require('../../media/codex-chrome.js');
  assert.deepEqual(CH.modelWords('gpt-5.5', { name: 'gpt-5.5' }, 'medium'), CH.modelWords('gpt-5.5', { name: 'GPT-5.5' }, 'medium'), 'the id written as the list names it');
  const fit = OWN.slice(OWN.indexOf('const fitWords = () => {'), OWN.indexOf('const later = () => {'));
  assert.match(fit, /const guess = guessWidth\(\);\n\s*if \(guess\) guessAt\(guess\);\n\s*try \{/, 'the bar given the name\'s width for the layout');
  assert.match(fit, /\} finally \{\n\s*if \(guess\) guessAt\(0\);\n\s*\}\n\s*\};\s*$/, 'and gets its own width back afterwards');
  assert.match(OWN, /guessSheet\.replaceSync\('body\.cx-chrome #tools\[data-cx-guess\] #model \.cx-model-shimmer \{\}'\);/, 'the guessed width in a sheet of the page\'s own');
});

test('laying out the wider row changes nothing its mutation observers watch, so the row is laid out in the same frame and only once', () => {
  const FIT = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'composer-fit.js'), 'utf8');
  assert.ok(!/new MutationObserver\(later\)\.observe\(row/.test(OWN), 'no observer of the row puts its layout off to the next frame');
  const lists = [OWN.slice(OWN.indexOf('new MutationObserver(fitWords).observe(row')), FIT.slice(FIT.indexOf('new MutationObserver(now).observe(tools'))]
    .map((s) => /attributeFilter: \[([^\]]*)\]/.exec(s)[1]);
  for (const list of lists) assert.ok(!/guess|cx-line|cx-icons|map-off|turn-off/.test(list), `none of the marks the layout sets on the row in ${list}`);
  const guessAt = OWN.slice(OWN.indexOf('const guessAt = (w) => {'), OWN.indexOf('let queued = false;', OWN.indexOf('const guessAt = (w) => {')));
  assert.ok(!/\.style\.(width|flex)|setAttribute\('style'|classList/.test(guessAt.replace(/rule\.style\./g, '')), 'no style or class of an element changed');
});
