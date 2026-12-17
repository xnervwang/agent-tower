// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for where a call row's Open diff and Copy buttons go where anchor-scope is not supported
 * (media/claude-row-look.css). They are placed among the row's parts just before the state's words, or before the
 * arrow where those words are empty; they take no room in the row and are moved back so that they end 2px before
 * those words. That is where the anchor puts them where anchor-scope is supported, rather than at the row's end over
 * the words.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of } = require('./css-rules');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const LOOK = fs.readFileSync(path.join(MEDIA, 'claude-row-look.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const CHAT = rulesOf(fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8'));
const CC = 'body:not([data-agent="Codex"])';
const BUTTON = `${CC} .tool-head > .tool-act:is(.tool-open-diff, .tool-copy):not([hidden])`;
const WITH = `${CC} .tool-head:has(> .tool-act:is(.tool-open-diff, .tool-copy):not([hidden]))`;
const px = (v) => { const m = /^(-?[\d.]+)px$/.exec(String(v || '').trim()); return m ? Number(m[1]) : NaN; };

/* The body of each block in `css` that starts with `prelude`. */
function blocks(css, prelude) {
  const out = [];
  for (let at = css.indexOf(prelude); at >= 0; at = css.indexOf(prelude, at + 1)) {
    let i = css.indexOf('{', at + prelude.length), depth = 0;
    const start = i + 1;
    for (; i < css.length; i++) {
      if (css[i] === '{') depth++;
      else if (css[i] === '}' && --depth === 0) { out.push(css.slice(start, i)); break; }
    }
  }
  return out;
}

test('without anchor-scope the button sits among the row\'s parts just before the state\'s words, taking no room from them', () => {
  const [fallback] = blocks(LOOK, '@supports not (anchor-scope: all)');
  assert.ok(fallback, 'claude-row-look.css has a block for pages without anchor-scope');
  const rules = rulesOf(fallback);
  const b = of(rules, BUTTON);
  const base = of(rulesOf(LOOK), BUTTON);
  const width = px(base.width);
  const gap = px(of(CHAT, '.tool-head').gap);
  const state = of(CHAT, 'body .tool-head .tool-state');
  assert.equal(b.position, 'relative', 'placed among the parts rather than by an anchor');
  assert.equal(b.inset, 'auto', 'no position left over from the anchored rules');
  assert.ok(Number(b.order) < Number(state.order) && Number(b.order) < Number(of(CHAT, 'body .tool-head .chev').order), 'before the state\'s words and the arrow');
  assert.equal(b['margin-left'], 'auto', 'pushed to the end of the row with them');
  assert.ok(!('margin' in b) && !('margin-right' in b), 'the space after it comes from the other rules (2px, or 6px before counts), as with the anchor');
  assert.equal(base.margin, '0 2px 0 0', 'the base rule gives 2px');
  assert.equal(b.translate, '-100% 0', 'moved back by its own width, so it ends 2px before them');
  assert.equal(px(of(rules, `${WITH} > .tool-state`)['margin-left']), -(width + gap), 'the state\'s words are pulled back over it by its width plus the gap after it');
  assert.equal(px(of(rules, `${WITH} > .tool-state:empty + .chev`)['margin-left']), -(width + gap), 'and the arrow is pulled back the same way when the words are empty');
  assert.equal(of(rules, `${WITH} > .tool-state:empty`).display, 'none', 'empty state words are not displayed');
  assert.ok(px(b['margin-top']) < 0 && px(b['margin-bottom']) < 0 && px(base.height) + px(b['margin-top']) + px(b['margin-bottom']) <= 19.5, 'its middle on the first line, without making the line taller');
  assert.equal(b['z-index'], '1', 'drawn above the words it covers');
  assert.equal(state['margin-left'], 'auto', 'chat.css pushes the state\'s words to the end too');
});

test('the fallback comes after the anchored rules for the button and is as specific as they are', () => {
  const anchored = LOOK.indexOf('position-visibility: no-overflow');
  const fallback = LOOK.indexOf('@supports not (anchor-scope: all)');
  assert.ok(anchored > 0 && fallback > anchored, 'after the wide log\'s rule that places Open diff by the anchors');
  assert.equal(blocks(LOOK, '@supports not (anchor-scope: all)').length, 1, 'one such block');
});
