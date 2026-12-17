// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A quote in a reply on a Claude Code or OpenCode page, as the Claude Code panel's new look draws one
 * (media/claude-quote.css): no fill, a 2px bar at its start in a control's edge colour, its words 10px in from the bar
 * in the primary ink and no room over or under them. A Codex page keeps chat.css's quote.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-quote.css'), 'utf8');
const BASE = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const LOOK = fs.readFileSync(path.join(ROOT, 'media', 'claude-look.css'), 'utf8');

test('a quote on a Claude Code or OpenCode page has no fill, a 2px bar in the control edge colour and its words 10px in', () => {
  assert.match(CSS, /\nbody:not\(\[data-agent="Codex"\]\) \.md blockquote \{\n {2}padding: 0 0 0 10px;\n {2}border-left: 2px solid var\(--cc-control-border\);\n {2}background: none;\n {2}color: var\(--cc-primary\);\n\}/);
  assert.match(LOOK, /body:not\(\[data-agent="Codex"\]\) \{[^}]*--cc-control-border: color-mix\(in srgb, var\(--cc-quiet\) 75%, transparent\);/, 'the edge is the quiet ink at 75%, as the panel\'s control border');
  assert.match(LOOK, /body\.vscode-high-contrast:not\(\[data-agent="Codex"\]\) \{[^}]*--cc-control-border: var\(--vscode-contrastBorder\);/, 'and the contrast border in a high contrast theme');
});

test('a Codex page keeps chat.css\'s quote, and the sheet comes after the ones whose rules it replaces', () => {
  assert.match(BASE, /\n\.md blockquote \{\n {2}margin: 6px 0;\n {2}padding: 2px 10px;\n {2}border-left: 3px solid var\(--vscode-textBlockQuote-border\);\n {2}background: var\(--vscode-textBlockQuote-background\);\n\}/);
  assert.doesNotMatch(CSS, /data-agent="Codex"\]\s*\.md|\[data-agent="Codex"\] /, 'no rule for a Codex page');
  assert.ok(at('claude-quote.css') > at('chat.css'), 'after chat.css');
  assert.ok(at('claude-quote.css') > at('claude-look.css'), 'after claude-look.css, whose inks it uses');
});
