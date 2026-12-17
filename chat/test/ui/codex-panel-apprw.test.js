// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The approval mode in the row under a Codex page's message box (media/codex-chrome.css over media/chat.css): where the
 * row is no wider than 440px it shows only its icon, as Codex's composer footer shows only the icon of its permissions
 * there, in a 30px button like Codex's permissions button. A wider row shows its words, except where the row has no
 * room for every part whole (codex-panel-idewidth.test.js): there it shows only its icon too, so that the send button
 * stays in the box. Its hover is Change permissions at every width. In a side bar 240 pixels wide the buttons still
 * fit on one line under the model's name, with IDE context moved up to the model's line; the information, Focus view
 * and sound buttons give way there, as they do wherever the buttons' line has no room for them. Side bars 262 and 289
 * pixels wide keep them, with the context ring moved up after the model's name. The figures are read from the rules
 * themselves. The window step cx-tl-plan reads the same row at those widths.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CH = require('../../media/codex-chrome.js');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const CSS = read('media', 'chat.css');
const CHROME = read('media', 'codex-chrome.css');
const OWN = read('media', 'codex-chrome.js');

const quoted = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* The body of the at-rule that starts with `head` (such as "@container tools (max-width: 440px)"), or null. */
function atRule(css, head) {
  const i = css.indexOf(`\n${head} {\n`);
  if (i < 0) return null;
  const end = css.indexOf('\n}\n', i);
  return css.slice(i + head.length + 4, end < 0 ? css.length : end + 1);
}
/* The declarations of every rule whose selector list is `sel`, at the top level of `css` or indented inside an
   at-rule's body, one after the other in source order, or null when there is none. */
function rule(css, sel) {
  const all = [...String(css || '').matchAll(new RegExp(`(?:^|\\n)[ \\t]*${quoted(sel)} \\{\\n([^}]*)\\}`, 'g'))].map((m) => m[1]);
  return all.length ? all.join('') : null;
}
/* The value of `prop` among the declarations `body`, the last one where it is declared again, or null. */
function value(body, prop) {
  const all = body ? [...body.matchAll(new RegExp(`(?:^|[\\s;])${quoted(prop)}:\\s*([^;\\n]+);`, 'g'))] : [];
  return all.length ? all[all.length - 1][1].trim() : null;
}
/* A length in px; a shorthand's `nth` part (from 0). */
const px = (v, nth = 0) => { const parts = String(v || '').split(/\s+/); const m = /^(-?\d+(?:\.\d+)?)px$/.exec(parts[nth] || ''); return m ? Number(m[1]) : NaN; };

const NARROW = '@container tools (max-width: 440px)';
const MODE = 'body.cx-chrome #tools .cx-mode';
const WORDS = 'body.cx-chrome #tools .cx-mode .cx-mode-words';
const THREE = 'body.cx-chrome #tools :is(#infoBtn, #focusBtn, #sound)';
/* The rule that has the information, Focus view and sound buttons give way, and the width under which it does. */
function threeGiveWay() {
  const m = /\n@container tools \(width < (\d+(?:\.\d+)?)px\) \{\n/.exec(CHROME);
  if (!m) return null;
  const body = atRule(CHROME, m[0].trim().replace(/ \{$/, ''));
  return value(rule(body, THREE), 'display') === 'none' ? Number(m[1]) : null;
}

test('where the row is no wider than 440px, the approval mode shows only its icon, in a 30px button like Codex\'s permissions button', () => {
  const narrow = atRule(CHROME, NARROW);
  assert.ok(narrow, 'a rule for a row no wider than 440px');
  assert.equal(value(rule(narrow, WORDS), 'display'), 'none', 'its words do not show there');
  const icon = px(value(rule(CHROME, '.cx-mode .cx-mode-mark'), 'width'));
  const side = px(value(rule(CHROME, '.cx-mode'), 'padding'), 1);
  const edge = px(value(rule(CHROME, '.cx-mode'), 'border'));
  assert.equal(value(rule(narrow, MODE), 'padding'), null, 'the same padding as where its words show');
  assert.equal(2 * (side + edge) + icon, 30, `its icon (${icon}px) with ${side}px of padding and a ${edge}px edge on each side is 30px wide, as Codex's permissions button is`);
  assert.equal(value(rule(narrow, 'body.cx-chrome #tools .cx-mode .cx-mode-mark'), 'display'), 'inline-flex', 'Codex\'s icon for the mode in its words\' place (codex-panel-cx101icon2.test.js)');
});

test('only there and where the row has no room for every part whole: in a wider row its words show, the send button staying in the box', () => {
  const given = 'body.cx-chrome #tools[data-cx-icons~="mode"] .cx-mode .cx-mode-words {\n  display: none;\n}';
  assert.ok(CHROME.includes(given), 'its words given up whole where the row has no room (codex-panel-idewidth.test.js)');
  const rest = CHROME.replace(atRule(CHROME, NARROW) || '', '').replace(given, '');
  assert.doesNotMatch(rest, /\.cx-mode-words[^{]*\{[^}]*display:\s*none/, 'no other rule hides its words');
  assert.deepEqual(['min-width', 'overflow', 'text-overflow'].map((p) => value(rule(CHROME, '.cx-mode .cx-mode-words'), p)), ['0', 'hidden', 'ellipsis']);
  const wide = atRule(CHROME, '@container composer (min-width: 401px)');
  assert.ok(wide, 'a rule for a box wider than the narrow one');
  assert.deepEqual(['flex', 'min-width'].map((p) => value(rule(wide, 'body.cx-chrome #tools .send-group'), p)), ['0 1 auto', '54px'],
    "the send button's group gives way down to the approval mode's icon and the send button");
});

test('its hover is Change permissions at every width, and a screen reader is given its name', () => {
  assert.deepEqual(CH.MODE_HOVER, ['Change permissions']);
  assert.match(OWN, /tip\(modeBtn, \(\) => MODE_HOVER, \{ around: true \}\);/, 'on the button, whatever of it shows');
  assert.match(OWN, /modeBtn\.setAttribute\('aria-label', `Approval mode: \$\{now \? now\.name : ''\}`\);/);
  assert.doesNotMatch(CHROME, /\.cx-mode(?![\w-])[^{]*\{[^}]*pointer-events:\s*none/, 'nothing takes the pointer off it');
});

test('in a side bar 240 pixels wide the buttons fit on one line under the model\'s name; at 262 and 289 pixels the information, Focus view and sound buttons fit as well', (t) => {
  /* A side bar this wide puts the model's name on a line of its own: its message box is no wider than 400px. */
  assert.ok(atRule(CSS, '@container composer (max-width: 400px) or style(--fit-lines: 1)'), "the box where the model's name takes a line of its own");
  const side = px(value(rule(CSS, ':root'), '--page-side'));
  const border = 2 * px(value(rule(CSS, '#composer'), 'border'));
  const tools = rule(CSS, '#tools');
  const pad = 2 * px(value(tools, 'padding'), 1);
  /* The page in a side bar is 3 pixels narrower than the side bar, its edge and the frame of its view, as the window
     step reads it; the row is the page less its sides, the box's border and the row's padding. */
  const rowOf = (bar) => bar - 3 - 2 * side - border - pad;
  const gap = px(value(tools, 'gap'));
  const button = px(value(rule(CSS, '.tool-btn'), 'width'));
  /* IDE context goes up to the model's line, as the selection's chip does on the other pages. */
  const ideUp = value(rule(atRule(CHROME, '@container composer (max-width: 400px)'), 'body.cx-chrome #tools #ideCtx'), 'order') === value(rule(CSS, 'body[data-agent] #tools .model-pill'), 'order');
  const narrow = atRule(CHROME, NARROW);
  const mode = value(rule(narrow, WORDS), 'display') === 'none'
    ? 2 * (px(value(rule(CHROME, '.cx-mode'), 'padding'), 1) + px(value(rule(CHROME, '.cx-mode'), 'border'))) + px(value(rule(CHROME, '.cx-mode .cx-mode-mark'), 'width')) : Infinity;
  const send = px(value(rule(CSS, '.send-btn'), 'width')) + px(value(rule(CSS, '.send-btn'), 'margin-left'));
  /* How wide the buttons' line of a new conversation is with IDE context on: +, /, the spacer, and the send button's
     group (the approval mode, the gap and the send button); `three` adds the information, Focus view and sound
     buttons, and `ring` the context ring while it has not gone up after the model's name. */
  const line = ({ three, ring }) => {
    const parts = [button, button, 0, mode + gap + send, ...(three ? [button, button, button] : []), ...(ring ? [button] : [])];
    return parts.reduce((a, b) => a + b, 0) + gap * (parts.length - 1);
  };
  const giveWay = threeGiveWay();
  const at240 = rowOf(240), at262 = rowOf(262), at289 = rowOf(289);
  const withThree = line({ three: true, ring: false });
  t.diagnostic(`rows ${at240}px, ${at262}px and ${at289}px; the line is ${withThree}px with the three and ${line({ three: false, ring: true })}px with the ring instead; the three give way below ${giveWay}px`);
  assert.ok(ideUp, 'IDE context on the model\'s line in the narrow box');
  assert.ok([side, border, pad, gap, button, mode, send].every(Number.isFinite), 'every figure read from the rules');
  assert.ok(withThree > at240, `240 pixels wide the line has no room for the three (${withThree}px of ${at240}px)`);
  assert.equal(giveWay, withThree, 'so they give way exactly where the line has no room for them');
  assert.ok(at240 < giveWay && line({ three: false, ring: true }) <= at240, 'there, without them, the line has room for the rest, the ring too');
  assert.ok(at262 >= giveWay && at289 >= giveWay, 'at 262 and 289 pixels they fit, because the ring has gone up after the model\'s name');
});
