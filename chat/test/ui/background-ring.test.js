// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row of a call whose command runs on in the background (head().background: Run in background, a command left
 * running after its turn) starts with a hollow ring in the colour of a running call's dot, as the Claude Code panel's
 * new look draws a background command's row; the other running calls keep their dot. The same on every agent's page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

function backgroundRows() {
  const m = /\n {2}const backgroundRows = (\(list\) => [^\n]+);\n/.exec(PAGE);
  assert.ok(m, 'chat.js has backgroundRows');
  return vm.runInNewContext(m[1]);
}
const ruleOf = (selector) => {
  const at = CSS.indexOf(`${selector} {`);
  assert.ok(at >= 0, `a rule for ${selector}`);
  return CSS.slice(at, CSS.indexOf('}', at) + 1);
};

test('the rows of the background commands head().background lists, and not of its subagents', () => {
  const rows = backgroundRows();
  const list = [{ kind: 'subagent', id: 'a1', itemId: 'i1' }, { kind: 'shell', id: 'toolu_1', itemId: 'i2' }, { kind: 'shell', id: 'job', itemId: '' },
    { kind: 'shell', id: 'toolu_3', itemId: 'i3' }, null, 'x'];
  assert.deepEqual([...rows(list)], ['i2', 'i3']);
  assert.deepEqual([...rows(undefined)], []);
});

test('a call\'s row is marked while its command runs in the background, on every redraw and as the list changes', () => {
  assert.ok(PAGE.indexOf('let bgRows = new Set();') >= 0 && PAGE.indexOf('let bgRows = new Set();') < PAGE.indexOf("case 'tool': {"),
    'declared before the rows are drawn');
  assert.match(PAGE, /entry\.el\.className = `tool tl state-\$\{item\.state\}[^`]*\$\{bgRows\.has\(item\.id\) \? ' bg-runs' : ''\}[^`]*`;/, 'the class goes with the row\'s other classes');
  assert.match(PAGE, /function renderBackground\(list\) \{\n\s*bgItems = listOf\(list\);\n\s*\/\*[^*]*\*\/\n\s*const rows = backgroundRows\(bgItems\);\n\s*for \(const id of new Set\(\[\.\.\.bgRows, \.\.\.rows\]\)\) \{\n\s*const n = nodes\.get\(id\);\n\s*if \(n && n\.el && n\.item && n\.item\.kind === 'tool'\) n\.el\.classList\.toggle\('bg-runs', rows\.has\(id\)\);\n\s*\}\n\s*bgRows = rows;/,
    'the rows drawn already take it on and give it up as head().background changes');
});

test('the mark is a hollow ring: a running call\'s colour as its edge, nothing inside, still; 2px in a high contrast theme', () => {
  const ring = ruleOf('body #log .tool.tl.bg-runs::before');
  assert.match(ring, /box-sizing: border-box;/);
  assert.match(ring, /border: 1\.5px solid var\(--bg-ring, var\(--vscode-progressBar-background\)\);/);
  assert.match(ring, /background: transparent;/);
  assert.match(ring, /box-shadow: none;/);
  assert.match(ring, /animation: none;/);
  assert.match(ruleOf('body[data-agent="Claude Code"]:not(.vscode-high-contrast) #log .tool.tl.bg-runs::before'), /--bg-ring: var\(--cc-orange\);/,
    "on a Claude Code page in Claude's orange, as its running call's dot");
  assert.match(ruleOf('body.vscode-light[data-agent="Claude Code"] #log .tool.tl.bg-runs::before'), /--bg-ring: var\(--cc-clay\);/);
  assert.match(ruleOf('body.vscode-high-contrast #log .tool.tl.bg-runs::before'), /border-width: 2px;/);
  assert.doesNotMatch(CSS, /\.tl\.state-running::before \{[^}]*border:/, 'a running call that is not in the background keeps its dot');
});
