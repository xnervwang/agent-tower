// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The approval mode's menu on a Codex page (media/codex-chrome.js opens it with the class cx-modes, drawn by
 * media/codex-chrome.css), as Codex's permissions dropdown draws it: the theme's input surface at 90% over an 8px
 * blur, so that the plan bar's capsules under it do not show through sharp, with no border in any theme and a 16px
 * radius, its question at 12px, the rows one under the other, each mode's name at 12px over its
 * description at 11px in the description colour, both wrapping rather than cut short where the menu is narrow (--vscode-descriptionForeground, Codex's text-codex-description), and Full access, its
 * description too, in Codex's warm warning yellow by the kind of theme. The window step cx-apprmenu reads the menu of
 * a Codex conversation in an editor tab 541 pixels wide.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const CHROME = read('media', 'codex-chrome.css');
const OWN = read('media', 'codex-chrome.js');

const quoted = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* The declarations of every rule whose selector list is `sel`, one after the other, or null. */
function rule(css, sel) {
  const all = [...String(css || '').matchAll(new RegExp(`(?:^|\\n)[ \\t]*${quoted(sel)} \\{\\n([^}]*)\\}`, 'g'))].map((m) => m[1]);
  return all.length ? all.join('') : null;
}
function value(body, prop) {
  const all = body ? [...body.matchAll(new RegExp(`(?:^|[\\s;])${quoted(prop)}:\\s*([^;\\n]+);`, 'g'))] : [];
  return all.length ? all[all.length - 1][1].trim() : null;
}
/* Where in the sheet the rule whose selector list is `sel` starts, or -1. */
const at = (css, sel) => { const m = new RegExp(`(?:^|\\n)[ \\t]*${quoted(sel)} \\{\\n`).exec(css); return m ? m.index : -1; };

const MENU = '.cx-pop.cx-modes';

test('the approval mode opens its menu with the class cx-modes', () => {
  assert.match(OWN, /openPop\(modeBtn, \[\{ kind: 'title', el: head \}, \.\.\.rows\][\s\S]{0,400}cls: 'cx-modes'/);
});

test('codex-chrome.css: the approval mode menu is the input surface at 90% with no border and a 16px radius', () => {
  const box = rule(CHROME, MENU);
  assert.ok(box, 'a rule for the approval mode menu');
  assert.equal(value(box, 'border'), '0', 'no border, in a high contrast theme too');
  assert.equal(value(box, 'border-radius'), '16px');
  assert.equal(value(box, 'background'), 'color-mix(in oklab, var(--vscode-input-background, var(--vscode-dropdown-background)) 90%, transparent)', 'the input surface at 90%');
});

test('codex-chrome.css: the approval mode menu blurs what it stands over by 8px, as Codex\'s dropdowns, so the plan bar does not show through it sharp', () => {
  const box = rule(CHROME, MENU);
  assert.equal(value(box, 'backdrop-filter'), 'blur(8px)');
  assert.equal(value(box, '-webkit-backdrop-filter'), 'blur(8px)');
});

test('codex-chrome.css: each mode\'s name is 12px over its description at 11px in the description colour, the rows with no gap', () => {
  assert.equal(value(rule(CHROME, `${MENU} .cx-pop-name`), 'font-size'), '12px');
  const desc = rule(CHROME, `${MENU} .cx-pop-desc`);
  assert.equal(value(desc, 'font-size'), '11px');
  assert.equal(value(desc, 'color'), 'var(--vscode-descriptionForeground)');
  assert.equal(value(desc, 'opacity'), '1', 'the description colour itself, not the name\'s faded');
  assert.equal(value(rule(CHROME, `${MENU} .cx-pop-item`), 'padding'), '4px 8px', 'rows about 38px high');
  assert.equal(value(rule(CHROME, `${MENU} .cx-pop-item + .cx-pop-item`), 'margin-top'), '0');
});

test('codex-chrome.css: Full access and its description are Codex\'s warm warning yellow by the kind of theme', () => {
  assert.equal(value(rule(CHROME, `${MENU} .cx-pop-item.warn .cx-pop-desc`), 'color'), 'inherit');
  /* The theme's chart orange mixed half and half with white in a dark theme, and 52% of it with black in a light one;
     the fallback is the chart orange VS Code uses by default in that kind of theme. codex-panel-cx101row.test.js checks
     that these mixes give the colours Codex's page shows. */
  const want = {
    'body.vscode-dark': 'color-mix(in srgb, var(--vscode-charts-orange, #d18616) 50%, white)',
    'body.vscode-light': 'color-mix(in srgb, var(--vscode-charts-orange, #d18616) 52%, black)',
    'body.vscode-high-contrast': 'color-mix(in srgb, var(--vscode-charts-orange, #ab5a00) 50%, white)',
    'body.vscode-high-contrast-light': 'color-mix(in srgb, var(--vscode-charts-orange, #0f4a85) 52%, black)',
  };
  for (const [kind, colour] of Object.entries(want)) {
    assert.equal(value(rule(CHROME, `${kind} ${MENU} .cx-pop-item.warn`), 'color'), colour, kind);
  }
  /* The high contrast light body has the class vscode-high-contrast as well: its rule comes after that one's. */
  assert.ok(at(CHROME, `body.vscode-high-contrast-light ${MENU} .cx-pop-item.warn`) > at(CHROME, `body.vscode-high-contrast ${MENU} .cx-pop-item.warn`));
  /* Every rule of the menu after the popup's own, which it takes the place of. */
  assert.ok(at(CHROME, MENU) > at(CHROME, '.cx-pop'), 'after .cx-pop');
  assert.ok(at(CHROME, `${MENU} .cx-pop-desc`) > at(CHROME, '.cx-pop-desc'), 'after .cx-pop-desc');
});

test('codex-chrome.css: the question is 12px, and each name and description wraps onto more lines rather than cut short', () => {
  assert.equal(value(rule(CHROME, `${MENU} .cx-pop-title`), 'font-size'), '12px');
  const words = rule(CHROME, `${MENU} .cx-pop-name, ${MENU} .cx-pop-desc`);
  assert.equal(value(words, 'white-space'), 'normal');
  assert.equal(value(words, 'overflow'), 'visible', 'no ellipsis');
  assert.equal(value(words, 'overflow-wrap'), 'anywhere');
  assert.ok(at(CHROME, `${MENU} .cx-pop-name, ${MENU} .cx-pop-desc`) > at(CHROME, '.cx-pop-name, .cx-pop-desc'), 'after the popup\'s one-line rule');
});

test('opened by the pointer the approval mode menu focuses itself and lights no row; the arrows then go to its first or last row', () => {
  assert.match(OWN, /modeBtn\.addEventListener\('click', \(ev\) => \{\n\s+const pointer = !!\(ev && ev\.detail > 0\);/);
  assert.match(OWN, /cls: 'cx-modes', focus: !pointer \}\);\n\s+const box = pointer && pop \? pop\.boxes\[0\] : null;\n\s+if \(box && typeof box\.focus === 'function'\) \{ box\.tabIndex = -1; box\.focus\(\{ preventScroll: true \}\); \}/);
  assert.match(OWN, /const next = i < 0 \? items\[e\.key === 'ArrowDown' \? 0 : items\.length - 1\]/);
  assert.equal(value(rule(CHROME, `${MENU}:focus`), 'outline'), 'none', 'the menu itself draws no focus ring');
});
