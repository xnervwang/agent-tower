// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line over the first row after the steps a long conversation's view left out keeps Claude Code's panel's words,
 * "Older steps are not shown", in its quiet italic, and after them a link, Show older steps, which asks for the
 * earliest of those steps back ('olderSteps'); the words themselves do nothing, as the panel's line does nothing.
 * The line drawn again keeps its one link. The page's function runs on a stand-in DOM (kept-dom.js).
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

function line() {
  const doc = new Document();
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const posted = [];
  const ctx = vm.createContext({ el, document: doc, api: { postMessage: (m) => posted.push(m) } });
  vm.runInContext(`${cut('olderStepsLine')}; this.olderStepsLine = olderStepsLine;`, ctx);
  const entry = { el: el('div', 'notice level-info') };
  doc.body.append(entry.el);
  const item = { kind: 'notice', level: 'info', text: 'Older steps are not shown', olderSteps: true };
  return { doc, entry, item, posted: () => JSON.parse(JSON.stringify(posted)), draw: () => ctx.olderStepsLine(entry, item) };
}

test('the panel\'s words stay as they are, and Show older steps after them brings the steps back', () => {
  const l = line();
  l.draw();
  const kids = l.entry.el.childNodes;
  assert.equal(l.entry.el.classList.contains('older-steps'), true);
  assert.equal(l.entry.el.textContent, 'Older steps are not shown · Show older steps');
  const words = kids.find((n) => n.className === 'older-steps-words');
  const show = kids.find((n) => n.className === 'older-steps-show');
  assert.equal(words && words.textContent, 'Older steps are not shown', 'the words as Claude Code\'s panel has them');
  assert.ok(show && show.tagName.toLowerCase() === 'button' && show.type === 'button', 'Show older steps is a button of its own');
  assert.equal(show.textContent, 'Show older steps');
  words.click();
  assert.deepStrictEqual(l.posted(), [], 'a click on the words asks for nothing');
  show.click();
  assert.deepStrictEqual(l.posted(), [{ type: 'olderSteps' }], 'a click on the link asks for the older steps');
  assert.equal(l.entry.el.getAttribute('role'), null, 'the line itself is no button');
  l.draw();
  assert.equal(l.entry.el.childNodes.filter((n) => n.className === 'older-steps-show').length, 1, 'drawn again, the line keeps one link');
  assert.equal(l.entry.el.textContent, 'Older steps are not shown · Show older steps');
});

test('the page draws the line with olderStepsLine in place of the plain notice, and the link in the link colour', () => {
  assert.match(PAGE, /else if \(item\.olderSteps === true\) olderStepsLine\(entry, item\);\n\s*else fillNotice\(entry, item\);/);
  assert.match(CSS, /\.notice\.older-steps \.older-steps-show \{[^}]*color: var\(--vscode-textLink-foreground\);[^}]*font-style: normal;[^}]*cursor: pointer;/);
});
