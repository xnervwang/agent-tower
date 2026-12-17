// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The colours of a Claude Code or OpenCode page's scroll bar thumbs, as the Claude Code panel's new look gives its own
 * (media/claude-scrollbar-colors.css): VS Code's slider colours set again on the body from claude-look.css's inks, the
 * quiet ink at 72% at rest (80% in a light theme), the quiet ink under the pointer and the text colour held; in a light
 * high contrast theme a control's edge at rest and the text colour under the pointer and held; a dark high contrast
 * theme's left as VS Code's; a colour the user's settings give a thumb in their place; the body's standard
 * scrollbar-color worked out from them over no track; the log's thumb held in the held colour. A Codex page keeps
 * VS Code's colours.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of, specificity, compare, topLevel } = require('./css-rules');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const SHEET = fs.readFileSync(path.join(ROOT, 'media', 'claude-scrollbar-colors.css'), 'utf8');
const LOOK = fs.readFileSync(path.join(ROOT, 'media', 'claude-look.css'), 'utf8');
const CHAT_CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const TEXT = SHEET.replace(/\/\*[\s\S]*?\*\//g, '');

const PAGE = 'body:not([data-agent="Codex"])';
const LIT = `${PAGE}:not(.vscode-high-contrast)`;
const LIGHT = 'body.vscode-light:not([data-agent="Codex"])';
const HCL = 'body.vscode-high-contrast-light:not([data-agent="Codex"])';
const HELD = `${PAGE} #log::-webkit-scrollbar-thumb:active`;
const SUPPORTS = '@supports (width: round(1px, 1px))';

/* The rules inside the at-rule block whose prelude is `prelude`, as rulesOf gives them. */
function rulesIn(css, prelude) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const start = text.indexOf(`${prelude} {`);
  if (start < 0) return [];
  const open = text.indexOf('{', start);
  let depth = 1, j = open + 1;
  while (j < text.length && depth) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; j++; }
  return rulesOf(text.slice(open + 1, j - 1));
}
const TOP = rulesOf(SHEET);
const LIT_RULES = rulesIn(SHEET, SUPPORTS);
const slider = (decl) => ({ rest: decl['--vscode-scrollbarSlider-background'], hover: decl['--vscode-scrollbarSlider-hoverBackground'], held: decl['--vscode-scrollbarSlider-activeBackground'] });

test('the sheet loads after claude-look.css, whose inks it uses, and after chat.css, whose rule for the log\'s thumb it adds to', () => {
  assert.ok(at('claude-scrollbar-colors.css') > at('claude-look.css'), 'claude-scrollbar-colors.css after claude-look.css');
  assert.ok(at('claude-scrollbar-colors.css') > at('chat.css'), 'claude-scrollbar-colors.css after chat.css');
});

test('every rule is for a Claude Code or OpenCode page, none for a Codex page', () => {
  const heads = [...TEXT.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim()).filter((h) => !h.startsWith('@'));
  /* The colours' five, and the four of the log's and the model list's shapes (claude-scrollbar-shape.test.js). */
  assert.equal(heads.length, 9, heads.join('\n'));
  for (const h of heads) for (const sel of topLevel(h)) {
    assert.match(sel.trim(), /^body[.:]/, sel);
    assert.ok(sel.includes(':not([data-agent="Codex"])'), sel);
  }
  const ats = [...TEXT.matchAll(/(@[^{]+)\{/g)].map((m) => m[1].trim());
  assert.deepEqual(ats, [SUPPORTS, '@media (forced-colors: active)']);
});

test('in a dark or a light theme, with round(), the thumb is the quiet ink at the share, the quiet ink under the pointer and the text colour held', () => {
  assert.deepEqual(LIT_RULES.map((r) => r.selector), [LIT]);
  assert.deepEqual(slider(of(LIT_RULES, LIT)), {
    rest: 'var(--cc-own-thumb-background, color-mix(in srgb, var(--cc-quiet) var(--cc-thumb-share, 72%), transparent))',
    hover: 'var(--cc-own-thumb-hoverBackground, var(--cc-quiet))',
    held: 'var(--cc-own-thumb-activeBackground, var(--cc-primary))',
  });
  /* Outside the @supports block nothing sets them for a dark or a light theme. */
  assert.deepEqual(slider(of(TOP, LIT)), { rest: undefined, hover: undefined, held: undefined });
  assert.deepEqual(slider(of(TOP, PAGE)), { rest: undefined, hover: undefined, held: undefined });
});

test('the share is 80% in a light theme and 72% otherwise', () => {
  assert.equal(of(TOP, LIGHT)['--cc-thumb-share'], '80%');
  assert.equal(Object.keys(of(TOP, LIGHT)).length, 1);
  assert.equal(TOP.filter((r) => '--cc-thumb-share' in r.decl).length, 1);
  assert.match(of(LIT_RULES, LIT)['--vscode-scrollbarSlider-background'], /var\(--cc-thumb-share, 72%\)/);
});

test('in a light high contrast theme the thumb is a control\'s edge, and the text colour under the pointer and held', () => {
  assert.deepEqual(slider(of(TOP, HCL)), {
    rest: 'var(--cc-own-thumb-background, var(--cc-control-border))',
    hover: 'var(--cc-own-thumb-hoverBackground, var(--cc-primary))',
    held: 'var(--cc-own-thumb-activeBackground, var(--cc-primary))',
  });
  /* It comes after the rule for a dark or a light theme, which would win at the same specificity. */
  assert.ok(TEXT.indexOf(HCL) > TEXT.indexOf(SUPPORTS));
  assert.ok(compare(specificity(HCL), specificity(LIT)) >= 0);
});

test('a dark high contrast theme keeps VS Code\'s colours: no rule sets them for one that is not light', () => {
  const setting = [...TOP, ...LIT_RULES].filter((r) => Object.keys(r.decl).some((k) => k.startsWith('--vscode-scrollbarSlider-')));
  assert.deepEqual(setting.map((r) => r.selector).sort(), [HCL, LIT].sort());
});

test('the inks are claude-look.css\'s: the quiet ink, the text colour and a control\'s edge, the contrast border in high contrast', () => {
  const look = rulesOf(LOOK);
  const base = of(look, PAGE);
  for (const k of ['--cc-quiet', '--cc-primary', '--cc-control-border']) assert.ok(base[k], `${k} on ${PAGE}`);
  assert.equal(base['--cc-control-border'], 'color-mix(in srgb, var(--cc-quiet) 75%, transparent)');
  const hc = of(look, 'body.vscode-high-contrast:not([data-agent="Codex"])');
  assert.equal(hc['--cc-control-border'], 'var(--vscode-contrastBorder)');
  assert.equal(hc['--cc-primary'], 'var(--vscode-foreground)');
});

test('the body\'s standard scrollbar-color is the thumb\'s colour over no track', () => {
  assert.equal(of(TOP, PAGE)['scrollbar-color'], 'var(--vscode-scrollbarSlider-background) transparent');
});

test('the log\'s thumb held is in the held colour, over chat.css\'s rule for it under the pointer', () => {
  assert.equal(of(TOP, HELD)['background-color'], 'var(--vscode-scrollbarSlider-activeBackground)');
  const theirs = '#log::-webkit-scrollbar-thumb:hover';
  assert.ok(of(rulesOf(CHAT_CSS), theirs).background, `chat.css colours ${theirs}`);
  assert.ok(compare(specificity(HELD), specificity(theirs)) > 0, `${HELD} is more specific than ${theirs}`);
});

test('the page draws the thumbs\' own colours from claude-thumb-colors.js\'s names', () => {
  const T = require('../../media/claude-thumb-colors.js');
  const used = [...TEXT.matchAll(/--cc-own-thumb-(\w+)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(used)].sort(), [...T.NAMES].sort());
  assert.deepEqual(T.NAMES, require('../../src/host/claude-thumb-colors').NAMES);
});
