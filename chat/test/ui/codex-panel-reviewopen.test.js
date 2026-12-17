// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex review started in a conversation of its own (agentTower.chat.codex.reviewDelivery at 'detached'): the row the
 * engine leaves in the conversation /review was typed in (src/engines/codex/conversation.js runReview, the row of kind
 * 'review' whose detail names the new conversation) is folded into the page's items as the view model does
 * (chat/src/ui/view-model.js) and built by the page's timeline part (chat/media/codex-timeline.js paintReviewChat),
 * which keeps it out of sight (reviewElsewhere), as Codex's page adds nothing to the conversation /review was typed
 * in; the row only carries the new conversation's id and has no details to show. The new conversation opens in its
 * tab by itself when the row appears, as Codex's page goes to the review's conversation once it has started. The
 * row's head also opens it, or brings its tab to the front, on a click, which these checks make on the row as built,
 * through the page's openSibling message, the one the line a forked conversation starts with sends for the
 * conversation it names.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { fakeEl, fakeDocument } = require('./codex-fake-page');

const textNode = (t) => { const n = fakeEl('#text'); n._text = String(t); return n; };
function mk(tag) {
  const e = fakeEl(tag);
  for (const k of ['append', 'prepend']) {
    const f = e[k];
    e[k] = function (...kids) { return f.apply(this, kids.map((x) => (typeof x === 'string' ? textNode(x) : x))); };
  }
  return e;
}
const el = (tag, cls, text) => { const e = mk(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const icon = (n) => el('span', `codicon codicon-${n}`);

const doc = fakeDocument();
doc.createElement = (tag) => mk(tag);
global.document = doc;
global.window = { addEventListener() {} };
global.self = global;
const vm = require('../../src/ui/view-model.js');
const CT = require('../../media/codex-timeline.js');

/* The row as runReview leaves it once the new conversation has started. */
const STARTED = { type: 'other', kind: 'review', id: 'review:1', title: 'Code review started in a new chat', status: 'done', detail: { sessionId: 'th-review', cwd: '/w' } };
const FAILED = { type: 'other', kind: 'review', id: 'review:2', title: 'Failed to start code review: no repository', status: 'done' };

function itemsOf(events, at) {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
  for (const ev of events) s = vm.reduce(s, { ...ev, at }, at);
  return vm.toView(s).items.filter((it) => it.kind === 'other');
}

/* The page: each other row drawn as chat.js draws one (its head, body and detail), then painted by the timeline part
   with the host's clock at `now`. `posted` is what the page sends its host. */
function page(items, now) {
  const posted = [];
  const api = { postMessage: (m) => posted.push(m), getState: () => ({}), setState() {} };
  const rows = items.map((it) => {
    const r = { item: it, el: el('div', 'tool other tl'), head: el('div', 'tool-head'), name: el('span', 'tool-name'), summary: el('span', 'tool-summary') };
    r.head.append(r.name, r.summary);
    r.detailBox = el('div', 'tool-in other-detail');
    r.el.append(r.head, r.detailBox);
    return r;
  });
  const ct = CT.create({ el, icon, api, entries: () => rows, head: () => null, now: () => now });
  const paint = () => { for (const r of rows) { r.name.textContent = r.item.title || ''; ct.paintOther(r, r.item); } };
  paint();
  return { posted, rows, paint };
}

const opens = (posted) => posted.filter((m) => m.type === 'openSibling');

test('the row names the review\'s conversation for the page, not as details to show', () => {
  const [row] = itemsOf([STARTED], 1000);
  assert.equal(row.otherKind, 'review');
  assert.equal(row.reviewChat, 'th-review');
  assert.equal(row.detail, '', 'no raw JSON of the session behind Show the details');
});

test('the review\'s conversation opens in its tab when the row appears, once', () => {
  const p = page(itemsOf([STARTED], 1000), 1500);
  assert.deepEqual(opens(p.posted), [{ type: 'openSibling', sessionId: 'th-review' }]);
  p.paint();
  assert.equal(opens(p.posted).length, 1, 'a row painted again opens nothing more');
});

test('a click on the row opens the review\'s conversation', () => {
  const p = page(itemsOf([STARTED], 1000), 1500);
  p.posted.length = 0;
  const r = p.rows[0];
  assert.ok(r.el.classList.contains('cx-review-chat'));
  r.head.click();
  assert.deepEqual(opens(p.posted), [{ type: 'openSibling', sessionId: 'th-review' }]);
  assert.equal(r.head.getAttribute('aria-label'), 'Open the review chat');
});

test('a row drawn again from the log after a reload opens nothing by itself', () => {
  const p = page(itemsOf([STARTED], 1000), 1000 + 60 * 60 * 1000);
  assert.equal(opens(p.posted).length, 0);
  p.rows[0].head.click();
  assert.equal(opens(p.posted).length, 1, 'its click still opens it');
});

test('a review that did not start has no conversation to open', () => {
  const p = page(itemsOf([FAILED], 1000), 1500);
  p.rows[0].head.click();
  assert.equal(opens(p.posted).length, 0);
  assert.ok(!p.rows[0].el.classList.contains('cx-review-chat'));
});
