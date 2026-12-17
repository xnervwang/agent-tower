// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The input of a Claude Code request on its card, as the Claude Code panel's new look shows the call of a tool it has
 * no card of its own for, and a Read's card: the engine gives such a request its input (src/engines/claude/mapper.js
 * requestOf `input`) and a Read the file it reads (`path`); the page draws a box of the input's fields in place of the
 * summary and the input's JSON (media/claude-input-box.js, chat.js), and heads a Read with "Allow reading from <file>?"
 * and its folder in full on the line under it (claude-request-card.js readCard), any character of the folder written by
 * its code boxed (drawFolder, claude-folder-odd.css).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const REPO = path.join(ROOT, '..');
const IB = require(path.join(ROOT, 'media', 'claude-input-box.js'));
const RC = require(path.join(ROOT, 'media', 'claude-request-card.js'));
const M = require(path.join(REPO, 'src', 'engines', 'claude', 'mapper.js'));
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-input-box.css'), 'utf8');
const ODD_CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-folder-odd.css'), 'utf8');

/* A document of elements enough for paint(): children, text, classes, data and attributes. */
function fakeDoc() {
  const text = (t) => ({ nodeType: 3, data: String(t), get textContent() { return this.data; } });
  const make = (tag) => {
    const e = {
      nodeType: 1, tagName: tag.toUpperCase(), className: '', childNodes: [], dataset: {}, attrs: {}, hidden: false,
      get children() { return this.childNodes.filter((c) => c.nodeType === 1); },
      get textContent() { return this.childNodes.map((c) => c.textContent).join(''); },
      set textContent(v) { this.childNodes = v === '' ? [] : [text(v)]; },
      append(...xs) { for (const x of xs) this.childNodes.push(typeof x === 'string' ? text(x) : x); },
      replaceChildren(...xs) { this.childNodes = []; this.append(...xs); },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
      removeAttribute(k) { delete this.attrs[k]; },
      addEventListener() {},
      style: {},
      get classList() {
        const self = this;
        const list = () => self.className.split(' ').filter(Boolean);
        return { add: (c) => { if (!list().includes(c)) self.className = [...list(), c].join(' '); }, contains: (c) => list().includes(c) };
      },
    };
    return e;
  };
  return { createElement: make, createTextNode: text };
}
const MONITOR = { description: 'Ping localhost twice', timeout_ms: 300000, command: 'ping -c 2 127.0.0.1' };

test("the fields are listed as the panel lists them: one-row fields first, the command before them, then the others", () => {
  const f = IB.fields(MONITOR);
  assert.deepEqual(f.map((x) => [x.name[0].text, x.value.map((l) => l.text), x.one]),
    [['command', ['ping -c 2 127.0.0.1'], true], ['description', ['Ping localhost twice'], true], ['timeout_ms', ['300000'], true]]);
  const g = IB.fields({ text: 'one\ntwo\nthree', url: 'wss://example.test/feed', short: 'a\nb', 'odd key': 'x' });
  assert.deepEqual(g.map((x) => x.key), ['url', 'odd key', 'short', 'text'], 'rows of their own after, the shorter first');
  assert.deepEqual(g.find((x) => x.key === 'odd key').name.map((l) => l.text), ['"odd key"'], 'a name that is not a plain word as its JSON');
  /* A name over 24 characters, a value over 160 or of more lines, takes rows of its own. */
  assert.equal(IB.fields({ [`n${'x'.repeat(24)}`]: 'v' })[0].one, false);
  assert.equal(IB.fields({ n: 'v'.repeat(161) })[0].one, false);
  assert.equal(IB.fields({ n: 'v'.repeat(160) })[0].one, true);
});

test('values are written as the panel writes them', () => {
  const v = (x) => IB.fields({ k: x })[0].value.map((l) => l.text);
  assert.deepEqual(v(12), ['12']);
  assert.deepEqual(v(true), ['true']);
  assert.deepEqual(v(null), ['null']);
  assert.deepEqual(v({ a: 1, b: [1, 2] }), ['{"a": 1, "b": [1, 2]}'], 'JSON on one line while it is short');
  assert.deepEqual(v(''), ['""'], 'a blank string as its JSON');
  assert.deepEqual(v('true'), ['"true"'], 'a string that reads as JSON, quoted');
  assert.deepEqual(v('{"x":1}'), ['"{\\"x\\":1}"']);
  const big = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`key${i}`, `value number ${i}`]));
  assert.ok(v(big).length > 20, 'longer JSON spread over lines');
  /* Three or more blank lines are one line saying how many; a long line goes on in pieces. */
  const lines = IB.fields({ k: `a\n\n\n\nb\n${'z'.repeat(4100)}` })[0].value;
  assert.deepEqual(lines.slice(0, 3).map((l) => [l.text, l.blanks || 0]), [['a', 0], ['', 3], ['b', 0]]);
  assert.deepEqual(lines.slice(3).map((l) => [l.text.length, !!l.goesOn]), [[2000, false], [2000, true], [100, true]]);
});

test('the box wraps its values under their names only with a long name and a long value, and warns of unusual characters', () => {
  assert.equal(IB.longNames(IB.fields(MONITOR)), true, 'description is over 8, the command over 12');
  assert.equal(IB.longNames(IB.fields({ id: 'a-very-long-value-here', mode: 'x' })), false);
  assert.equal(IB.unusual(IB.fields({ k: 'a\rb' })), true);
  assert.equal(IB.unusual(IB.fields({ k: 'a\r\nb' })), false);
  assert.equal(IB.unusual(IB.fields({ k: 'a\u2028b' })), true);
});

test('paint fills the box with its rows and names it Details, a value that does not show written by its code', () => {
  const doc = fakeDoc();
  const box = doc.createElement('pre');
  const caution = doc.createElement('div');
  assert.equal(IB.paint(doc, box, { ...MONITOR, note: 'x\u200By' }, caution), true);
  const dl = box.children[0];
  assert.equal(dl.className, 'cc-inputs-list');
  assert.equal(dl.dataset.longNames, '');
  assert.deepEqual(dl.children.map((r) => [r.className, r.children[0].tagName, r.children[0].textContent, r.children[1].textContent]),
    [['cc-input-row', 'DT', 'command', 'ping -c 2 127.0.0.1'], ['cc-input-row', 'DT', 'description', 'Ping localhost twice'],
      ['cc-input-row', 'DT', 'timeout_ms', '300000'], ['cc-input-row', 'DT', 'note', 'x«U+200B»y']]);
  assert.match(dl.children[0].children[1].className, /cc-input-line/, "the command's value is a line of its own");
  assert.equal(box.getAttribute('role'), 'group');
  assert.equal(box.getAttribute('aria-label'), 'Details');
  assert.equal(caution.hidden, true);
  IB.paint(doc, box, { k: 'a\rb' }, caution);
  assert.equal(caution.hidden, false);
  assert.equal(caution.textContent, 'The details have unusual characters.');
  assert.equal(IB.paint(doc, box, {}, caution), false);
  assert.equal(box.childNodes.length, 0);
  assert.equal(box.getAttribute('role'), null);
});

test('the engine gives a call its input and a Read its file; the page shows the box for a tool with no card of its own', () => {
  const mon = M.permissionOf({ subtype: 'can_use_tool', tool_name: 'Monitor', input: MONITOR, tool_use_id: 'toolu_fake_0003' });
  assert.deepEqual(mon.input, MONITOR);
  assert.equal(mon.detail, JSON.stringify(MONITOR), 'its JSON too, for a page that shows that');
  assert.equal(IB.shows(mon), true);
  const read = M.permissionOf({ subtype: 'can_use_tool', tool_name: 'Read', input: { file_path: '/w/outside/note.txt' }, tool_use_id: 'toolu_fake_0004' });
  assert.equal(read.kind, 'other');
  assert.equal(read.path, '/w/outside/note.txt');
  const mcp = M.permissionOf({ subtype: 'can_use_tool', tool_name: 'mcp__notes__add_item', input: { title: 'Milk', count: 2 }, tool_use_id: 'toolu_fake_0005' });
  assert.equal(IB.shows(mcp), true);
  for (const tool of IB.OWN_CARDS) assert.equal(IB.shows({ kind: 'other', tool, input: { x: 1 } }), false, tool);
  assert.equal(IB.shows({ kind: 'command', tool: 'Bash', input: { command: 'ls' } }), false);
  assert.equal(IB.shows({ kind: 'other', tool: 'Monitor', input: {} }), false, 'no fields, no box');
  assert.equal(IB.shows({ kind: 'other', tool: 'ExitPlanMode', plan: '', input: { plan: '' } }), false);
  /* The page: the box for such a request on the new look, in place of the summary; the old look and other pages keep
     the JSON. */
  assert.match(PAGE, /const inputs = !!IB && NEW_LOOK && !decided && !boxes && !lines\.headed && !lines\.file && IB\.shows\(req\);/);
  assert.match(PAGE, /if \(inputs\) lines\.what = '';/);
  assert.match(PAGE, /IB\.paint\(document, entry\.detail, req\.input, entry\.inputsCaution\);/);
  assert.match(PAGE, /const IB = AGENT === 'Claude Code' && window\.ClaudeInputBox \? window\.ClaudeInputBox : null;/);
});

test("a Read's card is headed by its file, its folder in full under it", () => {
  assert.match(PAGE, /Object\.assign\(lines, \{ label: 'Allow reading from', tool: `\$\{name\}\?`, file: name, what: '', detail: '' \}\);/);
  assert.match(PAGE, /fileCardOf\(entry, req, change\) \|\| RC\.readCard\(req, winCwds\.length > 0\)/);
  const card = (p, windows = false) => RC.readCard({ kind: 'other', tool: 'Read', path: p }, windows);
  assert.equal(card('/w/outside/note.txt').folder, '/w/outside');
  assert.equal(card('/w/proj/src/a.js').folder, '/w/proj/src', 'in full, not relative to the conversation');
  assert.equal(card('/w//outside/./x/note.txt').folder, '/w/outside/x', 'its runs of separators as one');
  assert.deepEqual([card('/w/outside/my notes.txt').folder, card('/w/outside/my notes.txt').named], ['/w/outside/my notes.txt', true]);
  assert.equal(card('C:\\w\\outside\\note.txt', true).folder, 'C:\\w\\outside');
  assert.equal(card('/w/outside/note.txt').change, null);
  assert.equal(RC.readCard({ kind: 'read-outside', tool: 'Read', path: '/w/x' }, false), null);
  assert.equal(RC.readCard({ kind: 'other', tool: 'Grep', path: '/w/x' }, false), null);
});

test("a folder's character written by its code is boxed on its line", () => {
  const doc = fakeDoc();
  const box = doc.createElement('span');
  const wordsOf = () => box.children[0];
  /* paintFolder keeps watching the box; the fake has no observer to give it. */
  RC.paintFolder(box, '/w/x<U+2066>y/b', { ...doc, defaultView: null });
  const kids = wordsOf().childNodes;
  const odd = kids.filter((k) => k.nodeType === 1 && k.className === 'cc-file-odd');
  assert.deepEqual(odd.map((k) => k.textContent), ['<U+2066>']);
  assert.equal(wordsOf().textContent, '/w/x<U+2066>y/b');
  assert.match(ODD_CSS, /\.cc-file-dir \.cc-file-odd \{\s*outline: 1px solid var\(--cc-odd-character-border\);\s*outline-offset: -1px;\s*border-radius: 2px;\s*margin-inline: 1px;\s*padding-inline: 3px;/);
});

test("the box's look and its place in the page's files", () => {
  assert.match(CSS, /\.perm-detail\.cc-inputs \{\s*box-sizing: border-box;\s*margin: 2px 0 6px;\s*padding: 5px 0 5px 8px;\s*border: 1px solid transparent;\s*border-radius: 8px;\s*background: var\(--cc-card-well\) border-box;\s*font-family: var\(--mono\);\s*font-size: calc\(var\(--vscode-chat-font-size, 13px\) \* \.9\);\s*line-height: 1\.5;\s*color: var\(--cc-ink-read\);/);
  assert.match(CSS, /\.cc-inputs-list \{\s*display: grid;\s*grid-template-columns: fit-content\(44%\) minmax\(0, 1fr\);\s*gap: 3px 12px;/);
  assert.match(CSS, /\.cc-input-name \{\s*margin: 0;\s*color: var\(--cc-quiet\);\s*font-family: var\(--vscode-chat-font-family, var\(--vscode-font-family\)\);/);
  assert.ok(at('claude-input-box.js') > at('claude-grant-words.js') && at('claude-input-box.js') < at('chat.js'));
  assert.ok(at('claude-input-box.css') > at('claude-box-cap.css') && at('claude-input-box.css') > at('command-odd.css'));
  assert.ok(at('claude-folder-odd.css') > at('command-odd.css'));
  for (const f of ['claude-input-box.js', 'claude-input-box.css', 'claude-folder-odd.css']) {
    assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'media', f), 'utf8'), /[\u061C\u200B-\u200F\u202A-\u202E\u2066-\u2069\u2028\u2029\uFEFF]/, f);
  }
});
