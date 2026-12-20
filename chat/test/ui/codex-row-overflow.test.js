// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A drawn row of the log is skipped out of sight with content-visibility: auto (chat.css #log > *), which also clips
 * what the row holds to its own box while it is in sight. On a Codex page nothing seen may therefore run past the box
 * of its row:
 *   a reply's buttons     Copy and the buttons after it start --acts-out before the words; the row reaches as far
 *                         into the log's left padding and takes it back as its own padding, so the buttons stay in it
 *   Hook feedback         6px past the reply's edge; its row reaches 6px into the log's right padding the same way
 *   a declined command    the shield's cell starts at the row's left edge, its middle 6px in, where it was
 * A block of a long conversation's older rows clips its rows to its own box in the same way, and a row that reaches
 * into the log's padding reaches past the block's box too. So every child of a Codex log, a block as much as a row,
 * keeps the log's side room to paint what stands out of it, as a reply and a block do on the other pages
 * (claude-reply-prose.css), and each reach into the log's padding is within that room.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const TL = fs.readFileSync(path.join(MEDIA, 'codex-timeline.css'), 'utf8');
const CHAT = fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8');
const PROSE = fs.readFileSync(path.join(MEDIA, 'claude-reply-prose.css'), 'utf8');

const quoted = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* The declarations of every rule whose selector list is `sel`, one after the other, or null. */
function rule(sel) {
  const all = [...TL.matchAll(new RegExp(`(?:^|\\n)[ \\t]*${quoted(sel)} \\{\\n([^}]*)\\}`, 'g'))].map((m) => m[1]);
  return all.length ? all.join('') : null;
}
/* The last value set for `prop` in `body`, or null. */
function value(body, prop) {
  const all = [...String(body || '').matchAll(new RegExp(`(?:^|[;\\s])${quoted(prop)}:\\s*([^;]+);`, 'g'))].map((m) => m[1].trim());
  return all.length ? all[all.length - 1] : null;
}
/* The four sides of a margin shorthand, its parts split at the top level only. */
function sides(v) {
  const parts = [];
  let depth = 0;
  let cur = '';
  for (const ch of String(v)) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ' ' && depth === 0) { if (cur) parts.push(cur); cur = ''; continue; }
    cur += ch;
  }
  if (cur) parts.push(cur);
  const [t, r = t, b = t, l = r] = parts;
  return { top: t, right: r, bottom: b, left: l };
}
const neg = (v) => `calc(-1 * ${v})`;

test('a Codex reply\'s buttons start before its words inside the row, which reaches as far into the log\'s padding', () => {
  const row = rule('body[data-agent="Codex"] .msg.reply.tl:is(.last-reply, :has(> .reply-acts)):not(.remark)');
  const acts = rule('body[data-agent="Codex"] .msg.reply.tl:not(.remark) > .reply-acts');
  assert.ok(row && acts);
  const out = sides(value(acts, 'margin')).left;
  assert.equal(out, neg('var(--acts-out)'), 'the buttons start --acts-out before the words');
  assert.equal(value(row, 'padding-left'), 'var(--acts-out)',
    'the row holds the buttons\' overhang in its own padding, or the row cuts the first button\'s hover fill');
  assert.equal(value(row, 'margin-left'), neg(value(row, 'padding-left')), 'and the words keep their place');
});

test('Hook feedback 6px past the reply\'s edge is inside its row, which reaches 6px into the log\'s padding', () => {
  const row = rule('body.cx-tl #log details.aside.cx-hook:not(.cx-notice)');
  assert.ok(row);
  const label = value(rule('.cx-hook-label'), 'margin-right');
  assert.equal(label, '-6px');
  assert.equal(value(row, 'padding-right'), '6px', 'the row holds the label\'s 6px in its own padding');
  assert.equal(value(row, 'margin-right'), '-6px', 'and its words keep their place');
});

test('a declined command\'s shield is inside its row, its middle 6px in', () => {
  const shield = rule('.cx-declined-icon');
  const left = parseFloat(value(shield, 'left'));
  const width = parseFloat(value(shield, 'width'));
  assert.ok(left >= 0, 'no offset before the row\'s left edge');
  assert.equal(left + width / 2, 6);
});

test('every child of a Codex log, a block of older rows as much as a row, paints what stands out of it in the log\'s side room', () => {
  const room = value(rule('body[data-agent="Codex"] #log > *'), 'overflow-clip-margin');
  assert.equal(room, 'var(--page-side, 16px)', 'a row or a block of a Codex log keeps the log\'s side room to paint in');
  const other = /body:not\(\[data-agent="Codex"\]\) #log > \.log-block \{\n\s*overflow-clip-margin:\s*([^;]+);/.exec(PROSE);
  assert.ok(other, 'the other pages give a block of the log its room too (claude-reply-prose.css)');
  assert.equal(other[1].trim(), room, 'and the same room');
  const sides = [...CHAT.matchAll(/--page-side:\s*([\d.]+)px;/g)].map((m) => Number(m[1]));
  assert.deepEqual(sides, [16], 'the log\'s side room is 16px (chat.css), the fallback of the rule');
  const reaches = [...TL.matchAll(/--acts-out:\s*([\d.]+)px;/g)].map((m) => Number(m[1]));
  assert.ok(reaches.length >= 2, 'a reply\'s buttons reach into the log\'s padding on wide and narrow pages');
  reaches.push(-parseFloat(value(rule('.cx-hook-label'), 'margin-right')));
  for (const px of reaches) {
    assert.ok(px > 0 && px <= sides[0], `a row that reaches ${px}px into the log's padding is whole in a block, whose box it reaches past`);
  }
});
