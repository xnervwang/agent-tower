// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The placeholder of the request card's box for other words ("Tell Claude what to do instead") and of the question
 * card's box for an answer of one's own ("Type your answer…") ends in an ellipsis when the box is too narrow for it, as
 * the Claude Code panel's new look cuts the placeholder it lays over those boxes (media/claude-look.css). Only the
 * placeholder is cut: words typed into the box are not. No rule of it reaches a Codex page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const pageFiles = require('../../src/ui/page-files');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const LOOK = fs.readFileSync(path.join(ROOT, 'media', 'claude-look.css'), 'utf8');
const BASE = chatText.style();
const PAGE = chatText.script();

const DENY = 'body[data-look="panel"] .permission:not(.settled) .perm-deny-row .perm-deny:placeholder-shown';
const OTHER = 'body[data-look="panel"] .question.cc-ask:not(.settled) .q-other-row .q-other:placeholder-shown';

/* The parts of selector list `head` between its commas outside brackets. */
function topLevel(head) {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of head) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  return cur.trim() ? [...out, cur] : out;
}
/* The sheet's rules: { media, selector, decl } for each selector of each rule, `media` the condition of the @media or
   @container block it is in ('' for none). */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const read = (body, media) => {
    let i = 0;
    while (i < body.length) {
      const open = body.indexOf('{', i);
      if (open < 0) break;
      const head = body.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < body.length && depth) { if (body[j] === '{') depth++; else if (body[j] === '}') depth--; j++; }
      const inner = body.slice(open + 1, j - 1);
      if (/^@(media|container|supports)/.test(head)) read(inner, head);
      else if (!head.startsWith('@')) {
        const decl = {};
        for (const part of inner.split(';')) {
          const at = part.indexOf(':');
          if (at > 0) decl[part.slice(0, at).trim()] = part.slice(at + 1).trim().replace(/\s+/g, ' ');
        }
        for (const selector of topLevel(head).map((s) => s.trim().replace(/\s+/g, ' '))) out.push({ media, selector, decl });
      }
      i = j;
    }
  };
  read(text, '');
  return out;
}
const LOOK_RULES = rulesOf(LOOK);
const BASE_RULES = rulesOf(BASE);

test('the box for other words ends its placeholder in an ellipsis on a Claude Code or OpenCode page', () => {
  const rule = LOOK_RULES.find((r) => r.selector === DENY && !r.media);
  assert.ok(rule, `claude-look.css has a rule for ${DENY}`);
  assert.equal(rule.decl['text-overflow'], 'ellipsis');
  /* The page's box: an input in the numbered row under the answers, its placeholder the words the panel lays over it. */
  assert.match(PAGE, /entry\.denyBox = el\('input', 'perm-deny'\);/, 'the box for other words is an input of class perm-deny');
  assert.match(PAGE, /entry\.denyBox\.placeholder = `Tell \$\{told\} what to do instead`;/, 'its placeholder is "Tell … what to do instead"');
  assert.match(PAGE, /entry\.denyRow = el\('label', 'perm-deny-row'\);\s*entry\.denyRow\.append\(el\('span', 'perm-key', String\(entry\.decide\.length \+ 1\)\), entry\.denyBox\);/,
    'the box is in the numbered row the rule names');
});

test("the question card's box for an answer of one's own ends its placeholder in an ellipsis", () => {
  const rule = LOOK_RULES.find((r) => r.selector === OTHER && !r.media);
  assert.ok(rule, `claude-look.css has a rule for ${OTHER}`);
  assert.equal(rule.decl['text-overflow'], 'ellipsis');
  assert.match(PAGE, /const row = el\('label', 'q-option q-other-row'\);/, 'the Other answer is a row of class q-other-row');
  assert.match(PAGE, /const other = el\('input', 'q-other'\);\s*other\.type = 'text';/, 'its box is a text input of class q-other');
  assert.match(PAGE, /other\.placeholder = 'Type your answer…';/, 'its placeholder in the new look is "Type your answer…"');
});

test('only the placeholder is cut: no rule cuts the words typed into either box', () => {
  const box = /\.(perm-deny|q-other)(?![\w-])/;
  for (const [name, rules] of [['claude-look.css', LOOK_RULES], ['chat.css', BASE_RULES]]) {
    const cutting = rules.filter((r) => box.test(r.selector) && r.decl['text-overflow'] && r.decl['text-overflow'] !== 'clip');
    for (const r of cutting) {
      assert.match(r.selector, /\.(perm-deny|q-other):placeholder-shown$/, `${name}: ${r.selector} cuts the box only while its placeholder shows`);
    }
    if (name === 'claude-look.css') assert.equal(cutting.length, 2, 'claude-look.css cuts the two placeholders');
    else assert.deepEqual(cutting.map((r) => r.selector), ['.perm-deny-row .perm-deny:placeholder-shown'],
      'the pages\' shared sheets cut only the deny box\'s placeholder, on every agent\'s card');
  }
});

test('no rule of the ellipsis reaches a Codex page, and the sheet comes after the page\'s own', () => {
  const cutting = LOOK_RULES.filter((r) => /\.(perm-deny|q-other):placeholder-shown$/.test(r.selector));
  assert.ok(cutting.length > 0);
  for (const r of cutting) assert.ok(r.selector.startsWith('body[data-look="panel"] '), `${r.selector} leaves a Codex page out`);
  const names = pageFiles.STYLES.filter((s) => s[0] === 'media').map((s) => s[1]);
  assert.ok(names.includes('chat.css') && names.indexOf('claude-look.css') > names.indexOf('chat.css'), 'claude-look.css is loaded after chat.css');
});
