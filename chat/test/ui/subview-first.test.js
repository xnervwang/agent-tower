// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The subagent filter's pill leads the right-hand buttons of the row under the message box, so that its words, which
 * change with what it shows (Agents, Agents · 1, Main, a subagent's title), move no other button:
 *   the page          the template has the pill right after the row's spacer, before the information and sound
 *                     buttons, on every agent's page
 *   the clock         a Claude Code page puts the prompt cache's clock, and the changes button where the page has no
 *                     header, after the pill and the channel picker, which it moves next to the pill, not between the
 *                     spacer and the pill; and the agent map's pill last of the left-hand parts, next to the spacer
 *   narrow lines      where the box is narrow and the buttons go up to the model's line, the pill goes up last, after
 *                     everything else that goes up there, the selection's pill included
 * The window step claude-subview-first reads the row as the page draws it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { at: pageAt } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
const EXTRAS = fs.readFileSync(path.join(ROOT, 'media', 'claude-extras.js'), 'utf8');
const CHAT_CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const MAP_CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-map-look.css'), 'utf8');

/* The order a rule whose selector ends `sel` gives, in `css`; NaN without one. */
const orderOf = (css, sel) => {
  const i = css.indexOf(`${sel} {`);
  if (i < 0) return NaN;
  const m = /order: (-?\d+);/.exec(css.slice(i, css.indexOf('}', i)));
  return m ? Number(m[1]) : NaN;
};

test('the template has the filter\'s pill right after the spacer, before the information and sound buttons', () => {
  const at = PANEL.indexOf('<span class="spacer"></span>');
  assert.ok(at > 0);
  const after = PANEL.slice(at + '<span class="spacer"></span>'.length);
  assert.match(after, /^<button id="subBtn" /, 'nothing between the spacer and the pill');
  assert.ok(after.indexOf('${infoSound}') > after.indexOf('</button>'), 'the information and sound buttons after it');
  assert.ok(after.indexOf('${infoSound}') < after.indexOf('class="send-group"'), 'and the mode and the send button after them');
});

test('a Claude Code page puts what comes and goes on the outer side of its group, and the clock after them', () => {
  assert.match(EXTRAS, /const mapPill = own\('#background'\);\n\s*if \(mapPill\) spacer\.before\(mapPill\);/, 'the agent map\'s pill last of the left-hand parts');
  assert.match(EXTRAS, /let lead = spacer && spacer\.nextElementSibling && spacer\.nextElementSibling\.id === 'subBtn' \? spacer\.nextElementSibling : spacer;/, 'after the filter\'s pill');
  assert.match(EXTRAS, /const channelPick = own\('\.channel-pick'\);\n\s*if \(channelPick && lead\) \{ lead\.after\(channelPick\); lead = channelPick; \}/, 'the channel picker next to it');
  assert.match(EXTRAS, /if \(lead\) lead\.after\(\.\.\.below\);/, 'the changes button and the clock after them');
  assert.doesNotMatch(EXTRAS, /deps\.spacer\.after\(/, 'never between the spacer and the pill');
});

test('on the narrow box\'s lines the pill goes up last, after the selection\'s pill', () => {
  const menu = orderOf(CHAT_CSS, 'body[data-agent] #tools[data-lowered~="menu"] #subBtn');
  const ctx = orderOf(CHAT_CSS, 'body[data-agent] #tools[data-lowered] .ctx-pill');
  assert.ok(menu >= ctx, `chat.css: the pill (${menu}) no earlier than the selection's pill (${ctx}), which comes before it in the page`);
  assert.doesNotMatch(CHAT_CSS, /:is\(#slashBtn, #historyBtn, #infoBtn, #focusBtn, #sound, #subBtn\)/, 'not with the buttons that go up before it');
  const UP = 'body[data-agent="Claude Code"] #tools:is([data-lowered~="agents-up"], [data-lowered~="pills"])';
  const up = orderOf(MAP_CSS, `${UP} > #subBtn`);
  assert.ok(up >= orderOf(MAP_CSS, `${UP} .ctx-pill`), 'with the agent map\'s pill up there too');
  assert.doesNotMatch(MAP_CSS, /#sound, #subBtn\)/);
  assert.ok(pageAt('claude-map-look.css') > pageAt('chat.css'), 'claude-map-look.css comes after chat.css, so that its order wins at the same weight');
});
