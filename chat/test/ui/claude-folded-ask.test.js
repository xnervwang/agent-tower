// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code question's card folded to its row of headers (media/claude-folded-ask.css), as the Claude Code panel's
 * new look folds it: 4px above and below the row, the row its headers' 28.4px with nothing over or under them, so the
 * card is 38.4px high with its border; one question's header in the strong ink while folded, quiet while open. The
 * card's sides, the open card's spacing and every other page are left as they are.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of, specificity, compare } = require('./css-rules');
const { at } = require('./page-order');
const chatText = require('./page-text');
const { pageHook } = require('./page-hook');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const SHEET = read('claude-folded-ask.css');
const RULES = rulesOf(SHEET);
const CHAT_TEXT = chatText.style();
const CHAT_CSS = rulesOf(CHAT_TEXT);
const LOOK_TEXT = read('claude-look.css');
const LOOK = rulesOf(LOOK_TEXT);
const PAGE = chatText.script();

const P = 'body[data-agent="Claude Code"]';
const CARD = `${P} .question.cc-ask.cc-tabs.docked.q-folded`;
const HEAD = `${P} .question.cc-ask.cc-tabs.q-folded > .q-card-head`;
const ONE = `${P} .question.cc-ask.cc-tabs.q-folded .q-tab.q-tab-one`;
const NOT_CODEX = 'body[data-look="panel"]';
/* The chat's text size the lengths below are taken at, the usual one. */
const TEXT = 13;

/* The rules of `css` inside its @media blocks whose condition is `media`. */
function mediaRules(css, media) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  let from = 0;
  for (;;) {
    const start = text.indexOf(`@media ${media}`, from);
    if (start < 0) return out;
    const open = text.indexOf('{', start);
    let depth = 1, j = open + 1;
    while (j < text.length && depth) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; j++; }
    out.push(...rulesOf(text.slice(open + 1, j - 1)));
    from = j;
  }
}
const px = (v) => { const t = String(v || '').trim(); if (t === '0') return 0; const m = /^(-?[\d.]+)px$/.exec(t); assert.ok(m, `a length in px: ${v}`); return Number(m[1]); };
const sides = (v) => { const p = String(v).trim().split(/\s+/).map(px); return p.length === 1 ? [p[0], p[0], p[0], p[0]] : p.length === 2 ? [p[0], p[1], p[0], p[1]] : p.length === 3 ? [p[0], p[1], p[2], p[1]] : p; };

test('the page loads the sheet after chat.css and claude-look.css, whose rules for the folded card it replaces', () => {
  assert.ok(at('claude-folded-ask.css') > at('chat.css'));
  assert.ok(at('claude-folded-ask.css') > at('claude-look.css'));
});

test('folded, the card keeps 4px above and below, over every rule for a docked card, its sides as they were', () => {
  assert.deepEqual(of(RULES, CARD), { 'padding-top': '4px', 'padding-bottom': '4px' });
  /* chat.css's rule for every docked card and the new look's sides, the narrow page's and the wide one's. */
  assert.deepEqual(sides(of(CHAT_CSS, '.question.cc-ask.docked').padding), [8, 12, 6, 12]);
  const tabs = of(CHAT_CSS, '.question.cc-ask.cc-tabs.docked');
  assert.deepEqual([tabs['padding-left'], tabs['padding-right'], tabs['padding-top']], ['8px', '8px', undefined]);
  const wide = of(mediaRules(CHAT_TEXT, '(min-width: 400px)'), '.question.cc-ask.cc-tabs.docked');
  assert.deepEqual(wide, { 'padding-left': '12px', 'padding-right': '12px' });
  for (const sel of ['.question.cc-ask.docked', '.question.cc-ask.cc-tabs.docked']) {
    assert.ok(compare(specificity(CARD), specificity(sel)) > 0, `the folded card's rule outweighs ${sel}`);
  }
  /* The new look's rule for a waiting card sets none of its padding. */
  assert.ok(!Object.keys(of(LOOK, `${NOT_CODEX} .question.cc-ask.cc-tabs.docked:not(.settled)`)).some((k) => k.startsWith('padding')));
  /* Open, the card's 10px are another rule's, which a folded card does not match. */
  const open = of(CHAT_CSS, '.question.cc-ask.cc-tabs.docked:not(.q-folded)');
  assert.deepEqual([open['padding-top'], open['padding-bottom']], ['10px', '10px']);
  assert.ok(!RULES.some((r) => Object.keys(r.decl).some((k) => k === 'padding' || /^padding-(left|right|inline)/.test(k))), 'the sheet sets no side of the card');
});

test('folded, the row of headers has nothing over or under it, its right margin kept', () => {
  assert.deepEqual(of(RULES, HEAD), { 'margin-top': '0', 'margin-bottom': '0', 'padding-top': '0', 'padding-bottom': '0' });
  /* The open row's spacing in the new look and the rule under it. */
  const look = `${NOT_CODEX} .question.cc-ask.cc-tabs .q-card-head`;
  assert.deepEqual(sides(of(LOOK, look).margin), [-4, -3, 0, 0]);
  assert.deepEqual(sides(of(LOOK, look).padding), [1, 0, 3, 0]);
  assert.deepEqual(sides(of(CHAT_CSS, '.question.cc-ask.cc-tabs .q-card-head').margin), [-4, 0, 10, 0]);
  assert.deepEqual(of(mediaRules(LOOK_TEXT, '(min-width: 400px)'), look), { 'margin-right': '-4px' });
  for (const sel of [look, '.question.cc-ask.cc-tabs .q-card-head', '.q-card-head']) {
    assert.ok(compare(specificity(HEAD), specificity(sel)) > 0, `the folded row's rule outweighs ${sel}`);
  }
  assert.ok(!Object.keys(of(RULES, HEAD)).some((k) => /left|right/.test(k)), 'the row keeps its right margin');
});

test('folded, the card is 38.4px high: its border, 4px, the headers\' 28.4px and 4px', () => {
  const card = of(CHAT_CSS, '.question.cc-ask.docked');
  const border = px(card.border.split(' ')[0]);
  /* A header: 7px over and 5px under a line 1.2 of 12/13 of the chat's text, over a 2px line. */
  const tab = { ...of(CHAT_CSS, '.question.cc-ask.cc-tabs .q-tab') };
  const [top, , bottom] = sides(tab.padding);
  assert.equal(tab['font-size'], 'calc(var(--vscode-chat-font-size, 13px) * 12 / 13)');
  assert.equal(tab['line-height'], '1.2');
  assert.equal(tab['border-bottom'], '2px solid transparent');
  const header = top + (TEXT * 12 / 13) * 1.2 + bottom + 2;
  assert.ok(Math.abs(header - 28.4) < 1e-9, `a header is 28.4px high (${header})`);
  /* The fold and cancel buttons are shorter than a header, so the row is the headers' height. */
  assert.equal(of(LOOK, `${NOT_CODEX} .question.cc-ask.cc-tabs :is(.q-card-fold, .q-card-close)`).height, '24px');
  const folded = 2 * border + px(of(RULES, CARD)['padding-top']) + header + px(of(RULES, CARD)['padding-bottom']);
  assert.ok(Math.abs(folded - 38.4) < 1e-9, `folded, the card is 38.4px high (${folded})`);
});

test('one question\'s header is in the strong ink while folded and quiet while open', () => {
  assert.deepEqual(of(RULES, ONE), { color: 'var(--at-ink-strong)' });
  const open = '.question.cc-ask.cc-tabs .q-tab.q-tab-one';
  assert.equal(of(CHAT_CSS, open).color, 'var(--at-ink-quiet, var(--muted))');
  assert.equal(of(CHAT_CSS, open)['font-weight'], '600');
  assert.ok(compare(specificity(ONE), specificity(open)) > 0, 'the folded header\'s rule outweighs the open one\'s');
  assert.ok(compare(specificity(ONE), specificity('.question.cc-ask.cc-tabs .q-tab.answered')) > 0);
  /* The strong ink is the panel's: .13 lighter up to .95 in a dark theme, .08 darker down to .17 in a light one, the text
     colour in a high contrast theme. */
  assert.equal(of(CHAT_CSS, ':root')['--at-ink-strong'], 'oklab(from var(--at-fg) max(l, min(calc(l + 0.13), 0.95)) a b)');
  assert.equal(of(CHAT_CSS, 'body.vscode-light')['--at-ink-strong'], 'oklab(from var(--at-fg) min(l, max(calc(l - 0.08), 0.17)) a b)');
  assert.equal(of(CHAT_CSS, 'body.vscode-high-contrast')['--at-ink-strong'], 'var(--at-fg)');
  assert.equal(of(CHAT_CSS, ':root')['--at-fg'], 'var(--vscode-foreground)');
});

test('the rules are for a Claude Code page only, whose question cards alone carry cc-tabs', () => {
  assert.ok(RULES.length > 0 && RULES.every((r) => r.selector.startsWith(`${P} .question.cc-ask.cc-tabs`)), 'every rule is for a Claude Code page\'s new-look card');
  assert.match(PAGE, /const tabbed = hook\('askTabs'\);\n\s*entry\.ccTabs = !!tabbed && tabbed\(NEW_LOOK\);/);
  assert.equal(pageHook({ AGENT: 'OpenCode' })('askTabs'), null);
  /* An OpenCode page builds no such card; a Codex page's has no headers' row of its own. */
  assert.match(PAGE, /if \(AGENT === 'Claude Code' \|\| \(AGENT === 'Codex' && !cxOwn\)\) ccAskCard\(entry\);/);
  assert.ok(!/@media/.test(SHEET.replace(/\/\*[\s\S]*?\*\//g, '')), 'the sheet has no rule that depends on the page\'s width');
});

test('only a card that waits is folded, and a card back in the log is not', () => {
  assert.match(PAGE, /entry\.el\.classList\.toggle\('q-folded', !decided && !!entry\.askFolded\);/);
  assert.match(PAGE, /entry\.el\.classList\.remove\('docked', 'q-folded'\);/);
});
