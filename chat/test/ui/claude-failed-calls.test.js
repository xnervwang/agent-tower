// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which failed calls' rows say Failed on a Claude Code page, as the Claude Code panel's new look marks them
 * (media/claude-edit-failure.js failedWord): every call that failed by itself, except those whose rows have their own
 * word for how they ended, and none that the program refused or stopped. A failed Glob's, Grep's, Skill's, WebFetch's
 * or WebSearch's row shows the result alone, without the call's input, as the panel's card of one does; any other keeps
 * its input, and its result's OUT label with it (claude-edit-failure.css).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const E = require('../../media/claude-edit-failure.js');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-edit-failure.css'), 'utf8');

const call = (name, over = {}) => ({ kind: 'tool', id: 'c1', name, state: 'error', input: '{"x":1}', result: 'Error: it went wrong', ...over });

test('a failed call of any tool says Failed on a Claude Code page', () => {
  for (const name of ['Read', 'Glob', 'Grep', 'WebFetch', 'WebSearch', 'TodoWrite', 'Skill', 'mcp__tracker__get_issue', 'ToolSearch',
    'Monitor', 'LSP', 'SendMessage', 'TaskStop', 'ListMcpResourcesTool', 'ReadMcpResourceTool', 'REPL', 'NotebookEdit', 'Edit', 'Write']) {
    assert.equal(E.failedWord(call(name), 'Claude Code'), 'Failed', name);
  }
  assert.equal(E.failedWord(call('Glob')), 'Failed', 'a Claude Code page is the default');
});

test('a command\'s, a question\'s, a plan\'s or a subagent\'s call gets no Failed', () => {
  /* A command's exit code, a question's and a plan's own rows, a subagent's own pill (claude-running-rows.js). */
  for (const name of ['Bash', 'PowerShell', 'TaskOutput', 'AskUserQuestion', 'ExitPlanMode', 'Agent', 'Task']) {
    assert.equal(E.failedWord(call(name), 'Claude Code'), '', name);
  }
});

test('a call the program refused, withheld or stopped is not Failed', () => {
  for (const name of ['Glob', 'Read', 'mcp__tracker__get_issue']) {
    for (const by of ['rule', 'hook', 'auto_mode', 'dont_ask']) assert.equal(E.failedWord(call(name, { refusedBy: by })), '', `${name} refused by ${by}`);
    assert.equal(E.failedWord(call(name, { result: `${name} ran, and a plugin withheld its result: kept back` })), '', `${name} withheld`);
    assert.equal(E.failedWord(call(name, { result: 'Cancelled: parallel tool call Bash(ls) errored' })), '', `${name} cancelled with another`);
    assert.equal(E.failedWord(call(name, { outcome: 'declined' })), '');
    assert.equal(E.failedWord(call(name, { autoBlock: 'Reads outside the project' })), '');
    assert.equal(E.failedWord(call(name, { result: '   ' })), '', 'an error that says nothing');
    assert.equal(E.failedWord(call(name, { state: 'done' })), '');
  }
  for (const words of ['File is in a directory that is denied by your permission settings.',
    'File is covered by a Read deny rule in your permission settings and cannot be edited.',
    'File is covered by a Read deny rule in your permission settings and cannot be written.']) {
    assert.equal(E.failedWord(call('Read', { result: words })), '', words);
  }
  assert.equal(E.failedWord(call('Glob', { result: 'Glob failed: Cancelled: parallel tool call Bash(ls) errored' })), 'Failed', 'a result that holds that sentence among other words still says Failed');
});

test('an OpenCode page and a Codex page keep their rows', () => {
  for (const name of ['read', 'glob', 'grep', 'webfetch', 'todowrite', 'task', 'bash', 'Glob']) assert.equal(E.failedWord(call(name), 'OpenCode'), '', name);
  for (const name of ['edit', 'write']) assert.equal(E.failedWord(call(name), 'OpenCode'), 'Failed', name);
  for (const name of ['Glob', 'Read', 'Edit']) assert.equal(E.failedWord(call(name), 'Codex'), '', name);
});

/* A row's parts as chat.js has them, enough for paint(). */
function row() {
  const classes = new Set();
  const el = { classList: { toggle: (c, on) => { if (on) classes.add(c); else classes.delete(c); }, contains: (c) => classes.has(c) } };
  const bodyBox = { children: [] };
  const box = () => ({ parentNode: bodyBox, hidden: false });
  const inBox = box(); const outBox = box(); const diffBox = box();
  diffBox.hidden = true;
  bodyBox.children.push(diffBox, inBox, outBox);
  bodyBox.insertBefore = () => { throw new Error('only a file row\'s boxes move'); };
  return { el, classes, bodyBox, inBox, outBox, diffBox };
}

test('a failed Glob, Grep, Skill, WebFetch or WebSearch shows its result alone', () => {
  for (const name of ['Glob', 'Grep', 'Skill', 'WebFetch', 'WebSearch']) {
    const r = row();
    E.paint(r, call(name), 'Claude Code');
    assert.ok(r.classes.has('ef-failed'), `${name}: the row is drawn as failed`);
    assert.equal(r.inBox.hidden, true, `${name}: no input under it`);
    assert.equal(r.outBox.hidden, false, `${name}: its result`);
    assert.ok(!r.classes.has('ef-with-input'), name);
  }
});

test('any other failed call keeps its input, and its row says so', () => {
  for (const name of ['ToolSearch', 'LSP', 'mcp__tracker__get_issue', 'Monitor']) {
    const r = row();
    E.paint(r, call(name), 'Claude Code');
    assert.ok(r.classes.has('ef-failed'), name);
    assert.equal(r.inBox.hidden, false, `${name}: its input stays`);
    assert.ok(r.classes.has('ef-with-input'), name);
  }
  /* A call whose input another part of the page hid, as an MCP call's under Request, is not marked as showing it. */
  const hid = row();
  hid.inBox.hidden = true;
  E.paint(hid, call('mcp__tracker__get_issue'), 'Claude Code');
  assert.ok(!hid.classes.has('ef-with-input'));
});

test('a row painted again for a call that went through loses the failure marks', () => {
  const r = row();
  E.paint(r, call('ToolSearch'), 'Claude Code');
  assert.ok(r.classes.has('ef-failed') && r.classes.has('ef-with-input'));
  E.paint(r, call('ToolSearch', { state: 'done' }), 'Claude Code');
  assert.ok(!r.classes.has('ef-failed') && !r.classes.has('ef-with-input'));
  /* A Glob that ran keeps the input chat.js gives it. */
  const g = row();
  E.paint(g, call('Glob', { state: 'done' }), 'Claude Code');
  assert.equal(g.inBox.hidden, false);
  /* A row without an input box, as a Read's check gives it, is painted too. */
  const bare = row();
  delete bare.inBox;
  E.paint(bare, call('Read'), 'Claude Code');
  assert.ok(bare.classes.has('ef-failed') && !bare.classes.has('ef-with-input'));
});

test('the OUT label and spacing of a result shown alone, and the red box in a high contrast theme', () => {
  const rule = (sel) => { const i = CSS.indexOf(`${sel} {`); assert.ok(i >= 0, `${sel} has a rule`); return CSS.slice(i, CSS.indexOf('}', i)); };
  assert.ok(rule('body:not([data-agent="Codex"]) .tool.ef-failed:not(.ef-with-input) .tool-out > .tool-row-label').includes('clip-path: inset(50%);'));
  assert.ok(rule('body:not([data-agent="Codex"]) .tool.ef-failed:not(.ef-with-input) .tool-out > .out-wrap > pre').includes('padding: 2px 4px 2px 6px;'));
  assert.ok(!/\.tool\.ef-failed \.tool-out > \.tool-row-label \{/.test(CSS), 'no rule hides the label of a row that shows its input');
  assert.match(CSS, /body\.vscode-high-contrast:not\(\[data-agent="Codex"\]\) \.tool\.ef-failed > \.tool-body,/);
  /* No rule over the words where they are the first thing in the box, the hidden input's row before them; a list above
     them keeps it. */
  assert.ok(rule('body:not([data-agent="Codex"]) .tool.ef-failed > .tool-body:not(:has(> .todo-list:not([hidden]))) > .tool-in[hidden] + .tool-out').includes('border-top: none;'));
});
