// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line a Claude Code page draws over a failed call whose words are for the model (media/claude-tool-notes.js):
 * which rows get it and in which words, how it folds and shows the words with the row drawn again, the view model's
 * fields it reads from the engine's result, and where chat.js calls it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const N = require('../../media/claude-tool-notes.js');
const vm = require('../../src/ui/view-model');
const chatText = require('./page-text');
const { pageHook } = require('./page-hook');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-tool-notes.css'), 'utf8');

/* ---------- a document just large enough for the line ---------- */

class FakeNode {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.childNodes = [];
    this.parentNode = null;
    this.attrs = {};
    this.listeners = {};
    this.className = '';
    this.hidden = false;
    this.textContent = '';
    this.type = '';
    const self = this;
    this.classList = {
      toggle(c, on) { const set = new Set(self.className.split(/\s+/).filter(Boolean)); if (on === undefined ? !set.has(c) : on) set.add(c); else set.delete(c); self.className = [...set].join(' '); },
      remove(c) { this.toggle(c, false); },
      contains(c) { return self.className.split(/\s+/).includes(c); },
    };
  }
  get children() { return this.childNodes; }
  get firstChild() { return this.childNodes[0] || null; }
  get nextSibling() { const p = this.parentNode; if (!p) return null; const i = p.childNodes.indexOf(this); return p.childNodes[i + 1] || null; }
  detach() { if (this.parentNode) { const p = this.parentNode.childNodes; p.splice(p.indexOf(this), 1); this.parentNode = null; } }
  append(...nodes) { for (const n of nodes) { n.detach(); n.parentNode = this; this.childNodes.push(n); } }
  insertBefore(n, ref) {
    n.detach();
    n.parentNode = this;
    const i = ref ? this.childNodes.indexOf(ref) : -1;
    if (i < 0) this.childNodes.push(n); else this.childNodes.splice(i, 0, n);
    return n;
  }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
  click() { for (const fn of this.listeners.click || []) fn({ target: this }); }
}
const doc = { createElement: (t) => new FakeNode(t) };

/* A tool row as chat.js builds it: head, then the body's todo list, diff, IN and OUT boxes, review and end line. */
function row() {
  const n = (cls) => { const e = new FakeNode('div'); e.className = cls; return e; };
  const entry = { el: n('tool tl open'), head: n('tool-head'), bodyBox: n('tool-body'), todoBox: n('todo-list'), diffBox: n('tool-diff'),
    inBox: n('tool-row tool-in'), outBox: n('tool-row tool-out'), reviewBox: n('md code-review'), endLine: n('tool-end') };
  entry.todoBox.hidden = true;
  entry.diffBox.hidden = true;
  entry.reviewBox.hidden = true;
  entry.endLine.hidden = true;
  entry.bodyBox.append(entry.todoBox, entry.diffBox, entry.inBox, entry.outBox, entry.reviewBox, entry.endLine);
  entry.el.append(entry.head, entry.bodyBox);
  return entry;
}
const tool = (over = {}) => ({ kind: 'tool', id: 'i1', name: 'Read', state: 'error', result: 'InputValidationError: offset', input: '{"offset":"ten"}', ...over });

test('the line is "Details for Claude" for advice, "The call had invalid parameters." for invalid input, and none for the rest', () => {
  assert.equal(N.sentenceOf(tool({ forClaude: true })), 'Details for Claude');
  assert.equal(N.sentenceOf(tool({ invalidInput: true })), 'The call had invalid parameters.');
  assert.equal(N.sentenceOf(tool({ forClaude: true, invalidInput: true })), 'The call had invalid parameters.');
  assert.equal(N.sentenceOf(tool({ forClaude: true, name: 'WebFetch' })), 'Details for Claude');
  assert.equal(N.sentenceOf(tool({})), '', 'a failure the program says nothing of');
  assert.equal(N.sentenceOf(tool({ forClaude: true, state: 'done' })), '', 'a call that did not fail');
  assert.equal(N.sentenceOf(tool({ forClaude: true, state: 'running' })), '');
  assert.equal(N.sentenceOf(tool({ forClaude: true, outcome: 'declined' })), '', 'a call the user declined says Declined instead');
  assert.equal(N.sentenceOf(tool({ forClaude: true, autoBlock: 'Runs a downloaded script' })), '', 'a call auto mode refused says why instead');
  /* An edit's, a write's and a notebook edit's row says it in its own words (claude-edit-failure.js), a REPL's not at all. */
  for (const name of ['Edit', 'Write', 'NotebookEdit']) assert.equal(N.sentenceOf(tool({ name, forClaude: true, invalidInput: true })), 'The call had invalid parameters.', `${name} says it on its own row`);
  assert.equal(N.sentenceOf(tool({ name: 'REPL', forClaude: true, invalidInput: true })), '', 'REPL keeps its own row');
  for (const name of ['Agent', 'Task', 'AskUserQuestion', 'ExitPlanMode']) {
    assert.equal(N.sentenceOf(tool({ name, invalidInput: true })), '', `${name} with invalid input alone keeps its own row`);
    assert.equal(N.sentenceOf(tool({ name, forClaude: true, invalidInput: true })), 'The call had invalid parameters.', `${name} with advice gets the line`);
  }
  assert.equal(N.sentenceOf({ kind: 'text', forClaude: true, state: 'error' }), '');
  assert.equal(N.sentenceOf(null), '');
});

test('the line\'s button is named as the panel names it', () => {
  assert.equal(N.labelOf('Details for Claude'), 'Details for Claude. Full text');
  assert.equal(N.labelOf('The call had invalid parameters.'), 'The call had invalid parameters. Full text');
});

test('the words are folded under the line, and a click shows them with the row drawn again, then folds them', () => {
  const entry = row();
  let item = tool({ forClaude: true });
  let fills = 0;
  /* chat.js's fill(): it shows the OUT box for a failed call's words, and then the part draws its line. */
  const fill = () => { fills++; entry.item = item; entry.outBox.hidden = false; entry.inBox.hidden = false; N.paint(entry, item, { refill: fill, doc }); };
  fill();
  const line = entry.cnLine;
  assert.ok(line, 'the row has the line');
  assert.equal(line.parentNode, entry.el);
  assert.equal(line.nextSibling, entry.bodyBox, 'the line is over the row\'s box');
  assert.equal(entry.cnWords.textContent, 'Details for Claude');
  assert.equal(entry.cnBtn.type, 'button');
  assert.equal(entry.cnBtn.getAttribute('aria-expanded'), 'false');
  assert.equal(entry.cnBtn.getAttribute('aria-label'), 'Details for Claude. Full text');
  assert.equal(entry.outBox.hidden, true, 'the words are folded');
  assert.equal(entry.bodyBox.firstChild, entry.outBox, 'the words come first in the box');
  assert.ok(entry.el.classList.contains('cn-noted') && entry.el.classList.contains('cn-folded'));
  assert.ok(!entry.el.classList.contains('cn-empty'), 'the call\'s input is still in sight');

  entry.cnBtn.click();
  assert.equal(fills, 2, 'a click draws the row again');
  assert.equal(entry.outBox.hidden, false, 'the words are shown');
  assert.equal(entry.cnBtn.getAttribute('aria-expanded'), 'true');
  assert.ok(!entry.el.classList.contains('cn-folded'));
  assert.equal(entry.bodyBox.childNodes.indexOf(entry.outBox) < entry.bodyBox.childNodes.indexOf(entry.inBox), true, 'the words come before the input');

  entry.cnBtn.click();
  assert.equal(entry.outBox.hidden, true, 'a second click folds them again');

  /* A row with nothing else in sight draws no empty box while folded. */
  const bare = row();
  bare.inBox.hidden = true;
  N.paint(bare, tool({ invalidInput: true, input: '' }), { doc });
  assert.equal(bare.cnWords.textContent, 'The call had invalid parameters.');
  assert.ok(bare.el.classList.contains('cn-empty'));

  /* The line goes when it no longer applies, and the boxes are back in their order. */
  item = tool({ state: 'done' });
  fill();
  assert.equal(line.hidden, true);
  assert.ok(!entry.el.classList.contains('cn-noted'));
  assert.equal(entry.inBox.nextSibling, entry.outBox);
  assert.equal(entry.outBox.hidden, false);
});

test('a row the line does not apply to is left as it is', () => {
  const entry = row();
  N.paint(entry, tool({}), { doc });
  assert.equal(entry.cnLine, undefined);
  assert.equal(entry.el.childNodes.length, 2);
  assert.equal(entry.inBox.nextSibling, entry.outBox);
  assert.equal(entry.outBox.hidden, false);
});

test('the view model gives a call\'s row the engine\'s forClaude and invalidInput', () => {
  let s = vm.reduce(undefined, { type: 'ui.agent', engine: 'claude' }, 1);
  s = vm.reduce(s, { type: 'turnStart', turnId: 't1' }, 1);
  s = vm.reduce(s, { type: 'toolCall', id: 'tu-1', name: 'Read', input: { offset: 'ten' } }, 2);
  s = vm.reduce(s, { type: 'toolCall', id: 'tu-2', name: 'Monitor', input: {} }, 3);
  s = vm.reduce(s, { type: 'toolCall', id: 'tu-3', name: 'Read', input: {} }, 4);
  s = vm.reduce(s, { type: 'toolResult', id: 'tu-1', content: 'InputValidationError', isError: true, forClaude: true, invalidInput: true }, 5);
  s = vm.reduce(s, { type: 'toolResult', id: 'tu-2', content: 'Narrow it down.', isError: true, forClaude: true }, 6);
  s = vm.reduce(s, { type: 'toolResult', id: 'tu-3', content: 'File does not exist.', isError: true }, 7);
  const rows = s.items.filter((it) => it.kind === 'tool').map((it) => [it.toolId, it.state, it.forClaude === true, it.invalidInput === true]);
  assert.deepEqual(rows, [['tu-1', 'error', true, true], ['tu-2', 'error', true, false], ['tu-3', 'error', false, false]]);
  assert.equal(N.sentenceOf(s.items.find((it) => it.toolId === 'tu-1')), 'The call had invalid parameters.');
  assert.equal(N.sentenceOf(s.items.find((it) => it.toolId === 'tu-2')), 'Details for Claude');
  assert.equal(N.sentenceOf(s.items.find((it) => it.toolId === 'tu-3')), '');
});

test('chat.js draws the line at the end of a Claude Code tool row, and the style keeps it to open rows', () => {
  assert.match(PAGE, /function toolNotes\(entry, item\) \{\n\s*if \(window\.ClaudeToolNotes\) window\.ClaudeToolNotes\.paint\(entry, item, \{ refill: \(\) => fill\(entry, entry\.item\) \}\);/);
  assert.equal(pageHook({ AGENT: 'OpenCode' })('toolNotes'), null, 'a Claude Code page alone');
  const at = PAGE.indexOf("const toolNotes = hook('toolNotes');");
  assert.ok(at > 0, 'chat.js calls the part');
  const toolCase = PAGE.lastIndexOf("case 'tool': {", at);
  const nextCase = PAGE.indexOf("case 'subagent':", toolCase);
  assert.ok(toolCase > 0 && at > toolCase && at < nextCase, 'the call is in the tool row\'s drawing');
  assert.match(CSS, /\.tool:not\(\.open\) > \.cn-why/);
  assert.match(CSS, /\.tool\.open\.cn-empty > \.tool-body/);
});
