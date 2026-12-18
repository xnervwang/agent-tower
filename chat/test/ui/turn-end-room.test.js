// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The working line's room at the log's end against the room the log keeps there once the turn is over
 * (media/chat.css): as the line goes at the turn's end with the log scrolled to its end, the log's height stays the
 * same, so that the turn's rows stay where they were, as the Claude Code panel puts its row of Copy and Bookmark in its
 * spinner row's place. On a Claude Code or OpenCode page the line under a reply takes the 16px the reply keeps under
 * it at rest (data-log-end); on a Codex page the line takes the room of the turn's figures that come in its place.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const css = require('./css-rules');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const CHAT = css.rulesOf(fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8'));
const ROOM = css.rulesOf(fs.readFileSync(path.join(MEDIA, 'claude-reply-room.css'), 'utf8'));
const PAGE = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');
const NOT_CODEX = 'body:not([data-agent="Codex"])';
const LINE = 'body #log > #status';
const UNDER_REPLY = `${NOT_CODEX} #log > .msg.reply:not(.remark) + #status:not([data-retry-note]):not([data-compacting])`;
const CODEX_LINE = 'body[data-agent="Codex"] #log > #status';

/* A margin shorthand's four sides in pixels, [top, right, bottom, left]. */
function sides(v) {
  const p = String(v).split(/\s+/).map((x) => parseFloat(x));
  return [p[0], p[1] ?? p[0], p[2] ?? p[0], p[3] ?? p[1] ?? p[0]];
}

test('the working line is a row 24px high, 4px under the row before it', () => {
  assert.deepEqual(css.of(CHAT, LINE), { 'min-height': '24px', margin: '4px 0 0' });
});

test("under a reply the line takes the 16px the reply keeps under it once the turn is over, so the turn's rows stay put as it goes", () => {
  const under = css.of(CHAT, UNDER_REPLY);
  assert.deepEqual(under, { margin: '-4px 0 -4px' });
  assert.ok(css.compare(css.specificity(UNDER_REPLY), css.specificity(LINE)) > 0, "over the line's own room");
  const [top, , bottom] = sides(under.margin);
  const running = top + parseFloat(css.of(CHAT, LINE)['min-height']) + bottom;
  const rest = parseFloat(css.of(CHAT, `${NOT_CODEX} #log > [data-log-end]:not(#status)`)['margin-bottom']);
  assert.equal(running, 16);
  assert.equal(running, rest, "the line's room while the turn runs is the reply's end room at rest");
  /* While the turn runs, the reply ends with the row Copy and Bookmark keep (claude-reply-room.css), with nothing
     under it, the same as at rest. */
  const reply = 'body:not([data-agent="Codex"]) .msg.reply.tl:is([data-acts-room], .last-reply)';
  assert.equal(css.of(ROOM, reply)['padding-bottom'], '0');
  assert.equal(css.of(ROOM, reply)['--acts-below'], '0px');
  assert.equal(css.of(ROOM, `${reply} > .meta`).margin, 'var(--acts-gap) var(--meta-end) calc(var(--acts-below) + var(--line-room, 0px)) 0');
  /* The line's box goes 4px into the bar's fading strip; its words, a 13px line in the middle of its 24px, end over it. */
  assert.ok(-bottom <= (24 - 13 * 1.2) / 2, 'the words clear of the strip');
  /* A reply marked as the log's end at rest, a remark excepted, and the rows marked again as the line shows or hides. */
  assert.ok(PAGE.includes("const rests = !!c && ((c.contains('msg') && c.contains('reply') && !c.contains('remark'))"));
  assert.ok(PAGE.includes('if (was !== statusEl.hidden && !resetting) markLines();'));
});

test("the line that says a retry or a compaction keeps its own room", () => {
  for (const sel of [`${NOT_CODEX} #log > .msg.user + #status[data-retry-note]`, `${NOT_CODEX} #log > #status[data-compacting]`]) {
    const rules = css.rulesOf(fs.readFileSync(path.join(MEDIA, 'claude-log-gaps.css'), 'utf8'));
    assert.ok(Object.keys(css.of(rules, sel)).length, sel);
  }
  assert.match(UNDER_REPLY, /:not\(\[data-retry-note\]\):not\(\[data-compacting\]\)$/);
});

test("on a Codex page the line takes the room of the turn's figures that come in its place", () => {
  assert.deepEqual(css.of(CHAT, CODEX_LINE), { 'margin-bottom': '-4px' });
  assert.ok(css.compare(css.specificity(CODEX_LINE), css.specificity(LINE)) > 0);
  const [top] = sides(css.of(CHAT, LINE).margin);
  const line = top + 24 - 4;
  /* The figures' row: 4px up into the row before it, 8px under it, and its line 20px high at the chat's 13px. */
  const [ft, , fb] = sides(css.of(CHAT, '.figures-row').margin);
  assert.deepEqual([ft, fb], [-4, 8]);
  assert.equal(line, ft + 20 + fb);
  assert.ok(PAGE.includes("entry.row = el('div', 'figures-row');"));
});
