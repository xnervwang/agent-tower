// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The switch line on a Claude Code or OpenCode page, as the Claude Code panel's new look draws it: plain words while
 * they fit on their line, with no role, no tab stop, no chevron and no short words; once they are cut short (the extent
 * of their text wider than their box, as the panel tells it), for good, a button (role, tab stop, aria-expanded) with a
 * 12px chevron after them in 16px kept clear at their end, that opens them whole and wrapped and closes them again,
 * and on a page 330px wide or less reads "Switched model" while closed. The row keeps the switch line's 8px over and
 * under its words and its 15px under it, the panel's 31px to the box of your next message. A Codex page keeps its plain
 * words (media/chat.js openableSwitch, openWhenCut; media/switch-line.css).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MEDIA = path.join(__dirname, '../../media');
const JS = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(MEDIA, 'switch-line.css'), 'utf8');
const ruleOf = (sel, from = 0) => {
  const at = CSS.indexOf(`${sel} {`, from);
  assert.ok(at >= 0, `a rule for ${sel}`);
  return CSS.slice(at, CSS.indexOf('}', at));
};
const body = (name) => {
  const m = new RegExp(`function ${name}\\((?:entry|label)\\) \\{([\\s\\S]*?)\\n  \\}\\n`).exec(JS);
  assert.ok(m, `${name} is defined`);
  return m[1];
};

test('a page but a Codex one draws the line\'s words plain, in their full words, and watches whether they are cut short', () => {
  assert.match(JS, /entry\.lineLabel = el\('span', 'switch-label'\);\n\s*if \(AGENT !== 'Codex'\) openableSwitch\(entry\);/);
  const made = body('openableSwitch');
  assert.match(made, /entry\.lineFull = el\('span', 'switch-full'\);\n\s*entry\.lineLabel\.append\(entry\.lineFull\);/, 'the full words alone');
  assert.match(made, /if \(switchCut\) switchCut\.observe\(entry\.lineLabel\);/);
  assert.doesNotMatch(made, /role|tabIndex|aria-expanded|switch-short|switch-chevron|openable/, 'no button while the words fit');
  assert.match(JS, /const switchCut = typeof ResizeObserver === 'function'\n\s*\? new ResizeObserver\(\(list\) => \{ for \(const r of list\) openWhenCut\(r\.target\); \}\)\n\s*: null;/,
    'one observer for every line');
  assert.match(JS, /put\(entry\.lineFull \|\| entry\.lineLabel, `Switched to \$\{/, 'the model\'s name goes into the full words, not over the button\'s parts');
});

test('words cut short become, for good, a button that toggles open, with the short words and the chevron', () => {
  const cut = body('openWhenCut');
  const at = (re) => { const m = re.exec(cut); assert.ok(m, `${re}`); return m.index; };
  const gone = at(/if \(!label\.isConnected\) \{ switchCut\.unobserve\(label\); return; \}/);
  const fits = at(/words\.selectNodeContents\(label\);\n\s*if \(words\.getBoundingClientRect\(\)\.width <= label\.getBoundingClientRect\(\)\.width \+ 0\.05\) return;/);
  const stop = at(/switchCut\.unobserve\(label\);\n\s*if \(!\('said' in label\.dataset\)\) label\.append\(el\('span', 'switch-short', 'Switched model'\)\);\n\s*label\.append\(el\('span', 'switch-chevron'\)\);/);
  const made = at(/label\.classList\.add\('openable'\);/);
  assert.ok(gone < fits && fits < stop && stop < made, 'a line gone from the page is let go, words that fit stay plain, and the button is made once');
  assert.match(cut, /label\.setAttribute\('role', 'button'\);/);
  assert.match(cut, /label\.tabIndex = 0;/);
  assert.match(cut, /label\.setAttribute\('aria-expanded', 'false'\);/);
  assert.match(cut, /label\.setAttribute\('aria-expanded', String\(open\)\);/);
  assert.match(cut, /if \(!sel \|\| sel\.isCollapsed\) toggle\(\);/, 'a click that selects words does not toggle');
  assert.match(cut, /if \(e\.key !== 'Enter' && e\.key !== ' '\) return;/);
});

test('the row keeps the switch line\'s room, and words cut short keep 16px clear for a 12px chevron', () => {
  /* A Claude Code or OpenCode page adds only the 2px above the line that the panel's message box leaves round it. */
  assert.match(CSS, /body:not\(\[data-agent="Codex"\]\) \.switch-line \{\n  margin-top: 2px;\n\}/, 'on every page but a Codex one the line sits 2px lower and keeps its room');
  const row = ruleOf('.switch-line');
  assert.match(row, /padding: 8px 0;/, '8px over and under the words, as the panel');
  assert.match(row, /margin: 0 0 15px;/, '31px to the box of your next message with its 16px, as the panel');
  const label = ruleOf('body:not([data-agent="Codex"]) .switch-label.openable');
  assert.match(label, /padding-right: 16px;/);
  assert.match(label, /cursor: pointer;/, 'the pointer only over words that open');
  const chev = ruleOf('.switch-chevron');
  assert.match(chev, /width: 12px;/);
  assert.match(chev, /height: 12px;/);
  assert.match(decodeURIComponent(/url\("data:image\/svg\+xml,([^"]+)"\)/.exec(chev)[1]), /<path d='M6 4l4 4-4 4'\/>/, 'a chevron pointing right');
  assert.match(ruleOf('body:not([data-agent="Codex"]) .switch-label.open > .switch-chevron'), /transform: rotate\(90deg\);/, 'turned down while open');
  const open = ruleOf('body:not([data-agent="Codex"]) .switch-label.open');
  assert.match(open, /white-space: pre-wrap;/);
  assert.match(open, /text-align: center;/);
});

test('on a page 330px wide or less the closed line of words cut short reads "Switched model", and words that fit keep their full words', () => {
  assert.match(ruleOf('.switch-short'), /display: none;/);
  const narrow = CSS.indexOf('@media (max-width: 330px) {');
  assert.ok(narrow >= 0);
  assert.match(ruleOf('body:not([data-agent="Codex"]) .switch-label.openable:not(.open) > .switch-full', narrow), /display: none;/);
  assert.match(ruleOf('body:not([data-agent="Codex"]) .switch-label.openable:not(.open) > .switch-short', narrow), /display: inline;/);
  /* Hiding the full words of a line that is not yet a button would leave its words empty, never wider than their box,
     so never cut short. */
  for (const [sel, body] of CSS.slice(narrow).matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    if (/\.switch-full\b/.test(sel) && /display:\s*none/.test(body)) assert.match(sel, /\.openable\b/, `${sel.trim()} hides the full words only of a line that opens`);
  }
});
