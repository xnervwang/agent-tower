// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * On a Codex page the fold button of an open request stays clear of the title's text however narrow the card is, as
 * on the Claude Code panel. The base title (media/chat.css .perm-title) is a wrapping row of the question, the name it
 * asks about, who asked and the fold button, so the button would drop to a line of its own once the question and the
 * gaps beside an empty name left it no room. The request card's look (media/claude-look.css) makes the title one
 * block of text and puts the button in the card's top right corner on every page; media/codex-timeline.css only keeps
 * an empty name from taking room.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const chatText = require('./page-text');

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
const LOOK = read('claude-look.css');
const TITLE = 'body[data-look="codex"] .permission:not(.settled) .perm-title';

test('the shared title wraps its parts and puts the fold button after them, which is why a Codex page needs its own layout', () => {
  const shared = ruleOf(chatText.style(), '.perm-title');
  assert.equal(shared && shared['flex-wrap'], 'wrap');
  assert.equal(ruleOf(chatText.style(), '.perm-fold')['margin-left'], 'auto');
});

test('the open title on a Codex page takes the shared rule, which leaves room at its right for the fold button', () => {
  assert.equal(ruleOf(CX, TITLE), null, 'no title of its own');
  const title = ruleOf(LOOK, 'body[data-agent] .permission:not(.settled) .perm-title');
  assert.ok(title, 'the shared rule for an open title');
  assert.equal(title.display, 'block', 'one block of text, not a wrapping row');
  assert.equal(title['padding-right'], '28px');
});

test('the fold button on a Codex page takes the shared rule, which puts it in the card\'s top right corner clear of the title', () => {
  assert.equal(ruleOf(CX, `${TITLE} > .perm-fold`), null, 'no fold button of its own');
  assert.equal(ruleOf(CX, `${TITLE} > .perm-fold::before`), null);
  const fold = ruleOf(LOOK, 'body[data-agent] .permission:not(.settled) .perm-fold');
  assert.ok(fold, 'the shared rule for the fold button');
  assert.equal(fold.position, 'absolute');
  assert.equal(fold.right, '8px');
  assert.deepEqual([fold.width, fold.height], ['24px', '24px']);
});

test('on a Codex page an empty name takes no room in the title', () => {
  assert.equal(ruleOf(CX, `${TITLE} > .tool-name:empty`).display, 'none');
});

test('the rules touch the open title of a Codex page only', () => {
  const flat = CX.replace(/\/\*[\s\S]*?\*\//g, '');
  const mine = [...flat.matchAll(/([^{}]+)\{[^{}]*\}/g)].map((m) => m[1].trim()).filter((s) => s.startsWith('body[data-look="codex"] .permission:not(.settled) .perm-title'));
  assert.equal(mine.length, 1);
  for (const s of mine) assert.ok(!/[+~]/.test(s), `${s}: no sibling combinator`);
});
