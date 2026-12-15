// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row of buttons under a Codex page's message box stays one row however narrow the page, as Codex's composer
 * footer does (media/chat.css): it does not wrap, the model's words are cut short, the buttons this extension adds give
 * way at the widths they do on the other agents' pages, and the send button keeps its size; the approval mode keeps
 * only its icon where the other pages' mode does, the model and IDE context at Codex's width (media/codex-chrome.css).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const read = (...p) => fs.readFileSync(path.join(__dirname, '..', '..', ...p), 'utf8');

test("a Codex page's toolbar is one row, its model cut short and this extension's buttons giving way as on the other pages", () => {
  const css = read('media', 'chat.css');
  assert.match(css, /body\[data-agent="Codex"\] #tools \{\n\s*flex-wrap: nowrap;\n\s*container: tools \/ inline-size;\n\}/);
  assert.match(css, /body\[data-agent="Codex"\] #tools \.model-pill \{\n\s*flex: 0 1 auto;\n\s*min-width: 26px;\n\s*overflow: hidden;/);
  assert.match(css, /body\[data-agent="Codex"\] #tools \.model-pill #model \{\n\s*max-width: 100%;\n\s*overflow: hidden;\n\s*white-space: nowrap;\n\s*text-overflow: ellipsis;/);
  assert.match(css, /body\[data-agent="Codex"\] #tools \.send-group \{\n\s*flex: none;/);
  /* The widths of Claude Code's and OpenCode's pages for the history and context buttons; there the information, Focus
     view and sound buttons stay, the model's name going over the row instead. */
  for (const [w, sel, both] of [[380, ':is\\(#infoBtn, #focusBtn, #sound\\)', false], [240, '#historyBtn', true], [200, '#ring', true]]) {
    for (const who of [...(both ? ['body:not\\(\\[data-agent="Codex"\\]\\)'] : []), 'body\\[data-agent="Codex"\\]']) {
      assert.match(css, new RegExp(`@container tools \\(max-width: ${w}px\\) \\{\\n\\s*${who} #tools ${sel} \\{\\n\\s*display: none;`), `${who} ${w}`);
    }
  }
  assert.doesNotMatch(css, /body:not\(\[data-agent="Codex"\]\) #tools :is\(#infoBtn, #focusBtn, #sound\) \{\n\s*display: none;/);
  const own = read('media', 'codex-chrome.css');
  assert.ok(own.includes('@container tools (max-width: 460px) {') && own.includes('@media (max-width: 302px) {'), 'the widths for the icons');
});
