// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A subagent's details on the agent map of a Claude Code or OpenCode page when the page has none of its steps, its
 * transcript not read: the line the Claude Code panel's details write in their place.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const DETAIL = PAGE.slice(PAGE.indexOf('  function subDetail(e) {'), PAGE.indexOf('  function subFold('));

test("an ended subagent whose call is in the log with no steps says its transcript isn't available, in the Claude Code panel's words", () => {
  assert.match(DETAIL, /if \(AGENT !== 'Codex' && row && e\.ended && !\(child && \(\(child\.entries \|\| \[\]\)\.length \|\| child\.dropped\)\)\) \{\n\s*const none = el\('div', 'map-sub-none', 'This agent’s transcript isn’t available\.'\);\n\s*none\.setAttribute\('role', 'status'\);\n\s*out\.push\(none\);/);
  const at = DETAIL.indexOf("el('div', 'map-sub-none'");
  assert.ok(DETAIL.indexOf('subFold(`${e.key}:tools`') < at && at < DETAIL.indexOf("const acts = el('div', 'map-acts');"), 'where its tool calls would be, before the buttons');
});

test('the line is small and quiet, as the notice in the Claude Code panel\'s details', () => {
  const rule = /\n\.map-sub-none \{([^}]*)\}/.exec(CSS);
  assert.ok(rule, 'the line has a rule');
  assert.match(rule[1], /color: var\(--vscode-descriptionForeground\);/);
  assert.match(rule[1], /font-size: 0\.85em;/);
});
