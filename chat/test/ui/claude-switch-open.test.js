// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The switch line on a Claude Code or OpenCode page, as the Claude Code panel's new look draws it: its words are a
 * button (role, tab stop, aria-expanded) with a 12px chevron after them in 16px kept clear at their end, that opens them
 * whole and wrapped and closes them again; on a page 330px wide or less they read "Switched model" while closed. The row
 * is 2px taller over and under its words, and 3px over your next message. A Codex page keeps its plain words
 * (media/chat.js openableSwitch, media/switch-line.css).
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
const fn = /function openableSwitch\(entry\) \{([\s\S]*?)\n  \}\n/.exec(JS);

test('a page but a Codex one makes the line\'s words a button that toggles open, and names the model in its full words', () => {
  assert.ok(fn, 'openableSwitch is defined');
  assert.match(JS, /entry\.lineLabel = el\('span', 'switch-label'\);\n\s*if \(AGENT !== 'Codex'\) openableSwitch\(entry\);/);
  const body = fn[1];
  assert.match(body, /label\.append\(entry\.lineFull, el\('span', 'switch-short', 'Switched model'\), el\('span', 'switch-chevron'\)\);/);
  assert.match(body, /label\.setAttribute\('role', 'button'\);/);
  assert.match(body, /label\.tabIndex = 0;/);
  assert.match(body, /label\.setAttribute\('aria-expanded', 'false'\);/);
  assert.match(body, /label\.setAttribute\('aria-expanded', String\(open\)\);/);
  assert.match(body, /if \(!sel \|\| sel\.isCollapsed\) toggle\(\);/, 'a click that selects words does not toggle');
  assert.match(body, /if \(e\.key !== 'Enter' && e\.key !== ' '\) return;/);
  assert.match(JS, /put\(entry\.lineFull \|\| entry\.lineLabel, `Switched to \$\{/, 'the model\'s name goes into the full words, not over the button\'s parts');
});

test('the row stands 2px taller and 3px over your next message, and its words keep 16px clear for a 12px chevron', () => {
  const row = ruleOf('body:not([data-agent="Codex"]) .switch-line');
  assert.match(row, /padding: 10px 0;/);
  assert.match(row, /margin-bottom: 3px;/);
  const label = ruleOf('body:not([data-agent="Codex"]) .switch-label.openable');
  assert.match(label, /padding-right: 16px;/);
  assert.match(label, /cursor: pointer;/);
  const chev = ruleOf('.switch-chevron');
  assert.match(chev, /width: 12px;/);
  assert.match(chev, /height: 12px;/);
  assert.match(decodeURIComponent(/url\("data:image\/svg\+xml,([^"]+)"\)/.exec(chev)[1]), /<path d='M6 4l4 4-4 4'\/>/, 'a chevron pointing right');
  assert.match(ruleOf('body:not([data-agent="Codex"]) .switch-label.open > .switch-chevron'), /transform: rotate\(90deg\);/, 'turned down while open');
  const open = ruleOf('body:not([data-agent="Codex"]) .switch-label.open');
  assert.match(open, /white-space: pre-wrap;/);
  assert.match(open, /text-align: center;/);
});

test('on a page 330px wide or less the closed line reads "Switched model"', () => {
  assert.match(ruleOf('.switch-short'), /display: none;/);
  const narrow = CSS.indexOf('@media (max-width: 330px) {');
  assert.ok(narrow >= 0);
  assert.match(ruleOf('body:not([data-agent="Codex"]) .switch-label:not(.open) > .switch-full', narrow), /display: none;/);
  assert.match(ruleOf('body:not([data-agent="Codex"]) .switch-label:not(.open) > .switch-short', narrow), /display: inline;/);
});
