// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The message box and the lists over it on a Claude Code or OpenCode page, drawn as Claude Code's panel's new look
 * draws its own: no line between the text and the buttons, the model's name unfilled, the / and @ lists as wide as the
 * panel's and at the box's left end, the @ list's lit row ringed and its folder after the name. A Codex page keeps its
 * own look.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
/* The declarations of the rule whose selector is exactly `selector`. */
const rule = (selector) => {
  const at = CSS.indexOf(`\n${selector} {`);
  assert.ok(at >= 0, `chat.css has a rule for ${selector}`);
  return CSS.slice(CSS.indexOf('{', at) + 1, CSS.indexOf('}', at));
};

test('no line between the text and the row of buttons, the row starting where the text\'s space ends, on every agent\'s page', () => {
  const r = rule('#tools');
  assert.match(r, /padding: 0 5px 5px;/);
  assert.doesNotMatch(r, /border-top/);
  assert.doesNotMatch(CSS, /#tools \{\n\s*padding-top: 0;\n\s*border-top: none;/, 'one rule for every agent\'s page, a Codex page\'s too');
});

test("the model's name has no fill but under the pointer, on every agent's page", () => {
  assert.match(CSS, /\n\.model-pill \{\n\s*padding: 0 4px;\n\s*background: transparent;\n\}/);
  assert.match(rule('.model-pill:hover'), /background: var\(--pill-hover\);/);
  assert.ok(!CSS.includes('body:not([data-agent="Codex"]) .model-pill {'), 'a Codex page too');
});

test('the / list is at most 44em wide and the @ list 56em, at the left end, as wide as the box when it has no room, on every agent\'s page', () => {
  assert.match(rule('#menu[data-kind="slash"]'), /--menu-widest: 44em;/);
  assert.match(rule('#menu[data-kind="at"]'), /--menu-widest: 56em;/);
  const r = rule('#menu:is([data-kind="slash"], [data-kind="at"])');
  assert.match(r, /max-width: clamp\(var\(--menu-widest\), calc\(\(var\(--menu-widest\) \+ 76px - 100%\) \* 999\), 100%\);/);
  assert.match(r, /box-sizing: border-box;/, 'the width counts the border, as the panel\'s does');
  assert.match(PAGE, /menuEl\.dataset\.kind = menu\.kind;\n {4}menuEl\.hidden = false;/, 'the list says which kind it is as it shows');
  assert.match(PAGE, /menuEl\.replaceChildren\(\);\n {4}delete menuEl\.dataset\.kind;/, 'and forgets it as it closes');
});

/* The width the rule gives a list of at most `widest` px in a box `box` px wide, as the browser works out clamp(). */
const listWidth = (widest, box) => Math.min(box, Math.max(widest, Math.min((widest + 76 - box) * 999, box)));

test('the widths at the three widths the panel was compared at', () => {
  const em = 13;
  /* A wide editor group (a box of 1278px), a middle one (726px) and a narrow one (353px). */
  assert.deepEqual([1278, 726, 353].map((box) => listWidth(44 * em, box)), [572, 572, 353]);
  assert.deepEqual([1278, 726, 353].map((box) => listWidth(56 * em, box)), [728, 726, 353]);
});

test("the @ list's lit row is ringed in the theme's accent round a light fill, its icon and folder quiet, on every agent's page", () => {
  const r = rule('#menu .menu-item.at.active');
  assert.match(r, /background: var\(--at-fill\);/);
  assert.match(r, /outline: 1px solid var\(--at-accent\);/);
  assert.match(r, /outline-offset: -1px;/);
  assert.match(rule('#menu .menu-item.at.active :is(.codicon, .menu-desc)'), /color: var\(--muted\);/);
});

test('a file in the @ list is followed by the folder it is in, nothing for one at the top', () => {
  const m = /const dir = (rel\.slice\(0, Math\.max\(rel\.lastIndexOf\('\/'\), rel\.lastIndexOf\('\\\\'\)\) \+ 1\));/.exec(PAGE);
  assert.ok(m, 'the folder is the path up to its last separator');
  const dirOf = new Function('rel', `return ${m[1]};`);
  assert.deepEqual(['expenses/report.py', 'tests/test_report.py', 'README.md', 'a/b/c', 'win\\dir\\x.py'].map(dirOf),
    ['expenses/', 'tests/', '', 'a/b/', 'win\\dir\\']);
  assert.match(PAGE, /el\('span', 'menu-desc', dir\)/);
});

test('an image in the box is a small chip on every agent\'s page: a thumbnail 24px by 18px, its name in small type and × at the end', () => {
  const r = rule('.att-chip.att-image');
  assert.match(r, /height: 24px;/);
  assert.match(r, /background: var\(--at-fill-control\);/);
  const img = rule('.att-chip.att-image img');
  assert.match(img, /width: 24px;/);
  assert.match(img, /height: 18px;/);
  assert.match(rule('.att-chip.att-image .att-name'), /font-size: 11px;/);
  assert.match(rule('.att-chip.att-image .att-remove'), /width: 24px;/);
  assert.match(CSS, /on a light fill\. \*\/\n#attachments \{\n  gap: 4px;\n  padding: 11px 14px 5px;\n\}/, 'in line with the text under it');
  assert.ok(!CSS.includes('body:not([data-agent="Codex"]) .att-chip'), 'a Codex page is not left out');
});

test('a pasted image is named Image, or Image N among several; another by its file; its file name is the tooltip', () => {
  const m = /const imageLabel = \(img\) => \{([\s\S]*?)\n {2}\};/.exec(PAGE);
  assert.ok(m, 'chat.js names the images on their chips');
  const label = (agent, images) => {
    const of = new Function('AGENT', 'images', `return (img) => {${m[1]}\n};`)(agent, images);
    return images.map(of);
  };
  const pasted = { name: 'image.png' };
  const photo = { name: 'photo.jpg' };
  assert.deepEqual(label('Claude Code', [pasted]), ['Image']);
  assert.deepEqual(label('OpenCode', [photo, pasted, { name: 'image.png' }]), ['photo.jpg', 'Image 2', 'Image 3']);
  assert.deepEqual(label('Codex', [pasted]), ['Image'], 'on a Codex page too');
  assert.match(PAGE, /\n\s*chip\.title = img\.name;\n\s*chips\.push\(chip\);/);
});

test('an idle OpenCode or Codex box reads Ask and the agent\'s name, as a Claude Code one reads Ask Claude, the hints in its tooltip', () => {
  assert.match(PAGE, /if \(!busy\) input\.placeholder = AGENT === 'Claude Code' \? 'Ask Claude' : `Ask \$\{AGENT\}`;/);
  assert.match(PAGE, /if \(caps\.files\) more\.push\('@ for workspace files'\);/);
  assert.match(PAGE, /input\.title = \[sendKey, \.\.\.more\]\.join\('; '\);/);
});
