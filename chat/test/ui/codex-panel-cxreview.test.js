// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A code review on a Codex page, as Codex's own page draws it: the prompt Codex wrote for the review is drawn as the
 * message of yours the review answers is (the page's user row, with its time on the first line), not as a box of its
 * own; under it one line, Worked, folds the review's work away until a click opens it, and the review's reply comes
 * after it. Stand-ins for the page, no program.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CT = require('../../media/codex-timeline.js');
const { el, icon, findIn, findAll, fire } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.css'), 'utf8');
const CHAT_CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const COMPOSER_CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-composer.css'), 'utf8');
const PROMPT = 'Review the current code changes (staged, unstaged, and untracked files) and provide prioritized findings.';

/* A review's row as chat.js createReview builds it. */
function reviewEntry(item) {
  const e = { item, review: true, el: el('div', `compaction review-start status-${item.state === 'running' ? 'running' : 'completed'}`) };
  const row = el('div', 'compaction-line');
  row.append(el('span', 'compaction-label', item.title));
  e.details = el('details', 'compaction-summary review-prompt');
  e.details.append(el('summary'), el('div', 'md plain', item.text || ''));
  e.el.append(row, e.details);
  return e;
}
function page(state) {
  const log = el('div', 'log');
  const at = new Date(2026, 11, 13, 22, 10, 26).getTime();
  const review = reviewEntry({ kind: 'other', otherKind: state === 'running' ? 'enteredReviewMode' : 'exitedReviewMode', id: 'review:r1', turn: 2,
    title: 'Code review', text: PROMPT, state, at });
  const work = { item: { kind: 'tool', id: 'c1', turn: 2, name: 'shell', state: 'done', at: at + 500 }, el: el('div', 'tool tl') };
  const reply = { item: { kind: 'text', id: 'm1', turn: 2, text: 'The check is right for categories that have a limit.', at: at + 1000 }, el: el('div', 'msg reply tl') };
  const entries = state === 'running' ? [review, work] : [review, work, reply];
  for (const e of entries) log.append(e.el);
  let repaints = 0;
  const part = CT.create({ el, icon, api: { postMessage() {} }, entries: () => entries, head: () => ({ status: state === 'running' ? 'working' : 'idle' }), now: () => at + 2000 });
  part.paintTimeline();
  return { log, review, work, reply, part, repaints, at };
}

test("a review's prompt is drawn as a message of yours: the user row's box, its time on the first line, then the words", () => {
  const p = page('done');
  const msg = findIn(p.review.el, /(^| )msg user( |$)/);
  assert.ok(msg, 'the review row holds a message of yours');
  assert.ok(/\bcx-review-bubble\b/.test(p.review.el.className), 'its line across the log gives way to it');
  const box = findIn(msg, /(^| )user-box( |$)/);
  const clip = findIn(box, /(^| )fold-clip( |$)/);
  assert.ok(box && findIn(box, /(^| )fold( |$)/) && clip, "the user row's box and fold");
  const meta = clip.children[0];
  assert.equal(meta.className, 'meta', 'the time comes first, in the box');
  assert.match(findIn(meta, /(^| )time( |$)/).textContent, /^\d\d\/\d\d \d\d:\d\d:\d\d$/, 'the time the user row writes');
  assert.equal(findIn(clip, /(^| )bubble( |$)/).textContent, PROMPT, 'then the words');
  /* Drawn again, it is still one message. */
  p.part.paintTimeline();
  assert.equal(findAll(p.review.el, /(^| )msg user( |$)/).length, 1);
});

test("the review's prompt has the user row's look, not a box of its own", () => {
  assert.match(CSS, /body\.cx-tl #log \.review-start\.cx-review-bubble > \.compaction-line,\nbody\.cx-tl #log \.review-start\.cx-review-bubble > details,/,
    "the review's line and its folded prompt give way to the message");
  assert.doesNotMatch(CSS, /\.cx-review-bubble > details > \.md \{/, 'no box of its own');
  assert.doesNotMatch(CSS, /\.cx-review-bubble \{\n  --own/, 'no colours of its own');
  assert.match(CSS, /body\.cx-tl #log \.review-start\.cx-review-bubble \{\n  margin: 0;\n\}/, "the room round it is the message's");
  assert.match(CHAT_CSS, /\.msg\.user \.user-box \{\n  display: flow-root;\n  padding: 4px 6px 4px 8px;/, "the user row's box it takes");
});

test('under the prompt one line, Worked, folds the review’s work away; a click opens it; the reply stays after it', () => {
  const p = page('done');
  const line = p.review.el.nextElementSibling;
  assert.ok(line && /\bcx-worked\b/.test(line.className) && /\btl\b/.test(line.className), 'a Worked line, as a turn’s Worked for is drawn, right under the prompt');
  assert.equal(findIn(line, /(^| )cx-worked-label( |$)/).textContent, 'Worked');
  assert.ok(findIn(line, /(^| )chev( |$)/), 'with its chevron');
  assert.equal(line.attrs['aria-expanded'], 'false', 'folded once the review is over');
  assert.ok(/\bcx-review-work-out\b/.test(p.work.el.className), 'the review’s work is folded away');
  assert.ok(!/\bcx-review-work-out\b/.test(p.reply.el.className), 'its reply is not');
  assert.ok(/display: none;/.test(CSS.split('body.cx-tl #log .cx-review-work-out,')[1].split('}')[0]), 'a folded row is not drawn');
  assert.match(COMPOSER_CSS, /\.cx-worked \{\n  display: flex;/, 'the Worked line’s look');
  fire(line, 'click');
  assert.equal(line.attrs['aria-expanded'], 'true', 'a click opens it');
  assert.ok(!/\bcx-review-work-out\b/.test(p.work.el.className), 'and shows the work');
  fire(line, 'click');
  assert.ok(/\bcx-review-work-out\b/.test(p.work.el.className), 'and folds it again');
  assert.equal(p.log.children.filter((c) => /\bcx-worked\b/.test(c.className)).length, 1, 'one line');
});

test('while the review runs, its line says Working and is open on its work', () => {
  const p = page('running');
  const line = p.review.el.nextElementSibling;
  assert.equal(findIn(line, /(^| )cx-worked-label( |$)/).textContent, 'Working');
  assert.equal(line.attrs['aria-expanded'], 'true');
  assert.ok(!/\bcx-review-work-out\b/.test(p.work.el.className));
});
