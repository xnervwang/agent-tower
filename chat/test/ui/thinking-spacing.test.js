// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the room around a thinking row on a Claude Code or OpenCode page, as the Claude Code panel's new look lays
 * one out: its dot 29.25px below your message's box, 24px below an open call's box and 30.25px below a reply's words;
 * under it the next call's dot 30px down, a remark's 40px, and a reply's words 30.25px. A Codex page keeps its own.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

function rule(selector) {
  const at = CSS.indexOf(`\n${selector} {\n`);
  assert.ok(at >= 0, `a rule for ${selector}`);
  const start = CSS.indexOf('{', at) + 1;
  return CSS.slice(start, CSS.indexOf('}', start));
}
function px(body, prop) {
  const m = new RegExp(`(?:^|\\n)\\s*${prop}: (-?[\\d.]+)px;`).exec(body);
  assert.ok(m, `${prop} in ${body.trim()}`);
  return Number(m[1]);
}

const PAGE = 'body:not([data-agent="Codex"])';
const OPEN_CALL = ':is(.tool.open:not(.has-prompt), .tool.has-prompt:not(:has(> .child:not([hidden]))),\n'
  + '  body.hide-subagents .tool.has-prompt.sub-fold, .question.settled)[data-next="row"]';

test("a thinking row's dot is 29.25px below your message's box, as on the panel", () => {
  const user = px(rule('body .msg.user,\nbody .msg.user[data-next="reply"],\nbody .msg.user[data-next="row"]').replace(/margin: 16px 0 (\d+)px;/, 'margin-bottom: $1px;'), 'margin-bottom');
  const dot = px(rule('body .tl::before'), 'top') + 7 / 2;
  const above = px(rule(`${PAGE} .msg.user + details.reasoning.tl`), 'margin-top');
  assert.equal(user + above + dot, 29.25, 'the log is a column of boxes, so the two margins add up');
});

test("over a call's open box or a reply's words, a thinking row comes as close as the panel's", () => {
  assert.equal(px(rule(`${PAGE} ${OPEN_CALL} + details.reasoning.tl,\n${PAGE} ${OPEN_CALL} + [hidden] + details.reasoning.tl`), 'margin-top'), -2.4,
    "24px from the box to its dot, where the call's 12px of room would leave 26.5px; past a request answered on the call");
  assert.equal(px(rule(`${PAGE} .msg.reply:not(.remark) + details.reasoning.tl`), 'margin-top'), 7.8,
    "30.25px from the words to its dot, where the reply's 8px of room would leave 22.5px");
});

test('under a thinking row, the next row starts where the panel starts it', () => {
  assert.equal(px(rule(`${PAGE} details.reasoning.tl`), 'padding-bottom'), 5.5,
    "a row 30px high, so the next call's dot is 30px below its own and a remark's 40px");
  assert.equal(px(rule(`${PAGE} details.reasoning.tl[data-next="reply"]:not(:has(+ .msg.reply.remark))`), 'padding-bottom'), 10.25,
    "a reply's words start 10px into their row, so 30.25px below the dot takes 10.25px here");
});

test("a Codex page's thinking rows keep their room", () => {
  assert.equal(px(rule('details.reasoning.tl'), 'padding-bottom'), 11, 'the rule the rules above override on the other pages only');
});
