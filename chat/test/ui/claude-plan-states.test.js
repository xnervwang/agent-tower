// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code page in plan mode and around a plan, as the Claude Code panel draws them (media/claude-plan-states.css,
 * media/chat.js paintModePill and modeIcon, src/engines/claude/session-changes.js): the stop button in the plan mode
 * colour, plan mode's own drawn icon on the mode pill, the plan file left out of the session's changes, a plan row's
 * title wrapped whole, the auto mode notice without a bottom edge in a high contrast theme, and a failed turn's error
 * words at weight 500 in the error ink.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const REPO = path.join(ROOT, '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const css = read('media', 'claude-plan-states.css');
const chat = read('media', 'chat.js');
const S = require(path.join(REPO, 'src', 'engines', 'claude', 'session-changes.js'));

/* The declarations of the rule whose selector list is `sel`, as one string. */
function rule(sel) {
  const i = css.indexOf(`${sel} {`);
  assert.ok(i >= 0, `no rule for ${sel}`);
  return css.slice(css.indexOf('{', i) + 1, css.indexOf('}', i));
}

test('the sheet loads after the ones whose rules it replaces', () => {
  assert.ok(at('claude-plan-states.css') > at('chat.css'));
  assert.ok(at('claude-plan-states.css') > at('claude-permission-mode.css'));
  assert.ok(at('claude-plan-states.css') > at('claude-error-ink.css'));
});

test('in plan mode the stop button is filled in the plan mode colour: the button colour, the focus colour in high contrast', () => {
  assert.match(rule('body[data-agent="Claude Code"]'), /--cl-plan-mode: var\(--vscode-button-background\);/);
  assert.match(rule('body.vscode-high-contrast[data-agent="Claude Code"]'), /--cl-plan-mode: var\(--vscode-focusBorder\);/);
  const stop = rule('body[data-agent="Claude Code"][data-cl-mode="plan"] #stop.send-btn,\nbody[data-agent="Claude Code"][data-cl-mode="plan"] #stop.send-btn:hover');
  assert.match(stop, /background: var\(--cl-plan-mode\);/);
  assert.match(stop, /color: var\(--vscode-button-foreground\);/);
  /* The page names the mode in use for it. */
  assert.match(chat, /function paintModePill\(\) \{\n {4}if \(!ownModeMenu\(\)\) return;\n[^]*?document\.body\.dataset\.clMode = value;/);
});

test('plan mode\'s pill has its own drawn icon, a page with a bar down its left side', () => {
  assert.match(chat, /plan: 'plan', auto: 'auto',/);
  assert.doesNotMatch(chat, /plan: 'file-text'/);
  const m = /\n {4}plan: \[('[^']+'(?:, )?)+\],\n/.exec(chat);
  assert.ok(m, 'no drawn plan icon');
  assert.match(m[0], /'M5\.6 2\.2v11\.6'/);
});

test('a plan row\'s title wraps whole, and is underlined in a high contrast theme', () => {
  const wrap = rule('body:not([data-agent="Codex"]) .tool > .tool-head .tool-summary.plan-link,\nbody:not([data-agent="Codex"]) .ask-plan-line > [role="link"]');
  assert.match(wrap, /white-space: normal;/);
  assert.match(wrap, /overflow: visible;/);
  assert.match(rule('body.vscode-high-contrast:not([data-agent="Codex"]) .tool > .tool-head .tool-summary.plan-link,\nbody.vscode-high-contrast:not([data-agent="Codex"]) .ask-plan-line > [role="link"]'), /text-decoration: underline;/);
});

test('in a high contrast theme the auto mode notice has no bottom edge of its own', () => {
  assert.match(rule('body.vscode-high-contrast .cl-mode-line'), /border-bottom-width: 0;/);
});

test('a failed turn\'s error words are at weight 500 in the error ink', () => {
  const head = rule('body:not([data-agent="Codex"]) .turn-error .error-head');
  assert.match(head, /font-weight: 500;/);
  assert.match(head, /color: var\(--cc-error-text, var\(--vscode-errorForeground\)\);/);
});

test('the plan a conversation writes in plan mode is not one of its changes', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'plan-states-'));
  const config = path.join(base, 'config');
  const work = path.join(base, 'work');
  fs.mkdirSync(path.join(config, 'plans'), { recursive: true });
  fs.mkdirSync(work, { recursive: true });
  const plan = path.join(config, 'plans', 'quiet-maple-river.md');
  const kept = path.join(work, 'notes.md');
  const nested = path.join(config, 'plans', 'old', 'kept.md');
  fs.mkdirSync(path.dirname(nested), { recursive: true });
  for (const f of [plan, kept, nested]) fs.writeFileSync(f, '# Plan\n\nStep one\n');
  const sc = S.createSessionChanges({ sessionId: () => '00000000-0000-4000-8000-00000000c0de', transcript: () => '', configDir: () => config, cwd: () => work });
  for (const f of [plan, kept, nested]) {
    sc.note({ type: 'user', timestamp: '2026-01-02T03:04:05.000Z', tool_use_result: { type: 'create', filePath: f, content: '# Plan\n\nStep one\n', originalFile: null }, message: { content: [] } });
  }
  sc.dispose();
  const sum = await sc.count();
  assert.deepEqual(sum.files.map((f) => f.path).sort(), [kept, nested].sort());
  assert.deepEqual([sum.added, sum.removed], [6, 0]);
});
