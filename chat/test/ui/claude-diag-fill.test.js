// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The editor's problems a getDiagnostics call got on a Claude Code or OpenCode page (chat.css), listed on the call's
 * box itself without a code block's fill under them, as the Claude Code panel's new look lists them: its box's fill is
 * all there is under the rows (28, 29, 30 in Dark 2026, 247 in Light 2026). Every other call's output keeps its fill.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const css = require('./css-rules');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const CHAT_CSS = chatText.style();
const PAGE = chatText.script();
const RULES = css.rulesOf(CHAT_CSS);
const of = (selector) => css.of(RULES, selector);

test('the editor\'s problems are on the call\'s box itself, with no code block\'s fill under them, on a Claude Code or OpenCode page', () => {
  assert.equal(of('body .tool.diag-row .tool-out pre').background, 'transparent');
  /* Over the fill every other call's output keeps. */
  assert.equal(of('.tool-out pre').background, 'var(--vscode-textCodeBlock-background)');
  assert.ok(css.compare(css.specificity('body .tool.diag-row .tool-out pre'), css.specificity('.tool-out pre')) > 0);
  /* The row is marked only where the call is the editor's problems, and not on a Codex page. */
  assert.match(PAGE, /const problemsRow = hook\('problemsRow'\);\n\s*if \(problemsRow\) problemsRow\(entry, problems, review\);\n\s*else \{ entry\.el\.classList\.toggle\('diag-row', false\); entry\.el\.classList\.toggle\('tool-card', false\); \}/);
  assert.match(PAGE, /function problemsRow\(entry, problems, review\) \{\n\s*entry\.el\.classList\.toggle\('diag-row', !!problems\);/);
  /* No other rule takes the fill off another call's output. */
  for (const r of RULES) if (/\.tool-out pre$/.test(r.selector) && r.decl.background === 'transparent') {
    assert.ok(/\.diag-row|state-error|no-output|cc-shell/.test(r.selector), r.selector);
  }
});
