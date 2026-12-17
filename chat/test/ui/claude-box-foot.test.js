// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * /* On Claude Code and OpenCode pages, media/claude-box-foot.css follows the Claude Code panel's spacing below an open
 * call box: the next row starts 9.5px below the box, its name sits 16.5px below the box, and reply text starts 26.5px
 * below the box (12px into the reply row); a thinking row that follows the call and a reply that comments on the call
 * each keep their own spacing, while Codex pages use the spacing from chat.css. /* In a high contrast theme,
 * media/claude-call-marks.css keeps the contrast border on declined and stopped command boxes and uses the error text
 * colour for the border on a failed command box.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of, specificity, compare } = require('./css-rules');
const { at } = require('./page-order');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const FOOT = rulesOf(fs.readFileSync(path.join(MEDIA, 'claude-box-foot.css'), 'utf8'));
const CHAT = rulesOf(fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8'));
const MARKS = rulesOf(fs.readFileSync(path.join(MEDIA, 'claude-call-marks.css'), 'utf8'));

const CC = 'body:not([data-agent="Codex"])';
const OPEN = '.tool.open:not(.has-prompt)';
const ROW = `${CC} ${OPEN}[data-next="row"]`;
const REPLY = `${CC} ${OPEN}[data-next="reply"]:not(:has(+ .msg.reply.remark))`;
/* chat.css's room under an open call's box on every page, and its room before a thinking row on the other pages. */
const ANY = ':is(.tool.open:not(.has-prompt), .tool.has-prompt:not(:has(> .child:not([hidden]))), body.hide-subagents .tool.has-prompt.sub-fold, .question.settled)';
const px = (v) => { const m = /^(-?[\d.]+)px$/.exec(String(v || '').trim()); return m ? Number(m[1]) : NaN; };
/* Where the next row's name starts under the box: the room, then the row's top padding and the half of the room its
   line leaves over its words (chat.css .tl, 5px; a name's line 19.5px high over 15.5px of words, 2px). */
const NAME_IN_ROW = 7;
/* Where a reply's words start in their row (chat.css .msg.reply.tl's 10px top padding and their line's 2px). */
const WORDS_IN_REPLY = 12;

test('the next row starts 9.5px under an open call\'s box, so its name is 16.5px under it, as on the panel', () => {
  const room = px(of(FOOT, ROW)['padding-bottom']);
  assert.equal(room, 9.5);
  assert.equal(room + NAME_IN_ROW, 16.5, 'on the panel the next row\'s name is 16.5px under the box');
  assert.equal(px(of(CHAT, `${ANY}[data-next="row"]`)['padding-bottom']), 12, 'chat.css keeps its 12px, which this replaces');
  assert.ok(compare(specificity(ROW), specificity(`${ANY}[data-next="row"]`)) >= 0, 'as specific as chat.css\'s rule, and later');
  assert.ok(at('claude-box-foot.css') > at('chat.css') && at('claude-box-foot.css') > at('claude-call-box.css'), 'after chat.css and claude-call-box.css');
});

test('a reply\'s words come 26.5px under an open call\'s box, as on the panel', () => {
  const room = px(of(FOOT, REPLY)['padding-bottom']);
  assert.equal(room, 14.5);
  assert.equal(room + WORDS_IN_REPLY, 26.5, 'on the panel a reply\'s text starts 26.5px under the box');
  assert.equal(px(of(CHAT, 'body .msg.reply.tl').padding.split(' ')[0]), 10, 'a reply\'s row keeps chat.css\'s 10px top padding');
  assert.ok(compare(specificity(REPLY), specificity(`${ANY}[data-next="reply"]`)) > 0, 'over chat.css\'s 20px');
});

test('a thinking row after the box keeps its own space, and a Codex page keeps chat.css\'s', () => {
  const thinking = `${CC} ${ANY}[data-next="row"]:has(+ details.reasoning.tl, + [hidden] + details.reasoning.tl)`;
  assert.equal(px(of(CHAT, thinking)['padding-bottom']), 9.6, 'chat.css\'s room before a thinking row');
  assert.ok(compare(specificity(thinking), specificity(ROW)) > 0, 'which wins over this sheet\'s');
  for (const r of FOOT) assert.ok(r.selector.startsWith(`${CC} `), `${r.selector} is on a Claude Code or OpenCode page only`);
  assert.deepEqual(FOOT.map((r) => r.selector), [ROW, REPLY], 'and the sheet sets nothing else');
});

test('in a high contrast theme a declined or stopped command keeps the contrast border; a failed one has the error text\'s', () => {
  const rule = MARKS.find((r) => '--cc-well-border' in r.decl && /vscode-high-contrast/.test(r.selector) && /\.cc-shell\.state-error/.test(r.selector));
  assert.ok(rule, 'claude-call-marks.css gives a failed command\'s box the error text\'s edge');
  assert.equal(rule.decl['--cc-well-border'], 'var(--cc-error-text)');
  assert.match(rule.selector, /:not\(:has\(> \.tool-head > \.tool-state\.declined\)\)/, 'not a command whose state says it was declined or stopped');
  /* chat.js marks Declined, Interrupted and Stopped rows so (P.outcomeOf); a command that failed is not. */
  const P = require('../../media/chat.js');
  assert.equal(P.outcomeOf('Claude Code', { state: 'error', result: "The user doesn't want to proceed with this tool use. The tool use was rejected." }).label, 'Declined');
  assert.equal(P.outcomeOf('Claude Code', { state: 'error', result: '[Request interrupted by user for tool use]' }).label, 'Interrupted');
  assert.equal(P.outcomeOf('Claude Code', { state: 'error', result: 'Exit code 1\ncat: missing.txt: No such file or directory' }), null);
  const page = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');
  assert.match(page, /entry\.state\.classList\.toggle\('declined', !!declined\);/, 'the row\'s state is marked by that outcome');
});
