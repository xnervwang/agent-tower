// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The cover a drag with Shift held puts over a Claude Code or OpenCode page, as the Claude Code panel's new look draws
 * it: VS Code's editor-group drop colour over the page with no frame, a dashed frame in the accent inside its edge only
 * in a high contrast theme, and a small label in regular weight on a raised fill with no shadow. A Codex page keeps the
 * cover it has.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.css'), 'utf8');
const rule = (selector) => {
  const at = CSS.indexOf(`\n${selector} {`);
  assert.ok(at >= 0, `no rule for ${selector}`);
  return CSS.slice(at, CSS.indexOf('}', at));
};

test("a Claude Code or OpenCode page's drop cover: the drop colour and no frame", () => {
  const cover = rule('body:not([data-agent="Codex"]) #dropCover');
  assert.match(cover, /background: var\(--vscode-editorGroup-dropBackground\);/, "VS Code's own drop colour, a translucent grey in Dark Modern");
  assert.match(cover, /border: none;/);
  assert.doesNotMatch(cover, /outline/);
});

test('in a high contrast theme, a dashed frame in the accent inside its edge', () => {
  const cover = rule('body.vscode-high-contrast:not([data-agent="Codex"]) #dropCover');
  assert.match(cover, /outline: 2px dashed var\(--at-accent\);\s*outline-offset: -2px;/);
});

test("its label: smaller padding, a small radius, regular weight on the raised fill, no shadow", () => {
  const label = rule('body:not([data-agent="Codex"]) #dropCover span');
  assert.match(label, /padding: 4px 8px;/);
  assert.match(label, /border-radius: 4px;/);
  assert.match(label, /background: var\(--at-raised\);/);
  assert.match(label, /box-shadow: none;/);
  assert.match(label, /font-weight: 400;/);
});

test('a Codex page keeps its tint and dashed frame in the focus colour', () => {
  const cover = rule('#dropCover');
  assert.match(cover, /background: color-mix\(in srgb, var\(--vscode-focusBorder\) 15%, transparent\);\s*border: 2px dashed var\(--vscode-focusBorder\);/);
  assert.match(rule('#dropCover span'), /padding: 8px 16px;[\s\S]*font-weight: 500;/);
});
