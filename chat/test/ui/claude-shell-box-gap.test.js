// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where a shell call's box starts under its row on a Claude Code or OpenCode page (media/claude-row-look.css), as the
 * Claude Code panel's new look sets every call's box: 6px under what is over it, the call's name line or, for a
 * command the user changed on its card, the line "Claude's request, before it was changed" under that name line
 * (media/claude-command-edit.css), which has no margin of its own. A Codex page keeps chat.css's 4px.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of, specificity, compare } = require('./css-rules');
const { ORDER, at } = require('./page-order');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const read = (f) => fs.readFileSync(path.join(MEDIA, f), 'utf8');
const BOX = 'body:not([data-agent="Codex"]) .tool.cc-shell > .tool-body';
const CODEX_BOX = 'body .tool.cc-shell > .tool-body';
const TOP = /^margin(-top|-block|-block-start)?$/;

/* The top margin a declaration block gives, or null: margin-top or margin-block-start themselves, else the first
   value of margin-block or margin. */
function topOf(decl) {
  for (const k of ['margin-top', 'margin-block-start']) if (decl[k] !== undefined) return decl[k];
  for (const k of ['margin-block', 'margin']) if (decl[k] !== undefined) return decl[k].split(' ')[0];
  return null;
}

/* Each rule of the page's sheets whose last compound is a call's box and that gives it a top margin. */
function boxMargins() {
  const out = [];
  for (const f of ORDER.filter((x) => x.endsWith('.css'))) {
    const file = path.join(MEDIA, f);
    if (!fs.existsSync(file)) continue;
    for (const r of rulesOf(fs.readFileSync(file, 'utf8'))) {
      const last = r.selector.split(/\s*[>+~ ]\s*(?![^(]*\))/).pop();
      if (!/\.tool-body\b/.test(last) || !Object.keys(r.decl).some((k) => TOP.test(k))) continue;
      out.push({ file: f, selector: r.selector, top: topOf(r.decl) });
    }
  }
  return out;
}

test('on a Claude Code or OpenCode page a shell call\'s box starts 6px under what is over it', () => {
  const rules = rulesOf(read('claude-row-look.css')).filter((r) => r.selector === BOX && Object.keys(r.decl).some((k) => TOP.test(k)));
  assert.equal(rules.length, 1, 'one rule gives a shell call\'s box its top margin in claude-row-look.css');
  assert.deepEqual(rules[0].decl, { 'margin-top': '6px' }, 'it sets the box\'s top margin to the panel\'s 6px and nothing else');
  assert.ok(BOX.startsWith('body:not([data-agent="Codex"]) '), 'the rule is for every page but a Codex page, an OpenCode page among them');
});

test('it wins over chat.css\'s rule, which a Codex page keeps at 4px', () => {
  assert.equal(of(rulesOf(read('chat.css')), CODEX_BOX)['margin-top'], '4px', 'chat.css still gives the box 4px');
  assert.ok(at('chat.css') >= 0 && at('claude-row-look.css') > at('chat.css'), 'claude-row-look.css loads after chat.css');
  assert.ok(compare(specificity(BOX), specificity(CODEX_BOX)) > 0, 'and its selector is the more specific');
  assert.ok(!BOX.replace(/^body:not\(\[data-agent="Codex"\]\) /, '').includes('Codex'), 'on a Codex page only chat.css\'s rule matches');
});

test('no other rule of the page gives a shell call\'s box another top margin on such a page', () => {
  const mine = specificity(BOX);
  const found = boxMargins();
  assert.ok(found.some((r) => r.file === 'claude-row-look.css' && r.selector === BOX), 'the rule itself is found');
  const beats = found.filter((r) => !(r.file === 'claude-row-look.css' && r.selector === BOX))
    .filter((r) => !r.selector.startsWith('body.cx-tl '))
    .filter((r) => r.top !== '6px')
    .filter((r) => compare(specificity(r.selector), mine) > 0
      || (compare(specificity(r.selector), mine) === 0 && at(r.file) > at('claude-row-look.css')));
  assert.deepEqual(beats.map((r) => `${r.file}: ${r.selector} (${r.top})`), [], 'none outranks it with another value');
});

test('the line over a changed command\'s box sits right on it: no margin or padding of its own, 1.5 lines of the chat\'s size', () => {
  const sheet = rulesOf(read('claude-command-edit.css'));
  const line = of(sheet, '.tool > .tool-changed');
  assert.equal(line['line-height'], '1.5', 'the line is 1.5 of the chat\'s size high, 19.5px at 13px as on the panel');
  assert.equal(line['font-size'], 'var(--vscode-chat-font-size, 13px)');
  for (const r of sheet.filter((x) => /\.tool-changed\b/.test(x.selector))) {
    for (const k of Object.keys(r.decl)) assert.ok(!/^(margin|padding)/.test(k), `${r.selector} sets no ${k}`);
  }
  const page = read('chat.js');
  assert.match(page, /entry\.changedEl = el\('div', 'tool-changed'\);/, 'the page makes the line a block of its own');
  assert.match(page, /entry\.el\.insertBefore\(entry\.changedEl, entry\.bodyBox\);/, 'and puts it right before the call\'s box');
});
