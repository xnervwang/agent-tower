// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The dot of a Claude Code page's row that went wrong (a call that failed, a request dismissed, a call whose
 * background command failed), as the Claude Code panel's new look draws the dot of such a row (media/chat.css): its
 * error mark, --cc-error-mark of media/claude-look.css, in place of the theme's red. Only the colour changes: the ring
 * of a call that was declined or stopped keeps winning over it, and a Codex or OpenCode page keeps the theme's red.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of, specificity, compare } = require('./css-rules');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const CHAT = rulesOf(chatText.style());
const LOOK = rulesOf(read('claude-look.css'));
const ROW = rulesOf(read('claude-row-look.css'));

const FAILED = ['.tl.state-error::before', '.tl.decision-dismissed::before'];
const BG_FAILED = 'body #log .tool.tl.state-done.bg-failed:not(.bg-runs)::before';
const CC = 'body[data-agent="Claude Code"] .tl::before';
const HCL = 'body.vscode-high-contrast-light[data-agent="Claude Code"] .tl::before';
const RED = 'var(--fail-dot, var(--fail))';

test("a row that went wrong takes its page's red for its dot, the theme's unless the page sets its own", () => {
  for (const s of FAILED) assert.equal(of(CHAT, s).background, RED, s);
  const rule = CHAT.find((r) => r.selector === FAILED[0]);
  assert.ok(FAILED.every((s) => CHAT.some((r) => r.selector === s && r.decl === rule.decl)), 'one rule for them');
  assert.equal(of(CHAT, '.permission.settled.tl.decision-deny::before').background, 'transparent', 'a request you denied did not go wrong (permission-denied-row.test.js)');
  assert.equal(of(CHAT, BG_FAILED).background, RED, 'and a call whose background command failed, as the panel marks it');
});

test("on a Claude Code page that red is the panel's error mark, set on every row's dot and nothing else of it", () => {
  assert.equal(of(CHAT, CC)['--fail-dot'], 'var(--cc-error-mark)');
  assert.ok(Object.keys(of(CHAT, CC)).every((k) => k.startsWith('--')), 'no drawing in it');
  const setters = [...CHAT, ...LOOK, ...ROW].filter((r) => '--fail-dot' in r.decl).map((r) => r.selector);
  assert.deepEqual(setters, [CC, HCL], 'neither a Codex nor an OpenCode page');
  for (const f of fs.readdirSync(path.join(ROOT, 'media')).filter((n) => n.endsWith('.css'))) {
    assert.equal((read(f).match(/--fail-dot\s*:/g) || []).length, f === 'claude-chat.css' ? 2 : 0, f);
  }
  /* In a light high contrast theme the panel's error mark is its error text's colour. */
  assert.deepEqual(of(CHAT, HCL), { '--fail-dot': 'var(--cc-error-text)' });
  assert.ok(CHAT.findIndex((r) => r.selector === HCL) > CHAT.findIndex((r) => r.selector === CC), 'after the rule for every theme');
  /* The mark is worked out for each theme from the panel's error colour (claude-look.css). */
  const marks = LOOK.filter((r) => '--cc-error-mark' in r.decl).map((r) => r.selector);
  assert.ok(marks.includes('body[data-look="panel"]'), marks.join('\n'));
});

test('the ring of a call that was declined or stopped still wins over the red dot', () => {
  const rings = ROW.filter((r) => /::before$/.test(r.selector) && /\.tool\.tl/.test(r.selector) && /declined|state-aborted/.test(r.selector));
  assert.ok(rings.length >= 2, 'the rings of claude-row-look.css');
  for (const r of rings) {
    assert.equal(r.decl.background, 'transparent', r.selector);
    for (const s of FAILED) assert.ok(compare(specificity(r.selector), specificity(s)) > 0, `${r.selector} over ${s}`);
  }
});
