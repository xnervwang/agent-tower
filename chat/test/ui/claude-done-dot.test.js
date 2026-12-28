// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The dot of a Claude Code page's row that ended well (a call that went through, an allowed request, an answered
 * question, a finished line of the focus view), as the Claude Code panel's new look draws the dot of such a row
 * (media/chat.css): Claude's green, --cc-success-mark of media/claude-look.css, #5fb983 in a dark and the dark high
 * contrast theme, #2b9459 in a light one and #1f7a47 in the light high contrast one. Only the colour changes: the rules
 * that draw such a row's dot otherwise keep winning over it, and a Codex or OpenCode page keeps the theme's green.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of } = require('./css-rules');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const CHAT = rulesOf(chatText.style());
/* On a Codex page the shell call row sets the page's tokens on itself (claude-shell-frame.test.js tests those). */
const SHELL_ROW = /^(:root\S* )?body\S*\[data-look=\"(?:codex|panel)\"\]\S* (\.tool\.cc-shell|\.permission)$/;
const LOOK = rulesOf(read('claude-look.css')).filter((r) => !SHELL_ROW.test(r.selector));

const DONE = ['.tl.state-done::before', '.tl.decision-allowOnce::before', '.tl.decision-allowSession::before', '.tl.decision-answered::before'];
const CC = 'body[data-agent="Claude Code"] .tl::before';
/* The middle of the panel's dot as its window draws it: in Dark 2026 and Default High Contrast, in Light 2026, and in
   Default High Contrast Light. */
const PANEL = { dark: [95, 185, 131], light: [43, 148, 89], hcLight: [31, 122, 71] };
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

test("a row that ended well takes its page's green for its dot, the theme's unless the page sets its own", () => {
  for (const s of DONE) assert.equal(of(CHAT, s).background, 'var(--done-dot, var(--ok))', s);
  /* One rule for the four, so a request, a question and a call that ended well share the dot. */
  const rule = CHAT.find((r) => r.selector === DONE[0]);
  assert.ok(DONE.every((s) => CHAT.some((r) => r.selector === s && r.decl === rule.decl)), 'one rule');
  assert.equal(of(CHAT, ':root')['--ok'], 'var(--vscode-testing-iconPassed, var(--vscode-charts-green))', "the theme's green");
});

test("a Claude Code page sets Claude's green for it, and no other page sets one", () => {
  /* With the red of a call that failed (claude-fail-dot.test.js). */
  assert.deepEqual(of(CHAT, CC), { '--done-dot': 'var(--cc-success-mark)', '--fail-dot': 'var(--cc-error-mark)' }, 'the colours alone, nothing else of the dot');
  const setters = [...CHAT, ...LOOK].filter((r) => '--done-dot' in r.decl).map((r) => r.selector);
  assert.deepEqual(setters, [CC], 'neither a Codex nor an OpenCode page');
  /* Each sheet's rules inside @media blocks set none either. */
  for (const f of fs.readdirSync(path.join(ROOT, 'media')).filter((n) => n.endsWith('.css'))) {
    const n = (read(f).match(/--done-dot\s*:/g) || []).length;
    assert.equal(n, f === 'claude-chat.css' ? 1 : 0, f);
  }
});

test("Claude's green is the panel's in each theme: lighter in a dark one, darker in a light one, darker still in a light high contrast one", () => {
  const page = 'body[data-look="panel"]';
  assert.deepEqual(rgb(of(LOOK, page)['--cc-success-mark']), PANEL.dark, 'Dark 2026');
  assert.deepEqual(rgb(of(LOOK, `body.vscode-light${page.slice(4)}`)['--cc-success-mark']), PANEL.light, 'Light 2026');
  assert.deepEqual(rgb(of(LOOK, `body.vscode-high-contrast-light${page.slice(4)}`)['--cc-success-mark']), PANEL.hcLight, 'Default High Contrast Light');
  /* The dark high contrast theme has no value of its own: it takes the dark one, as the panel's does. */
  const own = LOOK.filter((r) => '--cc-success-mark' in r.decl).map((r) => r.selector);
  assert.deepEqual(own, [page, `body.vscode-light${page.slice(4)}`, `body.vscode-high-contrast-light${page.slice(4)}`]);
});

test("the rows that carry the rule's classes: a call's, the focus view's line, a settled request and question", () => {
  const page = chatText.script();
  assert.match(page, /`tool tl state-\$\{item\.state\}/, "a call's row");
  assert.match(page, /` settled tl decision-\$\{item\.decision\}`/, 'a settled request or question');
  assert.match(read('focus-view.js'), /`focus-line tl state-\$\{w\.state\}/, "the focus view's line");
});

test('the dots drawn otherwise, and those of the other states, stay as they were', () => {
  assert.equal(of(CHAT, 'body #log .tool.tl.state-done.bg-failed:not(.bg-runs)::before').background, 'var(--fail-dot, var(--fail))', "a background command that failed: red");
  assert.equal(of(CHAT, 'body #log .tool.tl.state-done.bg-stopped:not(.bg-runs)::before').background, 'transparent', 'one that was stopped: a ring');
  assert.equal(of(CHAT, 'body #log .tool.tl.bg-runs::before').background, 'transparent', 'one that runs on: a ring');
  assert.equal(of(CHAT, '.focus-line.tl.goes-on::before').background, 'transparent', "a focus view line whose command runs on: a ring");
  assert.equal(of(CHAT, '.tl.state-error::before').background, 'var(--fail-dot, var(--fail))', 'a failed call: red');
  assert.equal(of(CHAT, '.tl.state-running::before').background, 'var(--vscode-progressBar-background)');
  /* The green rule sets the colour on the dot of every Claude Code row, so it must not draw anything with it. */
  assert.ok(!CHAT.some((r) => r.selector === CC && Object.keys(r.decl).some((k) => !k.startsWith('--'))), 'no drawing in it');
});
