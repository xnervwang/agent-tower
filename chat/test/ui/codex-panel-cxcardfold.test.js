// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An open request's title on a Codex page keeps its fold button at the right end of its first line however narrow the
 * card is, as the Claude Code panel does (media/codex-timeline.css): the shared title is a wrapping row of the
 * question, the name it asks about, who asked and the fold button (media/chat.css .perm-title), so the button would
 * otherwise take a line of its own once the question and the gaps beside an empty name no longer leave it room.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'media', name), 'utf8');

/* The declarations of the rule whose selector is exactly `selector` in `css`, or null when it has none. */
function ruleOf(css, selector) {
  const flat = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of flat.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (m[1].trim().split(/\s*,\s*/).includes(selector)) {
      return Object.fromEntries(m[2].split(';').map((d) => d.trim()).filter(Boolean).map((d) => {
        const i = d.indexOf(':');
        return [d.slice(0, i).trim(), d.slice(i + 1).trim()];
      }));
    }
  }
  return null;
}

const CX = read('codex-timeline.css');
const TITLE = 'body[data-agent="Codex"] .permission:not(.settled) .perm-title';

test('the shared title wraps its parts and puts the fold button after them, which is why a Codex page needs its own layout', () => {
  const shared = ruleOf(read('chat.css'), '.perm-title');
  assert.equal(shared && shared['flex-wrap'], 'wrap');
  assert.equal(ruleOf(read('chat.css'), '.perm-fold')['margin-left'], 'auto');
});

test('on a Codex page the open title leaves room at its right for the fold button and is where the button is placed', () => {
  const title = ruleOf(CX, TITLE);
  assert.ok(title, 'a rule for the open title of a Codex page');
  assert.equal(title.position, 'relative');
  assert.equal(title['padding-right'], '24px', 'the 20px button and 4px beside it');
});

test('on a Codex page the fold button sits at the right end of the title’s first line, out of its wrapping row', () => {
  const fold = ruleOf(CX, `${TITLE} > .perm-fold`);
  assert.ok(fold, 'a rule for the fold button of a Codex page');
  assert.equal(fold.position, 'absolute');
  assert.equal(fold.right, '0');
  assert.equal(fold.height, '20px');
  assert.equal(fold['box-sizing'], 'border-box');
  assert.equal(fold['line-height'], 'inherit', 'the title’s line height, which its top is counted in');
  assert.equal(fold.top, 'calc(.5lh - 10px)', 'centred on the first line');
  assert.equal(ruleOf(CX, `${TITLE} > .perm-fold::before`)['line-height'], '1', 'the arrow keeps its 16px');
});

test('on a Codex page an empty name takes no room in the title', () => {
  assert.equal(ruleOf(CX, `${TITLE} > .tool-name:empty`).display, 'none');
});

test('the rules touch the open title of a Codex page only', () => {
  const flat = CX.replace(/\/\*[\s\S]*?\*\//g, '');
  const mine = [...flat.matchAll(/([^{}]+)\{[^{}]*\}/g)].map((m) => m[1].trim()).filter((s) => s.startsWith('body[data-agent="Codex"] .permission:not(.settled) .perm-title'));
  assert.equal(mine.length, 4);
  for (const s of mine) assert.ok(!/[+~]/.test(s), `${s}: no sibling combinator`);
});
