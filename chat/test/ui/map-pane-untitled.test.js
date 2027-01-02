// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The agent map's list as it opens beside the agent map view (a click on an item of the picture or a row of its
 * tables, the pane: chat.js pickOnMap) has no title of its own: the view's bar over the picture already says Agent
 * map, and the list's own title would put a second one on the same screen. Close stays, at the right end of the
 * list's top. The dialog /tasks and /workflows open over the page keeps the title Agent map, as Claude Code's panel
 * titles it. The page's function runs on a stand-in DOM (kept-dom.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('vm');
const chatText = require('./page-text');
const { Document } = require('./kept-dom');

const PAGE = chatText.script();
const CSS = chatText.style();

/* The function `name` of chat.js, as the page has it. */
function cut(name) {
  const m = new RegExp(`\\n  function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}\\n`).exec(PAGE);
  assert.ok(m, `chat.js has ${name}()`);
  return m[0];
}

/* The top of the list drawn with the pane open or not: its words and the classes of its children. */
function topOf(pane) {
  const doc = new Document();
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const ctx = vm.createContext({ el, paneOpen: () => pane });
  vm.runInContext(`${cut('listTop')}; this.listTop = listTop;`, ctx);
  const top = el('div', 'map-top');
  const shut = el('button', 'map-close');
  ctx.listTop(top, shut);
  return { words: top.textContent, kids: top.childNodes.map((n) => n.className), untitled: top.classList.contains('map-untitled') };
}

test('beside the agent map view the list has no title, only Close; over the page it is titled Agent map', () => {
  assert.deepStrictEqual(topOf(true), { words: '', kids: ['map-close'], untitled: true }, 'the pane: Close alone');
  assert.deepStrictEqual(topOf(false), { words: 'Agent map', kids: ['map-title', 'map-close'], untitled: false }, 'the dialog /tasks opens: its title and Close');
  assert.match(PAGE, /\n    listTop\(top, shut\);\n    const wakes = listOf\(m\.wakeups\);/, 'the list view of mapDialog draws its top with listTop');
});

test('Close alone on the list\'s top stays at its right end', () => {
  assert.match(CSS, /\.map-top\.map-untitled \{\n\s*justify-content: flex-end;\n\}/);
});
