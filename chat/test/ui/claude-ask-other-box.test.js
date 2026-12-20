// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The box for an answer of one's own on Claude Code's question card, open once Other is picked, as the Claude Code
 * panel's new look draws it (media/claude-look.css): 4px under Other's name and 3px over the foot of its row, its words
 * 6px from its top and 8px in on lines 1.4 high in the strong ink, inside the control's edge with corners of 6px, on the
 * raised surface and on the card's dark well in a dark theme; with the focus its edge and a ring inside it in the page's
 * accent, 1px and 2px in high contrast, on the input's own background but in a dark theme; its placeholder in the quiet
 * ink, not faded (the text colour at .7 in high contrast), half the difference between lines 1.5 and 1.4 high lower
 * than the words. These rules win over chat.css's for the same box and over the page's ring for a focused input, and
 * reach only a Claude Code page's open question card: a Codex or OpenCode page, and an answered card, keep theirs.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of, specificity, compare } = require('./css-rules');
const pageFiles = require('../../src/ui/page-files');
const chatText = require('./page-text');
const { pageHook } = require('./page-hook');

const ROOT = path.join(__dirname, '..', '..');
const LOOK = fs.readFileSync(path.join(ROOT, 'media', 'claude-look.css'), 'utf8');
const CHAT_CSS = chatText.style();
const PAGE = chatText.script();
const RULES = rulesOf(LOOK);
const CHAT_RULES = rulesOf(CHAT_CSS);
/* The chat's text size the lengths below are worked out at, the usual one. */
const TEXT = 13;

const P = 'body[data-look="panel"]';
const DARK = 'body.vscode-dark[data-look="panel"]';
const NOT_DARK = 'body:not(.vscode-dark)[data-look="panel"]';
const HC = 'body.vscode-high-contrast[data-look="panel"]';
const BOX = '.question.cc-ask.cc-tabs:not(.settled) .q-other-row .q-other';
const box = (prefix, tail = '') => of(RULES, `${prefix} ${BOX}${tail}`);

/* `value`, a length in em, px and numbers inside calc() and translateY(), worked out at the chat size TEXT, in px. */
function length(value) {
  const e = value.replace(/^translateY\((.*)\)$/, '$1').replace(/calc\(/g, '(').replace(/([\d.]+)em\b/g, `($1 * ${TEXT})`).replace(/([\d.]+)px\b/g, '$1');
  assert.match(e, /^[\d.\s*/()+-]+$/, `a length worked out from the chat's size: ${value}`);
  return Function(`return (${e});`)();
}
const wins = (a, b) => compare(specificity(a), specificity(b)) > 0;

test('the box is 4px under Other\'s name and 3px over the foot of its row, its words 6px from its top and 8px in on lines 1.4 high, corners of 6px', () => {
  const b = box(P);
  assert.equal(b.margin, '4px 0 3px');
  assert.equal(b.padding, '6px 8px');
  assert.equal(b.border, '1px solid var(--cc-control-border)', "inside the control's edge");
  assert.equal(b['border-radius'], '6px');
  assert.equal(b['line-height'], '1.4');
  /* The panel's box at the usual size: 1px edges, 6px over and under, a line 1.4 high. */
  assert.ok(Math.abs(2 + 12 + TEXT * Number(b['line-height']) - 32.2) < 0.05, 'the box 32.2px high at the usual size, as the panel\'s');
  /* The control's edge is the quiet ink at 75% in a dark or light theme and the contrast border in a high contrast one. */
  assert.equal(of(RULES, P)['--cc-control-border'], 'color-mix(in srgb, var(--cc-quiet) 75%, transparent)');
  assert.equal(of(RULES, `body.vscode-high-contrast${P.slice(4)}`)['--cc-control-border'], 'var(--vscode-contrastBorder)');
});

test('its words in the strong ink, on the raised surface, and on the card\'s dark well in a dark theme', () => {
  assert.equal(box(P).color, 'var(--cc-ink-strong)', "the panel's strong ink");
  assert.equal(box(P).background, 'var(--at-raised)', "the panel's raised surface");
  assert.equal(box(DARK).background, 'var(--cc-card-well)', "the card's dark well in a dark theme");
  for (const sel of [P, `body.vscode-light${P.slice(4)}`, `body.vscode-high-contrast${P.slice(4)}`]) {
    assert.ok(of(RULES, sel)['--cc-ink-strong'], `--cc-ink-strong is set for ${sel}`);
    assert.ok(of(RULES, sel)['--cc-quiet'], `--cc-quiet is set for ${sel}`);
  }
  assert.equal(of(RULES, P)['--cc-card-well'], '#0000003d', 'the well the panel gives a box on a card in a dark theme');
  for (const sel of [':root', 'body.vscode-light', 'body.vscode-high-contrast']) {
    assert.ok(of(CHAT_RULES, sel)['--at-raised'], `--at-raised is set for ${sel}`);
    assert.ok(of(CHAT_RULES, sel)['--at-accent'], `--at-accent is set for ${sel}`);
  }
});

test('with the focus its edge and a 1px ring inside it are the accent, on the input\'s own background but in a dark theme; the ring 2px in high contrast', () => {
  const f = box(P, ':focus');
  assert.equal(f['border-color'], 'var(--at-accent)');
  assert.equal(f.outline, '1px solid var(--at-accent)');
  assert.equal(f['outline-offset'], '-1px', 'the ring inside the edge, over it');
  assert.equal(f.background, undefined, 'the focus alone does not change the fill, which a dark theme keeps');
  assert.equal(box(NOT_DARK, ':focus').background, 'var(--vscode-input-background, transparent)', "in a light or high contrast theme the input's own background");
  assert.equal(box(HC, ':focus')['outline-width'], '2px', 'a 2px ring in high contrast');
  assert.ok(wins(`${HC} ${BOX}:focus`, `${P} ${BOX}:focus`), 'the high contrast ring wins over the usual one');
  assert.ok(wins(`${NOT_DARK} ${BOX}:focus`, `${P} ${BOX}`), 'the focused fill wins over the raised surface');
});

test('its placeholder in the quiet ink, not faded, half the difference between lines 1.5 and 1.4 high lower than the words; the text colour at .7 in high contrast', () => {
  const h = box(P, '::placeholder');
  assert.equal(h.color, 'var(--cc-quiet)', "the panel's quiet ink, not the browser's own placeholder grey");
  assert.equal(h.opacity, '1', 'not faded');
  assert.equal(h.transform, 'translateY(calc((1.5em - 1.4em) / 2))');
  assert.ok(Math.abs(length(h.transform) - 0.65) < 1e-9, '0.65px lower at the usual size, where the panel lays it on the answers\' lines');
  const hc = box(HC, '::placeholder');
  assert.equal(hc.color, 'var(--cc-primary)', 'the text colour in high contrast');
  assert.equal(hc.opacity, '.7');
  assert.ok(wins(`${HC} ${BOX}::placeholder`, `${P} ${BOX}::placeholder`), 'the high contrast placeholder wins over the usual one');
});

test('the rules win over chat.css\'s for the box and over the page\'s ring for a focused input, claude-look.css coming after chat.css', () => {
  const styles = pageFiles.STYLES.map(([, f]) => f);
  assert.ok(styles.indexOf('claude-look.css') > styles.indexOf('chat.css'), 'claude-look.css comes after chat.css');
  for (const theirs of ['.q-other', '.question.cc-ask.cc-tabs .q-other-row .q-other', '.question.cc-ask .q-other-row .q-other']) {
    assert.ok(Object.keys(of(CHAT_RULES, theirs)).length, `chat.css styles ${theirs}`);
    assert.ok(wins(`${P} ${BOX}`, theirs), `the box's rule wins over ${theirs}`);
  }
  const ring = CHAT_RULES.find((r) => r.selector === 'input:focus-visible');
  assert.ok(ring && ring.decl['outline-offset'] === '1px', "the page rings a focused input 1px outside it");
  assert.ok(wins(`${P} ${BOX}:focus`, 'input:focus-visible'), 'the box\'s own ring wins over it');
});

test('only a Claude Code page\'s open question card has the box drawn so: a Codex or OpenCode page and an answered card keep theirs', () => {
  assert.equal(pageHook({ AGENT: 'OpenCode' })('askTabs'), null);
  assert.match(PAGE, /const tabbed = hook\('askTabs'\);\n\s*entry\.ccTabs = !!tabbed && tabbed\(NEW_LOOK\);/, 'the new look\'s question card, cc-tabs, only on a Claude Code page');
  /* The placeholder's ellipsis is not the box: it is on an OpenCode page's question card too (claude-placeholder-ellipsis.test.js). */
  const mine = RULES.filter((r) => /\.q-other-row \.q-other(?![\w-])/.test(r.selector) && !/\.q-other:placeholder-shown$/.test(r.selector));
  assert.ok(mine.length >= 7, 'the box\'s rules');
  for (const r of mine) {
    assert.match(r.selector, /^body(\.vscode-[\w-]+)?(:not\(\.vscode-dark\))?\[data-look="panel"\] /, `${r.selector}: not on a Codex page`);
    assert.ok(r.selector.includes('.question.cc-ask.cc-tabs:not(.settled) '), `${r.selector}: only the open card of the new look`);
  }
});
