// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The room under an open call's box on a Claude Code or OpenCode page (media/chat.css), and where a folded message's
 * Show more sits (media/claude-own-message.css), as the Claude Code panel's new look draws them: the next call's dot
 * 24px below the box, the same as a thinking row's, when the call's name has no text over it; Show more over the right
 * end of the last faded line, 3px into the space to the box's right and 4px into the space below it. A Codex page keeps
 * its own room.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of, specificity, compare } = require('./css-rules');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const RULES = rulesOf(fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8'));
const OWN = rulesOf(fs.readFileSync(path.join(MEDIA, 'claude-own-message.css'), 'utf8'));

const PAGE = 'body:not([data-agent="Codex"])';
/* An open call, a call whose subagent's steps are not shown under it, and an answered question, before another row. */
const OPEN = ':is(.tool.open:not(.has-prompt), .tool.has-prompt:not(:has(> .child:not([hidden]))), body.hide-subagents .tool.has-prompt.sub-fold, .question.settled)[data-next="row"]';
const THINKING = `${PAGE} ${OPEN}:has(+ details.reasoning.tl, + [hidden] + details.reasoning.tl)`;
/* The panel's next row after an open call's box: its dot 24.25px below the box (24 to 24.31 in Dark Modern and Light
   Modern, whether that row is a call or a thinking row). */
const PANEL = 24.25;
const px = (v) => { const m = /^(-?[\d.]+)px$/.exec(String(v || '').trim()); return m ? Number(m[1]) : NaN; };

test('under an open call\'s box the next call\'s dot is as far down as the panel puts it', () => {
  const room = px(of(RULES, `${PAGE} ${OPEN}`)['padding-bottom']);
  /* A row's dot is 3.5px over its middle, 11px into the row where nothing is written over the row's name. */
  const dot = px(of(RULES, 'body .tl::before').top) + 3.5;
  assert.equal(dot, 14.5);
  assert.ok(Math.abs(room + dot - PANEL) <= 0.5, `${room}px of room and the dot ${dot}px into the row: ${room + dot}px`);
  assert.equal(room, px(of(RULES, THINKING)['padding-bottom']), 'the same room as over a thinking row');
});

test('the room wins over every page\'s, which a Codex page keeps', () => {
  assert.equal(of(RULES, OPEN)['padding-bottom'], '12px');
  assert.ok(compare(specificity(`${PAGE} ${OPEN}`), specificity(OPEN)) > 0);
  /* A step row is never pulled up over the row above it to make the room (step-line-overlap.test.js). */
  assert.equal(of(RULES, `${PAGE} ${OPEN}`)['margin-bottom'], undefined);
});

test('a folded message\'s Show more is over its last faded line, 3px out at the box\'s right and 4px at its foot', () => {
  const more = of(OWN, 'body[data-agent] .msg.user .fold-more');
  assert.equal(more.margin, '0');
  assert.equal(more.position, 'absolute', 'it lies over the end of the last line and takes no row of its own');
  /* The box's edge and room it reaches into: 1px and 11px at the right, 1px and 7px at the foot, so 9px and 4px. */
  assert.equal(of(OWN, 'body:not(.vscode-high-contrast)[data-agent] .msg.user .user-box')['border-width'], '1px 1px 1px 3px');
  const pad = of(OWN, 'body[data-agent] .msg.user .user-box').padding.split(' ').map(px);
  assert.deepEqual([1 + pad[1] + px(more.right), 1 + pad[2] + px(more.bottom)], [9, 4]);
});
