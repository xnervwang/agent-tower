// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A question of Codex's own (chat.js ccAskCard, no server) waits right above the message box, in #dock. There it is
 * exactly as wide as the box, as Codex's question in its box's place is: not the width an open request takes over the
 * log's right padding (--ask-w), which on a Codex page reaches past the box by the rail's room less the page's side and
 * would run the card, its fold and × with it, past the page's right side. chat.css has the same for the tabbed card of a
 * Claude Code page; a Codex page's card has no cc-tabs, so codex-chrome.css says it for Codex's. The window step
 * cx-railcard reads the card's sides against the box's on pages in a tab and in the side bar.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const CSS = chatText.style();
const CHROME = read('media', 'codex-chrome.css');

const quoted = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* The declarations of every top-level rule whose selector list is `sel`, one after the other, or null. */
function rule(css, sel) {
  const all = [...String(css || '').matchAll(new RegExp(`(?:^|\\n)${quoted(sel)} \\{\\n([^}]*)\\}`, 'g'))].map((m) => m[1]);
  return all.length ? all.join('') : null;
}
/* The value of `prop` among the declarations `body`, the last one where it is declared again, or null. */
function value(body, prop) {
  const all = body ? [...body.matchAll(new RegExp(`(?:^|[\\s;])${quoted(prop)}:\\s*([^;]+);`, 'g'))] : [];
  return all.length ? all[all.length - 1][1].replace(/\s+/g, ' ').trim() : null;
}
/* A length `v` resolved with the custom properties `vars` (pixels) and 100% as `w` pixels. */
function px(v, w, vars) {
  let s = v;
  for (let i = 0; i < 20 && /var\(/.test(s); i++) s = s.replace(/var\((--[\w-]+)(?:,\s*([^()]*))?\)/g, (m, n, fb) => (n in vars ? `${vars[n]}px` : fb !== undefined ? fb : 'NaN'));
  const js = s.replace(/(-?\d+(?:\.\d+)?)%/g, (m, n) => `(${n} * ${w} / 100)`).replace(/(-?\d+(?:\.\d+)?)px/g, '$1')
    .replace(/\bcalc\(/g, '(').replace(/\bmax\(/g, 'Math.max(').replace(/\bmin\(/g, 'Math.min(');
  assert.match(js, /^[\d\s.+\-*/(),Mathmaxin]+$/, `the length resolves to numbers: ${js}`);
  return Function(`return ${js};`)();
}
/* The specificity of one compound selector list item `sel` as [ids, classes and attributes and pseudo-classes, types],
   :not() counted by what it holds. */
function specificity(sel) {
  let s = String(sel);
  const out = [0, 0, 0];
  for (let i = 0; i < 5; i++) s = s.replace(/:not\(([^()]*)\)/g, ' $1 ');
  s = s.replace(/\[[^\]]*\]/g, () => { out[1]++; return ' '; });
  s = s.replace(/#[\w-]+/g, () => { out[0]++; return ' '; });
  s = s.replace(/\.[\w-]+/g, () => { out[1]++; return ' '; });
  s = s.replace(/::[\w-]+/g, () => { out[2]++; return ' '; });
  s = s.replace(/:[\w-]+/g, () => { out[1]++; return ' '; });
  for (const t of s.split(/[\s>+~,]+/)) if (/^[a-z][\w-]*$/i.test(t)) out[2]++;
  return out;
}
const beats = (a, b) => a[0] !== b[0] ? a[0] > b[0] : a[1] !== b[1] ? a[1] > b[1] : a[2] > b[2];

const ASK_IN_DOCK = 'body[data-look="codex"] #dock > .question.cc-ask.docked:not(.settled)';
const OPEN_ASK = 'body .permission:not(.settled),\nbody .question:not(.settled)';

test("a question of Codex's own over the message box is as wide as the box, its right side at the box's", () => {
  const own = rule(CHROME, ASK_IN_DOCK);
  assert.ok(own, `codex-chrome.css has a rule for ${ASK_IN_DOCK}`);
  assert.equal(value(own, 'width'), '100%', "the question in the dock is the dock's width");
  assert.equal(value(rule(CSS, OPEN_ASK), 'width'), 'var(--ask-w)', "chat.css gives every open request --ask-w");
  assert.ok(beats(specificity(ASK_IN_DOCK), specificity('body .question:not(.settled)')),
    `the Codex rule ${JSON.stringify(specificity(ASK_IN_DOCK))} outweighs chat.css's ${JSON.stringify(specificity('body .question:not(.settled)'))}`);
  assert.equal(value(rule(CSS, '.permission:not(.settled), .question:not(.settled)'), 'box-sizing'), 'border-box',
    "the card's 100% holds its padding and edge, so its right side is the box's");
  assert.equal(value(rule(CSS, 'body .question.cc-ask.cc-tabs.docked'), 'width'), '100%', 'as chat.css has the tabbed card over the box');
});

test("the width Codex's page gives an open request would run a card in the dock past the page's right side", () => {
  const ask = value(rule(CHROME, 'body[data-look="codex"]'), '--ask-w');
  assert.ok(ask, "codex-chrome.css sets --ask-w on a Codex page");
  /* Pages 1082, 540, 343 and 259 wide, the dock 16px in from each side, the log's scrollbar 10px or none. */
  for (const [w, sb] of [[1082, 10], [540, 10], [343, 10], [259, 10], [259, 0]]) {
    const dock = w - 2 * 16;
    const vars = { '--dock': 1280, '--cx-rail-room': 44, '--page-side': 16, '--sb': sb };
    const wide = px(ask, dock, vars);
    assert.ok(16 + wide > w, `a page ${w}px wide: --ask-w in the dock (${wide}) ends at ${16 + wide}, past the page`);
    assert.equal(16 + px(value(rule(CHROME, ASK_IN_DOCK), 'width') || 'NaN', dock, vars), w - 16, `the question ends at the box's right side, ${w - 16}`);
  }
});

test('the rule is the Codex page\'s, for its own question waiting in the dock only', () => {
  assert.ok(ASK_IN_DOCK.startsWith('body[data-look="codex"] '), "it starts at a Codex page's body");
  assert.ok(/#dock > /.test(ASK_IN_DOCK) && /\.docked:not\(\.settled\)$/.test(ASK_IN_DOCK), 'a card in the dock that still waits');
  assert.ok(!/#dock > \.question\.cc-ask\.docked/.test(CSS), "chat.css, the three pages' sheet, has no such rule of its own");
  const widths = [...CHROME.matchAll(/(?:^|\n)([^\n{}]*\.question[^\n{}]*) \{\n([^}]*)\}/g)]
    .filter((m) => /(?:^|[\s;])width:\s*100%;/.test(m[2])).map((m) => m[1]);
  assert.deepEqual(widths, [ASK_IN_DOCK], 'the only question rule of codex-chrome.css that makes a card 100% wide');
});
