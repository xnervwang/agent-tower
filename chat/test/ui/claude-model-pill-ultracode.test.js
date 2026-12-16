// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * "· Ultracode" on the model button of a Claude Code or OpenCode page while Ultracode is on (media/claude-model-pill.css),
 * as the Claude Code panel's new look colours it: Ultracode's colour, the theme's purple chart colour, held to a
 * lightness of at least .78 in a dark theme and a high contrast dark one, and of at most .45 in a light theme and a
 * high contrast light one, fully opaque, the same under the pointer and while the menu is open. The rules win over
 * chat.css's for the words, and none reaches a Codex page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { at } = require('./page-order');
const css = require('./css-rules');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-model-pill.css'), 'utf8');
const CHAT_CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

const RULES = css.rulesOf(CSS);
const CHAT_RULES = css.rulesOf(CHAT_CSS);
const of = (selector, rules = RULES) => css.of(rules, selector);
const { specificity, compare } = css;

const P = 'body:not([data-agent="Codex"])';
const TAIL = '#tools .model-pill #model .model-ultracode';
const WORDS = `${P} ${TAIL}`;
const LIGHT = `body.vscode-light:not([data-agent="Codex"]) ${TAIL}`;
const HC_LIGHT = `body.vscode-high-contrast-light:not([data-agent="Codex"]) ${TAIL}`;
const DARK_FORMULA = 'oklab(from var(--cc-ultracode) max(l, .78) a b / 1)';
const LIGHT_FORMULA = 'oklab(from var(--cc-ultracode) min(l, .45) a b / 1)';

test("Ultracode's colour is the theme's purple chart colour, the colour of chat.css's Ultracode switch", () => {
  assert.equal(of(P)['--cc-ultracode'], 'var(--vscode-charts-purple, #a855f7)');
  assert.equal(of('.switch-track.on.ultracode', CHAT_RULES).background, 'var(--vscode-charts-purple, #a855f7)');
});

test('the words are held to a lightness of at least .78, and of at most .45 in a light and a high contrast light theme', () => {
  assert.equal(of(WORDS).color, DARK_FORMULA, 'a dark theme and a high contrast dark one');
  assert.equal(of(LIGHT).color, LIGHT_FORMULA, 'a light theme');
  assert.equal(of(HC_LIGHT).color, LIGHT_FORMULA, 'a high contrast light theme, whose page is also .vscode-high-contrast');
  /* A high contrast dark page has .vscode-high-contrast alone: no rule of its own, so the dark theme's applies. */
  assert.ok(!RULES.some((r) => r.selector.endsWith('.model-ultracode') && /^body\.vscode-high-contrast:/.test(r.selector)),
    'no rule for a high contrast dark page of its own');
  /* The light rules are each more specific than the dark one, whatever the order. */
  for (const s of [LIGHT, HC_LIGHT]) assert.ok(compare(specificity(s), specificity(WORDS)) > 0, `${s} over ${WORDS}`);
});

test('the words keep their colour under the pointer and while the menu is open', () => {
  const lit = RULES.filter((r) => /model-ultracode/.test(r.selector));
  assert.deepEqual(lit.map((r) => r.selector), [WORDS, LIGHT, HC_LIGHT], 'only the three rules name the words');
  assert.ok(lit.every((r) => !/:hover|aria-expanded/.test(r.selector)), 'none of them for the pointer or an open menu');
  assert.ok(lit.every((r) => Object.keys(r.decl).join() === 'color'), 'they set the colour alone');
});

test("the rules win over chat.css's for the words, which the page puts inside the model button", () => {
  assert.equal(of('.model-ultracode', CHAT_RULES).color, 'var(--vscode-charts-purple, #a855f7)', "chat.css's rule is still there");
  assert.ok(at('claude-model-pill.css') > at('chat.css'));
  assert.ok(compare(specificity(WORDS), specificity('.model-ultracode')) > 0);
  assert.match(PAGE, /const modelSel = \$\('model'\);/);
  assert.match(PAGE, /modelSel\.replaceChildren\(el\('span', 'model-name', name\), [^\n]*\n\s*\.\.\.\(ultra \? \[el\('span', 'model-ultracode', ' · Ultracode'\)\] : \[\]\)\);/,
    'the words are a span of the model button');
  assert.ok(RULES.filter((r) => /model-ultracode|--cc-ultracode/.test(r.selector + Object.keys(r.decl).join())).every((r) => r.selector.startsWith('body') && r.selector.includes(':not([data-agent="Codex"])')),
    'no rule reaches a Codex page');
});
