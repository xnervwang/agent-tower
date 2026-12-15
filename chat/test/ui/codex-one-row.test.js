// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row of buttons under a Codex page's message box is drawn as on the other agents' pages (media/chat.css), as the
 * Claude Code panel's new look lays out a narrow message box: it does not wrap until the box has no room for it, the
 * model's words are cut short, then the model's name takes a line of its own over the buttons, the information, Focus
 * view and sound buttons staying; the buttons this extension adds give way only at the widths they do on the other
 * pages, and the send button keeps its size. Codex's own: the model cut short down to its icon's room, and Retry
 * loading models in full (media/codex-chrome.css keeps the model's and IDE context's icons for a narrow page).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const read = (...p) => fs.readFileSync(path.join(__dirname, '..', '..', ...p), 'utf8');

test("a Codex page's toolbar is the other pages' row, the model going over its buttons in a narrow box and the information, Focus view and sound buttons staying", () => {
  const css = read('media', 'chat.css');
  assert.match(css, /\nbody\[data-agent\] #tools \{\n\s*flex-wrap: nowrap;\n\s*container: tools \/ inline-size;\n\}/);
  assert.match(css, /\nbody\[data-agent\] #tools \.model-pill \{\n\s*flex: 0 1 auto;\n\s*min-width: 40px;\n\s*overflow: hidden;/);
  assert.match(css, /\nbody\[data-agent\] #tools \.model-pill #model \{\n\s*max-width: 100%;\n\s*overflow: hidden;\n\s*white-space: nowrap;\n\s*text-overflow: ellipsis;/);
  assert.match(css, /\nbody\[data-agent\] #tools \.send-group \{\n\s*flex: none;/);
  assert.match(css, /\nbody\[data-agent="Codex"\] #tools \.model-pill \{\n\s*min-width: 26px;\n\}/, 'cut short down to its icon\'s room');
  assert.match(css, /\nbody\[data-agent\] #composer \{\n\s*container: composer \/ inline-size;\n\}/);
  const narrow = css.slice(css.indexOf('@container composer (max-width: 400px) {'));
  assert.match(narrow, /^@container composer \(max-width: 400px\) \{\n\s*body\[data-agent\] #tools \{\n\s*flex-wrap: wrap;\n\s*\}\n\s*body\[data-agent\] #tools::before \{\n\s*content: "";\n\s*order: -1;\n\s*flex: 0 0 100%;\n\s*height: 0;\n\s*\}\n\s*body\[data-agent\] #tools \.model-pill \{\n\s*order: -2;\n\s*\}\n\}/);
  for (const [w, sel] of [[290, '\\.cl-review'], [240, '#historyBtn'], [200, '#ring']]) {
    assert.match(css, new RegExp(`@container tools \\(max-width: ${w}px\\) \\{\\n\\s*body\\[data-agent\\] #tools ${sel} \\{\\n\\s*display: none;`), `${w}`);
  }
  assert.doesNotMatch(css, /#tools :is\(#infoBtn, #focusBtn, #sound\) \{\n\s*display: none;/, 'those three stay on every page');
  assert.doesNotMatch(css, /data-agent="Codex"\]\)? #tools \{\n\s*flex-wrap: nowrap;/, 'no row of Codex\'s own');
  const own = read('media', 'codex-chrome.css');
  assert.ok(!own.includes('@container tools (max-width: 460px) {') && own.includes('@media (max-width: 302px) {'), 'no width of its own for the approval mode; the model\'s and IDE context\'s icons on a narrow page');
});
