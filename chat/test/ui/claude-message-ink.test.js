// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The words of your own messages on a Claude Code or OpenCode page, in the log and pinned at its top, in the strong ink
 * the Claude Code panel's new look writes a message in (chat.css), where agentTower.chat.userMessageColor gives them no
 * colour. The strong ink is worked out from the foreground of Dark 2026 and Light 2026 and held against the panel's
 * words measured in those themes; a Codex page keeps the text colour.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const css = require('./css-rules');

const ROOT = path.join(__dirname, '..', '..');
const CHAT_CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const RULES = css.rulesOf(CHAT_CSS);
const of = (selector) => css.of(RULES, selector);
const P = 'body:not([data-agent="Codex"])';

/* The grey of a neutral colour `g` (0-255) as oklab's lightness, and back. */
const lin = (g) => { const c = g / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const grey = (L) => { const v = L ** 3; const c = v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055; return Math.round(c * 255); };
/* The strong ink chat.css derives from the page's foreground under `selector`, for a neutral foreground `g`. */
function strongInk(selector, g) {
  const value = of(selector)['--at-ink-strong'];
  assert.ok(value, `${selector} sets --at-ink-strong`);
  const m = value.match(/^oklab\(from var\(--at-fg\) (.+) a b\)$/);
  assert.ok(m, value);
  const l = Math.cbrt(lin(g));
  const js = m[1].replace(/\bcalc\(/g, '(').replace(/\bmax\(/g, 'Math.max(').replace(/\bmin\(/g, 'Math.min(').replace(/\bl\b/g, String(l));
  assert.match(js, /^[\d\s.+\-*/(),Mathmaxin]*$/, js);
  return grey(Function(`'use strict'; return (${js});`)());
}

test('your message\'s words, in the log and pinned, are in the strong ink on a Claude Code or OpenCode page, the setting\'s colour first', () => {
  const words = [`${P} .msg.user:not(.peer) .bubble`, `${P} #pinned:not(.peer) .pinned-text`];
  for (const s of words) assert.equal(of(s).color, 'var(--own-text, var(--at-ink-strong))', s);
  /* Over chat.css's rule for every page, which a Codex page keeps. */
  assert.equal(of('.msg.user:not(.peer) .bubble').color, 'var(--own-text, var(--vscode-foreground))');
  for (const [mine, theirs] of [[words[0], '.msg.user:not(.peer) .bubble'], [words[1], '#pinned:not(.peer) .pinned-text']]) {
    assert.ok(css.compare(css.specificity(mine), css.specificity(theirs)) > 0, `${mine} over ${theirs}`);
  }
  /* The same ink as the message's time, which the page already writes in it. */
  assert.equal(of('.msg.user:not(.peer) .meta > :is(.time, .elapsed, .call-figures, .figures)').color, 'var(--own-text, var(--at-ink-strong))');
});

test('the strong ink is the panel\'s message words: 233 on Dark 2026\'s foreground of 191, 15 on Light 2026\'s of 32', () => {
  /* The panel's new look (Claude Code 2.1.348 beside Claude Code Plus) draws a message's words at most 233 bright in
     Dark 2026, its time beside them the same, and at least 15 dark in Light 2026; Dark 2026's foreground is 191 and
     Light 2026's 32. */
  assert.equal(strongInk(':root', 191), 233);
  assert.equal(strongInk('body.vscode-light', 32), 15);
});
