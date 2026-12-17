// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A call row's Open diff and Copy buttons where anchor-scope is not supported (media/claude-row-look.css): placed among
 * the row's parts just before the state's words, or before the arrow where those are empty, taking no room in the row,
 * and moved back so that they end 2px before them, as they do by the anchor where anchor-scope is supported, rather
 * than at the row's end over those words.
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

/* The body of each block `prelude` opens in `css`. */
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

test('without anchor-scope the button is among the row\'s parts, just before the state\'s words, taking no room', () => {
  const [fallback] = blocks(LOOK, '@supports not (anchor-scope: all)');
  assert.ok(fallback, 'claude-row-look.css has a block for pages without anchor-scope');
  const rules = rulesOf(fallback);
  const b = of(rules, BUTTON);
  const base = of(rulesOf(LOOK), BUTTON);
  const width = px(base.width);
  const gap = px(of(CHAT, '.tool-head').gap);
  const state = of(CHAT, 'body .tool-head .tool-state');
  assert.equal(b.position, 'relative', 'placed among the parts rather than by an anchor');
  assert.equal(b.inset, 'auto', 'none of the anchored places left over');
  assert.ok(Number(b.order) < Number(state.order) && Number(b.order) < Number(of(CHAT, 'body .tool-head .chev').order), 'before the state\'s words and the arrow');
  const [top, right, bottom, left] = b.margin.split(' ');
  assert.equal(left, 'auto', 'pushed to the end of the row with them');
  assert.equal(px(right), -(width + gap), 'its width and the row\'s gap after it given back, so it takes no room');
  assert.equal(b.translate, `${-(width + 2)}px 0`, 'and moved back so that it ends 2px before them');
  assert.ok(px(top) < 0 && px(bottom) < 0 && px(base.height) + px(top) + px(bottom) <= 19.5, 'its middle on the first line, without making the line taller');
  assert.equal(b['z-index'], '1', 'drawn over the words it lies over');
  assert.equal(of(rules, `${WITH} > .tool-state`)['margin-left'], '0', 'the state\'s words follow it at once');
  assert.equal(of(rules, `${WITH} > .tool-state:empty`).display, 'none', 'and where they are empty the arrow does');
  assert.equal(state['margin-left'], 'auto', 'which is what pushed them to the end');
});

test('the fallback comes after the anchored rules for the button, which it is as specific as', () => {
  const anchored = LOOK.indexOf('position-visibility: no-overflow');
  const fallback = LOOK.indexOf('@supports not (anchor-scope: all)');
  assert.ok(anchored > 0 && fallback > anchored, 'after the wide log\'s rule that places Open diff by the anchors');
  assert.equal(blocks(LOOK, '@supports not (anchor-scope: all)').length, 1, 'one such block');
});
