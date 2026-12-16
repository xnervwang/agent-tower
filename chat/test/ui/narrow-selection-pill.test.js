// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * In a narrow message box, as with an editor beside the chat, the pill for the editor's selection or file goes on the
 * model's line after the model's name, as the Claude Code panel's new look puts its selection chip there (its footer at
 * fit stage 2: the model pill and the chip ordered after the row's break, the chip `flex: 52px`, `max-width:
 * max-content`). The row of buttons under them keeps the mode and the send button, on every agent's page; a wide box
 * keeps the one row it has. Codex's IDE context switch stays where it is.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const read = (...p) => fs.readFileSync(path.join(__dirname, '..', '..', ...p), 'utf8');
const CSS = read('media', 'chat.css');
/* The rules of the narrow box, @container composer (max-width: 400px), which answer to --composer-rows too: composer-fit.js
   sets it on a wider box whose row does not fit on its line even squeezed. */
const narrow = (() => {
  const at = CSS.indexOf('@container composer (max-width: 400px) or style(--composer-rows: 2) {');
  return at < 0 ? '' : CSS.slice(at, CSS.indexOf('\n}\n', at) + 2);
})();

test("in a narrow box the selection's pill goes on the model's line after its name, whole where there is room and cut short down to 52px where there is not", () => {
  assert.match(narrow, /\n\s*body\[data-agent\] #tools \.model-pill \{\n\s*order: -2;\n\s*\}/, 'the model over the buttons');
  assert.match(narrow, /\n\s*body\[data-agent\] #tools \.ctx-pill \{\n\s*order: -2;\n\s*flex: 1 1 52px;\n\s*min-width: 52px;\n\s*\}/,
    'the pill after it, on its line');
  assert.ok(narrow.indexOf('#tools .model-pill {') < narrow.indexOf('#tools .ctx-pill {'), 'the model first, as on the page the pill comes after it');
  const page = read('src', 'ui', 'chat-panel.js');
  assert.ok(page.indexOf('${modelPill}') < page.indexOf('<span id="ctxPill"'), 'the pill after the model in the row, so the same order puts it after the name');
  /* Its own width up to its words, as in the wide row. */
  assert.match(CSS, /\n#tools \.ctx-pill \{\n\s*flex: 100 1 0;\n\s*min-width: 64px;\n\s*max-width: max-content;\n\}/);
});

test("in a narrow box the mode and the send button stay at the end of the buttons' line, the mode's words cut short where the line has no room for them", () => {
  /* As the panel's footer at fit stage 2 gives its mode button `flex: 999999 26px` and `max-width: max-content`: it
     never goes to a line of its own, and takes its whole width where there is room. */
  assert.match(narrow, /\n\s*body\[data-agent\] #tools \.send-group \{\n\s*flex: 999999 1 54px;\n\s*min-width: 54px;\n\s*\}/);
  assert.match(CSS, /\n#tools \.send-group \{\n\s*flex: 100 1 0;\n\s*min-width: 94px;\n\s*max-width: max-content;/, 'never wider than the mode and the button');
  assert.match(CSS, /\n#tools \.send-group:has\(#mode\[hidden\]\) \{\n\s*flex: none;/, 'the button alone where there is no mode');
  assert.match(CSS, /\n#tools \.mode-pick \{\n\s*flex: 0 1 auto;\n\s*min-width: 0;\n\s*overflow: hidden;/, 'the mode cut short inside it');
  /* A wide box keeps the group its own width, the mode's words whole. */
  assert.match(CSS, /\nbody\[data-agent\] #tools \.send-group \{\n\s*flex: none;\n\s*min-width: 0;\n\}/);
});

test("Codex's IDE context switch stays among the buttons in a narrow box, and nothing else of the row moves to the model's line", () => {
  assert.doesNotMatch(narrow, /#ideCtx/, 'the switch where it is');
  const moved = [...narrow.matchAll(/body\[data-agent\] #tools ([^{]+?) \{\n\s*order: -2;/g)].map((m) => m[1]);
  assert.deepEqual(moved, ['.model-pill', '.ctx-pill']);
});
