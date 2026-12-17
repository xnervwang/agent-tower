// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The edge of the line a Claude Code page docks on top of its message box while Claude Code does not trust the folder
 * (media/claude-trust-line.css) is the box's own: with no focus in the box it takes the colour the box's edge takes at
 * rest (media/chat.css #composer), the strong hairline, as the Claude Code panel's docked lines take the edge of the box
 * under them; not the theme's input border, which Dark Modern and Light Modern set to a grey of their own. With the
 * focus in the box the two take the focus colour together, and a high contrast theme gives the line the warning colour.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const LINE = fs.readFileSync(path.join(MEDIA, 'claude-trust-line.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8');

/* The declarations of the rule whose selector is `sel`, starting a line of `sheet`. */
const rule = (sheet, sel) => {
  const i = sheet.indexOf(`\n${sel} {`);
  assert.ok(i >= 0, `a rule for ${sel}`);
  return sheet.slice(i, sheet.indexOf('}', i));
};
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

test("at rest the line's edge is the colour the message box's edge takes at rest", () => {
  const box = rule(PAGE, '#composer');
  const rest = /border: 1px solid var\(--box-at-rest, (var\(--[\w-]+\))\);/.exec(box);
  assert.ok(rest, "the message box's edge at rest");
  assert.equal(rest[1], 'var(--at-hairline-strong)');
  const line = rule(LINE, 'body:not([data-agent="Codex"]) #dock > .trust-line');
  assert.match(line, new RegExp(`\\n  border: 1px solid var\\(--cc-trust-at-rest, ${escape(rest[1])}\\);\\n  border-bottom: none;`));
});

test("the theme's input border is not the line's", () => {
  assert.doesNotMatch(LINE, /--vscode-input-border/);
});

test('with the focus in the box the line takes the focus colour, and the warning colour in a high contrast theme', () => {
  assert.match(rule(LINE, 'body:not([data-agent="Codex"]) #dock:has(> #composer:focus-within) > .trust-line'), /border-color: var\(--vscode-focusBorder\);/);
  assert.match(rule(LINE, 'body[data-agent="Claude Code"]:not(.vscode-high-contrast) #dock:has(> #composer:focus-within) > .trust-line'), /border-color: var\(--cc-trust-mode, var\(--cc-edge\)\);/);
  const hc = LINE.indexOf('body.vscode-high-contrast:not([data-agent="Codex"]) #dock > .trust-line,\nbody.vscode-high-contrast:not([data-agent="Codex"]) #dock:has(> #composer:focus-within) > .trust-line {');
  assert.ok(hc >= 0, 'the high contrast rule');
  assert.match(LINE.slice(hc, LINE.indexOf('}', hc)), /border-color: var\(--cc-warning-mark\);/);
  assert.match(rule(PAGE, '#composer:focus-within'), /border-color: var\(--box-mode\);/);
  assert.match(rule(PAGE, '#composer'), /--box-mode: var\(--cc-edge, var\(--at-accent\)\);/);
});
