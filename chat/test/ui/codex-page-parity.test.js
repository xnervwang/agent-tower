// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for what the chat page draws on a Codex conversation's page as Codex Plus draws it, where the shared page's
 * code decides it: the frame of the user's messages, the line of a folded notice and how it opens, a wake-up's badge,
 * a long message's fold, the buttons on the user's messages and a subagent's rows.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
/* The declarations of the rule with exactly `selector`, '' for none. */
const rule = (selector) => {
  const at = CSS.indexOf(`\n${selector} {`);
  return at < 0 ? '' : CSS.slice(at, CSS.indexOf('}', at));
};

test("with agentTower.chat.userMessageEdge on, a Codex page's own messages have only the bar down their left edge, as Codex Plus draws them, and a high contrast theme keeps the frame", () => {
  assert.match(rule('body .msg.user .user-box'), /border-top-width: 0;\s*border-right-width: 0;\s*border-bottom-width: 0;/, 'no top, right or bottom line on any agent\'s page');
  assert.doesNotMatch(CSS, /body:not\(\[data-agent="Codex"\]\) \.msg\.user \.user-box \{[^}]*border-top-width: 0;/, 'not only on the other agents\' pages');
  assert.match(rule('body:not([data-agent="Codex"]) .msg.user .user-box'), /border-radius: var\(--at-radius\);/, 'the large corners stay the Claude Code panel\'s new look');
  assert.match(rule('body.vscode-high-contrast .msg.user .user-box'), /border-width: 1px 1px 1px 3px;/);
});

test("on a Codex page a notice's folded line keeps all its words, cut by the page's width, as Codex Plus cuts it", () => {
  const O = require('../../media/agent-own.js');
  const long = 'x'.repeat(300);
  assert.equal(O.asideLine({ label: 'Agent Tower notice', line: long }), `Agent Tower notice: ${long}`, 'no "…" of the page\'s own after 200 characters');
  assert.equal(O.asideLine({ label: 'Hook feedback', text: long }), `Hook feedback: ${'x'.repeat(200)}…`, 'a line other pages fold to keeps its cut');
  assert.match(rule('body[data-agent="Codex"] #log .sys-line > summary'), /white-space: nowrap;\s*overflow: hidden;\s*text-overflow: ellipsis;/);
});

test("on a Codex page a notice opened shows its whole text in place of its line, and a click on the text folds it again, as Codex Plus's bubble does", () => {
  assert.match(rule('body[data-agent="Codex"] #log details.sys-line[open] > summary'), /display: none;/);
  assert.match(PAGE, /const sysText = AGENT === 'Codex' \? target\.closest\('details\.sys-line\[open\] > \.aside-text'\) : null;\n\s*if \(sysText && \(!window\.getSelection\(\) \|\| window\.getSelection\(\)\.isCollapsed\)\) \{\n\s*sysText\.parentElement\.open = false;/);
});
