// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row of buttons under a Codex page's message box is drawn as on the other agents' pages (media/chat.css), as the
 * Claude Code panel's new look lays out a narrow message box: it does not wrap until the box has no room for it, the
 * model's words are cut short, then the model's name takes a line of its own over the buttons, the information, Focus
 * view and sound buttons staying; the buttons this extension adds give way only at the widths they do on the other
 * pages, and the send button keeps its size. Codex's own: Retry loading models in full, IDE context only its icon
 * on a narrow page, and the approval mode only its icon in a row no wider than 440px, as Codex's footer on a narrow
 * page (media/codex-chrome.css, codex-panel-apprw.test.js, codex-panel-idewidth.test.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const chatText = require('./page-text');

const read = (...p) => fs.readFileSync(path.join(__dirname, '..', '..', ...p), 'utf8');

test("a Codex page's toolbar is the other pages' row, the model going over its buttons in a narrow box and the information, Focus view and sound buttons staying", () => {
  const css = chatText.style();
  assert.match(css, /\nbody\[data-agent\] #tools \{\n\s*flex-wrap: nowrap;\n\s*container: tools \/ inline-size;\n\}/);
  assert.match(css, /\nbody\[data-agent\] #tools \.model-pill \{\n\s*flex: 0 1 auto;\n\s*min-width: 40px;\n\s*overflow: hidden;/);
  assert.match(css, /\nbody\[data-agent\] #tools \.model-pill #model \{\n\s*max-width: 100%;\n\s*overflow: hidden;\n\s*white-space: nowrap;\n\s*text-overflow: ellipsis;/);
  assert.match(css, /\nbody\[data-agent\] #tools \.send-group \{\n\s*flex: none;/);
  assert.doesNotMatch(css, /body\[data-look="codex"\] #tools \.model-pill \{/, 'the model cut short as on the other pages');
  assert.match(css, /\nbody\[data-agent\] #composer \{\n\s*container: composer \/ inline-size;\n\}/);
  const narrow = css.slice(css.indexOf('@container composer (max-width: 400px) or style(--fit-lines: 1) {'));
  assert.match(narrow, /^@container composer \(max-width: 400px\) or style\(--fit-lines: 1\) \{\n\s*body\[data-agent\] #tools \{\n\s*flex-wrap: wrap;\n\s*\}\n\s*body\[data-agent\] #tools::before \{\n\s*content: "";\n\s*order: -1;\n\s*flex: 0 0 100%;\n\s*height: 0;\n\s*\}\n\s*body\[data-agent\] #tools \.model-pill \{\n\s*order: -2;\n\s*\}\n\s*body\[data-agent\] #tools \.ctx-pill \{\n\s*order: -2;\n\s*flex: 1 1 52px;\n\s*min-width: 52px;\n\s*\}\n\s*body\[data-agent\] #tools \.send-group \{\n\s*flex: 999999 1 54px;\n\s*min-width: 54px;\n\s*\}\n\}/);
  assert.doesNotMatch(css, /#historyBtn/, 'no history button in the row to give way');
  for (const [w, sel] of [[290, '\\.cl-review']]) {
    assert.match(css, new RegExp(`@container tools \\(max-width: ${w}px\\) \\{\\n\\s*body\\[data-agent\\] #tools ${sel} \\{\\n\\s*display: none;`), `${w}`);
  }
  assert.doesNotMatch(css, /#tools #ring \{\n\s*display: none;/, 'the context ring kept at every width, as in the panel\'s narrow footer');
  assert.doesNotMatch(css, /#tools :is\(#infoBtn, #focusBtn, #sound\) \{\n\s*display: none;/, 'those three stay on every page');
  assert.doesNotMatch(css, /data-look="(?:codex|panel)"\] #tools \{\n\s*flex-wrap: nowrap;/, 'no row of Codex\'s own');
  const own = read('media', 'codex-chrome.css');
  assert.ok(own.includes('@container tools (max-width: 440px) {') && !own.includes('@container tools (max-width: 325px) {'), 'the approval mode\'s icon alone in a row no wider than 440px; IDE context\'s by the room Codex\'s footer would leave its words, not by a width');
});
