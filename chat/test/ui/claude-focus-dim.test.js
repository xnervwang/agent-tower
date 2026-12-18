// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Focus view button under the message box of a Claude Code or OpenCode page (media/claude-composer-footer.css): its
 * glyph at 0.6 of its opacity while Focus view is off and whole while it is on, the button itself whole, so that its
 * focus ring is as strong as the buttons' beside it. A Codex page keeps its own row.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const css = require('./css-rules');

const ROOT = path.join(__dirname, '..', '..');
const SHEET = fs.readFileSync(path.join(ROOT, 'media', 'claude-composer-footer.css'), 'utf8');
const CHAT_CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const RULES = css.rulesOf(SHEET);
const P = 'body:not([data-agent="Codex"])';

test("the Focus view button's glyph is at 0.6 of its opacity while Focus view is off and whole while it is on", () => {
  const DIM = `${P} #focusBtn:not([aria-pressed="true"]) > svg`;
  assert.deepEqual(css.of(RULES, DIM), { opacity: '0.6' });
  /* Nothing else sets an opacity on the button or in it, on a page other than Codex's. */
  for (const r of [...RULES, ...css.rulesOf(CHAT_CSS)]) if (/#focusBtn/.test(r.selector) && 'opacity' in r.decl && !r.selector.startsWith('body[data-agent="Codex"]')) {
    assert.equal(r.selector, DIM);
  }
  /* Its 191 bright glyph on the footer's 29 at 0.6 of its opacity: 126, the panel's measured 127 at most. */
  assert.ok(Math.abs(Math.round(0.6 * 191 + 0.4 * 29) - 127) <= 1);
});

test('the Focus view button itself stays whole, so that its focus ring and hover fill are not dimmed with its glyph', () => {
  const MEDIA = path.join(ROOT, 'media');
  /* No sheet the page loads sets an opacity on the button itself, only on what is in it (a Codex page aside, whose
     own row keeps its own look). */
  for (const f of fs.readdirSync(MEDIA).filter((x) => x.endsWith('.css'))) {
    for (const r of css.rulesOf(fs.readFileSync(path.join(MEDIA, f), 'utf8'))) {
      if (!('opacity' in r.decl) || r.selector.startsWith('body[data-agent="Codex"]')) continue;
      const last = r.selector.split(/\s+|>|\+|~/).filter(Boolean).pop();
      assert.ok(!/^#focusBtn(?![\w-])/.test(last), `${f}: ${r.selector} dims the Focus view button with its focus ring`);
    }
  }
  /* The glyphs are the button's svg children (chat.js foldGlyph). */
  const PAGE = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');
  assert.match(PAGE, /const svg = document\.createElementNS\(NS, 'svg'\);[\s\S]{0,600}?svg\.setAttribute\('class', folded \? 'fold-in' : 'fold-out'\);/);
  assert.match(PAGE, /focusBtn\.append\(foldGlyph\(true\), foldGlyph\(false\)\);/);
});
