// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row under a Codex page's message box is laid out like Codex's composer footer, with the official panel's
 * buttons beside it (media/codex-chrome.js rowLayout, drawn by media/codex-chrome.css):
 *
 *   - Outside the narrow box (a message box no wider than 400px) the row stays on one line, as Codex's composer footer
 *     does from 1074 down to 274 pixels: where every part does not fit whole, Codex's own buttons (IDE context, Plan,
 *     the approval mode) give up their words first, with the agent map's pill at the end of the row's left part, right
 *     before the row's spacer. Only where the row does not fit even with those words all given up do the information,
 *     Focus view and sound buttons move to the left end of a line of their own under the row, with the context ring
 *     and then the pill right after them, so that neither the parts before the pill nor the ring move as the pill
 *     comes and goes, and the line has no gap in its middle.
 *   - IDE context shows only its icon in a row no wider than 325px. The official footer shows its words on a page
 *     393 pixels wide and drops them on one 346 pixels wide.
 *   - In the narrow box IDE context goes on the model's line, so that a side bar 262 pixels wide keeps the
 *     information, Focus view and sound buttons on the buttons' line, as the other pages do. The three go into the …
 *     button's menu only where that line still has no room for them (media/composer-fit.js).
 *   - Only in the narrow box does the pill get a line of its own, over the model's line, so that the buttons' line
 *     stays at the box's foot whether the pill shows or not.
 *
 * The window steps cx-tl-plan and cx-goalpill check the same row in a running window.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CH = require('../../media/codex-chrome.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const CSS = chatText.style();
const CHROME = read('media', 'codex-chrome.css');
const OWN = read('media', 'codex-chrome.js');

const quoted = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* The bodies of every at-rule that starts with `head`, one after the other, or null. */
function atRules(css, head) {
  const out = [];
  for (let i = css.indexOf(`\n${head} {\n`); i >= 0; i = css.indexOf(`\n${head} {\n`, i + 1)) {
    const end = css.indexOf('\n}\n', i);
    out.push(css.slice(i + head.length + 4, end < 0 ? css.length : end + 1));
  }
  return out.length ? out.join('') : null;
}
/* `css` without the at-rules that start with `head`. */
function without(css, head) {
  let out = css;
  for (let i = out.indexOf(`\n${head} {\n`); i >= 0; i = out.indexOf(`\n${head} {\n`)) {
    const end = out.indexOf('\n}\n', i);
    out = out.slice(0, i) + out.slice(end < 0 ? out.length : end + 2);
  }
  return out;
}
/* The declarations of every rule whose selector list is `sel`, at the top level of `css` or indented inside an
   at-rule's body, one after the other in source order, or null when there is none. */
function rule(css, sel) {
  const all = [...String(css || '').matchAll(new RegExp(`(?:^|\\n)[ \\t]*${quoted(sel)} \\{\\n([^}]*)\\}`, 'g'))].map((m) => m[1]);
  return all.length ? all.join('') : null;
}
/* The value of `prop` in the declarations `body`, the last one when it is declared more than once; null if none. */
function value(body, prop) {
  const all = body ? [...body.matchAll(new RegExp(`(?:^|[\\s;])${quoted(prop)}:\\s*([^;\\n]+);`, 'g'))] : [];
  return all.length ? all[all.length - 1][1].trim() : null;
}
/* A length in px; a shorthand's `nth` part (from 0). */
const px = (v, nth = 0) => { const parts = String(v || '').split(/\s+/); const m = /^(-?\d+(?:\.\d+)?)px$/.exec(parts[nth] || ''); return m ? Number(m[1]) : NaN; };

const LINE = 'body.cx-chrome #tools[data-cx-line]';
const NARROW_BOX = '@container composer (max-width: 400px)';

/*
 * The row of a Codex conversation in an editor tab, measured in a window with the model "GPT Test Medium". Widths:
 * +, /, the context ring and the information, Focus view and sound buttons 26px each; the model's name 106px; IDE
 * context 96px with its words and 28px as its icon alone; the approval mode 122px and 26px; Plan 60px and 28px; the
 * send button 30px; the agent map's pill ("goal stalled") 90px. Parts are 2px apart and the row is 45px narrower than
 * the page. `fits(line, off)` answers rowLayout: once the words in `off` are given up, do the parts fit, all on one
 * line or, with `line`, the row's parts and the moved ones each on their own line? In a row no wider than 440px the
 * approval mode shows only its icon (codex-chrome.css).
 */
const GAP = 2;
function rowAt(page, { plan = false, pill = false } = {}) {
  const row = page - 45;
  const fits = (line, off) => {
    const mode = row <= 440 || off.includes('mode') ? 26 : 122;
    const kept = [26, 26, 106, off.includes('ide') ? 28 : 96, 0, mode, 30];
    if (plan) kept.push(off.includes('plan') ? 28 : 60);
    const under = [26, 26, 26, 26, ...(pill ? [90] : [])];
    const sum = (p) => p.reduce((a, b) => a + b, 0) + GAP * (p.length - 1);
    return line ? sum(kept) <= row && sum(under) <= row : sum([...kept, ...under]) <= row;
  };
  return CH.rowLayout(fits, (w) => w !== 'plan' || plan);
}

test('the row stays on one line as long as Codex\'s own buttons can give up their words, and only then moves the information, Focus view and sound buttons, the ring and the pill to a line under it', () => {
  assert.equal(typeof CH.rowLayout, 'function', 'rowLayout is exported');
  assert.deepEqual(rowAt(440), { line: false, off: ['ide'] }, '440: one line, IDE context its icon (the approval mode is its icon at that width)');
  assert.deepEqual(rowAt(500), { line: false, off: ['mode'] }, '500: one line, the approval mode its icon, IDE context its words');
  for (const page of [541, 566]) assert.deepEqual(rowAt(page), { line: false, off: ['ide'] }, `${page}: one line, IDE context its icon, the approval mode its words`);
  assert.deepEqual(rowAt(786), { line: false, off: [] }, '786: one line, every word');
  /* With a goal's pill too, so that the message box keeps its height. */
  for (const page of [541, 566]) assert.deepEqual(rowAt(page, { pill: true }), { line: false, off: ['ide', 'mode'] }, `${page} with a goal's pill: still one line`);
  assert.deepEqual(rowAt(786, { pill: true }), { line: false, off: [] }, '786 with a goal\'s pill: the pill in the row, every word');
  assert.deepEqual(rowAt(440, { pill: true }), { line: true, off: [] }, '440 with a goal\'s pill: no room even with every word given up, so the line under it');
  assert.deepEqual(rowAt(500, { plan: true }), { line: false, off: ['ide', 'mode'] }, '500 with Plan: one line, Plan its words');
  const asked = [];
  CH.rowLayout((line, off) => { asked.push(`${line ? 'line' : 'row'}:${off.join(' ')}`); return false; });
  assert.deepEqual(asked.slice(0, 6), ['row:', 'row:ide plan', 'row:ide mode', 'row:plan mode', 'row:ide plan mode', 'line:'],
    'rowLayout tries the full row, then each set of buttons shown as icons, and a second line last');
});

test('codex-chrome.css: with the line under the row, the information, Focus view and sound buttons at its left, then the ring and the pill, with no gap in the line\'s middle', () => {
  assert.equal(value(rule(CHROME, LINE), 'flex-wrap'), 'wrap', 'the row goes on to a second line');
  const brk = rule(CHROME, `${LINE}::after`);
  assert.ok(brk, 'a break before that line');
  assert.deepEqual(['content', 'order', 'flex', 'height'].map((p) => value(brk, p)), ['""', '1', '0 0 100%', '0']);
  const order = (sel) => Number(value(rule(CHROME, `${LINE} ${sel}`), 'order'));
  const three = order(':is(#infoBtn, #focusBtn, #sound)'), ring = order('#ring'), pill = order('> #background');
  assert.ok(three > 1 && ring > three && pill > ring, `after the break the three buttons, then the ring, then the pill, so that the ring keeps its place as the pill comes and goes (${three}, ${ring}, ${pill})`);
  assert.equal(value(rule(CHROME, `${LINE} #ring`), 'margin-left'), null, 'the ring right after the three, not at the line\'s right end with room left in its middle');
  assert.doesNotMatch(CHROME, /#tools\[data-cx-line\][^{]*\{[^}]*margin-left: auto/, 'no part of that line pushed to its right end');
  const model = value(rule(CHROME, `${LINE} .model-pill`), 'flex');
  const [grow, , basis] = String(model).split(/\s+/);
  const ide = value(rule(CHROME, 'body.cx-chrome #tools #planToggle, body.cx-chrome #tools #ideCtx'), 'flex');
  assert.ok(Number(grow) > Number(String(ide).split(/\s+/)[0]), `the model's name takes the room left before Plan and IDE context (${model} over ${ide})`);
  assert.equal(basis, value(rule(CSS, 'body[data-agent] #tools .model-pill'), 'min-width'), 'from its least width, so that it never makes the row wrap');
  assert.equal(value(rule(CHROME, `${LINE} .model-pill`), 'max-width'), 'max-content', 'never wider than its name');
});

test('codex-chrome.css: the approval mode and Plan drop their words at 440px, and IDE context by no width of the row', () => {
  assert.doesNotMatch(CHROME, /@container tools \(max-width: \d+px\) \{\n\s*body\.cx-chrome #tools #ideCtx/, 'IDE context\'s words by the room Codex\'s footer would leave them (codex-chrome.js footerFits)');
  const at440 = atRules(CHROME, '@container tools (max-width: 440px)');
  assert.equal(value(rule(at440, 'body.cx-chrome #tools #planToggle > span:not(.codicon)'), 'display'), 'none', 'Plan at 440px');
  assert.equal(value(rule(at440, 'body.cx-chrome #tools .cx-mode .cx-mode-words'), 'display'), 'none', 'the approval mode at 440px');
  assert.doesNotMatch(at440, /#ideCtx/, 'not IDE context there: the official footer writes its words on a page 393 pixels wide');
});

test('codex-chrome.css: in the narrow box IDE context goes on the model\'s line, and a side bar 262 pixels wide keeps the information, Focus view and sound buttons', (t) => {
  const narrow = atRules(CHROME, NARROW_BOX);
  assert.ok(narrow, 'rules for the narrow box');
  assert.equal(value(rule(narrow, 'body.cx-chrome #tools #ideCtx'), 'order'), value(rule(CSS, 'body[data-agent] #tools .model-pill'), 'order'),
    'on the model\'s line, as the editor selection\'s chip (.ctx-pill) is on the other pages');
  assert.equal(value(rule(narrow, 'body.cx-chrome #tools[data-lowered] #ideCtx'), 'order'), value(rule(CSS, 'body[data-agent] #tools[data-lowered] .model-pill'), 'order'),
    'right after the model\'s name whatever goes up after it, the ring too');
  /* The buttons' line of a new conversation then: +, /, the spacer, the information, Focus view and sound buttons, and
     the send button's group with the approval mode as its icon; the row is the side bar less its frame, the page's
     sides, the box's border and the row's padding. */
  const side = px(value(rule(CSS, ':root'), '--page-side'));
  const border = 2 * px(value(rule(CSS, '#composer'), 'border'));
  const pad = 2 * px(value(rule(CSS, '#tools'), 'padding'), 1);
  const rowOf = (bar) => bar - 3 - 2 * side - border - pad;
  const gap = px(value(rule(CSS, '#tools'), 'gap'));
  const button = px(value(rule(CSS, '.tool-btn'), 'width'));
  const mode = 2 * (px(value(rule(CHROME, '.cx-mode'), 'padding'), 1) + px(value(rule(CHROME, '.cx-mode'), 'border'))) + px(value(rule(CHROME, '.cx-mode .cx-mode-mark'), 'width'));
  const send = px(value(rule(CSS, '.send-btn'), 'width')) + px(value(rule(CSS, '.send-btn'), 'margin-left'));
  const parts = [button, button, 0, button, button, button, mode + gap + send];
  const need = parts.reduce((a, b) => a + b, 0) + gap * (parts.length - 1);
  t.diagnostic(`the buttons' line ${need}px; rows ${rowOf(262)}px at 262 and ${rowOf(240)}px at 240`);
  assert.doesNotMatch(CHROME, /@container tools \(width < \d/, 'no width at which the three leave the row');
  assert.ok(rowOf(262) >= need, `262 pixels wide they stay (${rowOf(262)}px row)`);
  assert.ok(rowOf(240) < need, `240 pixels wide they have no room, and go into the … button's menu (${rowOf(240)}px row)`);
});

test('codex-chrome.css: the agent map\'s pill on a line of its own over the model\'s line only in the narrow box', () => {
  const pill = 'body.cx-chrome #tools > #background:not([hidden]):not(.solo)';
  const narrow = atRules(CHROME, NARROW_BOX);
  assert.equal(value(rule(narrow, pill), 'position'), 'absolute', 'in the narrow box out of the buttons\' line');
  assert.deepEqual(['right', 'top'].map((p) => value(rule(narrow, pill), p)), ['5px', '2px'], 'at the row\'s top right corner');
  assert.equal(value(rule(narrow, 'body.cx-chrome #tools:not([data-map-off]):has(> #background:not([hidden]):not(.solo))'), 'padding-top'), '22px', 'the pill\'s line over the model\'s, the buttons\' line staying at the foot');
  assert.equal(rule(without(CHROME, NARROW_BOX), pill), null, 'wider, it is in the row or on the line under it');
  assert.equal(rule(without(CHROME, NARROW_BOX), 'body.cx-chrome #tools:not([data-map-off]):has(> #background:not([hidden]):not(.solo))'), null);
});

test('codex-chrome.js: outside the narrow box, the row is laid out again from no marks (no words given up, no line under it) whenever its width or its parts change', () => {
  assert.match(OWN, /const was = row\.dataset\.cxIcons \|\| '';\n\s*mark\(\[\]\);\n\s*markLine\(false\);\n(\s*(\/\*|\*|[A-Za-z(]).*\n)*?\s*if \(getComputedStyle\(row, '::before'\)\.content !== 'none'\) \{\n\s*mark\(footerFits\(\) \? \[\] : \['ide'\]\);\n\s*const fit = window\.ComposerFit;\n\s*if \(\(row\.dataset\.cxIcons \|\| ''\) !== was && fit && typeof fit\.fitNow === 'function'\) fit\.fitNow\(\);\n\s*return;\n\s*\}/, 'from none; in the narrow box only IDE context\'s words, by the room Codex\'s footer would leave them, composer-fit.js laying the lines out after them where they changed');
  assert.match(OWN, /const got = rowLayout\(\(line, off\) => \{ markLine\(line\); mark\(off\); return rowFits\(true, line \? 0 : keep\); \}, has\);\n\s*markLine\(got\.line\);\n\s*mark\(got\.off\);/,
    'the line and the words from rowLayout');
  assert.match(OWN, /if \(oneLine && Number\(c\.order\) === 0\) \{/, 'what is left in the row on its one line');
  assert.match(OWN, /row\.dataset\.cxLine = '';/);
});
