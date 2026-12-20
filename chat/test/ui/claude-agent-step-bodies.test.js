// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * On a Claude Code page, the calls a subagent makes are shown expanded under its Agent call's row, as Claude Code's
 * panel shows them (media/claude-agent-steps.js bodyOf). A command's box has the command after its prompt sign, then
 * its output; a tool Claude Code does not have lists its other fields and its result. A search puts its result text at
 * the right ("No matches found"), as a Read of part of a file does with its line range, and a failed call shows what
 * came back. The steps are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const AS = require('../../media/claude-agent-steps.js');
const H = require('../../media/claude-call-head.js');
const TN = require('../../media/claude-tool-names.js');

const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'claude-agent-steps.css'), 'utf8');
const known = (tool) => TN.TOOLS.includes(tool);
const D = { unknown: (step) => H.unknownCall(step.name, step.head || {}, { known }) };
const step = (name, head, result = '', state = 'done') => ({ kind: 'tool', id: `${name}-1`, name, summary: '', state, result, head });

test('each kind of call has the body the panel draws for it', () => {
  assert.deepEqual(AS.bodyOf(step('Bash', { command: 'ls -la src' }, 'a.js\n'), D), { end: '', box: { command: { sign: '$', text: 'ls -la src' }, fields: null, out: 'a.js' } },
    'a command: its box with the command after $ and its output');
  assert.deepEqual(AS.bodyOf(step('Bash', { command: 'npm test', description: 'Run the tests' }, '', 'running'), D).box, { command: { sign: '$', text: 'npm test' }, fields: null, out: '' },
    'while it runs, the command alone');
  assert.equal(AS.bodyOf(step('PowerShell', { command: 'Get-ChildItem src' }, 'a.js'), D).box.command.sign, '>', 'a PowerShell command after >');
  assert.deepEqual(AS.bodyOf(step('LS', { path: '/w/proj/src' }, '- src/\n  - a.js'), D), { end: '', box: { command: null, fields: [['path', '/w/proj/src']], out: '- src/\n  - a.js' } },
    'a tool Claude Code does not have: its fields and its result');
  assert.deepEqual(AS.bodyOf(step('Ping', { message: 'hello' }, 'pong'), D).box, { command: null, fields: null, out: 'pong' }, 'its subject in its head, its result alone in the box');
  assert.deepEqual(AS.bodyOf(step('Grep', { pattern: 'TODO' }, 'No matches found'), D), { end: 'No matches found', box: null }, 'a search that found nothing says so at its right');
  assert.equal(AS.bodyOf(step('Grep', { pattern: 'x' }, 'Found 3 files\na.js\nb.js\nc.js'), D).end, '3 files');
  assert.equal(AS.bodyOf(step('Grep', { pattern: 'x', output_mode: 'content' }, 'a.js:1:x\nb.js:2:x'), D).end, '2 lines');
  assert.equal(AS.bodyOf(step('Glob', { pattern: '**/*.md' }, 'README.md'), D).end, '1 file');
  assert.equal(AS.bodyOf(step('Glob', { pattern: '**/*.md' }, 'No files found'), D).end, 'No files found');
  assert.deepEqual(AS.bodyOf(step('Read', { file_path: '/w/proj/src/a.js' }, '     1\tmodule.exports = 1;'), D), { end: '', box: null }, 'a Read of a whole file: its head alone');
  assert.equal(AS.bodyOf(step('Read', { file_path: '/w/a.js', offset: 10, limit: 2 }, '    10\tone\n    11\ttwo\n'), D).end, 'lines 10-11', 'a Read of a part: its lines');
  assert.equal(AS.bodyOf(step('Read', { file_path: '/w/a.js', limit: 1 }, '     4\tone'), D).end, 'line 4');
  assert.equal(AS.bodyOf(step('Read', { file_path: '/w/a.js' }, '<system-reminder>Warning: the file exists but the contents are empty.</system-reminder>'), D).end, 'Empty file');
  assert.deepEqual(AS.bodyOf(step('mcp__rates__lookup_rate', { from: 'EUR' }, '1.08'), D).box, { command: null, fields: null, out: '1.08' }, 'an MCP call: its result');
  assert.deepEqual(AS.bodyOf(step('Edit', { file_path: '/w/a.js', old_string: 'a', new_string: 'b' }, 'The file has been updated.'), D), { end: '', box: null }, 'an edit: its head alone');
  assert.deepEqual(AS.bodyOf(step('Grep', { pattern: 'x' }, 'Path does not exist', 'error'), D), { end: '', box: { command: null, fields: null, out: 'Path does not exist' } }, 'a call that failed: what came back');
});

/* Just enough of a document for paint(): elements with classes, a dataset, children in order. */
function fakeDoc() {
  const doc = { defaultView: null };
  doc.createElement = (tag) => {
    const node = { tagName: tag.toUpperCase(), ownerDocument: doc, kids: [], parentNode: null, hidden: false, open: false, dataset: {}, title: '', _text: '',
      classes: new Set(), isConnected: false, offsetParent: null, style: { setProperty() {} },
      get className() { return [...this.classes].join(' '); },
      set className(v) { this.classes = new Set(String(v).split(/\s+/).filter(Boolean)); },
      get classList() { const n = this; return { add: (c) => n.classes.add(c), contains: (c) => n.classes.has(c), toggle: (c, on) => { if (on) n.classes.add(c); else n.classes.delete(c); return !!on; } }; },
      get children() { return this.kids.filter((k) => typeof k !== 'string'); },
      get lastElementChild() { const c = this.children; return c[c.length - 1] || null; },
      get textContent() { return this.kids.length ? this.kids.map((c) => (typeof c === 'string' ? c : c.textContent)).join('') : this._text; },
      set textContent(v) { this.kids = []; this._text = String(v); },
      append(...more) { for (const k of more) { if (typeof k !== 'string') k.parentNode = this; this.kids.push(k); } },
      replaceChildren(...more) { this.kids = []; this.append(...more); },
    };
    return node;
  };
  return doc;
}
const find = (node, cls) => { for (const k of node.children) { if (k.classes.has(cls)) return k; const d = find(k, cls); if (d) return d; } return null; };

test('the rows are drawn whole and open under the Agent call\'s row', () => {
  const doc = fakeDoc();
  const entry = { el: doc.createElement('div') };
  const child = { status: 'running', entries: [
    step('Bash', { command: 'ls -la src' }, 'a.js'),
    step('LS', { path: '/w/proj/src' }, '- src/'),
    step('Grep', { pattern: 'TODO' }, 'No matches found'),
  ] };
  const head = (s) => H.head(s, { name: (t) => t, relative: (x) => x, cwd: () => false, parts: (x) => ({ name: x, dir: '' }), mcpHead: () => null, notebookHead: () => null, readWords: () => '', known });
  assert.equal(AS.paint(entry, { kind: 'tool', child }, { doc, head, unknown: D.unknown, render: (t, s) => { t.textContent = s; } }), true);
  const box = find(entry.el, 'agent-steps');
  const [bash, ls, grep] = box.children;
  assert.deepEqual([bash.tagName, bash.classes.has('step-whole'), ls.classes.has('step-whole')], ['DIV', true, true], 'each a row that does not fold');
  assert.equal(find(bash, 'step-cmd').textContent, '$ ls -la src');
  assert.equal(find(bash, 'step-out').textContent, 'a.js');
  assert.equal(find(ls, 'step-field').textContent, 'path/w/proj/src');
  assert.equal(find(grep, 'step-said').textContent, 'No matches found');
  assert.equal(find(grep, 'step-box'), null, 'a search has no box');

  /* Without the panel's heads, a step folds with its result under it, as before. */
  const other = { el: doc.createElement('div') };
  AS.paint(other, { kind: 'tool', child }, { doc, name: (t) => t });
  assert.equal(find(other.el, 'agent-steps').children[0].tagName, 'DETAILS');
  assert.match(CSS, /\.agent-steps \.step-box \{[^}]*background: var\(--vscode-textCodeBlock-background\);/, 'the box on the code block\'s fill');
  assert.match(CSS, /\.agent-steps \.step-said \{[^}]*margin-left: auto;[^}]*color: var\(--cc-quiet, var\(--muted\)\);/, 'the words at the right in the quiet ink');
});
