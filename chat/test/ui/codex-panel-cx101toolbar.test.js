// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row under a Codex page's message box draws its buttons as Codex's composer footer does:
 *
 *   IDE context, Plan, Goal   plain buttons, not pills: 28px high and round, a 1px clear edge and 8px in from it,
 *                             Codex's own 16px icon 4px before 12px words in the description colour, no fill unless
 *                             hovered or focused; the IDE context button 28px wide when it shows its icon alone
 *                             (media/codex-chrome.css); the icons Codex's (a pointer with the rays of a click, a light
 *                             bulb with rays, a target with an arrow), each with the round × in its place while the
 *                             button is hovered or focused (media/codex-chrome.js swapMark; the × is the home page's,
 *                             media/codex-home.js CLEAR_MARK, put in the page by src/ui/chat-panel.js)
 *   Goal                      one button, Clear goal: its × stretched over the whole of it, its icon alone where Plan's
 *                             would be (where the row is no wider than 440px, or where Plan's words are hidden)
 *   the placeholder           on one line cut with an ellipsis, a layer the page draws over the empty box in the
 *                             --at-ink-quiet colour, the box's own placeholder unseen
 *   the send button           with nothing to send, as on the other pages: a faint green fill under a dimmed green mark
 *                             (a fill of 18% of the icon's green, 16% in a light theme, under a mark at 64%), and in a
 *                             high contrast theme the Claude Code panel's dashed edge with no fill (media/chat.css)
 *   the / button              the Claude Code panel's hover, "Show command menu (/)", set by the Codex page's script
 *   Work locally              alone over the box, Codex's rail with one row: 5px in from the box's sides, clear edges,
 *                             its top corners round at 16px, reaching under the box by the box's corners, with 40px of
 *                             it above the box (codex-chrome.css)
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CH = require('../../media/codex-chrome.js');
const HOME = require('../../media/codex-home.js');
const { OFFICIAL, against } = require('../../../test/vscode/chat/lib/cx-icons.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const CHROME = read('media', 'codex-chrome.css');
const CHROME_JS = read('media', 'codex-chrome.js');
const CHAT_CSS = chatText.style();
const PANEL = read('src', 'ui', 'chat-panel.js');

const quoted = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* The declarations of every rule whose selector list is `sel`, one after the other, or null. */
function rule(css, sel) {
  const all = [...String(css || '').matchAll(new RegExp(`(?:^|\\n)[ \\t]*${quoted(sel)} \\{\\n([^}]*)\\}`, 'g'))].map((m) => m[1]);
  return all.length ? all.join('') : null;
}
function value(body, prop) {
  const m = new RegExp(`(?:^|[;\\s])${quoted(prop)}:\\s*([^;]+);`).exec(String(body || ''));
  return m ? m[1].trim() : null;
}
/* The rules inside the @container or @media block whose prelude is `at`. */
function block(css, at) {
  const i = css.indexOf(`${at} {`);
  if (i < 0) return '';
  let depth = 0;
  for (let j = css.indexOf('{', i); j < css.length; j++) {
    if (css[j] === '{') depth++;
    else if (css[j] === '}' && --depth === 0) return css.slice(i, j + 1);
  }
  return '';
}

const BTNS = 'body.cx-chrome #tools :is(#planToggle, #ideCtx), body.cx-chrome #tools > .goal-chip';

test('IDE context, Plan and Goal carry Codex\'s own icons, 16px', () => {
  for (const [mark, key] of [[CH.IDE_MARK, 'ideContext'], [CH.PLAN_MARK, 'planMode'], [CH.GOAL_MARK, 'goalMode']]) {
    assert.ok(OFFICIAL[key], key);
    const got = against(mark, key);
    assert.equal(got.same, true, `${key}: Codex's viewBox, paths and digest (${JSON.stringify(got)})`);
    assert.equal(got.width, '16');
    assert.equal(got.height, '16');
  }
});

test('each of the three shows the home page\'s round × in its icon\'s cell; the host adds that × to a Codex page', () => {
  assert.equal(typeof CH.swapMark, 'function');
  const m = CH.swapMark(CH.IDE_MARK, HOME.CLEAR_MARK);
  assert.equal(m, `<span class="cx-swap-own">${CH.IDE_MARK}</span><span class="cx-swap-x">${HOME.CLEAR_MARK}</span>`);
  assert.match(PANEL, /const \{ CLEAR_MARK: CODEX_CLEAR_MARK \} = require\('\.\.\/\.\.\/media\/codex-home\.js'\);/);
  assert.match(PANEL, /\$\{engine === 'codex' \? `<template id="cxClearMark">\$\{CODEX_CLEAR_MARK\}<\/template>` : ''\}/);
  assert.match(CHROME_JS, /const t = \$\('cxClearMark'\); return t && typeof t\.innerHTML === 'string' \? t\.innerHTML\.trim\(\) : '';/);
  assert.match(CHROME_JS, /swapIn\(planBtn, PLAN_MARK\);\n\s*swapIn\(ideBtn, IDE_MARK\);/);
  assert.match(CHROME_JS, /swapIn\(chip, GOAL_MARK\);/);
  /* Each button's codicon is replaced by the Codex icon, not kept beside it. */
  assert.match(CHROME_JS, /btn\.querySelector\(':scope > \.codicon'\) : null;[\s\S]{0,320}old\.replaceWith\(s\);/);
  assert.doesNotMatch(CHROME_JS, /codicon codicon-lightbulb/);
});

test('the three are Codex\'s 28px plain buttons in the description colour, with no fill unless hovered', () => {
  const r = rule(CHROME, BTNS);
  assert.ok(r, 'the buttons\' rule');
  assert.equal(value(r, 'height'), '28px');
  assert.equal(value(r, 'padding'), '0 8px');
  assert.equal(value(r, 'gap'), '4px');
  assert.equal(value(r, 'border'), '1px solid transparent');
  assert.equal(value(r, 'border-radius'), '9999px');
  assert.equal(value(r, 'background'), 'transparent');
  assert.equal(value(r, 'color'), 'var(--vscode-descriptionForeground)');
  assert.equal(value(r, 'font-size'), '12px');
  const hover = rule(CHROME, 'body.cx-chrome #tools :is(#planToggle, #ideCtx).turn-toggle:is(:hover, :focus-visible),\nbody.cx-chrome #tools > .goal-chip:is(:hover, :has(> .goal-off:focus-visible))');
  assert.equal(value(hover, 'background'), 'var(--pill)');
  /* IDE context while on has no fill at rest either. */
  const on = rule(CHROME, 'body.cx-chrome #tools #ideCtx.on:not(:hover, :focus-visible)');
  assert.equal(value(on, 'background'), 'transparent');
  assert.doesNotMatch(CHROME, /body\.cx-chrome #tools #ideCtx\.on \{\n\s*background: var\(--pill\);/);
});

test('the round × shows in the icon\'s place only while the button is hovered or focused', () => {
  const cell = rule(CHROME, 'body.cx-chrome #tools .cx-swap');
  assert.equal(value(cell, 'display'), 'inline-grid');
  assert.equal(value(cell, 'width'), '16px');
  assert.equal(value(rule(CHROME, 'body.cx-chrome #tools .cx-swap > span'), 'grid-area'), '1 / 1');
  const hide = rule(CHROME, 'body.cx-chrome #tools .cx-swap > .cx-swap-x,\nbody.cx-chrome #tools :is(#planToggle, #ideCtx):is(:hover, :focus-visible) .cx-swap > .cx-swap-own,\nbody.cx-chrome #tools > .goal-chip:is(:hover, :has(> .goal-off:focus-visible)) .cx-swap > .cx-swap-own');
  assert.equal(value(hide, 'visibility'), 'hidden');
  const show = rule(CHROME, 'body.cx-chrome #tools :is(#planToggle, #ideCtx):is(:hover, :focus-visible) .cx-swap > .cx-swap-x,\nbody.cx-chrome #tools > .goal-chip:is(:hover, :has(> .goal-off:focus-visible)) .cx-swap > .cx-swap-x');
  assert.equal(value(show, 'visibility'), 'visible');
});

test('IDE context with its icon alone is 28px wide, as Codex\'s, both when the row\'s fitting hides its words and where the row is no wider than 325px', () => {
  const marked = rule(CHROME, 'body.cx-chrome #tools[data-cx-icons~="ide"] #ideCtx');
  assert.equal(value(marked, 'width'), '28px');
  assert.equal(value(marked, 'padding'), '0');
  /* A separate @container block after the one that hides IDE context's words at that width;
     codex-panel-narrowfoot.test.js checks that the earlier block holds only the rule that hides the words. */
  assert.match(CHROME, /\n@container tools \(max-width: 325px\) \{\n {2}body\.cx-chrome #tools #ideCtx \{\n {4}justify-content: center;\n {4}padding: 0;\n {4}width: 28px;\n {2}\}\n\}\n/);
});

test('Goal is one Clear goal button, whose words are hidden along with Plan\'s', () => {
  /* 28px high with its 1px edges, as the two beside it. */
  assert.equal(value(rule(CHROME, 'body.cx-chrome #tools > .goal-chip'), 'box-sizing'), 'border-box');
  const off = rule(CHROME, 'body.cx-chrome #tools > .goal-chip > .goal-off');
  assert.equal(value(off, 'position'), 'absolute');
  assert.equal(value(off, 'inset'), '-1px');
  assert.equal(value(off, 'background'), 'transparent');
  assert.equal(value(rule(CHROME, 'body.cx-chrome #tools > .goal-chip > .goal-off > .codicon'), 'display'), 'none');
  assert.equal(value(rule(CHROME, 'body.cx-chrome #tools[data-cx-icons~="plan"] > .goal-chip > .goal-chip-text'), 'display'), 'none');
  assert.match(block(CHROME, '@container tools (max-width: 440px)'), /\n {2}body\.cx-chrome #tools > \.goal-chip > \.goal-chip-text \{\n {4}display: none;\n {2}\}/);
  /* When fitting the row, codex-chrome.js measures Goal's words in place of Plan's; Goal's hover says Clear goal. */
  assert.match(CHROME_JS, /plan: \(\) => \{\n\s*const goal = row\.querySelector\(':scope > \.goal-chip:not\(\[hidden\]\) > \.goal-chip-text'\);\n\s*return goal \|\| \(planBtn && planBtn\.querySelector\(':scope > span:not\(\.codicon\)'\)\);/);
  assert.match(CHROME_JS, /if \(off\) tip\(off, \['Clear goal'\], \{ centre: true \}\);/);
  assert.match(CHROME_JS, /new MutationObserver\(paintGoal\)\.observe\(toolsRow, \{ childList: true \}\);/);
});

test('the placeholder is one line cut with an ellipsis, a layer the page draws over the empty box in --at-ink-quiet', () => {
  const hint = rule(CHROME, 'body.cx-chrome #input:placeholder-shown + .cx-input-hint');
  assert.ok(hint);
  assert.equal(value(hint, 'white-space'), 'nowrap');
  assert.equal(value(hint, 'text-overflow'), 'ellipsis');
  assert.equal(value(hint, 'overflow'), 'hidden');
  assert.equal(value(hint, 'color'), 'var(--at-ink-quiet)');
  assert.equal(value(hint, 'top'), '12px');
  assert.equal(value(hint, 'left'), '11px');
  assert.equal(value(hint, 'right'), '11px');
  assert.equal(value(hint, 'pointer-events'), 'none');
  assert.equal(value(rule(CHROME, 'body.cx-chrome .cx-input-hint'), 'display'), 'none');
  assert.equal(value(rule(CHROME, 'body.cx-chrome[data-look="codex"] #input::placeholder'), 'color'), 'transparent');
  assert.match(CHROME_JS, /if \(hintBox\.nextElementSibling !== hint\) hintBox\.after\(hint\);\n\s*if \(hint\.textContent !== hintBox\.placeholder\) hint\.textContent = hintBox\.placeholder;/);
  assert.match(CHROME_JS, /new MutationObserver\(paintHint\)\.observe\(hintBox, \{ attributes: true, attributeFilter: \['placeholder'\] \}\);/);
  assert.match(CHROME_JS, /function paint\(\) \{\n\s*paintHint\(\);/);
});

test('with nothing to send, a Codex page\'s send button is the other pages\' in the green', () => {
  const dark = rule(CHAT_CSS, 'body[data-look="codex"]:not(.vscode-high-contrast) #send.empty');
  assert.equal(value(dark, 'opacity'), '1');
  assert.equal(value(dark, 'background'), 'color-mix(in srgb, var(--cx-green) 18%, transparent)');
  assert.equal(value(dark, 'color'), 'color-mix(in srgb, var(--cx-green) 64%, transparent)');
  assert.equal(value(rule(CHAT_CSS, 'body.vscode-light[data-look="codex"] #send.empty'), 'background'), 'color-mix(in srgb, var(--cx-green) 16%, transparent)');
  /* The same percentages as the other pages: OpenCode's tint is 18% of its blue. */
  const oc = rule(CHAT_CSS, 'body[data-agent="OpenCode"]:not(.vscode-high-contrast) #send.empty');
  assert.match(value(oc, 'background'), /var\(--cc-tint\)/);
  assert.match(CHAT_CSS, /--cc-tint: color-mix\(in srgb, var\(--oc-blue\) 18%, transparent\);/);
  /* In a high contrast theme the dashed edge with no fill the other pages have (send-empty-hc.test.js). */
  const hc = rule(CHAT_CSS, 'body.vscode-high-contrast[data-look="codex"] #send.empty');
  const other = rule(CHAT_CSS, 'body.vscode-high-contrast[data-look="panel"] #send.empty');
  for (const p of ['opacity', 'background', 'border-style', 'border-color', 'color']) assert.equal(value(hc, p), value(other, p), p);
  assert.equal(value(hc, 'border-style'), 'dashed');
});

test('a Codex page\'s / button has the Claude Code panel\'s hover, the other pages\' keep theirs', () => {
  assert.equal(CH.SLASH_HOVER, 'Show command menu (/)');
  /* Every page has the same toolbar markup (codex-shared-chrome.test.js), whose / button has the panel's hover only on
     a Claude Code page; on a Codex page the page's script sets the hover. */
  assert.match(PANEL, /<button id="slashBtn" class="tool-btn slash" type="button" title="\$\{engine === 'claude' \? 'Show command menu \(\/\)' : 'Commands \(\/\)'\}" hidden>/);
  assert.match(CHROME_JS, /if \(\$\('slashBtn'\)\) \$\('slashBtn'\)\.title = SLASH_HOVER;/);
});

test('Work locally alone over the box is Codex\'s rail with its one row: 5px in, clear edges, 16px corners, 40px over the box', () => {
  const w = rule(CHROME, '.cx-where');
  assert.equal(value(w, 'margin'), '0 5px -13px', '5px in from the box\'s sides, as the goal bar over it, and reaching under the box by the box\'s 12px corners and its 1px edge');
  assert.equal(value(w, 'border'), '1px solid transparent', 'its edges clear in every theme, so only its fill shows it');
  assert.equal(value(w, 'border-radius'), '16px 16px 0 0', 'its top corners round at 16px, as Codex\'s rail');
  /* 1px edge + 10px + its button's 18px + 24px under it, 13px of which is under the box: 40px over the box, its words
     13px under its top and 14px over the box, as Codex's page draws its one row (14px each way). */
  assert.equal(value(w, 'padding'), '10px 10px 24px');
});
